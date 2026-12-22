import { describe, expect, it } from 'vitest';
import { formatMoment, parseMoment } from '../../src/moment';

const ids = ['fireplace', 'rain', 'snow'];

describe('moments in the address', () => {
  it('round-trips a scene, with and without a blended sound', () => {
    for (const m of [
      { scene: 'snow', blend: '' },
      { scene: 'fireplace', blend: 'rain' },
    ]) {
      expect(parseMoment(formatMoment(m), ids)).toEqual(m);
    }
    expect(formatMoment({ scene: 'rain', blend: 'rain' })).toBe('#rain');
  });

  it('accepts an escaped plus and ignores anything it does not know', () => {
    expect(parseMoment('#fireplace%2Brain', ids)).toEqual({ scene: 'fireplace', blend: 'rain' });
    expect(parseMoment('#fireplace+nope', ids)).toEqual({ scene: 'fireplace', blend: '' });
    for (const bad of ['', '#', '#nope', '#snow/../x', '#<b>', '#toString']) {
      expect(parseMoment(bad, ids)).toBeNull();
    }
  });
});
