/**
 * Gapless video loop with two <video> elements.
 *
 * Each file holds the seamless loop (L seconds) followed by a copy of its first
 * `handle` seconds. While A plays through the handle, B (paused at 0, buffered)
 * starts and fades in over A. Both show identical pictures during the handle, so
 * a few frames of timing error are invisible. A then rewinds and waits as standby.
 * Two decoders are active for only ~1 s per loop. No per-frame work otherwise.
 *
 * Phones sometimes stop a video on their own (low power, memory, a decoder that gives up), and
 * nothing says so. So every 2 s the picture is checked: if it should move and doesn't, it is
 * played again, then handed to the standby, then loaded afresh.
 */

type RVFC = (cb: (now: number, meta: { mediaTime: number }) => void) => number;

const SWAP_FADE_MS = 320;
const BEAT_MS = 2000;
/** A picture that stands still this long needs help; one waiting for the network gets longer. */
const STUCK_MS = 4000;
const BUFFERING_MS = 20_000;

export class LoopPlayer {
  readonly el: HTMLDivElement;
  /** Resolves once the first frame is playing (or rejects if the video fails). */
  readonly ready: Promise<void>;
  private readonly videos: [HTMLVideoElement, HTMLVideoElement];
  private active = 0;
  private timer = 0;
  private swapping = false;
  private destroyed = false;
  private wantPlaying = false;
  private beat = 0;
  /** The picture has moved at least once. Before that, a failure is the stage's to handle. */
  private moved = false;
  private seenAt = -1;
  private seenFrames = -1;
  private stillMs = 0;
  /** Doubles with every rescue that didn't help, so a dead connection isn't hammered. */
  private patience = 1;
  private loop: number;
  private readonly handle: number;
  /**
   * How far into the file the standby waits. Starting playback takes a device-dependent moment
   * while the outgoing video keeps moving; pre-positioning the standby by that delay keeps both
   * pictures in step during the fade. Learned and corrected on every swap.
   */
  private lead = 0.05;

  constructor(src: string, loopSeconds: number, handleSeconds: number) {
    this.loop = loopSeconds;
    this.handle = handleSeconds;
    this.el = document.createElement('div');
    this.el.className = 'loop';
    this.videos = [this.makeVideo(src), this.makeVideo(src)];
    this.videos[0].classList.add('is-active');
    this.el.append(this.videos[0], this.videos[1]);

    const a = this.videos[0];
    this.ready = new Promise<void>((resolve, reject) => {
      a.addEventListener('playing', () => resolve(), { once: true });
      a.addEventListener('error', () => reject(new Error('video failed')), { once: true });
    });
    for (const v of this.videos) {
      v.addEventListener('loadedmetadata', () => this.clampLoop(v), { once: true });
      v.addEventListener('playing', () => this.onPlaying(v));
      v.addEventListener('ended', () => this.onEnded(v));
    }
  }

  private makeVideo(src: string): HTMLVideoElement {
    const v = document.createElement('video');
    v.muted = true;
    v.defaultMuted = true;
    v.playsInline = true;
    v.preload = 'auto';
    v.disablePictureInPicture = true;
    v.setAttribute('disableRemotePlayback', '');
    v.setAttribute('aria-hidden', 'true');
    v.setAttribute('tabindex', '-1');
    v.src = src;
    return v;
  }

  private get current(): HTMLVideoElement {
    return this.videos[this.active]!;
  }
  private get standby(): HTMLVideoElement {
    return this.videos[1 - this.active]!;
  }

  play(): void {
    this.wantPlaying = true;
    if (this.destroyed) return;
    this.stillMs = 0;
    window.clearInterval(this.beat);
    this.beat = window.setInterval(() => this.check(), BEAT_MS);
    this.current.play().catch(() => {
      /* autoplay refused or source error; poster stays visible */
    });
  }

  pause(): void {
    this.wantPlaying = false;
    window.clearTimeout(this.timer);
    window.clearInterval(this.beat);
    for (const v of this.videos) v.pause();
  }

  destroy(): void {
    this.destroyed = true;
    window.clearTimeout(this.timer);
    window.clearInterval(this.beat);
    for (const v of this.videos) {
      v.pause();
      v.removeAttribute('src');
      v.load(); // releases the decoder and buffered media
    }
    this.el.remove();
  }

  private clampLoop(v: HTMLVideoElement): void {
    // Guard against metadata that disagrees with scenes.json.
    if (Number.isFinite(v.duration) && v.duration < this.loop + 0.2) {
      this.loop = Math.max(1, v.duration - this.handle - 0.05);
    }
  }

  private onPlaying(v: HTMLVideoElement): void {
    if (!this.wantPlaying || this.destroyed) return;
    if (v === this.current && !this.swapping) this.schedule();
  }

  private onEnded(v: HTMLVideoElement): void {
    // Safety net: if a timer was throttled, swap immediately at the very end.
    if (v === this.current && this.wantPlaying) this.swap();
  }

