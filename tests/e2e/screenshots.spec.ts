import { type Page, test } from '@playwright/test';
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

/** A fixed weather reading (no network) so the quiet line shows in the shots. */
async function withWeather(page: Page): Promise<void> {
  await page.route('https://api.open-meteo.com/**', (route) =>
    route.fulfill({ json: { current: { temperature_2m: 7.4, weather_code: 3, is_day: 0 } } }),
  );
  await page.addInitScript(() => {
    localStorage.setItem(
      'hearth:weather',
      JSON.stringify({
        lat: 51.51,
        lon: -0.13,
        name: 'London, England, United Kingdom',
        reading: { temp: 7.4, code: 3, isDay: false, at: Date.now() },
      }),
    );
  });
}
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
        await withWeather(page);
        await seed(page, { visited: true, tempUnit: 'c', scene: scene.id });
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

test.describe('bright scenes, other positions', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  for (const id of ['forest', 'lake', 'sky', 'snow', 'moon']) {
    for (const pos of ['top-left', 'center'] as const) {
      test(`${id} ${pos}`, async ({ page }) => {
        await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
        await page.clock.resume();
        await withWeather(page);
        await seed(page, {
          visited: true,
          tempUnit: 'c',
          scene: id,
          clockPosition: pos,
        });
        await page.goto('./');
        await videoPlaying(page);
        await page.evaluate(() => (document.getElementById('app')!.dataset.controls = 'hidden'));
        await page.waitForTimeout(1500);
        await page.screenshot({ path: `${OUT}/${id}-laptop-1440-${pos}.jpg`, quality: 82 });
      });
    }
  }
});

test.describe('faces and formats', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  const looks = [
    { name: 'modern', set: { typeface: 'modern', weight: 'thin' } },
    { name: 'geometric', set: { typeface: 'geometric', weight: 'light' } },
    { name: 'mono-24h-seconds', set: { typeface: 'mono', hour12: false, seconds: true } },
  ];
  for (const look of looks) {
    test(`face ${look.name}`, async ({ page }) => {
      await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 7) });
      await page.clock.resume();
      await withWeather(page);
      await seed(page, {
        visited: true,
        tempUnit: 'c',
        scene: 'ocean',
        ...look.set,
      });
      await page.goto('./');
      await videoPlaying(page);
      await page.evaluate(() => (document.getElementById('app')!.dataset.controls = 'hidden'));
      await page.waitForTimeout(1500);
      await page.screenshot({ path: `${OUT}/face-${look.name}-laptop.jpg`, quality: 82 });
    });
  }

  test('title card in the corner of the clock', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
    await page.clock.resume();
    await seed(page, { visited: true, weather: false, clockPosition: 'top-left' });
    await page.goto('./');
    await videoPlaying(page);
    await page.keyboard.press('2');
    await page.waitForTimeout(1200);
    await page.screenshot({ path: `${OUT}/title-card-top-left-laptop.jpg`, quality: 82 });
  });
});

test.describe('panels', () => {
  test.use({ viewport: { width: 1440, height: 900 } });
  test('laptop settings, appearance, weather, about and scene tray', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
    await page.clock.resume();
    await withWeather(page);
    await seed(page, { visited: true, tempUnit: 'c', scene: 'fireplace' });
    await page.goto('./');
    await videoPlaying(page);
    await page.locator('#btn-scenes').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/panel-scenes-laptop.jpg`, quality: 82 });
    await page.locator('#btn-settings').click();
    await page.waitForTimeout(600);
    await page.screenshot({ path: `${OUT}/panel-settings-laptop.jpg`, quality: 82 });
    const sheet = page.locator('#settings');
    for (const [name, file] of [
      ['Appearance', 'appearance'],
      ['Weather', 'weather'],
      ['Quality and motion', 'picture'],
      ['About Hearth', 'about'],
    ] as const) {
      await sheet.getByRole('button', { name: new RegExp(`^${name}`) }).click();
      await page.waitForTimeout(500);
      await page.screenshot({ path: `${OUT}/panel-${file}-laptop.jpg`, quality: 82 });
      await sheet.locator('.view:not([hidden]) .btn--back').click();
      await page.waitForTimeout(300);
    }
  });

  test('first-run welcome', async ({ page }) => {
    await page.goto('./');
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}/welcome-laptop.jpg`, quality: 82 });
  });
});

test.describe('tablet panels', () => {
  test.use({ viewport: { width: 800, height: 1280 }, hasTouch: true, isMobile: true });
  test('tablet settings sheet and appearance preview', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
    await page.clock.resume();
    await withWeather(page);
    await seed(page, { visited: true, tempUnit: 'c', scene: 'rain' });
    await page.goto('./');
    await videoPlaying(page);
    await page.locator('#btn-settings').tap();
    await page.waitForTimeout(700);
    await page.screenshot({ path: `${OUT}/panel-settings-tablet.jpg`, quality: 82 });
    await page
      .locator('#settings')
      .getByRole('button', { name: /^Appearance/ })
      .tap();
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/panel-appearance-tablet.jpg`, quality: 82 });
  });

  test('tablet welcome', async ({ page }) => {
    await page.goto('./');
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}/welcome-tablet.jpg`, quality: 82 });
  });
});

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  test('phone welcome, scene picker and snow', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 41, 0) });
    await page.clock.resume();
    await withWeather(page);
    await page.goto('./');
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}/welcome-phone.jpg`, quality: 82 });
    await page.locator('#begin-quiet').tap();
    await page.waitForTimeout(2600);
    await page.locator('#btn-scenes').tap();
    await page.waitForTimeout(600);
    await page.locator('.blend .seg__opt').nth(1).tap();
    await page.getByRole('button', { name: 'Rain', exact: true }).tap();
    await page.waitForTimeout(4500);
    await page.screenshot({ path: `${OUT}/panel-scenes-phone.jpg`, quality: 82 });
    await page.locator('[data-scene="snow"]').tap();
    await page.waitForTimeout(6500);
    await page.evaluate(() => (document.getElementById('app')!.dataset.controls = 'hidden'));
    await page.waitForTimeout(900);
    await page.screenshot({ path: `${OUT}/snow-phone.jpg`, quality: 82 });
  });
});
