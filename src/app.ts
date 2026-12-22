import { AudioEngine } from './audio/engine';
import { Clock } from './clock/clock';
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
import { loadSettings, saveSettings } from './store';
import type { Scene, Settings } from './types';
import { byId, paintRange } from './ui/dom';
import { icons } from './ui/icons';
import { IdleHider } from './ui/idle';
import { Panel } from './ui/panel';
import { SettingsView } from './ui/settings';
import { SceneTray } from './ui/tray';
import { currentScreen, pickQuality } from './video/quality';
import { Stage } from './video/stage';
import { defaultUnit, describe, formatTemp, type Reading, WeatherService } from './weather/weather';

const CONTROLS_IDLE_MS = 4000;
const ASK_WEATHER_AFTER_MS = 8000;
const HOLD_MS = 600;
const NIGHT_DIM = 0.5;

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

export function startApp(): void {
  const scenes = loadScenes();
  let settings: Settings = loadSettings();
  let scene: Scene = scenes.find((s) => s.id === settings.scene) ?? scenes[0]!;
  let started = false;
  let beganAt = -1;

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
  const effectiveDim = () =>
    settings.nightDim && nightNow ? Math.max(settings.dim, NIGHT_DIM) : settings.dim;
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
  };

  // ---- controls --------------------------------------------------------------------
  const btnScenes = byId<HTMLButtonElement>('btn-scenes');
  const btnSound = byId<HTMLButtonElement>('btn-sound');
  const btnFull = byId<HTMLButtonElement>('btn-fullscreen');
  const btnSettings = byId<HTMLButtonElement>('btn-settings');
  const volume = byId<HTMLInputElement>('volume');
  btnScenes.innerHTML = icons.scenes;
  btnSettings.innerHTML = icons.settings;
  if (fine) {
    btnScenes.title = `Scenes (1–${Math.min(9, scenes.length)})`;
    btnSettings.title = 'Settings';
  }

  const renderSound = () => {
    btnSound.innerHTML = settings.sound ? icons.soundOn : icons.soundOff;
    btnSound.setAttribute('aria-pressed', String(settings.sound));
    btnSound.setAttribute('aria-label', settings.sound ? 'Sound on' : 'Sound off');
    if (fine) btnSound.title = settings.sound ? 'Sound on (S)' : 'Sound off (S)';
    byId('sound').classList.toggle('is-on', settings.sound);
    volume.value = String(Math.round(settings.volume * 100));
    volume.setAttribute('aria-valuetext', `${volume.value} percent`);
    volume.tabIndex = settings.sound ? 0 : -1;
    paintRange(volume);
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
    toastTimer = window.setTimeout(() => toastEl.classList.remove('is-shown'), ms);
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
    if (!r || !show) return;
    const unit = settings.tempUnit === 'auto' ? defaultUnit() : settings.tempUnit;
    const { label } = describe(r.code);
    const temp = formatTemp(r.temp, unit);
    weatherTemp.textContent = temp;
    weatherCond.textContent = label;
    weatherCond.hidden = !settings.weatherCondition || !label;
    weatherEl.setAttribute('aria-label', label ? `${temp}, ${label}` : temp);
  };
  const weather = new WeatherService((r) => renderWeather(r));

  // The one-time question, asked in place a while after the first tap, never on load.
  const ask = byId('ask');
  let askTimer = 0;
  const closeAsk = () => {
    ask.classList.remove('is-shown');
    window.setTimeout(() => (ask.hidden = true), 500);
  };
  const maybeAskWeather = () => {
    if (!settings.weather || settings.weatherAsked || weather.place) return;
    window.clearTimeout(askTimer);
    askTimer = window.setTimeout(() => {
      if (!settings.weather || settings.weatherAsked || weather.place) return;
      ask.hidden = false;
      requestAnimationFrame(() => ask.classList.add('is-shown'));
      announce('Hearth can show the local weather. The question is in the corner of the screen.');
      // Not answered within a minute: leave it for next time (unless someone is on it).
      const expire = () => {
        if (ask.contains(document.activeElement)) askTimer = window.setTimeout(expire, 15_000);
        else closeAsk();
      };
      askTimer = window.setTimeout(expire, 60_000);
    }, ASK_WEATHER_AFTER_MS);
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
  const answerAsk = () => {
    window.clearTimeout(askTimer);
    closeAsk();
  };
  byId('ask-yes').addEventListener('click', async () => {
    answerAsk();
    update({ weatherAsked: true });
    if (!(await weather.useMyLocation())) {
      toast('Location isn’t available, so choose a city instead.');
      openWeatherSetup();
    }
    settingsView.update(settings);
  });
  byId('ask-city').addEventListener('click', () => {
    answerAsk();
    update({ weatherAsked: true });
    openWeatherSetup();
  });
  byId('ask-no').addEventListener('click', () => {
    answerAsk();
    update({ weatherAsked: true, weather: false });
  });
  ask.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      e.stopPropagation();
      byId('ask-no').click();
    }
  });

  // ---- scene title card -----------------------------------------------------------------
  const titleEl = byId('scene-title');
  let titleTimer = 0;
  const showTitle = (s: Scene) => {
    titleEl.querySelector('.scene-title__name')!.textContent = s.name;
    titleEl.querySelector('.scene-title__sub')!.textContent = s.tagline;
    window.clearTimeout(titleTimer);
    titleEl.hidden = false;
    titleEl.classList.remove('is-shown');
    titleTimer = window.setTimeout(() => {
      titleEl.classList.add('is-shown');
      titleTimer = window.setTimeout(() => {
        titleEl.classList.remove('is-shown');
        titleTimer = window.setTimeout(() => (titleEl.hidden = true), 1300);
      }, 2400 + 1200);
    }, 400);
  };

  // ---- sleep timer (this session only) ---------------------------------------------------
  let sleepEnd: number | null = null;
  let sleepTimer = 0;
  let asleep = false;
  const goToSleep = () => {
    sleepEnd = null;
    asleep = true;
    app.dataset.asleep = '';
    audio.setEnabled(false, 30); // the saved sound preference stays as it is
    wakeLock.release(); // the device may now sleep on its normal timeout
    settingsView.update(settings);
  };
  const wakeUp = () => {
    if (!asleep) return;
    asleep = false;
    delete app.dataset.asleep;
    lightRoom();
    audio.setEnabled(settings.sound, 2);
    if (settings.sound) audio.unlock();
    void wakeLock.acquire();
  };
  const setSleep = (minutes: number) => {
    window.clearTimeout(sleepTimer);
    sleepEnd = minutes > 0 ? Date.now() + minutes * 60_000 : null;
    if (sleepEnd) sleepTimer = window.setTimeout(goToSleep, minutes * 60_000);
    wakeUp();
    settingsView.update(settings);
    if (minutes) announce(`Sleep timer: ${minutes} minutes`);
  };
  window.addEventListener('pointerdown', wakeUp, { capture: true });
  window.addEventListener('keydown', wakeUp, { capture: true });

  // ---- panels ------------------------------------------------------------------------
  const settingsView = new SettingsView(byId('settings'), {
    sleep: { set: (m) => setSleep(m), endsAt: () => sleepEnd },
    onShowText: () => toggleText(),
    sceneId: () => scene.id,
    nightFloor: () => (settings.nightDim && nightNow ? NIGHT_DIM : null),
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
    onClose: () => sheet.close(),
    onPreview: (on) => {
      if (on) app.dataset.previewing = '';
      else delete app.dataset.previewing;
    },
  });
  const tray = new SceneTray(byId('tray-list'), scenes, fine, (s) => {
    setScene(s);
    trayPanel.close();
  });
  const checkTray = SceneTray.watchOverflow(byId('tray-list'));
  const trayPanel = new Panel(byId('tray'), btnScenes, (open) => {
    app.classList.toggle('tray-open', open);
    if (open) {
      sheet.close(false);
      requestAnimationFrame(checkTray);
    }
  });
  let resetTimer = 0;
  const sheet = new Panel(byId('settings'), btnSettings, (open) => {
    window.clearTimeout(resetTimer);
    app.classList.toggle('sheet-open', open);
    if (open) trayPanel.close(false);
    else resetTimer = window.setTimeout(() => settingsView.reset(), 400);
    if (!open) delete app.dataset.previewing;
  });
  const anyPanelOpen = () => trayPanel.isOpen || sheet.isOpen;
  const idle = new IdleHider(
    app,
    CONTROLS_IDLE_MS,
    // :hover sticks after a tap on touch screens, so it only holds the controls on laptops.
    () =>
      settings.keepControls ||
      anyPanelOpen() ||
      // Keyboard focus on a control holds it (focus is never thrown away).
      !!byId('controls').querySelector(':focus-visible') ||
      (fine && app.querySelector('.bar')!.matches(':hover')),
  );

  // ---- state changes ---------------------------------------------------------------------
  let pictureOnlyHinted = false;
  function update(patch: Partial<Settings>): void {
    const prevQuality = quality();
    settings = { ...settings, ...patch };
    persist();
    applyLook();
    if ('hour12' in patch || 'seconds' in patch || 'date' in patch) clock.setOptions(settings);
    if ('quality' in patch && quality() !== prevQuality) stage.show(scene, quality());
    if ('still' in patch) stage.setStill(settings.still);
    if ('blend' in patch || 'blendLevel' in patch) applyBlend();
    if ('nightDim' in patch) followDay(false);
    if ('tempUnit' in patch || 'weatherCondition' in patch) renderWeather();
    if ('weather' in patch) {
      if (settings.weather) {
        weather.start();
        renderWeather();
        // Turned on with nowhere to show the weather for: go straight to choosing a place.
        if (!weather.place && sheet.isOpen) settingsView.open('weather');
      } else weather.stop();
    }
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

  function setScene(next: Scene): void {
    if (next.id === scene.id) return;
    scene = next;
    settings = { ...settings, scene: next.id };
    persist();
    applyScene();
    stage.show(next, quality());
    audio.setScene(next, 2);
    applyBlend();
    settingsView.update(settings);
    tray.setActive(next.id);
    showTitle(next);
    announce(next.name);
  }

  function setSound(on: boolean): void {
    settings = { ...settings, sound: on };
    persist();
    renderSound();
    audio.setEnabled(on, on ? 2 : 0.6);
    if (on) audio.unlock(); // this click is a gesture: create/resume the AudioContext
    announce(on ? 'Sound on' : 'Sound off');
  }

  // "H": hide all text, and bring back exactly what was showing before.
  let beforeHide: Pick<Settings, 'showClock' | 'date' | 'weather'> | null = null;
  function toggleText(): void {
    const anyShown = settings.showClock || settings.date || settings.weather;
    if (anyShown) {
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
  const leaveWelcome = () => {
    if (welcome.hidden) return;
    lightRoom();
    welcome.classList.add('is-leaving');
    window.setTimeout(() => delete app.dataset.welcome, 400);
    window.setTimeout(() => (welcome.hidden = true), 1000);
  };

  /** The first tap: full screen, keep the screen awake, and start sound if it's enabled. */
  function begin(e: Event): void {
    if (started) return;
    started = true;
    beganAt = e.timeStamp;
    hint.classList.remove('is-shown');
    window.setTimeout(() => (hint.hidden = true), 600);
    leaveWelcome();
    if (!settings.visited) {
      settings = { ...settings, visited: true };
      persist();
    }
    const onFullscreenButton = e.target instanceof Node && btnFull.contains(e.target);
    if (fullscreenSupported() && !isFullscreen() && !onFullscreenButton) void enterFullscreen();
    void wakeLock.acquire();
    audio.unlock(); // fades sound in over 2 s when enabled
    maybeAskWeather();
  }

  // ---- wiring ------------------------------------------------------------------------------
  btnScenes.addEventListener('click', () => trayPanel.toggle());
  btnSettings.addEventListener('click', () => sheet.toggle());
  btnSound.addEventListener('click', () => setSound(!settings.sound));
  btnFull.addEventListener('click', (e) => {
    if (e.timeStamp === beganAt && isFullscreen()) return;
    void toggleFullscreen();
  });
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
    if (e.pointerType !== 'touch' || anyPanelOpen() || t.closest('.bar, .panel, .ask, .welcome')) {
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
    if (!fast || Math.abs(dx) < 70 || Math.abs(dy) > Math.abs(dx) * 0.6) return;
    const i = scenes.findIndex((s) => s.id === scene.id);
    const next = scenes[(i + (dx < 0 ? 1 : -1) + scenes.length) % scenes.length]!;
    setScene(next);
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

  if (fine) {
    window.addEventListener('keydown', (e) => {
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const target = e.target as HTMLElement;
      if (e.key === 'Escape') {
        if (anyPanelOpen()) {
          trayPanel.close();
          sheet.close();
          idle.poke();
        }
        return;
      }
      if (!settings.shortcuts || target.closest('#settings')) return;
      if (target.matches('input[type="range"]') && e.key.startsWith('Arrow')) return;
      if (target.matches('input[type="search"], input[type="text"]')) return;
      if (/^[1-9]$/.test(e.key)) {
        const s = scenes[Number(e.key) - 1];
        if (s) setScene(s);
      } else if (e.key === 's' || e.key === 'S') {
        // As the first gesture with sound saved on, S means "start the sound" (begin() did that).
        if (!(e.timeStamp === beganAt && settings.sound)) setSound(!settings.sound);
      } else if (e.key === 'f' || e.key === 'F') {
        // If this key press was the first gesture, begin() already asked for full screen.
        if (e.timeStamp !== beganAt) void toggleFullscreen();
      } else if (e.key === 'h' || e.key === 'H') {
        toggleText();
      } else return;
      idle.poke();
    });
  } else {
    window.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && anyPanelOpen()) {
        trayPanel.close();
        sheet.close();
      }
    });
  }

  let leftFullscreenAt = -1e9;
  onFullscreenChange(() => {
    if (!isFullscreen()) leftFullscreenAt = performance.now();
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
      audio.suspend();
    } else {
      if (wasFullscreen && !isFullscreen()) {
        window.addEventListener('click', restoreFullscreen, { capture: true, once: true });
      } else wasFullscreen = false;
      clock.resync();
      followDay();
      weather.wake();
      stage.resume();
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

  // ---- first paint ------------------------------------------------------------------------
  applyLook();
  applyScene();
  renderSound();
  renderFullscreen();
  settingsView.update(settings);
  tray.setActive(scene.id);
  stage.setStill(settings.still);
  stage.show(scene, quality(), { instant: true });
  // Following the time of day: a minute's resolution is plenty (and costs nothing). The text
  // warms or cools with the hour, and the picture dims at night, over the same slow 90 s.
  let lastHour = '';
  let fadeTimer = 0;
  const followDay = (slow = true) => {
    const now = new Date();
    const band = lightBand(now);
    const night = isNight(now);
    const key = `${settings.nightDim}|${band}|${night}`;
    if (key === lastHour) return;
    const first = lastHour === '';
    lastHour = key;
    nightNow = night;
    // The 90 s fade belongs only to the hour turning, never to a slider or a first paint.
    if (slow && !first) {
      app.classList.add('night-fade');
      window.clearTimeout(fadeTimer);
      fadeTimer = window.setTimeout(() => app.classList.remove('night-fade'), 92_000);
    }
    if (settings.nightDim) app.dataset.light = band;
    else delete app.dataset.light;
    applyLook();
    settingsView.update(settings);
  };
  window.setInterval(followDay, 60_000);
  followDay();
  // Keep the screen awake from the start; browsers that insist on a gesture get it on the
  // first tap (begin) instead.
  void wakeLock.acquire();
  audio.setScene(scene, 0);
  applyBlend();
  audio.setVolume(settings.volume);
  audio.setEnabled(settings.sound, 0);
  clock.start();
  if (settings.weather) weather.start(); // a known place shows at once; never prompts

  // Reveal the text once its typeface is ready, so it never visibly swaps fonts.
  const reveal = () => app.classList.add('is-ready');
  Promise.race([
    document.fonts?.load('200 96px "Inter Variable"') ?? Promise.resolve(),
    new Promise((r) => window.setTimeout(r, 1500)),
  ]).then(reveal, reveal);

  if (showWelcome) {
    byId('begin').focus({ preventScroll: true });
  } else if (settings.sound) {
    hint.hidden = false;
    requestAnimationFrame(() => hint.classList.add('is-shown'));
  }
  void idle;
}

/** Mixes two #rrggbb colours (t = share of a). */
function mixHex(a: string, b: string, t: number): string {
  const p = (h: string, i: number) => parseInt(h.slice(i, i + 2), 16);
  const out = [1, 3, 5].map((i) => Math.round(p(a, i) * t + p(b, i) * (1 - t)));
  return `#${out.map((v) => v.toString(16).padStart(2, '0')).join('')}`;
}
