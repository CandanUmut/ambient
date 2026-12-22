import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Clock } from '../../src/clock/clock';

function mount(): HTMLElement {
  document.body.innerHTML = `<div id="clock"><time class="clock__time"><span class="clock__hm"></span><span class="clock__side"><span class="clock__period"></span><span class="clock__ss"></span></span></time><p class="clock__date"></p></div>`;
  return document.getElementById('clock')!;
}

describe('Clock scheduling', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('updates exactly at the next minute boundary, not before', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 9, 41, 30, 500));
    const root = mount();
    const clock = new Clock(root, { hour12: false, seconds: false, date: true });
    clock.start();
    const hm = root.querySelector('.clock__hm')!;
    expect(hm.textContent).toBe('09:41');
    vi.advanceTimersByTime(29_000); // 9:41:59.5
    expect(hm.textContent).toBe('09:41');
    vi.advanceTimersByTime(600); // 9:42:00.1 (+20 ms margin)
    expect(hm.textContent).toBe('09:42');
    vi.advanceTimersByTime(60_000 * 60);
    expect(hm.textContent).toBe('10:42');
    clock.stop();
  });

  it('ticks every second when seconds are shown and hides the date when asked', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 23, 59, 58, 900));
    const root = mount();
    const clock = new Clock(root, { hour12: true, seconds: true, date: false });
    clock.start();
    expect(root.querySelector('.clock__ss')!.textContent).toBe('58');
    expect((root.querySelector('.clock__date') as HTMLElement).hidden).toBe(true);
    vi.advanceTimersByTime(200); // 23:59:59.1
    expect(root.querySelector('.clock__ss')!.textContent).toBe('59');
    vi.advanceTimersByTime(1000);
    expect(root.querySelector('.clock__hm')!.textContent).toBe('12:00');
    expect(root.querySelector('.clock__period')!.textContent).toBe('AM');
    clock.stop();
  });

  it('moves for burn-in protection every 5 minutes', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 9, 0, 0));
    const root = mount();
    const clock = new Clock(root, { hour12: true, seconds: false, date: true });
    clock.start();
    expect(root.style.getPropertyValue('--drift-x')).toBe('');
    vi.advanceTimersByTime(5 * 60_000);
    expect(root.style.getPropertyValue('--drift-x')).toMatch(/^-?\d+px$/);
    clock.stop();
  });

  it('keeps the colon element across seconds and settles only the changed digits', () => {
    vi.setSystemTime(new Date(2026, 11, 20, 9, 58, 58, 900));
    const root = mount();
    const clock = new Clock(root, { hour12: true, seconds: true, date: false });
    clock.start();
    const hm = root.querySelector('.clock__hm')!;
    const colon = hm.querySelector('.clock__colon');
    expect(hm.querySelectorAll('.is-new')).toHaveLength(0); // first paint: no animation
    vi.advanceTimersByTime(1000); // 9:58:59.9: a new second, same minute
    expect(hm.querySelector('.clock__colon')).toBe(colon);
    vi.advanceTimersByTime(1000); // 9:59: only the last digit is new
    expect([...hm.querySelectorAll('.is-new')].map((e) => e.textContent)).toEqual(['9']);
    vi.advanceTimersByTime(60_000); // 10:00: the hour gains a digit, so every digit is new
    expect(hm.textContent).toBe('10:00');
    expect(hm.querySelectorAll('.is-new')).toHaveLength(4);
    clock.stop();
  });
});
