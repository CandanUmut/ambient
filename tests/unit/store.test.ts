import { describe, expect, it } from 'vitest';
import { DEFAULTS, loadSettings, sanitize, saveSettings } from '../../src/store';

describe('settings store', () => {
  it('uses safe defaults: 12h, no seconds, date on, sound off', () => {
    const s = loadSettings({ getItem: () => null });
    expect(s).toEqual(DEFAULTS);
    expect(s.hour12).toBe(true);
    expect(s.seconds).toBe(false);
    expect(s.date).toBe(true);
    expect(s.sound).toBe(false);
  });

  it('falls back to defaults on corrupt JSON or throwing storage', () => {
    expect(loadSettings({ getItem: () => '{nope' })).toEqual(DEFAULTS);
    expect(
      loadSettings({
        getItem: () => {
          throw new Error('SecurityError');
        },
      }),
    ).toEqual(DEFAULTS);
    expect(loadSettings(null)).toEqual(DEFAULTS);
  });

  it('keeps valid fields and rejects invalid ones individually', () => {
    const s = sanitize({ hour12: false, dim: 5, volume: 0.3, clockSize: 'xl', scene: 'rain' });
    expect(s.hour12).toBe(false);
    expect(s.dim).toBe(DEFAULTS.dim);
    expect(s.volume).toBe(0.3);
    expect(s.clockSize).toBe(DEFAULTS.clockSize);
    expect(s.scene).toBe('rain');
  });

  it('round-trips through storage and survives quota errors', () => {
    const mem = new Map<string, string>();
    const storage = {
      getItem: (k: string) => mem.get(k) ?? null,
      setItem: (k: string, v: string) => void mem.set(k, v),
    };
    const s = { ...DEFAULTS, sound: true, volume: 0.42, clockPosition: 'top-left' as const };
    expect(saveSettings(s, storage)).toBe(true);
    expect(loadSettings(storage)).toEqual(s);
    expect(
      saveSettings(s, {
        setItem: () => {
          throw new Error('QuotaExceededError');
        },
      }),
    ).toBe(false);
  });

  it('validates appearance fields', () => {
    expect(sanitize({ textColor: '#AABBCC' }).textColor).toBe('#AABBCC');
    expect(sanitize({ textColor: 'scene' }).textColor).toBe('scene');
    expect(sanitize({ textColor: 'red' }).textColor).toBe('scene');
    expect(sanitize({ textColor: 'url(x)' }).textColor).toBe('scene');
    expect(sanitize({ typeface: 'serif' }).typeface).toBe('serif');
    expect(sanitize({ typeface: 'comic' }).typeface).toBe(DEFAULTS.typeface);
    expect(sanitize({ weight: 'regular', showClock: false }).showClock).toBe(false);
  });
});
