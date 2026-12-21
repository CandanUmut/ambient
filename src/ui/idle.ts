/**
 * Hides the controls (and the mouse cursor) after a quiet period. Any tap, pointer
 * movement or key brings them back. Only timers are involved: no per-frame work.
 */
export class IdleHider {
  private timer = 0;
  private lastPoke = 0;

  constructor(
    private readonly app: HTMLElement,
    private readonly delayMs: number,
    private readonly isHeld: () => boolean,
  ) {
    const poke = () => this.poke();
    const opts = { passive: true, capture: true } as const;
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart'] as const) {
      window.addEventListener(type, poke, opts);
    }
    // Pointer moves arrive at frame rate; only react a few times a second.
    window.addEventListener(
      'pointermove',
      (e) => {
        if (e.pointerType !== 'mouse') return;
        const now = e.timeStamp;
        if (now - this.lastPoke > 250) poke();
      },
      opts,
    );
    this.poke();
  }

  get hidden(): boolean {
    return this.app.dataset.controls === 'hidden';
  }

  poke(): void {
    this.lastPoke = performance.now();
    if (this.app.dataset.controls !== 'visible') this.app.dataset.controls = 'visible';
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), this.delayMs);
  }

  private hide(): void {
    if (this.isHeld()) {
      this.timer = window.setTimeout(() => this.hide(), this.delayMs);
      return;
    }
    this.app.dataset.controls = 'hidden';
    // Don't leave keyboard focus on an invisible button.
    const active = document.activeElement as HTMLElement | null;
    if (
      active &&
      active !== document.body &&
      this.app.querySelector('.controls')?.contains(active)
    ) {
      active.blur();
    }
  }
}