  /** Is the picture moving? If not, do the least that can bring it back. */
  private check(): void {
    if (this.destroyed || !this.wantPlaying || this.swapping) return;
    const v = this.current;
    // Its clock can also run on while no new picture arrives, where the browser counts them.
    const frames = v.getVideoPlaybackQuality?.().totalVideoFrames || -1;
    const pictures = frames < 0 || frames !== this.seenFrames;
    this.seenFrames = frames;
    if (v.currentTime !== this.seenAt && pictures) {
      if (this.seenAt >= 0 && this.stillMs === 0) this.patience = 1;
      this.moved ||= v.currentTime > 0;
      this.seenAt = v.currentTime;
      this.stillMs = 0;
      return;
    }
    this.seenAt = v.currentTime;
    this.stillMs += BEAT_MS;
    if (v.paused && !v.error) v.play().catch(() => undefined);
    if (!this.moved) return;
    const buffering = !v.paused && !v.error && v.readyState < 3;
    const limit = (buffering ? BUFFERING_MS : STUCK_MS) * this.patience;
    if (this.stillMs < limit) return;
    this.stillMs = 0;
    this.patience = Math.min(8, this.patience * 2);
    this.swap(v.error ? this.lead : v.currentTime);
  }

  private schedule(): void {
    window.clearTimeout(this.timer);
    const v = this.current;
    const rate = v.playbackRate || 1;
    const remaining = (this.loop - v.currentTime) / rate;
    if (remaining <= 0) {
      this.swap();
      return;
    }
    const rvfc = (v as unknown as { requestVideoFrameCallback?: RVFC }).requestVideoFrameCallback;
    if (remaining > 0.5 || !rvfc) {
      // Sleep until shortly before the loop point, then re-check precisely.
      const lead = rvfc ? 0.4 : 0;
      this.timer = window.setTimeout(() => this.schedule(), Math.max(0, (remaining - lead) * 1000));
      return;
    }
    // Last ~0.4 s: follow frames until the loop point is reached (~12 callbacks per loop).
    const tick = (_now: number, meta: { mediaTime: number }) => {
      if (this.destroyed || !this.wantPlaying || v !== this.current || this.swapping) return;
      if (meta.mediaTime >= this.loop - 0.02) this.swap();
      else rvfc.call(v, tick);
    };
    rvfc.call(v, tick);
  }

  /** Hands over to the standby: at the loop point, or in mid-loop (`at`) when a video is stuck. */
  private swap(at?: number): void {
    if (this.swapping || this.destroyed) return;
    const rescue = at !== undefined;
    const start = at ?? this.lead;
    this.swapping = true;
    window.clearTimeout(this.timer);
    const from = this.current;
    const to = this.standby;
    if (to.error) to.load();
    if (Math.abs(to.currentTime - start) > 0.03) to.currentTime = start;
    let settled = false;

    // If the standby never starts (decoder evicted, stalled network), fall back after 1.5 s
    // instead of leaving the last frame frozen on screen. (Mid-loop it may have to download.)
    const watch = rescue ? 6000 : 1500;
    const watchdog = window.setTimeout(() => {
      if (settled) return;
      settled = true;
      to.pause();
      this.recover(from, at);
    }, watch);

    const reveal = () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(watchdog);
      if (this.destroyed) return;
      if (!this.wantPlaying) to.pause();
      // The outgoing picture stays fully opaque underneath while the new one fades in on top.
      from.classList.replace('is-active', 'is-behind');
      to.classList.add('is-active');
      this.active = 1 - this.active;
      window.setTimeout(() => {
        if (this.destroyed) return;
        from.classList.remove('is-behind');
        from.pause();
        if (rescue) from.load(); // whatever was wrong with it, start afresh
        from.currentTime = this.lead; // becomes the buffered standby
        this.swapping = false;
        if (this.wantPlaying) this.schedule();
      }, SWAP_FADE_MS + 60);
    };
    const rvfc = (to as unknown as { requestVideoFrameCallback?: RVFC }).requestVideoFrameCallback;
    rvfc?.call(to, (_now, meta) => {
      if (rescue) return;
      // Positive error: the outgoing video was further along than the new one's first frame.
      const err = from.currentTime - this.loop - meta.mediaTime;
      if (Math.abs(err) < 0.5) this.lead = Math.min(0.5, Math.max(0, this.lead + 0.6 * err));
    });
    to.play().then(reveal, () => {
      if (settled) return;
      settled = true;
      window.clearTimeout(watchdog);
      this.recover(from, at);
    });
  }

  /** Swap failed or was aborted: keep looping on the current element alone. */
  private recover(from: HTMLVideoElement, at?: number): void {
    this.swapping = false;
    if (this.destroyed || !this.wantPlaying) return; // aborted by pause()/destroy()
    if (at !== undefined || from.error) from.load(); // the standby couldn't help either
    from.currentTime = at ?? 0;
    // Refused again (decoder busy, data missing)? check() keeps trying.
    from.play().then(
      () => this.schedule(),
      () => undefined,
    );
  }
}
