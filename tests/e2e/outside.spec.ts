import { expect, test, type Page } from '@playwright/test';
import { currentScene, seed, seedPlace, sky, stored } from './helpers';

// The sky outside: the one-time question about the weather, and "Outside now" in Settings.

const lisbon = (page: Page) =>
  page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(61, 8, 17, 17.6) }));

/** Leaves the page alone long enough for the question to be ready, then reaches for the controls. */
const comeBack = async (page: Page) => {
  await page.clock.runFor(21_000);
  await expect(page.locator('#app')).toHaveAttribute('data-controls', 'hidden');
  await expect(page.locator('#ask')).toBeHidden(); // it never comes by itself
  await page.mouse.move(300, 300);
  await page.mouse.move(340, 320);
};

test('the weather is asked about once, when someone comes back to the controls', async ({
  page,
  context,
}) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await context.grantPermissions(['geolocation']);
  await context.setGeolocation({ latitude: 38.7223, longitude: -9.1393 });
  await lisbon(page);
  await seed(page, { visited: true, tempUnit: 'c' });
  await page.goto('./');
  const ask = page.locator('#ask');
  await comeBack(page);
  await expect(ask).toBeVisible();
  await ask.getByRole('button', { name: 'Use my location' }).click();
  await expect(page.locator('.weather__temp')).toHaveText('18°');
  await page.clock.runFor(1000);
  await expect(ask).toBeHidden();
  await expect.poll(() => stored(page)).toMatchObject({ weatherAsked: true });
});

test('“No thanks” is an answer, and the question does not come back', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await seed(page, { visited: true });
  await page.goto('./');
  await comeBack(page);
  await page.locator('#ask-no').click();
  await expect.poll(() => stored(page)).toMatchObject({ weatherAsked: true, weather: false });
  await page.clock.runFor(1000);
  await expect(page.locator('#ask')).toBeHidden();
  await page.reload();
  await comeBack(page);
  await expect(page.locator('#ask')).toBeHidden();
});

for (const key of ['Escape', 'h']) {
  test(`the weather question leaves with ${key}`, async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
    await seed(page, { visited: true });
    await page.goto('./');
    await page.mouse.click(640, 300);
    await page.clock.runFor(26_000);
    await page.mouse.move(500, 300);
    await page.mouse.move(540, 320);
    await expect(page.locator('#ask')).toBeVisible();
    await page.keyboard.press(key);
    await page.clock.runFor(1000);
    await expect(page.locator('#ask')).toBeHidden();
  });
}

test('a first visit is asked too, and choosing a city leads to the search', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await page.goto('./');
  await page.clock.runFor(30_000);
  await page.mouse.move(200, 200);
  await expect(page.locator('#ask')).toBeHidden(); // not over the welcome
  await page.locator('#begin-quiet').click();
  await comeBack(page);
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
  await page.clock.runFor(15_000);
  expect(await dim()).toBe(0);
  await page.clock.runFor(10_000);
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

test('Esc closes a panel opened with the mouse, and the controls still leave', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.mouse.move(400, 100);
  await page.clock.runFor(600);
  await page.keyboard.press('Escape');
  await page.clock.runFor(12_000);
  await expect(page.locator('#app')).toHaveAttribute('data-controls', 'hidden');
  // Someone moving through them by keyboard keeps them.
  await page.keyboard.press('Tab');
  await page.keyboard.press('Tab');
  await page.clock.runFor(12_000);
  await expect(page.locator('#app')).toHaveAttribute('data-controls', 'visible');
});

test('Weather without a place leads to choosing one', async ({ page }) => {
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-settings').click();
  const chip = page.locator('#settings').getByRole('checkbox', { name: 'Weather' });
  await expect(chip).not.toBeChecked();
  await chip.click();
  await expect(page.locator('#settings input[type="search"]')).toBeVisible();
  await page.locator('#settings .view:not([hidden]) .btn--back').click();
  await expect(chip).not.toBeChecked(); // nothing to show yet, so it does not say otherwise
});

test('the clock can be placed with the clock in sight, also on a phone', async ({ browser }) => {
  const context = await browser.newContext({
    viewport: { width: 390, height: 844 },
    hasTouch: true,
    isMobile: true,
  });
  const page = await context.newPage();
  await seed(page, { visited: true, weather: false, autoFullscreen: false });
  await page.goto('./');
  await page.locator('#btn-settings').tap();
  await page.locator('[data-goto="appearance"]').tap();
  const box = async () => (await page.locator('.clock').boundingBox())!;
  await expect(page.locator('.clock-frame')).toHaveCSS('opacity', '1');
  await page.waitForTimeout(700);
  const low = await box();
  await page.locator('#settings').getByRole('radio', { name: 'Top left' }).check({ force: true });
  await expect.poll(async () => (await box()).y).toBeLessThan(low.y - 80);
  // Above the sheet, not behind it.
  const sheetTop = (await page.locator('#settings').boundingBox())!.y;
  expect(low.y + low.height).toBeLessThanOrEqual(sheetTop);
  await context.close();
});
