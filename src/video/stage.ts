import { CACHE_INIT } from '../cache-header';
import { assetUrl, mediaUrl } from '../scenes';
import type { Quality, Scene } from '../types';
import { LoopPlayer } from './loop-player';

interface Layer {
  scene: Scene;
  quality: Quality;
  el: HTMLDivElement;
  player: LoopPlayer;
  /** The video could not be loaded (offline); show() and retry() may try again. */
  failed: boolean;
}

/** A rectangle on screen, in CSS pixels. */
export interface Box {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface ShowOptions {
  /** No transition at all (first paint). */
  instant?: boolean;
  /** Open the scene like a window, from this place on screen; without it, a plain crossfade. */
  from?: Box | undefined;
  /** Length of a crossfade in ms. */
  fadeMs?: number | undefined;
}

const SCENE_FADE_MS = 1200;
const OPEN_MS = 1500;
/** How much closer the new scene starts, so opening it feels like stepping through. */
const OPEN_ZOOM = 1.14;
const WARM_DELAY_MS = 12_000;

/**
 * The full-screen scene area. Each scene is a layer: its poster (painted immediately)
 * with a LoopPlayer on top that fades in once the video is really playing.
 * A scene change fades the new layer in over the old one, so there is never a black frame.
 * At most two layers exist at a time: the one on screen and the one fading in.
 */
export class Stage {
  private layers: Layer[] = [];
  private visible = document.visibilityState === 'visible';
  private warmTimer = 0;
  private awaitingController = false;
  private still = false;

  constructor(private readonly root: HTMLElement) {}

  private get top(): Layer | null {
    return this.layers[this.layers.length - 1] ?? null;
  }

  show(scene: Scene, quality: Quality, opts: ShowOptions = {}): void {
    const top = this.top;
    if (top && top.scene.id === scene.id && top.quality === quality && !top.failed) return;

    // Rapid switching: a layer that was still fading in is dropped right away, so only the
    // fully shown layer and the new one ever decode video.
    while (this.layers.length > 1) this.destroy(this.layers.splice(1, 1)[0]!);

    const src = mediaUrl(scene.video.sources[quality]);
    const el = document.createElement('div');
    el.className = 'layer';
    el.style.backgroundImage = `url("${assetUrl(scene.poster)}")`;
    // Per layer (not on .app), so an outgoing scene keeps its own framing while it fades.
    if (scene.focus) el.style.setProperty('--focus', scene.focus);
    const player = new LoopPlayer(src, scene.video.loopSeconds, scene.video.handleSeconds);
    el.append(player.el);
    const layer: Layer = { scene, quality, el, player, failed: false };
    const base = this.layers[0];
    this.layers.push(layer);
    if (opts.instant || !base) el.classList.add('is-shown', 'no-transition');
    this.root.append(el);

    player.ready.then(
      () => {
        player.el.classList.add('is-playing');
        if (this.top === layer) this.scheduleWarmCache();
      },
      () => (layer.failed = true),
    );
    if (this.visible && !this.still) player.play();

    if (base) {
      // Wait (briefly) for the poster, usually precached, so the fade starts from a real picture.
      let started = false;
      const go = () => {
        if (started || this.top !== layer) return;
        started = true;
        let ms = opts.fadeMs ?? SCENE_FADE_MS;
        if (opts.from) {
          ms = OPEN_MS;
          this.openFrom(el, opts.from);
          base.el.classList.add('is-leaving');
        } else {
          el.style.transitionDuration = `${ms}ms`;
          // Behind another tab nothing is painted, so there is no fade to see (or to wait for).
          if (document.hidden) el.classList.add('no-transition');
          void el.offsetWidth; // start the fade from the hidden state
          el.classList.add('is-shown');
        }
        window.setTimeout(() => {
          if (this.top !== layer) return;
          for (const l of this.layers.slice(0, -1)) this.destroy(l);
          this.layers = [layer];
          el.style.transitionDuration = '';
        }, ms + 100);
      };
      const img = new Image();
      img.src = assetUrl(scene.poster);
      img.decode().then(go, go);
      window.setTimeout(go, 400);
    }
  }

