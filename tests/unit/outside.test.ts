import { describe, expect, it } from 'vitest';
import type { Reading } from '../../src/weather/weather';
import { matchOutside } from '../../src/weather/outside';
import { loadScenes } from '../../src/scenes';

const at = (h: number, m = 0) => new Date(2026, 11, 22, h, m);
const reading = (code: number, extra: Partial<Reading> = {}): Reading => ({
  temp: 5,
  code,
  isDay: true,
  at: 0,
  sunrise: at(8).getTime(),
  sunset: at(16, 30).getTime(),
  ...extra,
});

describe('Outside now', () => {
  it('falling water wins over the light, day or night', () => {
    expect(matchOutside(at(12), reading(73)).scene).toBe('snow');
    expect(matchOutside(at(23), reading(86)).scene).toBe('snow');
    expect(matchOutside(at(12), reading(61)).scene).toBe('rain');
    expect(matchOutside(at(12), reading(53)).scene).toBe('rain');
    expect(matchOutside(at(3), reading(95))).toEqual({
      scene: 'rain',
      why: 'There’s a storm outside',
    });
  });

  it('follows the real sun through a dry day', () => {
    const dry = reading(1);
    const day = [
      [4, 0, 'fireplace'],
      [8, 10, 'sky'],
      [12, 0, 'lake'],
      [16, 0, 'sky'],
      [17, 25, 'ocean'],
      [19, 0, 'fireplace'],
    ] as const;
    for (const [h, m, scene] of day) expect(matchOutside(at(h, m), dry).scene).toBe(scene);
  });

  it('keeps the bright lake for clear days', () => {
    expect(matchOutside(at(12), reading(0)).scene).toBe('lake');
    expect(matchOutside(at(12), reading(3)).scene).toBe('forest');
    expect(matchOutside(at(12), reading(45)).scene).toBe('forest');
  });

  it('shows the moon on a clear night, and lights the fire on any other', () => {
    expect(matchOutside(at(22), reading(0)).scene).toBe('moon');
    expect(matchOutside(at(22), reading(3)).scene).toBe('fireplace');
    expect(matchOutside(at(22), null).scene).toBe('fireplace');
  });

  it('uses the hour alone when there is no reading, or one without the sun times', () => {
    expect(matchOutside(at(13), null).scene).toBe('forest');
    expect(matchOutside(at(19), null).scene).toBe('sky');
    expect(matchOutside(at(20), null).scene).toBe('ocean');
    expect(matchOutside(at(1), null).scene).toBe('fireplace');
    const old = reading(3, { sunrise: undefined, sunset: undefined });
    expect(matchOutside(at(13), old).scene).toBe('forest');
  });

  it('only ever names scenes that exist', () => {
    const ids = loadScenes().map((s) => s.id);
    for (let h = 0; h < 24; h++) {
      for (const code of [0, 3, 45, 55, 65, 75, 82, 86, 99]) {
        expect(ids).toContain(matchOutside(at(h), reading(code)).scene);
      }
    }
  });
});
