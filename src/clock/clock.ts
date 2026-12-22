import { driftOffset, formatTime, msUntilNext } from './format';

export interface ClockOptions {
  hour12: boolean;
  seconds: boolean;
  date: boolean;
}

const DRIFT_EVERY_MS = 5 * 60_000;

/**
 * Renders the clock and re-renders exactly on the next minute (or second) boundary.
 * Each tick schedules the next one from the real wall clock, so it never drifts.
 */
export class Clock {
  private timer = 0;
  private driftTimer = 0;
  private opts: ClockOptions;
  private readonly time: HTMLTimeElement;
  private readonly hm: HTMLElement;
  private readonly ss: HTMLElement;
  private readonly period: HTMLElement;
  private readonly date: HTMLElement;
  private last = '';
  /** The last rendered "h:mm", so a new minute can animate only the digits that changed. */
  private lastHm = '';

  constructor(
    private readonly root: HTMLElement,
    opts: ClockOptions,
    private readonly now: () => Date = () => new Date(),
  ) {
    this.opts = { ...opts };
    const q = (sel: string) => root.querySelector<HTMLElement>(sel)!;
    this.time = q('.clock__time') as HTMLTimeElement;
    this.hm = q('.clock__hm');
    this.ss = q('.clock__ss');
    this.period = q('.clock__period');
    this.date = q('.clock__date');
  }

  start(): void {
    this.render();
    this.schedule();
    window.clearInterval(this.driftTimer);
    this.driftTimer = window.setInterval(() => this.drift(), DRIFT_EVERY_MS);
  }

  stop(): void {
    window.clearTimeout(this.timer);
    window.clearInterval(this.driftTimer);
  }

  /** Re-render now and reschedule; call after the page becomes visible again. */
  resync(): void {
    window.clearTimeout(this.timer);
    this.render();
    this.schedule();
  }

  setOptions(opts: ClockOptions): void {
    this.opts = { ...opts };
    this.last = '';
    this.lastHm = '';
    this.resync();
  }

  private schedule(): void {
    const unit = this.opts.seconds ? 1000 : 60_000;
    // +20 ms lands safely after the boundary even if the timer fires a hair early.
    const wait = msUntilNext(this.now().getTime(), unit) + 20;
    this.timer = window.setTimeout(() => {
      this.render();
      this.schedule();
    }, wait);
  }

  private render(): void {
    const t = formatTime(this.now(), this.opts.hour12);
    const key = `${t.hm}|${this.opts.seconds ? t.ss : ''}|${t.period}|${t.dateShown}|${this.opts.date}`;
    if (key === this.last) return;
    this.last = key;
    // Split "9:41" so the separator can breathe on its own (CSS, compositor-only), and wrap
    // only the digits that changed since the last minute so they can settle in.
    // Only when the minute changes: the colon element (and its breathing) survives seconds.
    if (t.hm !== this.lastHm) this.renderHm(t.hm);
    this.ss.textContent = this.opts.seconds ? t.ss : '';
    this.ss.hidden = !this.opts.seconds;
    this.period.textContent = t.period;
    // "Tuesday evening" already says which half of the day it is.
    this.period.hidden = !t.period || (this.opts.date && t.namesPart);
    if (this.date.textContent !== t.dateShown) {
      // A new part of the day arrives as quietly as a new minute.
      this.date.classList.toggle('is-new', !!this.date.textContent);
      this.date.textContent = t.dateShown;
    }
    this.date.hidden = !this.opts.date;
    this.time.dateTime = t.iso;
    this.root.setAttribute(
      'aria-label',
      `${t.hm}${t.period ? ' ' + t.period : ''}${this.opts.date ? ', ' + t.date : ''}`,
    );
  }

  /**
   * Splits "9:41" so the separator can breathe on its own (CSS, compositor-only), and wraps
   * the digits that changed since the last minute so they settle in. When the hour gains or
   * loses a digit (9:59 → 10:00), every digit is new.
   */
  private renderHm(hm: string): void {
    const prev = this.lastHm;
    this.lastHm = hm;
    const animate = !!prev && prev !== hm;
    const sameShape = prev.length === hm.length;
    const run = (text: string, offset: number): (string | HTMLElement)[] =>
      [...text].map((ch, i) => {
        if (!animate || (sameShape && prev[offset + i] === ch)) return ch;
        const s = document.createElement('span');
        s.className = 'clock__digit is-new';
        s.textContent = ch;
        return s;
      });
    const m = /^(\d+)(\D)(\d+)$/.exec(hm);
    if (m) {
      const colon = document.createElement('span');
      colon.className = 'clock__colon';
      colon.textContent = m[2]!;
      this.hm.replaceChildren(...run(m[1]!, 0), colon, ...run(m[3]!, m[1]!.length + m[2]!.length));
    } else {
      this.hm.textContent = hm;
    }
  }

  /** Burn-in protection: move to a new tiny offset; CSS animates it over 3 s. */
  private drift(): void {
    const { x, y } = driftOffset(12);
    // Set on the app root so every piece of on-screen text (clock, weather) moves together.
    const target = this.root.closest<HTMLElement>('.app') ?? this.root;
    target.style.setProperty('--drift-x', `${x}px`);
    target.style.setProperty('--drift-y', `${y}px`);
  }
}
