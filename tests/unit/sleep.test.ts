import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BURN_MS, burnAt, SleepTimer } from '../../src/sleep';

describe('sleep timer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('leaves the room alone until the last ten minutes, then sinks evenly', () => {
    expect(burnAt(BURN_MS * 3)).toEqual({ dim: 0, sound: 1 });
    expect(burnAt(BURN_MS)).toEqual({ dim: 0, sound: 1 });
    expect(burnAt(BURN_MS / 2).dim).toBeCloseTo(0.3);
    expect(burnAt(BURN_MS / 2).sound).toBeCloseTo(0.7);
    expect(burnAt(-5)).toEqual(burnAt(0));
  });

  it('counts down, then ends once', () => {
    const tick = vi.fn();
    const end = vi.fn();
    const t = new SleepTimer(tick, end);
    expect(t.minutesLeft).toBe(0);
    t.set(30);
    expect(t.minutesLeft).toBe(30);
    expect(t.share).toBe(1);
    vi.advanceTimersByTime(15 * 60_000);
    expect(t.minutesLeft).toBe(15);
    expect(t.share).toBeCloseTo(0.5);
    expect(end).not.toHaveBeenCalled();
    vi.advanceTimersByTime(15 * 60_000);
    expect(end).toHaveBeenCalledTimes(1);
    expect(t.armed).toBe(false);
    vi.advanceTimersByTime(60 * 60_000);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('can be changed and turned off', () => {
    const tick = vi.fn();
    const end = vi.fn();
    const t = new SleepTimer(tick, end);
    t.set(30);
    t.set(60);
    expect(t.minutes).toBe(60);
    t.set(0);
    expect(tick).toHaveBeenLastCalledWith(null);
    vi.advanceTimersByTime(2 * 3600_000);
    expect(end).not.toHaveBeenCalled();
  });
});
