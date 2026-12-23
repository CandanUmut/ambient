/**
 * Hides the controls (and the mouse cursor) after a quiet period. Any tap, pointer
 * movement or key brings them back. Only timers are involved: no per-frame work.
 */
export class IdleHider {
  private timer = 0;
  private lastPoke = 0;
  /** True when the latest touch or key is what brought the controls back. */
  woke = false;

  constructor(
    private readonly app: HTMLElement,
    private readonly delayMs: number,
    private readonly isHeld: () => boolean,
    private readonly onHide: () => void = () => undefined,
    private readonly onShow: () => void = () => undefined,
  ) {
    const poke = () => this.poke();
    const opts = { passive: true, capture: true } as const;
    for (const type of ['pointerdown', 'keydown', 'wheel', 'touchstart', 'focusin'] as const) {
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

  /** Shows the controls and starts the quiet period again (`delayMs`: a longer first one). */
  poke(delayMs = this.delayMs): void {
    const now = performance.now();
    // One tap arrives as several events (pointerdown, then touchstart): judge it by the first.
    if (this.hidden) this.woke = true;
    else if (now - this.lastPoke > 300) this.woke = false;
    this.lastPoke = now;
    if (this.app.dataset.controls !== 'visible') {
      const back = this.hidden;
      this.app.dataset.controls = 'visible';
      if (back) this.onShow();
    }
    window.clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.hide(), delayMs);
  }

  /** Hides the controls at once, unless something holds them. */
  dismiss(): void {
    if (this.isHeld()) return;
    window.clearTimeout(this.timer);
    this.app.dataset.controls = 'hidden';
  }

  private hide(): void {
    if (this.isHeld()) {
      this.timer = window.setTimeout(() => this.hide(), this.delayMs);
      return;
    }
    // The app holds the controls while one of them has keyboard focus, so focus is never
    // left on an invisible button and never thrown away.
    this.app.dataset.controls = 'hidden';
    this.onHide();
  }
}
