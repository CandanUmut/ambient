import { AudioEngine } from './audio/engine';
import { Clock } from './clock/clock';
import { formatMoment, parseMoment } from './moment';
import {
  enterFullscreen,
  exitFullscreen,
  fullscreenSupported,
  isAppleMobile,
  isFullscreen,
  onFullscreenChange,
  runningAsApp,
} from './platform/fullscreen';
import { hasFinePointer, prefersReducedMotion } from './platform/input';
import { ScreenWakeLock } from './platform/wakelock';
import { loadScenes } from './scenes';
import { burnAt, LAST_DIM, SleepTimer } from './sleep';
import { loadSettings, saveSettings } from './store';
import type { Scene, Settings } from './types';
import { BlendBar } from './ui/blend';
import { byId, h, paintRange } from './ui/dom';
import { icons, markFlame } from './ui/icons';
import { IdleHider } from './ui/idle';
import { Panel } from './ui/panel';
import { SettingsView } from './ui/settings';
import { dragToClose } from './ui/sheet-drag';
import { SceneTray } from './ui/tray';
import { currentScreen, pickQuality } from './video/quality';
import { type Box, type ShowOptions, Stage } from './video/stage';
import { matchOutside } from './weather/outside';
import { defaultUnit, describe, formatTemp, type Reading, WeatherService } from './weather/weather';

const CONTROLS_IDLE_MS = 4000;
/** After a place has opened: time to find the controls. */
const FIRST_IDLE_MS = 8000;
const HOLD_MS = 600;
const NIGHT_DIM = 0.4;
/** A first visit at night starts in full light, and dims once there has been time to look. */
const FIRST_NIGHT_MS = 20_000;
/** Things that answer to Space themselves. */
const CONTROLS = 'button, a, input, label, [role="radio"]';
/** The one-time question about the weather: a while after the place has opened, never on load. */
const ASK_WEATHER_AFTER_MS = 20_000;
const ASK_WEATHER_FOR_MS = 30_000;
/** "Outside now" changes the scene at most this often, and slowly. */
const FOLLOW_EVERY_MS = 60 * 60_000;
const FOLLOW_FADE_MS = 8000;
/** The light takes this long to go out once the sleep timer ends (stage.css). */
const LIGHTS_OUT_MS = 60_000;

/** How a scene change came about, and how it should look. */
interface Change extends ShowOptions {
  /** A line for the title card in place of the scene's own. */
  why?: string;
  /** Chosen by "Outside now" rather than by a person. */
  followed?: boolean;
}

