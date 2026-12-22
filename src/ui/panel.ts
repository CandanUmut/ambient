const FOCUSABLE =
  'button:not([disabled]), input:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])';

/**
 * A popover panel (scene tray, settings). Opens/closes with a CSS transition and moves
 * focus in and back out, so it works the same with touch, mouse and keyboard.
 */
export class Panel {
  private closeTimer = 0;
  private returnFocus: HTMLElement | null = null;

  constructor(
    readonly el: HTMLElement,
    private readonly trigger: HTMLElement,
    private readonly onToggle: (open: boolean) => void = () => undefined,
  ) {}

  get isOpen(): boolean {
    return this.el.classList.contains('is-open');
  }

  open(): void {
    if (this.isOpen) return;
    window.clearTimeout(this.closeTimer);
    this.returnFocus = document.activeElement as HTMLElement | null;
    this.el.hidden = false;
    // Force a style flush so the transition runs from the closed state.
    void this.el.offsetHeight;
    this.el.classList.add('is-open');
    this.trigger.setAttribute('aria-expanded', 'true');
    const first =
      this.el.querySelector<HTMLElement>('[data-autofocus]') ??
      this.el.querySelector<HTMLElement>(FOCUSABLE);
    first?.focus({ preventScroll: true });
    this.onToggle(true);
  }

  close(restoreFocus = true): void {
    if (!this.isOpen) return;
    this.el.classList.remove('is-open');
    this.trigger.setAttribute('aria-expanded', 'false');
    this.closeTimer = window.setTimeout(() => {
      this.el.hidden = true;
    }, 400);
    if (restoreFocus && this.el.contains(document.activeElement)) {
      // The button that opened this may have gone since (the sleep timer's, once it is off).
      const back = this.returnFocus?.getClientRects().length ? this.returnFocus : this.trigger;
      back.focus({ preventScroll: true });
    }
    this.onToggle(false);
  }

  toggle(): void {
    if (this.isOpen) this.close();
    else this.open();
  }
}