  /** Grows the layer from an arched window (the mark's own shape) to the whole screen. */
  private openFrom(el: HTMLElement, r: Box): void {
    const { width: w, height: h } = this.root.getBoundingClientRect();
    // The clip lives in the layer's own space, which starts out scaled about its centre.
    const x = (v: number) => w / 2 + (v - w / 2) / OPEN_ZOOM;
    const y = (v: number) => h / 2 + (v - h / 2) / OPEN_ZOOM;
    const arch = r.width / 2 / OPEN_ZOOM;
    const inset = [y(r.top), w - x(r.left + r.width), h - y(r.top + r.height), x(r.left)]
      .map((v) => `${v.toFixed(1)}px`)
      .join(' ');
    // It ends as a larger arch whose curve has passed outside the corners of the screen, so what
    // you step through is an arch from the first frame to the last.
    const px = (n: number) => `${(n * w).toFixed(1)}px`;
    const open = `inset(${px(-0.2)} ${px(-0.25)} ${px(-0.04)} round ${px(0.75)} ${px(0.75)} 0px 0px)`;
    el.classList.add('is-shown', 'no-transition');
    const timing = { duration: OPEN_MS, easing: 'cubic-bezier(0.5, 0, 0.15, 1)' };
    el.animate(
      [
        {
          clipPath: `inset(${inset} round ${arch}px ${arch}px 0px 0px)`,
          transform: `scale(${OPEN_ZOOM})`,
        },
        { clipPath: open, transform: 'none' },
      ],
      timing,
    );
    el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 260, easing: 'ease-out' });
  }

  /** The connection is back: load the scene on screen again if it had failed. */
  retry(): void {
    const top = this.top;
    if (top?.failed) this.show(top.scene, top.quality);
  }

  /** Whether a scene can play without the network. */
  static async isCached(scene: Scene): Promise<boolean> {
    if (!('caches' in window)) return false;
    try {
      const hits = await Promise.all(
        Object.values(scene.video.sources).map((s) => caches.match(mediaUrl(s))),
      );
      return hits.some(Boolean);
    } catch {
      return false;
    }
  }

  pause(): void {
    this.visible = false;
    window.clearTimeout(this.warmTimer);
    for (const l of this.layers) l.player.pause();
  }

  resume(): void {
    this.visible = true;
    if (this.still) return; // nothing plays, so nothing needs caching ahead
    for (const l of this.layers) l.player.play();
    this.scheduleWarmCache();
  }

  /** Still picture: hold the current frame (or the poster) instead of playing. */
  setStill(on: boolean): void {
    if (on === this.still) return;
    this.still = on;
    for (const l of this.layers) {
      if (on) l.player.pause();
      else if (this.visible) l.player.play();
    }
  }

  private destroy(layer: Layer): void {
    layer.player.destroy();
    layer.el.remove();
  }

  /**
   * <video> fetches with Range requests (206), which the service worker does not store.
   * Once the scene has played for a while, download the whole file once (marked for the
   * service worker) so the scene works offline next time. Skipped with Save-Data on.
   */
  private scheduleWarmCache(): void {
    window.clearTimeout(this.warmTimer);
    const layer = this.top;
    if (!layer || !('caches' in window) || !('serviceWorker' in navigator)) return;
    const saveData = (navigator as unknown as { connection?: { saveData?: boolean } }).connection
      ?.saveData;
    if (saveData) return;
    const src = mediaUrl(layer.scene.video.sources[layer.quality]);
    this.warmTimer = window.setTimeout(async () => {
      if (this.top !== layer || !this.visible || !navigator.onLine) return;
      if (!navigator.serviceWorker.controller) {
        // First visit: the service worker is still installing. Try again once it takes over.
        if (!this.awaitingController) {
          this.awaitingController = true;
          navigator.serviceWorker.addEventListener(
            'controllerchange',
            () => {
              this.awaitingController = false;
              this.scheduleWarmCache();
            },
            { once: true },
          );
        }
        return;
      }
      try {
        if (await caches.match(src)) return;
        await fetch(src, CACHE_INIT);
      } catch {
        /* offline or quota: try again next time the scene plays */
      }
    }, WARM_DELAY_MS);
  }
}
