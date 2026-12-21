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
