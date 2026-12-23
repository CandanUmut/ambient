import { expect, test, type Page } from '@playwright/test';
import { currentScene, seed, seedPlace, sky, stored, trackAudio } from './helpers';

// The seams between features: following, links, sleep, sound and a page nobody is looking at.

const setHidden = (page: Page, hidden: boolean) =>
  page.evaluate((h) => {
    const set = (k: string, value: unknown) =>
      Object.defineProperty(document, k, { value, configurable: true });
    set('visibilityState', h ? 'hidden' : 'visible');
    set('hidden', h);
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);

test('a link wins over Outside now, even to the scene last played', async ({ page }) => {
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(73, 8, 16) }));
  await seedPlace(page, { temp: -2, code: 73, isDay: true, at: Date.now() });
  await seed(page, { visited: true, scene: 'rain', follow: true });
  await page.goto('./#rain');
  await page.waitForTimeout(800);
  expect(await currentScene(page)).toContain('/rain/');
  expect(new URL(page.url()).hash).toBe('#rain');
});

test('turning on Outside now opens the arch; only later changes drift in', async ({ page }) => {
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(73, 8, 16) }));
  await seedPlace(page, { temp: -2, code: 73, isDay: true, at: Date.now() });
  await seed(page, { visited: true, scene: 'fireplace' });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('switch', { name: /Outside now/ }).check();
  await expect.poll(() => currentScene(page)).toContain('/snow/');
  const ms = await page.evaluate(() => {
    const layers = document.querySelectorAll<HTMLElement>('.layer');
    return parseFloat(layers[layers.length - 1]!.style.transitionDuration || '0');
  });
  expect(ms).toBeLessThan(4000);
});

test('a location refused late interrupts nothing', async ({ page }) => {
  await page.addInitScript(() => {
    navigator.geolocation.getCurrentPosition = (_ok, no) =>
      void window.addEventListener('refuse', () => no?.({ code: 1 } as GeolocationPositionError));
  });
  await seed(page, { visited: true });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('switch', { name: /Outside now/ }).check();
  await page.locator('[data-scene="ocean"]').click(); // changed my mind
  await page.evaluate(() => window.dispatchEvent(new Event('refuse')));
  await page.waitForTimeout(700);
  await expect(page.locator('#settings')).toBeHidden();
  await expect(page.locator('#toast')).not.toContainText('Following the hour');
  expect(await currentScene(page)).toContain('/ocean/');
});

test('the click that wakes the room does not press what is under it', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
  await seed(page, { visited: true, weather: false, sound: true, keepControls: true });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('radio', { name: '30 minutes' }).check();
  await page.keyboard.press('Escape');
  await page.clock.runFor(30 * 60_000 + 1000);
  await expect(page.locator('#app')).toHaveAttribute('data-asleep', '');
  const box = (await page.locator('#btn-sound').boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.locator('#app')).not.toHaveAttribute('data-asleep', '');
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
  expect(await stored(page)).toMatchObject({ sound: true });
  await page.locator('#btn-sound').click(); // the next one does
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
});

test('opened in a background tab: once sound plays, nothing asks for it', async ({ page }) => {
  await trackAudio(page);
  await page.addInitScript(() => {
    Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
  });
  await seed(page, { visited: true, weather: false, sound: true });
  await page.goto('./');
  await page.waitForTimeout(800);
  await setHidden(page, false);
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-label', 'Sound on');
  await expect(page.locator('#hint')).toBeHidden();
});

test('the sky changes behind another tab: no fade from black on return', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 12, 0, 0) });
  let code = 61;
  await page.route('https://api.open-meteo.com/**', (r) => r.fulfill({ json: sky(code, 8, 16) }));
  await seedPlace(page);
  await seed(page, { visited: true, follow: true });
  await page.goto('./');
  await expect.poll(() => currentScene(page)).toContain('/rain/');
  await setHidden(page, true);
  code = 73;
  await page.clock.runFor(95 * 60_000);
  await expect.poll(() => currentScene(page)).toContain('/snow/');
  await expect(page.locator('.layer').last()).toHaveCSS('opacity', '1');
});

test('choosing Off from the flame leaves the keyboard somewhere useful', async ({ page }) => {
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('radio', { name: '30 minutes' }).check();
  await page.keyboard.press('Escape');
  await page.locator('#btn-sleep').focus();
  await page.keyboard.press('Enter');
  await page.getByRole('radio', { name: 'Off' }).check();
  await page.keyboard.press('Escape');
  await expect(page.locator('#btn-scenes')).toBeFocused();
});

test('choosing the same sleep length again starts it over', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  const thirty = page.locator('.seg__opt:has(input[value="30"])').last();
  await thirty.click();
  await page.clock.runFor(20 * 60_000);
  await expect(page.locator('#btn-sleep')).toHaveText('10 min');
  await thirty.click();
  await expect(page.locator('#btn-sleep')).toHaveText('30 min');
});

test('adding a sound while it is quiet turns the sound on', async ({ page }) => {
  await seed(page, { visited: true, weather: false, sound: false });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('button', { name: 'Rain', exact: true }).click();
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
});

test('long after the light is out the arch closes; waking opens it again', async ({ page }) => {
  await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-scenes').click();
  await page.getByRole('radio', { name: '30 minutes' }).check();
  await page.keyboard.press('Escape');
  await page.clock.runFor(30 * 60_000 + 1000);
  await page.clock.runFor(61_000);
  const app = page.locator('#app');
  const clip = () => page.locator('#stage').evaluate((e) => getComputedStyle(e).clipPath);
  await expect(app).toHaveAttribute('data-closed', '');
  expect(await clip()).toMatch(/^inset\(/);
  await page.mouse.click(400, 300);
  await expect(app).not.toHaveAttribute('data-closed', '');
  await page.clock.runFor(2500);
  expect(await clip()).toBe('none');
  await expect(page.locator('#bar')).toBeVisible();
  await expect(page.locator('.clock-frame')).toHaveCSS('opacity', '1');
});

for (const [width, height, size, touch] of [
  [1440, 900, 'l', false],
  [1280, 720, 'm', false],
  [1024, 768, 'l', false],
  [844, 390, 'm', true],
] as const) {
  test(`the bar never covers the date (${width}×${height}, ${size})`, async ({ browser }) => {
    const context = await browser.newContext({
      viewport: { width, height },
      hasTouch: touch,
      isMobile: touch,
    });
    const page = await context.newPage();
    await page.clock.install({ time: new Date(2026, 8, 23, 14, 5) }); // a long date
    await seed(page, {
      visited: true,
      weather: false,
      sound: true,
      keepControls: true,
      clockSize: size,
      scene: 'lake', // a long name
    });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    await page.getByRole('radio', { name: '60 minutes' }).check({ force: true });
    await page.keyboard.press('Escape');
    const apart = () =>
      page.evaluate(() => {
        const text = document.createRange();
        text.selectNodeContents(document.querySelector('.clock__date')!);
        const a = text.getBoundingClientRect();
        const b = document.getElementById('bar')!.getBoundingClientRect();
        return a.width > 0 && (a.right + 8 < b.left || a.bottom < b.top);
      });
    await expect(page.locator('#btn-sleep')).toBeVisible();
    await expect.poll(apart).toBe(true);
    await page.waitForTimeout(900); // and once everything has settled
    expect(await apart()).toBe(true);
    await context.close();
  });
}
