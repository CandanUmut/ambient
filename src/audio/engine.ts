import { CACHE_INIT } from '../cache-header';
import { mediaUrl } from '../scenes';
import type { Scene } from '../types';

interface Voice {
  sceneId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

const dbToGain = (db: number) => Math.pow(10, db / 20);

interface Ramp {
  from: number;
  to: number;
  start: number;
  seconds: number;
}
const RAMP_POINTS = 24;
/** The fade each parameter was last given. Firefox doesn't report a parameter's value mid-fade. */
const ramps = new WeakMap<AudioParam, Ramp>();

/** Equal-power fades (sin/cos), so two uncorrelated loops never dip in the middle. */
export function rampValue(r: Ramp, at: number): number {
  const p = r.seconds > 0 ? Math.min(1, Math.max(0, (at - r.start) / r.seconds)) : 1;
  return r.to > r.from
    ? r.from + (r.to - r.from) * Math.sin((p * Math.PI) / 2)
    : r.to + (r.from - r.to) * Math.cos((p * Math.PI) / 2);
}

/**
 * Fades an AudioParam from wherever it is now. The curve is laid out as short straight lines
 * rather than setValueCurveAtTime, because a running value curve can't be interrupted in
 * Firefox: it throws, and the fade that should have replaced it never happens.
 */
export function rampTo(
  param: AudioParam,
  ctx: BaseAudioContext,
  target: number,
  seconds: number,
): void {
  const t = ctx.currentTime;
  const last = ramps.get(param);
  const r: Ramp = {
    from: last ? rampValue(last, t) : param.value,
    to: target,
    start: t,
    seconds: Math.max(seconds, 0.03),
  };
  ramps.set(param, r);
  param.cancelScheduledValues(t);
  param.setValueAtTime(r.from, t);
  const points = seconds < 0.25 ? 1 : RAMP_POINTS;
  for (let i = 1; i <= points; i++) {
    const at = t + (r.seconds * i) / points;
    param.linearRampToValueAtTime(i === points ? target : rampValue(r, at), at);
  }
}

function preferOpus(): boolean {
  try {
    return document.createElement('audio').canPlayType('audio/webm; codecs="opus"') === 'probably';
  } catch {
    return false;
  }
}

/**
 * Gapless ambient audio with Web Audio:
 * AudioBufferSourceNode(loop) → scene gain → master gain → gentle limiter → speakers.
 * Only the active scene and the one fading out stay decoded. The AudioContext runs only
 * while sound is on and the page is visible; otherwise it is suspended (no audio thread).
 */
export class AudioEngine {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private voice: Voice | null = null;
  private fading = new Set<Voice>();
  private buffers = new Map<string, Promise<AudioBuffer>>();
  private enabled = false;
  private visible = document.visibilityState === 'visible';
  private volume = 0.7;
  private scene: Scene | null = null;
  /** A second sound blended under the scene's own (e.g. rain under the fire), or null. */
  private layerScene: Scene | null = null;
  private layerLevel = 0.4;
  private layer: Voice | null = null;
  private layerGen = 0;
  /** A blend sound that failed to load (offline): not retried until the blend changes. */
  private layerFailed = '';
  private generation = 0;
  private offTimer = 0;
  /** A share of the volume (1 = all of it): the sleep timer burns the sound down with this. */
  private duck = 1;
  private readonly opus = preferOpus();
  /** Called when sound really starts coming out. */
  onRunning: () => void = () => undefined;

  /** Creates/resumes the AudioContext. Must run inside a user gesture (autoplay policy). */
  unlock(): void {
    if (!this.enabled) return; // nothing to play: don't wake the audio device
    if (!this.ctx) {
      const Ctx =
        window.AudioContext ??
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!Ctx) return;
      // "playback" lets the browser use larger buffers: fewer wake-ups, less battery.
      this.ctx = new Ctx({ latencyHint: 'playback' });
      this.ctx.onstatechange = () => this.running && this.onRunning();
      const limiter = this.ctx.createDynamicsCompressor();
      limiter.threshold.value = -6;
      limiter.knee.value = 0;
      limiter.ratio.value = 20;
      limiter.attack.value = 0.003;
      limiter.release.value = 0.25;
      this.master = this.ctx.createGain();
      this.master.gain.value = 0;
      this.master.connect(limiter).connect(this.ctx.destination);
    }
    this.sync(2);
  }

  /** True while sound is really coming out (not just wished for). */
  get running(): boolean {
    return this.enabled && this.ctx?.state === 'running';
  }

