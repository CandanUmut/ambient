interface Sentinel {
  released: boolean;
  release(): Promise<void>;
  addEventListener(type: 'release', cb: () => void): void;
}
interface WakeLockApi {
  request(type: 'screen'): Promise<Sentinel>;
}

/** Keeps the screen awake while Hearth is visible; re-acquired after the browser drops it. */
export class ScreenWakeLock {
  private sentinel: Sentinel | null = null;
  private pending: Promise<void> | null = null;
  private wanted = false;
  private readonly api = (navigator as unknown as { wakeLock?: WakeLockApi }).wakeLock;

  get supported(): boolean {
    return !!this.api;
  }

  acquire(): Promise<void> {
    this.wanted = true;
    const api = this.api;
    if (!api || document.visibilityState !== 'visible') return Promise.resolve();
    if (this.sentinel && !this.sentinel.released) return Promise.resolve();
    // De-duplicate: visibility, fullscreen and gesture events often arrive together.
    this.pending ??= (async () => {
      try {
        const s = await api.request('screen');
        this.sentinel = s;
        s.addEventListener('release', () => {
          if (this.sentinel === s) this.sentinel = null;
        });
      } catch {
        // Battery saver, policy, or a gesture is required: begin() tries again on the first tap.
      } finally {
        this.pending = null;
      }
    })();
    return this.pending;
  }

  /** Lets the screen sleep again (sleep timer). */
  release(): void {
    this.wanted = false;
    const s = this.sentinel;
    this.sentinel = null;
    void s?.release().catch(() => undefined);
  }

  /** Call on visibilitychange / fullscreenchange: the browser releases locks when hidden. */
  refresh(): void {
    if (this.wanted) void this.acquire();
  }
}