/** Relative luminance of #rrggbb (0 = black, 1 = white). */
function luminance(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Starts Hearth. `busy()` is true while a reload would be heard, or would undo a pause or sleep timer. */
export function startApp(): { busy: () => boolean } {
  const scenes = loadScenes();
  const ids = scenes.map((s) => s.id);
  let settings: Settings = loadSettings();

  // A moment in the address (#fireplace+rain) wins over what was playing last time.
  const savedMoment = () => formatMoment({ scene: settings.scene, blend: settings.blend });
  const isSaved = !settings.follow && location.hash === savedMoment();
  const linked = isSaved ? null : parseMoment(location.hash, ids);
  if (linked) settings = { ...settings, ...linked, follow: false };

  const weather = new WeatherService(
    (r) => renderWeather(r),
    () => (followedAt = 0), // a new place: match its sky at once
    () => fine && settings.follow,
  );
  const outside = () => matchOutside(new Date(), weather.reading);
  // Offline, start where we were: followOutside() only moves to places that can play.
  const firstId = settings.follow && navigator.onLine ? outside().scene : settings.scene;
  let scene: Scene = scenes.find((s) => s.id === firstId) ?? scenes[0]!;
  let started = false;
  let beganAt = -1;
  /** True when the first gesture is what started the sound. */
  let startedSound = false;

  const app = byId('app');
  const status = byId('status');
  const hint = byId('hint');
  const fine = hasFinePointer();
  app.dataset.input = fine ? 'fine' : 'touch';

  const stage = new Stage(byId('stage'));
  const audio = new AudioEngine();
  const wakeLock = new ScreenWakeLock();
  const clock = new Clock(byId('clock'), settings);

  // ---- persistence ---------------------------------------------------------------
  let saveTimer = 0;
  const persist = () => {
    window.clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => saveSettings(settings), 250);
  };
  window.addEventListener('pagehide', () => {
    window.clearTimeout(saveTimer);
    saveSettings(settings);
  });

  // ---- applying settings to the page ---------------------------------------------
  const quality = () => pickQuality(settings.quality, currentScreen());
  const themeMeta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');

  // Night dimming: the room is dark, so the picture is too (never brighter than the user's own dim).
  const isNight = (d: Date = new Date()) => d.getHours() >= 22 || d.getHours() < 7;
  /** The light of the hour: the text warms in the evening and at night, cools at dawn. */
  const lightBand = (d: Date = new Date()) => {
    const h = d.getHours();
    return h >= 22 || h < 5 ? 'night' : h < 8 ? 'dawn' : h >= 18 ? 'evening' : 'day';
  };
  /** Night state as last applied by followDay (one reading of the clock per change). */
  let nightNow = isNight();
  /** Darkness and quiet added by the sleep timer in its last ten minutes. */
  let burn = burnAt(Infinity);
  let firstLook = !settings.visited;
  const nightFloor = () => (settings.nightDim && nightNow && !firstLook ? NIGHT_DIM : null);
  const effectiveDim = () => {
    const floor = nightFloor();
    const dim = floor !== null ? Math.max(settings.dim, floor) : settings.dim;
    return 1 - (1 - dim) * (1 - burn.dim);
  };
  const applyLook = () => {
    const d = app.dataset;
    d.clockSize = settings.clockSize;
    d.clockPosition = settings.clockPosition;
    d.seconds = String(settings.seconds);
    d.showClock = String(settings.showClock);
    d.showDate = String(settings.date);
    d.showWeather = String(settings.weather && !weatherEl.hidden);
    d.face = settings.typeface;
    d.weight = settings.weight;
    d.breathe = String(settings.breathe && !prefersReducedMotion());
    app.style.setProperty('--dim', String(effectiveDim()));
    const custom = settings.textColor !== 'scene';
    if (custom) app.style.setProperty('--text-color', settings.textColor);
    else app.style.removeProperty('--text-color');
    // Dark text (Charcoal or a dark custom colour) flips shadows and shade to a light halo.
    d.ink = custom && luminance(settings.textColor) < 0.3 ? 'dark' : 'light';
  };
  /** The blended sound: any other scene's sound, under the current one. */
  function applyBlend(): void {
    const other = settings.blend && settings.blend !== scene.id ? settings.blend : '';
    audio.setLayer(scenes.find((s) => s.id === other) ?? null, settings.blendLevel);
  }
  const applyScene = () => {
    document.documentElement.style.setProperty('--accent', scene.accent);
    app.style.setProperty('--text-shade', String(scene.textShade));
    themeMeta?.setAttribute('content', mixHex(scene.accent, '#0d0a08', 0.12));
    placeEl.textContent = scene.name;
    btnScenes.setAttribute('aria-label', `Scenes, now ${scene.name}`);
  };
  /** Keeps the address in step with what is playing, so copying it shares this moment. */
  const syncAddress = () => {
    const hash = settings.follow
      ? ''
      : formatMoment({
          scene: scene.id,
          blend: ids.includes(settings.blend) ? settings.blend : '',
        });
    if (location.hash !== hash) {
      history.replaceState(history.state, '', location.pathname + location.search + hash);
    }
  };

  // ---- controls --------------------------------------------------------------------
  const btnScenes = byId<HTMLButtonElement>('btn-scenes');
  const btnSound = byId<HTMLButtonElement>('btn-sound');
  const btnFull = byId<HTMLButtonElement>('btn-fullscreen');
  const btnSettings = byId<HTMLButtonElement>('btn-settings');
  const btnSleep = byId<HTMLButtonElement>('btn-sleep');
  const volume = byId<HTMLInputElement>('volume');
  const placeEl = h('span', { class: 'bar__place' });
  btnScenes.innerHTML = icons.scenes;
  btnScenes.append(placeEl);
  btnSettings.innerHTML = icons.settings;
  if (fine) {
    btnScenes.title = `Scenes (1–${Math.min(9, scenes.length)})`;
    btnSettings.title = 'Settings';
  }

  /** Sound is wanted, but the browser is waiting for a first click: don't claim it is playing. */
  let waitingForSound = false;
  const renderSound = () => {
    btnSound.innerHTML = settings.sound && !waitingForSound ? icons.soundOn : icons.soundOff;
    btnSound.setAttribute('aria-pressed', String(settings.sound));
    btnSound.setAttribute(
      'aria-label',
      waitingForSound ? 'Start the sound' : settings.sound ? 'Sound on' : 'Sound off',
    );
    if (fine) btnSound.title = settings.sound ? 'Sound on (S)' : 'Sound off (S)';
    byId('sound').classList.toggle('is-on', settings.sound);
    volume.value = String(Math.round(settings.volume * 100));
    volume.setAttribute('aria-valuetext', `${volume.value} percent`);
    volume.tabIndex = settings.sound ? 0 : -1;
    paintRange(volume);
  };
  // Paused: the picture and the sound both rest, for a phone call or a moment of quiet.
  let paused = false;
  const btnPause = byId<HTMLButtonElement>('btn-pause');
  const renderPause = () => {
    btnPause.innerHTML = paused ? icons.play : icons.pause;
    btnPause.setAttribute('aria-label', paused ? 'Play' : 'Pause');
    if (fine) btnPause.title = paused ? 'Play (P)' : 'Pause (P)';
  };
  const setPaused = (on: boolean) => {
    if (on === paused) return;
    paused = on;
    renderPause();
    if (on) stage.pause();
    else stage.resume();
    audio.setEnabled(!on && settings.sound, on ? 0.5 : 1.2); // the saved preference stays
    if (on) wakeLock.release();
    else {
      audio.unlock();
      void wakeLock.acquire();
    }
    announce(on ? 'Paused' : 'Playing');
  };
  const renderFullscreen = () => {
    const full = isFullscreen();
    btnFull.innerHTML = full ? icons.exitFullscreen : icons.enterFullscreen;
    btnFull.setAttribute('aria-label', full ? 'Exit full screen' : 'Full screen');
    if (fine) btnFull.title = full ? 'Exit full screen (F)' : 'Full screen (F)';
  };
  // Installed to the home screen: already edge to edge, nothing to toggle.
  if (runningAsApp() && !fullscreenSupported()) btnFull.hidden = true;

  const announce = (msg: string) => {
    status.textContent = '';
    window.setTimeout(() => (status.textContent = msg), 50);
  };

  const toastEl = byId('toast');
  let toastTimer = 0;
  const toast = (msg: string, ms = 6000) => {
    window.clearTimeout(toastTimer);
    // The live region stays rendered (only its visibility changes), so screen readers
    // reliably announce the new text.
    toastEl.textContent = msg;
    toastEl.classList.add('is-shown');
    toastTimer = window.setTimeout(hushToast, ms);
  };
  const hushToast = () => {
    window.clearTimeout(toastTimer);
    toastEl.classList.remove('is-shown');
  };

  // ---- weather ------------------------------------------------------------------------
  const weatherEl = byId('weather');
  const weatherTemp = weatherEl.querySelector<HTMLElement>('.weather__temp')!;
  const weatherCond = weatherEl.querySelector<HTMLElement>('.weather__cond')!;
  let lastReading: Reading | null = null;
  const renderWeather = (r: Reading | null = lastReading) => {
    lastReading = r;
    const show = !!r && settings.weather;
    weatherEl.hidden = !show;
    app.dataset.showWeather = String(show);
    followOutside();
    if (!r || !show) return;
    const unit = settings.tempUnit === 'auto' ? defaultUnit() : settings.tempUnit;
    const { label } = describe(r.code);
    const temp = formatTemp(r.temp, unit);
    weatherTemp.textContent = temp;
    weatherCond.textContent = label;
    weatherCond.hidden = !settings.weatherCondition || !label;
  };

  /** Settings › Weather, with the city search focused: the way forward without location. */
  const openWeatherSetup = () => {
    sheet.open();
    settingsView.open('weather');
    window.setTimeout(
      () => byId('settings').querySelector<HTMLInputElement>('input[type="search"]')?.focus(),
      350,
    );
  };

  // The one-time question. It never interrupts: after a while it is ready, and it comes along the
  // next time someone reaches for the controls. However it ends, Settings has the rest.
  const ask = byId('ask');
  let askTimer = 0;
  let askReady = false;
  const askWanted = () => settings.weather && !settings.weatherAsked && !weather.place;
  const closeAsk = () => {
    window.clearTimeout(askTimer);
    ask.classList.remove('is-shown');
    askTimer = window.setTimeout(() => (ask.hidden = true), 600);
  };
  const maybeAskWeather = () => {
    window.clearTimeout(askTimer);
    askTimer = window.setTimeout(() => (askReady = true), ASK_WEATHER_AFTER_MS);
  };
  const askWeather = () => {
    // Not over a panel, not in the dark, not without the network it needs.
    if (!askReady || !askWanted() || anyPanelOpen() || asleep || !navigator.onLine) return;
    askReady = false;
    update({ weatherAsked: true });
    ask.hidden = false;
    requestAnimationFrame(() => ask.classList.add('is-shown'));
    announce('Show the weather where you are? The question is on the screen.');
    const expire = () => {
      if (ask.contains(document.activeElement)) askTimer = window.setTimeout(expire, 15_000);
      else closeAsk();
    };
    window.clearTimeout(askTimer);
    askTimer = window.setTimeout(expire, ASK_WEATHER_FOR_MS);
  };
  byId('ask-yes').addEventListener('click', async () => {
    closeAsk();
    if (!(await weather.useMyLocation())) {
      toast('Location isn’t available, so choose a city instead.');
      openWeatherSetup();
    }
    settingsView.update(settings);
  });
  byId('ask-city').addEventListener('click', () => {
    closeAsk();
    openWeatherSetup();
  });
  byId('ask-no').addEventListener('click', () => {
    closeAsk();
    update({ weather: false });
  });
  ask.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape') return;
    e.stopPropagation();
    closeAsk();
  });

  // The bar grows with the scene's name, the volume and the timer. Where it would reach the text
  // in the corner, the text moves up above it, and stays there whether the bar is showing or not.
  const bar = byId('bar');
  const clockEl = app.querySelector<HTMLElement>('.clock')!;
  const wide = window.matchMedia('(min-aspect-ratio: 5/4)');
  const clearBar = () => {
    const corner = wide.matches && settings.clockPosition === 'bottom-left';
    // offset*: where the text belongs, without the slow drift that spares the screen.
    const right = clockEl.offsetLeft + clockEl.offsetWidth;
    const meets = corner && right + 24 > bar.getBoundingClientRect().left;
    app.toggleAttribute('data-bar-meets', meets);
  };
  const sizes = new ResizeObserver(clearBar);
  for (const el of [app, bar, clockEl]) sizes.observe(el);

  // ---- scene title card -----------------------------------------------------------------
  const titleEl = byId('scene-title');
  let titleTimer = 0;
  /** The name takes the clock's place for a moment, then the clock comes back. */
  const showTitle = (s: Scene, line = s.tagline) => {
    titleEl.querySelector('.scene-title__name')!.textContent = s.name;
    titleEl.querySelector('.scene-title__sub')!.textContent = line;
    window.clearTimeout(titleTimer);
    titleEl.hidden = false;
    app.dataset.titling = '';
    titleTimer = window.setTimeout(() => {
      titleEl.classList.add('is-shown');
      titleTimer = window.setTimeout(() => {
        titleEl.classList.remove('is-shown');
        delete app.dataset.titling;
        titleTimer = window.setTimeout(() => (titleEl.hidden = true), 1300);
      }, 3300);
    }, 700); // once the edge of the opening arch has passed
  };

  // ---- "Outside now": the scene follows the real sky -------------------------------------
  let followedAt = 0;
  const outsideBox = byId<HTMLInputElement>('outside');
  const renderOutside = () => {
    outsideBox.checked = settings.follow;
    const r = weather.reading;
    const label = r ? describe(r.code).label : '';
    const city = weather.place?.name?.split(',')[0];
    const line = !settings.follow
      ? 'Let your own sky choose'
      : label
        ? `${label}${city ? ` in ${city}` : ' where you are'}`
        : weather.place
          ? 'Following the hour'
          : 'Following the hour. Choose a city for the weather too';
    byId('outside-sub').textContent = line;
    settingsView.setOutsideLine(line);
  };
  /** Moves to the scene that matches the sky. `now` skips the wait and the slow fade. */
  async function followOutside(now = false): Promise<void> {
    renderOutside();
    if (!settings.follow || asleep || !app.classList.contains('is-ready')) return;
    if (!now && Date.now() - followedAt < FOLLOW_EVERY_MS) return;
    const match = outside();
    const next = scenes.find((s) => s.id === match.scene);
    if (!next || next.id === scene.id) return;
    // Never wander into a place that can't play without the network.
    if (!navigator.onLine && !(await Stage.isCached(next))) return;
    if (!settings.follow || asleep) return; // changed while we were looking
    followedAt = Date.now();
    setScene(next, { why: match.why, followed: true, ...(now ? {} : { fadeMs: FOLLOW_FADE_MS }) });
  }
  /** The picker steps aside so the place it found can be seen, and only then is it named. */
  const revealOutside = () =>
    window.setTimeout(() => {
      if (!trayPanel.isOpen || !settings.follow) return;
      trayPanel.close();
      showTitle(scene, outside().why);
    }, 900);
  async function setFollow(on: boolean): Promise<void> {
    followedAt = Date.now(); // so the update itself doesn't start the slow, unprompted fade
    update({ follow: on, ...(on ? { weatherAsked: true } : {}) });
    if (!on) return;
    closeAsk();
    void followOutside(true);
    if (weather.place) return void revealOutside();
    const found = await weather.useMyLocation();
    settingsView.update(settings);
    // The browser's question can stay open for a while; only carry on if this is still wanted.
    if (!settings.follow) return;
    if (found) return void revealOutside();
    // The switch did its job: it follows the light of the hour. The rest is an offer, not a form.
    toast('Following the hour. To follow the weather too, choose a city in Settings.');
    void revealOutside();
  }
  outsideBox.addEventListener('change', () => void setFollow(outsideBox.checked));

  // ---- sleep timer (this session only) ---------------------------------------------------
  let asleep = false;
  let lightsOut = 0;
  /** The key or tap that wakes the room does nothing else. */
  let wokeAt = -1;
  let wakingTap = false;
  const burnTo = (left: number | null) => {
    burn = burnAt(left ?? Infinity);
    app.classList.toggle('is-burning', burn.dim > 0);
    app.style.setProperty('--burn', (burn.dim / LAST_DIM).toFixed(3));
    app.style.setProperty('--dim', String(effectiveDim()));
    audio.setDuck(burn.sound, left === null ? 1 : 30);
  };
  const renderSleep = () => {
    btnSleep.hidden = !sleep.armed;
    if (!sleep.armed) return;
    const min = sleep.minutesLeft;
    btnSleep.replaceChildren(
      h('span', { class: 'flame', html: markFlame, style: `--left:${sleep.share.toFixed(3)}` }),
      h('span', {}, String(min), h('span', { class: 'btn__unit' }, ' min')),
    );
    btnSleep.setAttribute('aria-label', `Sleep timer: ${min} minutes left`);
    if (fine) btnSleep.title = `Fades out in ${min} min`;
  };
  const sleep = new SleepTimer(
    (left) => {
      burnTo(left);
      renderSleep();
    },
    () => {
      asleep = true;
      paused = false; // waking up means playing
      renderPause();
      app.dataset.asleep = '';
      audio.setEnabled(false, 30); // the saved sound preference stays as it is
      wakeLock.release(); // the device may now sleep on its normal timeout
      lightsOut = window.setTimeout(() => {
        stage.pause();
        closeArch();
      }, LIGHTS_OUT_MS);
      renderSleep();
      renderBlend();
    },
  );
  const wakeUp = (e?: Event) => {
    if (e?.type === 'pointerdown') wakingTap = asleep;
    if (!asleep) return;
    if (e?.type === 'keydown') e.preventDefault(); // no button press either
    asleep = false;
    wokeAt = e?.timeStamp ?? -1;
    window.clearTimeout(lightsOut);
    delete app.dataset.asleep;
    burnTo(null);
    lightRoom();
    if ('closed' in app.dataset) openArch();
    stage.resume();
    audio.setEnabled(settings.sound, 2);
    if (settings.sound) audio.unlock();
    void wakeLock.acquire();
    void followOutside();
  };
  const setSleep = (minutes: number) => {
    sleep.set(minutes);
    renderBlend();
    announce(minutes ? `Sleep timer: ${minutes} minutes` : 'Sleep timer off');
  };
  window.addEventListener('pointerdown', wakeUp, { capture: true });
  window.addEventListener('keydown', wakeUp, { capture: true });
  window.addEventListener(
    'click',
    (e) => {
      if (!wakingTap || e.detail === 0) return;
      wakingTap = false;
      e.preventDefault();
      e.stopImmediatePropagation();
    },
    { capture: true },
  );

  // ---- panels ------------------------------------------------------------------------
  const settingsView = new SettingsView(byId('settings'), {
    onShowText: () => toggleText(),
    nightFloor,
    scenes,
    wakeLockSupported: wakeLock.supported,
    finePointer: fine,
    weather: {
      place: () => weather.place,
      useMyLocation: () => weather.useMyLocation(),
      setPlace: (p) => weather.setPlace(p),
      forget: () => weather.forgetPlace(),
    },
    onChange: (patch) => update(patch),
    onFollow: (on) => void setFollow(on),
    onClose: () => sheet.close(),
    onPreview: (on) => {
      if (on) app.dataset.previewing = '';
      else delete app.dataset.previewing;
    },
  });
  const blendBar = new BlendBar(byId('blend'), {
    scenes,
    onChange: (patch) => {
      if (patch.blend && !settings.sound) setSound(true); // asking for a sound is asking for sound
      update(patch);
    },
    onSleep: (m) => setSleep(m),
  });
  const renderBlend = () => blendBar.update(settings, scene.id, sleep.minutes);
  const tray = new SceneTray(byId('tray-list'), scenes, fine, (s, card, byPointer) => {
    setScene(s, { from: card.getBoundingClientRect() });
    // After a click, focus is dropped: on the button it would hold the controls on screen.
    trayPanel.close(!byPointer);
    if (byPointer) (document.activeElement as HTMLElement | null)?.blur();
  });
  const markAway = async () => {
    const away = new Set<string>();
    if (!navigator.onLine) {
      for (const s of scenes) if (!(await Stage.isCached(s))) away.add(s.id);
    }
    tray.setAway(away);
  };
  const trayPanel = new Panel(byId('tray'), btnScenes, (open) => {
    app.classList.toggle('tray-open', open);
    if (open) {
      hushToast(); // a passing hint never lies across the panel it talks about
      sheet.close(false);
      renderOutside();
      void markAway();
      byId('tray-list').querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
    }
  });
  let resetTimer = 0;
  const sheet = new Panel(byId('settings'), btnSettings, (open) => {
    window.clearTimeout(resetTimer);
    app.classList.toggle('sheet-open', open);
    if (open) {
      hushToast();
      trayPanel.close(false);
    } else resetTimer = window.setTimeout(() => settingsView.reset(), 400);
    if (!open) delete app.dataset.previewing;
  });
  dragToClose(
    byId('settings'),
    () => !fine,
    () => sheet.close(),
  );
  const anyPanelOpen = () => trayPanel.isOpen || sheet.isOpen;
  let tabbing = false;
  window.addEventListener('keydown', (e) => e.key === 'Tab' && (tabbing = true), true);
  window.addEventListener('pointerdown', () => (tabbing = false), true);
  const idle = new IdleHider(
    app,
    CONTROLS_IDLE_MS,
    // :hover sticks after a tap on touch screens, so it only holds the controls on laptops.
    () =>
      settings.keepControls ||
      paused || // a still picture without the button that moves it would look broken
      anyPanelOpen() ||
      // Moving through the controls by keyboard holds them. Esc alone does not: it hands focus back
      // to a button that was opened with the mouse, and the bar would never leave.
      (tabbing && !!byId('controls').querySelector(':focus-visible')) ||
      (fine && app.querySelector('.bar')!.matches(':hover')),
    () => {
      if (fine || !started || settings.swipeHinted) return;
      update({ swipeHinted: true });
      toast('Swipe for another place.', 4200);
    },
    () => askWeather(),
  );

  // ---- state changes ---------------------------------------------------------------------
  let pictureOnlyHinted = false;
  function update(patch: Partial<Settings>): void {
    const prevQuality = quality();
    settings = { ...settings, ...patch };
    persist();
    applyLook();
    if ('clockPosition' in patch) clearBar();
    if ('hour12' in patch || 'seconds' in patch || 'date' in patch) clock.setOptions(settings);
    if ('quality' in patch && quality() !== prevQuality) stage.show(scene, quality());
    if ('still' in patch) stage.setStill(settings.still);
    if ('blend' in patch || 'blendLevel' in patch) {
      applyBlend();
      renderBlend();
    }
    if ('blend' in patch || 'follow' in patch) syncAddress();
    if ('nightDim' in patch) followDay(false);
    if ('tempUnit' in patch || 'weatherCondition' in patch) renderWeather();
    if ('weather' in patch || 'follow' in patch) {
      if (settings.weather || settings.follow) weather.start();
      else weather.stop();
      renderWeather();
    }
    // Turned on with nowhere to show the weather for: go straight to choosing a place.
    if (patch.weather && !weather.place && sheet.isOpen) settingsView.open('weather');
    if (!settings.showClock && !settings.date && !settings.weather && !pictureOnlyHinted) {
      pictureOnlyHinted = true;
      toast(
        fine
          ? 'Picture only. Press H to bring the text back.'
          : 'Picture only. Press and hold the picture to bring the text back.',
        4200,
      );
    }
    settingsView.update(settings);
  }

  function setScene(next: Scene, change: Change = {}): void {
    // Choosing a place by hand is an answer: stop following the sky.
    if (!change.followed && settings.follow) update({ follow: false });
    if (!change.followed) setPaused(false);
    if (next.id === scene.id) {
      stage.retry(); // asked for again after it failed to load
      return;
    }
    scene = next;
    settings = { ...settings, scene: next.id };
    persist();
    applyScene();
    stage.show(next, quality(), {
      fadeMs: change.fadeMs,
      from: change.fadeMs || prefersReducedMotion() ? undefined : (change.from ?? centreArch()),
    });
    audio.setScene(next, change.fadeMs ? change.fadeMs / 1000 : 2);
    applyBlend();
    syncAddress();
    settingsView.update(settings);
    tray.setActive(next.id);
    renderBlend();
    // Behind the open picker nobody would see it: revealOutside() names the place instead.
    if (!(change.followed && trayPanel.isOpen)) showTitle(next, change.why);
    announce(change.why ? `${next.name}. ${change.why}` : next.name);
  }
  /** The next or previous scene (swipes and arrow keys). */
  const step = (by: 1 | -1) => {
    const i = scenes.findIndex((s) => s.id === scene.id);
    setScene(scenes[(i + by + scenes.length) % scenes.length]!);
  };

  function setSound(on: boolean): void {
    settings = { ...settings, sound: on };
    persist();
    renderSound();
    if (on) setPaused(false);
    audio.setEnabled(on, on ? 2 : 0.6);
    if (on) audio.unlock(); // this click is a gesture: create/resume the AudioContext
    announce(on ? 'Sound on' : 'Sound off');
  }

  // "H": hide all text, and bring back exactly what was showing before.
  let beforeHide: Pick<Settings, 'showClock' | 'date' | 'weather'> | null = null;
  function toggleText(): void {
    const anyShown = settings.showClock || settings.date || settings.weather;
    if (anyShown) {
      if (!ask.hidden) closeAsk();
      beforeHide = {
        showClock: settings.showClock,
        date: settings.date,
        weather: settings.weather,
      };
      pictureOnlyHinted = true;
      update({ showClock: false, date: false, weather: false });
    } else {
      update(beforeHide ?? { showClock: true, date: true, weather: true });
    }
  }

  async function toggleFullscreen(): Promise<void> {
    if (isFullscreen()) {
      await exitFullscreen();
      return;
    }
    if (!fullscreenSupported()) {
      toast(
        isAppleMobile()
          ? 'For full screen, tap Share, then “Add to Home Screen”, and open Hearth from there.'
          : 'This browser doesn’t allow full screen for web pages. Installing Hearth as an app gives you full screen.',
        8000,
      );
      return;
    }
    if (!(await enterFullscreen()))
      toast('The browser blocked full screen. Tap the button once more.');
  }

  // ---- first run ---------------------------------------------------------------------------
  const welcome = byId('welcome');
  const showWelcome = !settings.visited;
  if (showWelcome) {
    welcome.hidden = false;
    app.dataset.welcome = '';
  }
  // "Begin with sound" is a gesture, so it can start the audio at once.
  byId('begin').addEventListener('click', () => {
    if (!settings.sound) setSound(true);
  });
  /** The room lights up: the picture rises from near-black, the text arrives last. */
  let litTimer = 0;
  const lightRoom = () => {
    app.dataset.lighting = '';
    app.classList.add('is-lit');
    requestAnimationFrame(() => requestAnimationFrame(() => delete app.dataset.lighting));
    window.clearTimeout(litTimer);
    litTimer = window.setTimeout(() => app.classList.remove('is-lit'), 3200);
  };
  /** The arch opens until the place is all around you; the clock and the controls arrive last. */
  const openArch = () => {
    app.classList.add('is-opening');
    app.classList.remove('is-closing');
    delete app.dataset.closed;
    window.setTimeout(() => {
      app.classList.remove('is-opening', 'is-lit');
      idle.poke(FIRST_IDLE_MS);
    }, 1950);
  };
  /** And at the end of the night it closes again, unseen, around an all but dark picture. */
  const closeArch = () => {
    if (prefersReducedMotion()) return;
    app.classList.add('is-closing');
    void app.offsetWidth; // start from the open arch
    app.dataset.closed = '';
  };
  const leaveWelcome = () => {
    if (welcome.hidden) return;
    welcome.classList.add('is-leaving');
    window.setTimeout(() => (welcome.hidden = true), 1000);
    if (prefersReducedMotion()) lightRoom();
    else openArch();
    delete app.dataset.welcome;
  };

  const hideHint = () => {
    hint.classList.remove('is-shown');
    window.setTimeout(() => (hint.hidden = true), 600);
  };

  /** The first tap: keep the screen awake, and start sound if it's enabled. */
  function begin(e: Event): void {
    if (started) return;
    started = true;
    beganAt = e.timeStamp;
    // Enter on the welcome screen means its main button, wherever the focus is.
    const enter = e instanceof KeyboardEvent && e.key === 'Enter';
    if (enter && !settings.visited && !(e.target as Element).closest('button')) setSound(true);
    startedSound = waitingForSound || (settings.sound && !audio.running);
    waitingForSound = false;
    renderSound();
    hideHint();
    leaveWelcome();
    if (!settings.visited) {
      settings = { ...settings, visited: true };
      persist();
    }
    if (!paused) stage.resume(); // a phone saving power only plays video once it is touched
    void wakeLock.acquire();
    audio.unlock(); // fades sound in over 2 s when enabled
    maybeAskWeather();
    if (firstLook) {
      window.setTimeout(() => {
        firstLook = false;
        if (nightFloor() !== null) dimSlowly();
        applyLook();
        settingsView.update(settings);
      }, FIRST_NIGHT_MS);
    }
  }

  // ---- wiring ------------------------------------------------------------------------------
  btnScenes.addEventListener('click', () => trayPanel.toggle());
  btnSleep.addEventListener('click', () => trayPanel.toggle());
  btnSettings.addEventListener('click', () => sheet.toggle());
  btnSound.addEventListener('click', (e) => {
    // When this click is what started the sound, it must not also turn it off.
    if (!(e.timeStamp === beganAt && startedSound)) setSound(!settings.sound);
  });
  btnPause.addEventListener('click', () => setPaused(!paused));
  btnFull.addEventListener('click', () => void toggleFullscreen());
  volume.addEventListener('input', () => {
    settings = { ...settings, volume: Number(volume.value) / 100 };
    volume.setAttribute('aria-valuetext', `${volume.value} percent`);
    audio.setVolume(settings.volume);
    persist();
  });

  document.addEventListener('input', (e) => {
    const t = e.target as HTMLInputElement;
    if (t.classList?.contains('range')) paintRange(t);
  });

  // Gestures that may start media/full screen. Capture phase so it runs before buttons.
  window.addEventListener('click', begin, { capture: true });
  // Safari on iPhone sends no click for a tap on the picture, only for controls (whose click does
  // the job above). There, the finger lifting is the gesture.
  window.addEventListener(
    'touchend',
    (e) => {
      const t = e.target as Element;
      if (!e.touches.length && !t.closest('button, a, input, label, .panel, .welcome')) begin(e);
    },
    { capture: true, passive: true },
  );
  window.addEventListener(
    'keydown',
    (e) => {
      if (!['Tab', 'Shift', 'Alt', 'Control', 'Meta', 'Escape'].includes(e.key)) begin(e);
    },
    { capture: true },
  );

  // Touch on the picture: swipe left/right for the next/previous scene; press and hold to
  // hide or bring back the text (the touch version of H).
  let swipe: { x: number; y: number; t: number; id: number } | null = null;
  let holdTimer = 0;
  const cancelHold = () => window.clearTimeout(holdTimer);
  document.addEventListener('pointerdown', (e) => {
    const t = e.target as Element;
    cancelHold();
    if (
      e.pointerType !== 'touch' ||
      wakingTap ||
      anyPanelOpen() ||
      t.closest('.bar, .panel, .welcome, .ask')
    ) {
      swipe = null;
      return;
    }
    swipe = { x: e.clientX, y: e.clientY, t: e.timeStamp, id: e.pointerId };
    holdTimer = window.setTimeout(() => {
      swipe = null;
      navigator.vibrate?.(12);
      toggleText();
    }, HOLD_MS);
  });
  document.addEventListener('pointermove', (e) => {
    if (swipe && Math.hypot(e.clientX - swipe.x, e.clientY - swipe.y) > 12) cancelHold();
  });
  document.addEventListener('pointerup', (e) => {
    cancelHold();
    if (!swipe || e.pointerId !== swipe.id) return;
    const dx = e.clientX - swipe.x;
    const dy = e.clientY - swipe.y;
    const fast = e.timeStamp - swipe.t < 700;
    swipe = null;
    if (Math.hypot(dx, dy) < 12) {
      // A tap with the controls already showing puts them away.
      if (started && !idle.woke) idle.dismiss();
      return;
    }
    if (!fast || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    step(dx < 0 ? 1 : -1);
  });
  document.addEventListener('pointercancel', () => {
    swipe = null;
    cancelHold();
  });
  // A long press on Android otherwise opens the "save video" menu.
  document.addEventListener('contextmenu', (e) => {
    if (!(e.target as Element).closest('input, textarea, a')) e.preventDefault();
  });

  // Close panels when tapping outside them.
  document.addEventListener('pointerdown', (e) => {
    if (!anyPanelOpen()) return;
    const t = e.target as Node;
    const inside = [byId('tray'), byId('settings'), byId('bar')].some((el) => el.contains(t));
    if (!inside) {
      trayPanel.close(false);
      sheet.close(false);
    }
  });

  /** Esc goes back one level in Settings, then closes whatever is open. */
  const escape = () => {
    if (sheet.isOpen && settingsView.back()) return;
    if (!ask.hidden) closeAsk();
    trayPanel.close();
    sheet.close();
  };
  if (fine) {
    window.addEventListener('keydown', (e) => {
      if (e.timeStamp === wokeAt) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement;
      if (e.key === 'Escape') {
        if (anyPanelOpen() || !ask.hidden) {
          escape();
          idle.poke();
        }
        return;
      }
      if (!settings.shortcuts || target.closest('#settings')) return;
      if (target.matches('input[type="range"]') && e.key.startsWith('Arrow')) return;
      if (target.matches('input[type="search"], input[type="text"]')) return;
      if (target.matches('input[type="radio"]') && e.key.startsWith('Arrow')) return;
      if (/^[1-9]$/.test(e.key)) {
        const s = scenes[Number(e.key) - 1];
        if (s) setScene(s);
      } else if ((e.key === 'ArrowRight' || e.key === 'ArrowLeft') && !anyPanelOpen()) {
        step(e.key === 'ArrowRight' ? 1 : -1);
      } else if (e.key === 's' || e.key === 'S') {
        // As the first gesture with sound saved on, S means "start the sound" (begin() did that).
        if (!(e.timeStamp === beganAt && startedSound)) setSound(!settings.sound);
      } else if (e.key === 'p' || e.key === 'P' || (e.key === ' ' && !target.closest(CONTROLS))) {
        if (e.timeStamp !== beganAt) setPaused(!paused); // the first key starts Hearth
      } else if (e.key === 'f' || e.key === 'F') {
        void toggleFullscreen();
      } else if (e.key === 'h' || e.key === 'H') {
        toggleText();
      } else return;
      idle.poke();
    });
  } else {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && (anyPanelOpen() || !ask.hidden)) escape();
    });
  }

  let leftFullscreenAt = -1e9;
  onFullscreenChange(() => {
    if (!isFullscreen()) {
      leftFullscreenAt = performance.now();
    }
    renderFullscreen();
    wakeLock.refresh();
  });

  // Android leaves full screen when the screen turns off; the next tap restores it.
  let wasFullscreen = false;
  const restoreFullscreen = (e: Event) => {
    const onButton = e.target instanceof Node && btnFull.contains(e.target);
    if (wasFullscreen && !isFullscreen() && !onButton) void enterFullscreen();
    wasFullscreen = false;
  };
  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      // The browser may drop full screen just before the page is hidden.
      wasFullscreen = isFullscreen() || performance.now() - leftFullscreenAt < 1500;
      stage.pause();
      // On a laptop, sound carries on behind another tab or window: rain while you work. The
      // browser's own speaker icon on the tab stops it. A tablet has no such thing, so it rests.
      if (!fine) audio.suspend();
    } else {
      if (wasFullscreen && !isFullscreen()) {
        window.addEventListener('click', restoreFullscreen, { capture: true, once: true });
      } else wasFullscreen = false;
      clock.resync();
      followDay();
      weather.wake();
      sleep.tick();
      if (!asleep && !paused) stage.resume();
      audio.resume();
      wakeLock.refresh();
    }
  };
  document.addEventListener('visibilitychange', onVisibility);
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) onVisibility();
  });
  // Laptops can sleep and wake without a visibility change; re-sync the clock on focus.
  window.addEventListener('focus', () => {
    clock.resync();
    followDay();
  });

  window.addEventListener('online', () => {
    stage.retry();
    audio.retry();
    weather.wake();
    void markAway();
  });
  window.addEventListener('offline', () => void markAway());
  // Someone pasted or edited a moment in the address bar while Hearth was open.
  window.addEventListener('hashchange', () => {
    const m = parseMoment(location.hash, ids);
    const next = m && scenes.find((s) => s.id === m.scene);
    if (!m || !next) return syncAddress();
    update({ blend: m.blend });
    setScene(next);
  });

  // ---- first paint ------------------------------------------------------------------------
  applyLook();
  applyScene();
  renderSound();
  renderPause();
  renderFullscreen();
  settingsView.update(settings);
  tray.setActive(scene.id);
  stage.setStill(settings.still);
  stage.show(scene, quality(), { instant: true });
  // Following the time of day: a minute's resolution is plenty (and costs nothing). The text
  // warms or cools with the hour, and the picture dims at night, over the same slow 90 s.
  let lastHour = '';
  let fadeTimer = 0;
  const dimSlowly = () => {
    app.classList.add('night-fade');
    window.clearTimeout(fadeTimer);
    fadeTimer = window.setTimeout(() => app.classList.remove('night-fade'), 92_000);
  };
  const followDay = (slow = true) => {
    void followOutside();
    const now = new Date();
    const band = lightBand(now);
    const night = isNight(now);
    const key = `${settings.nightDim}|${band}|${night}`;
    if (key === lastHour) return;
    const first = lastHour === '';
    lastHour = key;
    nightNow = night;
    // The 90 s fade belongs only to the hour turning, never to a slider or a first paint.
    if (slow && !first) dimSlowly();
    if (settings.nightDim) app.dataset.light = band;
    else delete app.dataset.light;
    applyLook();
    settingsView.update(settings);
  };
  window.setInterval(() => followDay(), 60_000);
  followDay();
  // Keep the screen awake from the start; browsers that insist on a gesture get it on the
  // first tap (begin) instead.
  void wakeLock.acquire();
  audio.setScene(scene, 0);
  applyBlend();
  audio.setVolume(settings.volume);
  audio.setEnabled(settings.sound, 0);
  clock.start();
  renderBlend();
  syncAddress();
  // A known place shows at once; this never prompts.
  if (settings.weather || settings.follow) weather.start();
  if (!showWelcome) maybeAskWeather();

  // Reveal the text once its typeface is ready, so it never visibly swaps fonts.
  const reveal = () => {
    app.classList.add('is-ready');
    void followOutside(); // the weather may have arrived first
  };
  Promise.race([
    document.fonts?.load(`300 96px ${getComputedStyle(app).getPropertyValue('--face')}`) ??
      Promise.resolve(),
    new Promise((r) => window.setTimeout(r, 1500)),
  ]).then(reveal, reveal);

  // Sound was on last time. Some browsers let a familiar site play at once; the rest want a
  // click first, so say exactly that instead of showing a speaker that isn't playing.
  if (!showWelcome && settings.sound) {
    const invite = () => {
      if (started) return;
      waitingForSound = true;
      renderSound();
      hint.textContent = fine ? 'Click for sound' : 'Tap for sound';
      hint.hidden = false;
      requestAnimationFrame(() => hint.classList.add('is-shown'));
    };
    // A page opened in a background tab may be allowed to play only once it is looked at.
    audio.onRunning = () => {
      if (started || !waitingForSound) return;
      waitingForSound = false;
      renderSound();
      hideHint();
    };
    if (fine) void audio.tryAutostart().then((ok) => ok || invite());
    else invite();
  }

  return { busy: () => sleep.armed || paused || (fine && audio.running) };
}

/** Where a scene opens from when no card was tapped: a tall arch in the middle of the screen. */
function centreArch(): Box {
  const width = Math.min(window.innerWidth * 0.34, window.innerHeight * 0.36);
  const height = width * 1.25;
  return {
    width,
    height,
    left: (window.innerWidth - width) / 2,
    top: (window.innerHeight - height) / 2,
  };
}

/** Mixes two #rrggbb colours (t = share of a). */
function mixHex(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  const out = [1, 3, 5].map((i) => Math.round(p(a, i) * t + p(b, i) * (1 - t)));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