  /**
   * Starts without a gesture where the browser allows it (sites someone uses often). Resolves
   * false when it insists on a click first; unlock() then finishes the job.
   */
  async tryAutostart(): Promise<boolean> {
    this.unlock();
    for (let i = 0; i < 8 && !this.running; i++) await new Promise((r) => setTimeout(r, 50));
    return this.running;
  }

  /** The connection is back: fetch whatever failed to load. */
  retry(): void {
    this.layerFailed = '';
    if (this.running) this.sync(1.2);
  }

  setDuck(share: number, seconds: number): void {
    if (share === this.duck) return;
    this.duck = share;
    if (this.ctx?.state === 'running') this.applyMaster(seconds);
  }

  setVolume(v: number): void {
    this.volume = v;
    if (this.ctx?.state === 'running') this.applyMaster(0.15);
  }

  /** Turns sound on/off with a fade. Turning it off releases decoded audio and the device. */
  setEnabled(on: boolean, fadeSeconds = 2): void {
    this.enabled = on;
    window.clearTimeout(this.offTimer);
    if (!this.ctx) return;
    if (on) {
      this.sync(fadeSeconds);
      return;
    }
    this.applyMaster(fadeSeconds);
    const gen = ++this.generation;
    this.offTimer = window.setTimeout(
      () => {
        if (gen !== this.generation || this.enabled) return;
        this.stopAll();
        this.sync(0);
      },
      fadeSeconds * 1000 + 200,
    );
  }

  /** Switches to a scene's sound with an equal-power crossfade. */
  setScene(scene: Scene, crossfadeSeconds = 2): void {
    this.scene = scene;
    if (this.enabled && this.ctx) void this.start(scene, crossfadeSeconds);
  }

  /** Blends another scene's sound under the current one, at `level` (0–1); null removes it. */
  setLayer(scene: Scene | null, level: number): void {
    const changed = scene?.id !== this.layerScene?.id;
    if (changed) this.layerFailed = '';
    this.layerScene = scene;
    this.layerLevel = level;
    if (!this.ctx) return;
    if (this.layer && (changed || !scene)) {
      this.fadeOut(this.layer, 1.5);
      this.layer = null;
    }
    if (!scene) return;
    if (this.layer) {
      rampTo(this.layer.gain.gain, this.ctx, this.layerGain(scene), 0.3);
    } else if (this.enabled && this.layerFailed !== scene.id) {
      void this.startLayer(scene);
    }
  }

  private layerGain(scene: Scene): number {
    return dbToGain(scene.audio.gainDb) * this.layerLevel;
  }

  private async startLayer(scene: Scene): Promise<void> {
    const gen = ++this.layerGen;
    let buffer: AudioBuffer;
    try {
      buffer = await this.load(scene);
    } catch {
      if (gen === this.layerGen) this.layerFailed = scene.id;
      return;
    }
    if (gen !== this.layerGen || !this.ctx || !this.master || !this.enabled) return;
    if (this.layerScene?.id !== scene.id || this.layer?.sceneId === scene.id) return;
    this.layer = this.voiceFor(scene, buffer, this.layerGain(scene), 2.5);
  }

  /** A looping voice between two points one loop apart inside the handles (PLAN.md §1). */
  private voiceFor(scene: Scene, buffer: AudioBuffer, target: number, fade: number): Voice {
    const ctx = this.ctx!;
    const { loopSeconds, handleSeconds } = scene.audio;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    const loopEnd = Math.min(handleSeconds + loopSeconds, buffer.duration);
    const loopStart = Math.max(0, loopEnd - loopSeconds);
    source.loopStart = loopStart;
    source.loopEnd = loopEnd;
    const gain = ctx.createGain();
    gain.gain.value = 0;
    source.connect(gain).connect(this.master!);
    // Start somewhere inside the loop so a scene doesn't always open on the same second.
    source.start(ctx.currentTime + 0.02, loopStart + Math.random() * loopSeconds * 0.5);
    rampTo(gain.gain, ctx, target, Math.max(fade, 0.05));
    return { sceneId: scene.id, source, gain };
  }

  /** Page hidden: silence immediately and suspend the context. */
  suspend(): void {
    this.visible = false;
    this.sync(0);
  }

  /** Page visible again: resume and fade back in. */
  resume(): void {
    this.visible = true;
    this.sync(1.2);
  }

