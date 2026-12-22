import type { Page } from '@playwright/test';

/** Records every AudioContext the page creates so tests can check its state. */
export async function trackAudio(page: Page): Promise<void> {
  await page.addInitScript(() => {
    const Orig = window.AudioContext;
    const list: AudioContext[] = [];
    (window as unknown as { __ctxs: AudioContext[] }).__ctxs = list;
    window.AudioContext = class extends Orig {
      constructor(opts?: AudioContextOptions) {
        super(opts);
        list.push(this);
      }
    } as typeof AudioContext;
  });
}

export async function audioState(page: Page): Promise<string | null> {
  return page.evaluate(() => {
    const l = (window as unknown as { __ctxs?: AudioContext[] }).__ctxs ?? [];
    return l.length ? l[l.length - 1]!.state : null;
  });
}

export async function seed(page: Page, settings: Record<string, unknown>): Promise<void> {
  await page.addInitScript((s) => {
    if (!sessionStorage.getItem('seeded')) {
      localStorage.setItem('hearth:v1', JSON.stringify(s));
      sessionStorage.setItem('seeded', '1');
    }
  }, settings);
}

/** Resolves once the visible scene's active <video> is really advancing. */
export async function videoPlaying(page: Page): Promise<void> {
  await page.waitForFunction(
    () => {
      const layers = document.querySelectorAll('.layer');
      const v = layers[layers.length - 1]?.querySelector<HTMLVideoElement>('video.is-active');
      return !!v && !v.paused && v.currentTime > 0.3 && v.readyState >= 3;
    },
    undefined,
    { timeout: 30_000 },
  );
}

export const currentScene = (page: Page) =>
  page.evaluate(() => {
    const layers = document.querySelectorAll<HTMLElement>('.layer');
    return layers[layers.length - 1]?.style.backgroundImage ?? '';
  });

/** The settings as saved. */
export const stored = (page: Page) =>
  page.evaluate(
    () => JSON.parse(localStorage.getItem('hearth:v1') ?? '{}') as Record<string, unknown>,
  );

/** A place for the weather, so nothing has to ask for one. */
export async function seedPlace(page: Page, reading: unknown = null): Promise<void> {
  await page.addInitScript((r) => {
    if (localStorage.getItem('hearth:weather')) return;
    localStorage.setItem(
      'hearth:weather',
      JSON.stringify({ lat: 59.91, lon: 10.75, name: 'Oslo, Norway', reading: r }),
    );
  }, reading);
}

/** An Open-Meteo answer for 20 December 2026, with the sun up between two whole hours. */
export function sky(code: number, rise: number, set: number, temp = 2.4) {
  const at = (h: number) => new Date(2026, 11, 20, h).getTime() / 1000;
  return {
    current: { temperature_2m: temp, weather_code: code, is_day: 1 },
    daily: { sunrise: [at(rise)], sunset: [at(set)] },
  };
}
