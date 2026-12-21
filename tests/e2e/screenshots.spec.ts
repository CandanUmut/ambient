import { test } from '@playwright/test';
import { mkdirSync } from 'node:fs';
import scenes from '../../src/scenes.json' with { type: 'json' };
import { seed, videoPlaying } from './helpers';

// Documentation screenshots: every scene on tablet (landscape/portrait) and laptop sizes.
const sizes = [
  { w: 1280, h: 800, touch: true, label: 'tablet-landscape' },
  { w: 800, h: 1280, touch: true, label: 'tablet-portrait' },
  { w: 1920, h: 1200, touch: false, label: 'laptop-1920' },
  { w: 1440, h: 900, touch: false, label: 'laptop-1440' },
];
const OUT = 'docs/screenshots';
mkdirSync(OUT, { recursive: true });

test.describe.configure({ mode: 'serial' });

for (const size of sizes) {
  test.describe(size.label, () => {
    test.use({
      viewport: { width: size.w, height: size.h },
      hasTouch: size.touch,
      isMobile: size.touch,
    });
    for (const scene of scenes.scenes) {
      test(`${scene.id}`, async ({ page }) => {
        await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
        await page.clock.resume();
        await seed(page, { visited: true, scene: scene.id });
        await page.goto('./');
        await videoPlaying(page);
        await page.waitForTimeout(1500);
        await page.screenshot({
          path: `${OUT}/${scene.id}-${size.label}-controls.jpg`,
          quality: 82,
        });
        // Let the controls fade away for the "at rest" view.
        await page.evaluate(() => (document.getElementById('app')!.dataset.controls = 'hidden'));
        await page.waitForTimeout(900);
        await page.screenshot({ path: `${OUT}/${scene.id}-${size.label}.jpg`, quality: 82 });
      });
    }
  });
}

test.describe('panels', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('laptop settings, about and scene tray', async ({ page }) => {
    await seed(page, { visited: true, scene: 'fireplace' });
    await page.goto('./');
    await videoPlaying(page);
    await page.locator('#btn-scenes').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/panel-scenes-laptop.jpg`, quality: 82 });
    await page.locator('#btn-settings').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/panel-settings-laptop.jpg`, quality: 82 });
    await page.getByText('About & credits').click();
    await page.waitForTimeout(300);
    await page.screenshot({ path: `${OUT}/panel-about-laptop.jpg`, quality: 82 });
  });
});

test.describe('tablet panels', () => {
  test.use({ viewport: { width: 800, height: 1280 }, hasTouch: true, isMobile: true });
  test('tablet settings sheet', async ({ page }) => {
    await seed(page, { visited: true, scene: 'rain' });
    await page.goto('./');
    await videoPlaying(page);
    await page.locator('#btn-settings').tap();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/panel-settings-tablet.jpg`, quality: 82 });
  });
});
