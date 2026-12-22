import { describe, expect, it } from 'vitest';
import { driftOffset, formatTime, msUntilNext } from '../../src/clock/format';

const d = new Date(2026, 11, 20, 21, 5, 7); // Sun 20 Dec 2026, 21:05:07 local

describe('formatTime', () => {
  it('formats 12-hour time with a day period', () => {
    const t = formatTime(d, true, 'en-US');
    expect(t.hm).toBe('9:05');
    expect(t.period).toBe('PM');
    expect(t.ss).toBe('07');
  });

  it('formats 24-hour time with two-digit hours and no period', () => {
    const t = formatTime(new Date(2026, 0, 2, 7, 4), false, 'en-US');
    expect(t.hm).toBe('07:04');
    expect(t.period).toBe('');
  });

  it('shows 12 for midnight and noon in 12-hour time', () => {
    expect(formatTime(new Date(2026, 0, 1, 0, 0), true, 'en-US').hm).toBe('12:00');
    expect(formatTime(new Date(2026, 0, 1, 12, 0), true, 'en-US').hm).toBe('12:00');
    expect(formatTime(new Date(2026, 0, 1, 0, 0), false, 'en-US').hm).toBe('00:00');
  });

  it('formats the date in long form', () => {
    expect(formatTime(d, true, 'en-US').date).toBe('Sunday, December 20');
  });

  it('names the part of the day in English, and leaves other languages alone', () => {
    const shown = (h: number, locale: string) =>
      formatTime(new Date(2026, 11, 22, h), true, locale).dateShown;
    expect(shown(6, 'en-US')).toBe('Tuesday morning, December 22');
    expect(shown(13, 'en-US')).toBe('Tuesday afternoon, December 22');
    expect(shown(18, 'en-GB')).toBe('Tuesday evening, 22 December');
    expect(shown(23, 'en-US')).toBe('Tuesday night, December 22');
    // Never "Tuesday night" for the small hours of Tuesday.
    expect(shown(1, 'en-US')).toBe('Early Tuesday, December 22');
    const de = formatTime(d, true, 'de-DE');
    expect(de.dateShown).toBe(de.date);
    expect(de.namesPart).toBe(false);
  });

  it('gives a machine-readable datetime', () => {
    expect(formatTime(d, true, 'en-US').iso).toBe('2026-12-20T21:05');
  });
});

describe('msUntilNext', () => {
  it('waits until the next minute boundary', () => {
    expect(msUntilNext(60_000 * 10 + 59_000, 60_000)).toBe(1000);
    expect(msUntilNext(60_000 * 10 + 1, 60_000)).toBe(59_999);
  });
  it('waits a full unit when exactly on a boundary', () => {
    expect(msUntilNext(120_000, 60_000)).toBe(60_000);
  });
  it('works for seconds', () => {
    expect(msUntilNext(1_250, 1000)).toBe(750);
  });
});

describe('driftOffset', () => {
  it('stays within ±12 px', () => {
    for (let i = 0; i < 500; i++) {
      const { x, y } = driftOffset(12);
      expect(Math.abs(x)).toBeLessThanOrEqual(12);
      expect(Math.abs(y)).toBeLessThanOrEqual(12);
    }
    expect(driftOffset(12, () => 0)).toEqual({ x: -12, y: -12 });
    expect(driftOffset(12, () => 1)).toEqual({ x: 12, y: 12 });
  });
});
