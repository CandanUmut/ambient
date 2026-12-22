/**
 * The sleep timer burns down like a fire: nothing changes until the last ten minutes, then the
 * light and the sound sink a little each minute, and at the end both fade out.
 */
export const BURN_MS = 10 * 60_000;
/** What the picture dims to, and the share of the volume that is left, as the timer ends. */
export const LAST_DIM = 0.6;
const LAST_SOUND = 0.4;
const TICK_MS = 30_000;

export interface Burn {
  /** Extra darkness over the picture, 0 – LAST_DIM. */
  dim: number;
  /** Multiplies the volume, 1 – LAST_SOUND. */
  sound: number;
}

/** How far the last ten minutes have come, `left` ms before the end. */
export function burnAt(left: number): Burn {
  const p = Math.min(1, Math.max(0, 1 - left / BURN_MS));
  return { dim: LAST_DIM * p, sound: 1 - (1 - LAST_SOUND) * p };
}

export class SleepTimer {
  private end = 0;
  private total = 0;
  private timer = 0;

  /** `onTick` runs when the timer is set, twice a minute, and when it is cleared (left = null). */
  constructor(
    private readonly onTick: (left: number | null) => void,
    private readonly onEnd: () => void,
  ) {}

  get armed(): boolean {
    return this.end > 0;
  }

  /** Whole minutes to go, or 0 when it is off. */
  get minutesLeft(): number {
    return this.armed ? Math.max(1, Math.ceil((this.end - Date.now()) / 60_000)) : 0;
  }

  /** 1 when just set, 0 at the end: the height of the flame. */
  get share(): number {
    return this.armed ? Math.min(1, Math.max(0, (this.end - Date.now()) / this.total)) : 0;
  }

  /** The length it was set to, in minutes. */
  get minutes(): number {
    return this.armed ? Math.round(this.total / 60_000) : 0;
  }

  set(minutes: number): void {
    window.clearTimeout(this.timer);
    this.total = minutes * 60_000;
    this.end = minutes > 0 ? Date.now() + this.total : 0;
    if (this.armed) this.tick();
    else this.onTick(null);
  }

  /** Re-reads the clock (after the device slept, timers can be late). */
  readonly tick = (): void => {
    window.clearTimeout(this.timer);
    if (!this.armed) return;
    const left = this.end - Date.now();
    if (left <= 0) {
      this.end = 0;
      this.onEnd();
      return;
    }
    this.timer = window.setTimeout(this.tick, Math.min(TICK_MS, left));
    this.onTick(left);
  };
}
