import { expect, test, type Page } from '@playwright/test';
import { currentScene, seed, seedPlace, sky, stored } from './helpers';

// The sky outside: the one-time question about the weather, and "Outside now" in Settings.

const lisbon = (page: Page) =>
  page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(61, 8, 17, 17.6) }));

test('the weather is asked about once, a while after the place opens', async ({
  page,
  context,
}) => {
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 38.7223, longitude: -9.1393 });
  await lisbon(page);
  await seed(page, { visited: true, tempUnit: 'c' });
  await page.goto('./');
  const ask = page.locator('#ask');
  await page.waitForTimeout(1500);
  await expect(ask).toBeHidden(); // never on load
  await expect(ask).toBeVisible({ timeout: 12_000 });
  await ask.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('.weather__temp')).toHaveText('18°');
  await expect(ask).toBeHidden();
  await expect.poll(() => stored(page)).toMatchObject({ weatherAsked: true });
});

test('“No thanks” is an answer, and the question does not come back', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await seed(page, { visited: true });
  await page.goto('./');
  await page.clock.runFor(9000);
  await page.locator('#ask-no').click();
  await expect.poll(() => stored(page)).toMatchObject({ weatherAsked: true, weather: false });
  await page.clock.runFor(1000);
  await expect(page.locator('#ask')).toBeHidden();
  await page.reload();
  await page.clock.runFor(20_000);
  await expect(page.locator('#ask')).toBeHidden();
});

test('a first visit is asked too, and choosing a city leads to the search', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await page.goto('./');
  await page.clock.runFor(12_000);
  await expect(page.locator('#ask')).toBeHidden(); // not over the welcome
  await page.locator('#begin-quiet').click();
  await page.clock.runFor(9000);
  await page.locator('#ask-city').click();
  await page.clock.runFor(600);
  await expect(page.locator('#settings input[type="search"]')).toBeFocused();
});

test('Outside now can be found, and changed, in Settings', async ({ page }) => {
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(73, 8, 16) }));
  await seedPlace(page, { temp: -2, code: 73, isDay: true, at: Date.now() });
  await seed(page, { visited: true, scene: 'fireplace' });
  await page.goto('./');
  await page.locator('#btn-settings').click();
  const toggle = page.locator('#settings').getByRole('switch', { name: /Outside now/ });
  await toggle.check();
  await expect.poll(() => currentScene(page)).toContain('/snow/');
  await expect(page.locator('#settings')).toContainText('Snow in Oslo');
  await expect(page.locator('#settings')).toBeVisible();
  // The picker shows the same switch in the same state.
  await page.locator('#btn-scenes').click();
  await expect(page.locator('#outside')).toBeChecked();
  await page.locator('#btn-settings').click();
  await toggle.uncheck();
  await expect.poll(() => stored(page)).toMatchObject({ follow: false });
});

test('a first visit at night starts in full light, then dims', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 23, 0, 0) });
  await page.goto('./');
  const dim = () =>
    page.evaluate(() => Number(document.getElementById('app')!.style.getPropertyValue('--dim')));
  expect(await dim()).toBe(0);
  await page.locator('#begin-quiet').click();
  await page.clock.runFor(30_000);
  expect(await dim()).toBe(0);
  await page.clock.runFor(31_000);
  expect(await dim()).toBeCloseTo(0.4);
});

for (const [w, height] of [
  [844, 390],
  [1024, 768],
] as const) {
  test(`touch, ${w}×${height}: the bar keeps clear of the text`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width: w, height },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(61, 8, 16) }));
    await seedPlace(page);
    await seed(page, { visited: true, sound: true });
    await page.goto('./');
    await expect(page.locator('.weather__cond')).toHaveText('Light rain');
    const text = (await page.locator('#clock').boundingBox())!;
    const bar = (await page.locator('#bar').boundingBox())!;
    expect(bar.x).toBeGreaterThan(text.x + text.width);
    expect(bar.x + bar.width).toBeLessThanOrEqual(w);
    await context.close();
  });
}
