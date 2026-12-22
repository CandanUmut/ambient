import { describe, expect, it } from 'vitest';
import { rampTo, rampValue } from '../../src/audio/engine';

/** An AudioParam as Firefox behaves: `value` never reflects a fade in progress. */
function fakeParam() {
  const events: [kind: string, value: number, at: number][] = [];
  const param = {
    value: 0,
    cancelScheduledValues: (t: number) => {
      while (events.length && events[events.length - 1]![2] >= t) events.pop();
    },
    setValueAtTime: (v: number, t: number) => events.push(['set', v, t]),
    linearRampToValueAtTime: (v: number, t: number) => events.push(['ramp', v, t]),
  };
  return { param: param as unknown as AudioParam, events };
}

describe('volume fades', () => {
  it('follow an equal-power curve and end exactly on target', () => {
    const { param, events } = fakeParam();
    rampTo(param, { currentTime: 10 } as BaseAudioContext, 0.8, 2);
    expect(events[0]).toEqual(['set', 0, 10]);
    expect(events.at(-1)).toEqual(['ramp', 0.8, 12]);
    const up = { from: 0, to: 1, start: 0, seconds: 1 };
    const down = { from: 1, to: 0, start: 0, seconds: 1 };
    for (const t of [0.1, 0.5, 0.9]) {
      expect(rampValue(up, t) ** 2 + rampValue(down, t) ** 2).toBeCloseTo(1);
    }
  });

  it('can be interrupted at any moment, and carry on from the level that is heard', () => {
    const { param, events } = fakeParam();
    rampTo(param, { currentTime: 0 } as BaseAudioContext, 1, 30);
    rampTo(param, { currentTime: 15 } as BaseAudioContext, 0, 30);
    const restart = events.find((e) => e[0] === 'set' && e[2] === 15)!;
    expect(restart[1]).toBeCloseTo(Math.SQRT1_2);
    expect(events.at(-1)).toEqual(['ramp', 0, 45]);
    expect(events.every((e, i) => i === 0 || e[2] >= events[i - 1]![2])).toBe(true);
  });
});