  /**
   * Brings the context to the state we want (running only when sound is on and the page is
   * visible). Each async step re-checks the wish, so fast hide/show sequences settle correctly.
   */
  private sync(fadeIn: number): void {
    const ctx = this.ctx;
    if (!ctx) return;
    if (this.enabled && this.visible) {
      if (this.scene && this.voice?.sceneId !== this.scene.id) void this.start(this.scene, 0);
      if (
        this.layerScene &&
        this.layer?.sceneId !== this.layerScene.id &&
        this.layerFailed !== this.layerScene.id
      ) {
        void this.startLayer(this.layerScene);
      }
      ctx.resume().then(
        () => {
          if (this.enabled && this.visible) this.applyMaster(fadeIn);
          else this.sync(0);
        },
        () => undefined,
      );
    } else {
      if (this.master) rampTo(this.master.gain, ctx, 0, 0.05);
      ctx.suspend().then(
        () => {
          if (this.enabled && this.visible) this.sync(1.2);
        },
        () => undefined,
      );
    }
  }

  private applyMaster(seconds: number): void {
    if (!this.ctx || !this.master) return;
    const level = this.volume * this.duck;
    const target = this.enabled && this.visible ? level * level : 0; // perceptual taper
    rampTo(this.master.gain, this.ctx, target, seconds);
  }

  private load(scene: Scene): Promise<AudioBuffer> {
    const existing = this.buffers.get(scene.id);
    if (existing) return existing;
    const ctx = this.ctx!;
    const decode = async (path: string) => {
      const r = await fetch(mediaUrl(path), CACHE_INIT);
      if (!r.ok) throw new Error(`audio ${r.status}`);
      return ctx.decodeAudioData(await r.arrayBuffer());
    };
    const first = this.opus ? decode(scene.audio.webm) : decode(scene.audio.m4a);
    const p = first.catch((err: unknown) => {
      // Opus can fail on some decoders; AAC is the universal fallback.
      if (!this.opus) throw err;
      return decode(scene.audio.m4a);
    });
    p.catch(() => {
      if (this.buffers.get(scene.id) === p) this.buffers.delete(scene.id);
    });
    this.buffers.set(scene.id, p);
    return p;
  }

  private async start(scene: Scene, crossfade: number): Promise<void> {
    // Always take a new generation, so an older pending load can never start afterwards
    // (A → B → A quickly must end on A).
    const gen = ++this.generation;
    if (this.voice?.sceneId === scene.id) {
      this.release();
      return;
    }
    let buffer: AudioBuffer;
    try {
      buffer = await this.load(scene);
    } catch {
      // Offline and never played: quiet is right, the last scene's sound under this one is not.
      if (gen === this.generation && this.voice) {
        this.fadeOut(this.voice, 1.5);
        this.voice = null;
      }
      return;
    }
    if (gen !== this.generation || !this.ctx || !this.master || !this.enabled) return;
    if (this.voice?.sceneId === scene.id) return;

    const old = this.voice;
    this.voice = this.voiceFor(scene, buffer, dbToGain(scene.audio.gainDb), crossfade);
    if (old) this.fadeOut(old, Math.max(crossfade, 0.05));
    this.release();
  }

  private fadeOut(v: Voice, seconds: number): void {
    const ctx = this.ctx!;
    rampTo(v.gain.gain, ctx, 0, seconds);
    this.fading.add(v);
    const done = () => {
      v.source.disconnect();
      v.gain.disconnect();
      this.fading.delete(v);
      this.release();
    };
    v.source.onended = done;
    try {
      v.source.stop(ctx.currentTime + seconds + 0.1);
    } catch {
      done();
    }
  }

  /** Drops decoded buffers that no voice is using any more. */
  private release(): void {
    const keep = new Set<string>();
    if (this.voice) keep.add(this.voice.sceneId);
    if (this.layer) keep.add(this.layer.sceneId);
    for (const v of this.fading) keep.add(v.sceneId);
    if (this.scene && this.enabled) keep.add(this.scene.id);
    if (this.layerScene && this.enabled) keep.add(this.layerScene.id);
    for (const id of [...this.buffers.keys()]) if (!keep.has(id)) this.buffers.delete(id);
  }

  private stopAll(): void {
    for (const v of [this.voice, this.layer, ...this.fading]) {
      if (!v) continue;
      v.source.onended = null;
      try {
        v.source.stop();
      } catch {
        /* already stopped */
      }
      v.source.disconnect();
      v.gain.disconnect();
    }
    this.voice = null;
    this.layer = null;
    this.fading.clear();
    this.buffers.clear();
  }
}
