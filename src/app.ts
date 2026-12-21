import { AudioEngine } from './audio/engine';
import { Clock } from './clock/clock';
import {
  enterFullscreen,
  exitFullscreen,
  fullscreenSupported,
  isFullscreen,
  onFullscreenChange,
} from './platform/fullscreen';
import { hasFinePointer } from './platform/input';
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

const CONTROLS_IDLE_MS = 4000;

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
  const applyLook = () => {
    app.dataset.clockSize = settings.clockSize;
    app.dataset.clockPosition = settings.clockPosition;
    app.style.setProperty('--dim', String(settings.dim));
    app.dataset.seconds = String(settings.seconds);
  };
  const applyAccent = () => document.documentElement.style.setProperty('--accent', scene.accent);

  // ---- controls --------------------------------------------------------------------
  const btnScenes = byId<HTMLButtonElement>('btn-scenes');
  const btnSound = byId<HTMLButtonElement>('btn-sound');
  const btnFull = byId<HTMLButtonElement>('btn-fullscreen');
  const btnSettings = byId<HTMLButtonElement>('btn-settings');
  const volume = byId<HTMLInputElement>('volume');
  btnScenes.innerHTML = icons.scenes;
  btnSettings.innerHTML = icons.settings;

  const renderSound = () => {
    btnSound.innerHTML = settings.sound ? icons.soundOn : icons.soundOff;
    btnSound.setAttribute('aria-pressed', String(settings.sound));
    btnSound.setAttribute('aria-label', settings.sound ? 'Sound on' : 'Sound off');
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
  };
  if (!fullscreenSupported()) btnFull.hidden = true;

  const announce = (msg: string) => {
    status.textContent = '';
    window.setTimeout(() => (status.textContent = msg), 50);
  };

  // ---- panels ------------------------------------------------------------------------
  const settingsView = new SettingsView(byId('settings'), {
    scenes,
    wakeLockSupported: wakeLock.supported,
    finePointer: fine,
    onChange: (patch) => update(patch),
    onClose: () => sheet.close(),
  });
  const tray = new SceneTray(byId('tray-list'), scenes, fine, (s) => {
    setScene(s);
    trayPanel.close();
  });
  const trayPanel = new Panel(byId('tray'), btnScenes, (open) => {
    if (open) sheet.close(false);
  });
  let resetTimer = 0;
  const sheet = new Panel(byId('settings'), btnSettings, (open) => {
    window.clearTimeout(resetTimer);
    if (open) trayPanel.close(false);
    else resetTimer = window.setTimeout(() => settingsView.reset(), 400);
  });
  const anyPanelOpen = () => trayPanel.isOpen || sheet.isOpen;
  const idle = new IdleHider(
    app,
    CONTROLS_IDLE_MS,
    // :hover sticks after a tap on touch screens, so it only holds the controls on laptops.
    () => anyPanelOpen() || (fine && app.querySelector('.bar')!.matches(':hover')),
  );

  // ---- state changes ---------------------------------------------------------------------
  function update(patch: Partial<Settings>): void {
    const prevQuality = quality();
    settings = { ...settings, ...patch };
    persist();
    applyLook();
    if ('hour12' in patch || 'seconds' in patch || 'date' in patch) clock.setOptions(settings);
    if ('quality' in patch && quality() !== prevQuality) stage.show(scene, quality());
    settingsView.update(settings);
  }

  function setScene(next: Scene): void {
    if (next.id === scene.id) return;
    scene = next;
    settings = { ...settings, scene: next.id };
    persist();
    applyAccent();
    stage.show(next, quality());
    audio.setScene(next, 2);
    tray.setActive(next.id);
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

  async function toggleFullscreen(): Promise<void> {
    if (isFullscreen()) await exitFullscreen();
    else await enterFullscreen();
  }

  /** The first tap: full screen, keep the screen awake, and start sound if it's enabled. */
  function begin(e: Event): void {
    if (started) return;
    started = true;
    beganAt = e.timeStamp;
    hint.classList.remove('is-shown');
    window.setTimeout(() => (hint.hidden = true), 600);
    if (!settings.visited) {
      settings = { ...settings, visited: true };
      persist();
    }
    const onFullscreenButton = e.target instanceof Node && btnFull.contains(e.target);
    if (fullscreenSupported() && !isFullscreen() && !onFullscreenButton) void enterFullscreen();
    void wakeLock.acquire();
    audio.unlock(); // fades sound in over 2 s when enabled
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
      if (target.matches('input[type="range"]') && e.key.startsWith('Arrow')) return;
      if (/^[1-9]$/.test(e.key)) {
        const s = scenes[Number(e.key) - 1];
        if (s) setScene(s);
      } else if (e.key === 's' || e.key === 'S') {
        // As the first gesture with sound saved on, S means "start the sound" (begin() did that).
        if (!(e.timeStamp === beganAt && settings.sound)) setSound(!settings.sound);
      } else if (e.key === 'f' || e.key === 'F') {
        // If this key press was the first gesture, begin() already asked for full screen.
        if (e.timeStamp !== beganAt) void toggleFullscreen();
      } else if (e.key === 'Escape') {
        if (anyPanelOpen()) {
          trayPanel.close();
          sheet.close();
        }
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

  onFullscreenChange(() => {
    renderFullscreen();
    wakeLock.refresh();
  });

  const onVisibility = () => {
    if (document.visibilityState === 'hidden') {
      stage.pause();
      audio.suspend();
    } else {
      clock.resync();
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
  window.addEventListener('focus', () => clock.resync());

  // ---- first paint ------------------------------------------------------------------------
  applyLook();
  applyAccent();
  renderSound();
  renderFullscreen();
  settingsView.update(settings);
  tray.setActive(scene.id);
  stage.show(scene, quality(), { instant: true });
  // Keep the screen awake from the start; browsers that insist on a gesture get it on the
  // first tap (begin) instead.
  void wakeLock.acquire();
  audio.setScene(scene, 0);
  audio.setVolume(settings.volume);
  audio.setEnabled(settings.sound, 0);
  clock.start();

  // Reveal the clock once its typeface is ready, so it never visibly swaps fonts.
  const reveal = () => app.classList.add('is-ready');
  Promise.race([
    document.fonts?.load('200 96px "Inter Variable"') ?? Promise.resolve(),
    new Promise((r) => window.setTimeout(r, 1500)),
  ]).then(reveal, reveal);

  if (!settings.visited || settings.sound) {
    hint.hidden = false;
    requestAnimationFrame(() => hint.classList.add('is-shown'));
  }
  void idle;
}
