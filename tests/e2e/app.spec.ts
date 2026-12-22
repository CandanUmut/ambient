import { expect, test } from '@playwright/test';
import { audioState, currentScene, seed, trackAudio, videoPlaying } from './helpers';

test.describe('Hearth', () => {
  test('first visit: welcome, begin quietly, video plays, sound off', async ({ page }) => {
    await trackAudio(page);
    await page.goto('./');
    await expect(page.locator('.layer').first()).toHaveCSS('background-image', /poster\.webp/);
    await expect(page.locator('#welcome')).toBeVisible();
    await expect(page.locator('.welcome__word')).toHaveText('hearth');
    await expect(page.locator('#begin')).toHaveText('Begin with sound');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await page.locator('#begin-quiet').click();
    await expect(page.locator('#welcome')).toBeHidden();
    await videoPlaying(page);
    await expect(page.locator('.loop').first()).toHaveClass(/is-playing/);
    // Clock shows a real time and the date by default (12-hour).
    await expect(page.locator('.clock__hm')).toHaveText(/^\d{1,2}:\d{2}$/);
    await expect(page.locator('.clock__date')).toBeVisible();
    await expect(page.locator('.clock__period')).toHaveText(/AM|PM/);
    const stored = await page.evaluate(() => localStorage.getItem('hearth:v1'));
    expect(JSON.parse(stored!)).toMatchObject({ visited: true, sound: false });
  });

  test('first visit: "Begin with sound" turns the sound on', async ({ page }) => {
    await trackAudio(page);
    await page.goto('./');
    await page.locator('#begin').click();
    await expect(page.locator('#welcome')).toBeHidden();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    const stored = await page.evaluate(() => localStorage.getItem('hearth:v1'));
    expect(JSON.parse(stored!)).toMatchObject({ visited: true, sound: true });
  });

  test('controls hold while a control has keyboard focus', async ({ page }) => {
    await seed(page, { visited: true });
    await page.goto('./');
    await page.mouse.click(640, 300);
    await page.keyboard.press('Tab');
    await page.waitForTimeout(4600);
    await expect(page.locator('#app')).toHaveAttribute('data-controls', 'visible');
    const focused = await page.evaluate(
      () => document.activeElement?.closest('#controls') !== null,
    );
    expect(focused).toBe(true);
  });

  test('controls auto-hide after 4 s and come back on movement', async ({ page }) => {
    await seed(page, { visited: true });
    await page.goto('./');
    await expect(page.locator('#app')).toHaveAttribute('data-controls', 'visible');
    await page.waitForTimeout(4600);
    await expect(page.locator('#app')).toHaveAttribute('data-controls', 'hidden');
    await page.mouse.move(100, 100);
    await page.mouse.move(300, 200);
    await expect(page.locator('#app')).toHaveAttribute('data-controls', 'visible');
  });

  test('scene switch crossfades to the new scene and is remembered', async ({ page }) => {
    await seed(page, { visited: true });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    await expect(page.locator('#tray')).toBeVisible();
    const cards = page.locator('.card');
    await expect(cards).toHaveCount(6);
    await cards.nth(1).click();
    expect(await currentScene(page)).toContain('/rain/');
    // During the crossfade both layers exist; afterwards only the new one remains.
    await expect(page.locator('.layer')).toHaveCount(1, { timeout: 5000 });
    await videoPlaying(page);
    await page.reload();
    expect(await currentScene(page)).toContain('/rain/');
  });

  test('swiping on the picture changes scene (touch)', async ({ page }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    const swipe = (from: number, to: number) =>
      page.evaluate(
        ([a, b]) => {
          const target = document.querySelector('.clock-frame')!;
          const ev = (type: string, x: number) =>
            new PointerEvent(type, {
              bubbles: true,
              pointerId: 7,
              pointerType: 'touch',
              clientX: x,
              clientY: 400,
            });
          target.dispatchEvent(ev('pointerdown', a!));
          target.dispatchEvent(ev('pointerup', b!));
        },
        [from, to],
      );
    await swipe(900, 500); // left: next scene
    expect(await currentScene(page)).toContain('/rain/');
    await swipe(500, 900); // right: previous
    expect(await currentScene(page)).toContain('/fireplace/');
  });

  test('sleep timer fades out and a tap wakes it', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 22, 0, 0) });
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await sheet.getByRole('button', { name: /^Playback/ }).click();
    await sheet.getByRole('radio', { name: '15', exact: true }).check();
    await expect(sheet.getByText(/dims in 15 min/)).toBeVisible();
    await page.keyboard.press('Escape');
    await page.clock.runFor(15 * 60_000 + 1000);
    await expect(page.locator('#app')).toHaveAttribute('data-asleep', '');
    await page.mouse.click(640, 300);
    await expect(page.locator('#app')).not.toHaveAttribute('data-asleep', '');
  });

  test('still picture holds the frame; night dimming dims after 10 PM', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 23, 30, 0) });
    await seed(page, { visited: true, weather: false, still: true, nightDim: true, dim: 0.1 });
    await page.goto('./');
    await page.waitForTimeout(1500);
    const paused = await page.evaluate(() =>
      [...document.querySelectorAll('video')].every((v) => v.paused),
    );
    expect(paused).toBe(true);
    const dim = await page.evaluate(() =>
      getComputedStyle(document.getElementById('app')!).getPropertyValue('--dim').trim(),
    );
    expect(Number(dim)).toBeCloseTo(0.5);
    await expect(page.locator('#app')).toHaveAttribute('data-light', 'night');
  });

  test('press and hold on the picture hides and brings back the text (touch)', async ({ page }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    const hold = () =>
      page.evaluate(
        () =>
          new Promise<void>((done) => {
            const t = document.querySelector('.clock-frame')!;
            const o = {
              bubbles: true,
              pointerId: 9,
              pointerType: 'touch',
              clientX: 600,
              clientY: 300,
            };
            t.dispatchEvent(new PointerEvent('pointerdown', o));
            window.setTimeout(() => {
              t.dispatchEvent(new PointerEvent('pointerup', o));
              done();
            }, 750);
          }),
      );
    await hold();
    await expect(page.locator('#app')).toHaveAttribute('data-show-clock', 'false');
    await hold();
    await expect(page.locator('#app')).toHaveAttribute('data-show-clock', 'true');
  });

  test('a second sound can be blended under the scene', async ({ page }) => {
    await trackAudio(page);
    await seed(page, { visited: true, weather: false, sound: true });
    await page.goto('./');
    await page.mouse.click(640, 300); // gesture: the scene's own sound starts
    const blendRequest = page.waitForRequest((r) => /\/media\/rain\/audio\./.test(r.url()));
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await sheet.getByRole('button', { name: /^Playback/ }).click();
    // The scene's own sound is not offered.
    await expect(sheet.getByRole('radio', { name: 'Fire' })).toBeHidden();
    await sheet.getByRole('radio', { name: 'Rain' }).check({ force: true });
    await blendRequest;
    await expect(sheet.getByRole('slider', { name: 'Blend level' })).toBeVisible();
    await expect
      .poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem('hearth:v1')))!))
      .toMatchObject({ blend: 'rain' });
  });

  test('lighting the room: the picture rises from dark after Begin', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
    await page.goto('./');
    await page.locator('#begin-quiet').click();
    // Mid-moment the dim layer is well above its resting 0, then it settles back.
    await page.clock.runFor(800);
    const mid = Number(await page.locator('.dim').evaluate((e) => getComputedStyle(e).opacity));
    expect(mid).toBeGreaterThan(0.3);
    await page.clock.runFor(4000);
    await expect(page.locator('.dim')).toHaveCSS('opacity', '0');
  });

  test('a blend saved for the scene on screen can still be cleared', async ({ page }) => {
    await seed(page, { visited: true, weather: false, scene: 'rain', blend: 'rain' });
    await page.goto('./');
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await sheet.getByRole('button', { name: /^Playback/ }).click();
    await sheet.getByRole('radio', { name: 'None' }).check({ force: true });
    await expect
      .poll(async () => JSON.parse((await page.evaluate(() => localStorage.getItem('hearth:v1')))!))
      .toMatchObject({ blend: '' });
    // Back to the main view: focus lands on the Playback link, not on <body>.
    await sheet.locator('.view:not([hidden]) .btn--back').click();
    await expect(sheet.getByRole('button', { name: /^Playback/ })).toBeFocused();
  });

  test('sound toggle starts Web Audio and remembers the choice', async ({ page }) => {
    await trackAudio(page);
    await seed(page, { visited: true });
    await page.goto('./');
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('#volume')).toBeVisible();
    await expect.poll(() => audioState(page)).toBe('running');
    await page.waitForTimeout(500);
    await page.reload();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    // Sound needs a gesture after reload, so the hint invites a tap.
    await expect(page.locator('#hint')).toBeVisible();
  });

  test('settings persist across reloads', async ({ page }) => {
    await seed(page, { visited: true, nightDim: false });
    await page.goto('./');
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('radio', { name: 'Top left' }).check();
    await sheet.getByRole('slider', { name: 'Dim' }).fill('30');
    await sheet.getByRole('button', { name: /Appearance/ }).click();
    await sheet.getByRole('radio', { name: 'Serif' }).check();
    await sheet.getByRole('radio', { name: 'Ember' }).check();
    await sheet.getByRole('radio', { name: 'Light', exact: true }).check();
    await sheet.getByRole('radio', { name: 'L', exact: true }).check();
    await sheet.getByRole('radio', { name: '24h' }).check();
    await sheet.getByRole('switch', { name: 'Show seconds' }).check();
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await page.reload();
    await expect(page.locator('#app')).toHaveAttribute('data-clock-size', 'l');
    await expect(page.locator('#app')).toHaveAttribute('data-clock-position', 'top-left');
    await expect(page.locator('.clock__ss')).toBeVisible();
    await expect(page.locator('.clock__period')).toBeHidden();
    await expect(page.locator('.dim')).toHaveCSS('opacity', '0.3');
    await expect(page.locator('#app')).toHaveAttribute('data-face', 'serif');
    await expect(page.locator('#app')).toHaveAttribute('data-weight', 'light');
    await expect(page.locator('.clock')).toHaveCSS('color', 'rgb(242, 184, 128)');
  });

  test('on-screen text can be hidden down to picture only, and H brings it back', async ({
    page,
  }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await sheet.getByRole('checkbox', { name: 'Clock' }).uncheck();
    await expect(page.locator('.clock__time')).toBeHidden();
    await expect(page.locator('.clock__date')).toBeVisible();
    await sheet.getByRole('checkbox', { name: 'Date' }).uncheck();
    await expect(page.locator('.clock__date')).toBeHidden();
    await expect(sheet.getByText('Picture only.')).toBeVisible();
    await page.keyboard.press('Escape');
    await page.keyboard.press('h');
    await expect(page.locator('.clock__time')).toBeVisible();
    await page.keyboard.press('h');
    await expect(page.locator('.clock__time')).toBeHidden();
  });

  test('weather: asks once after the first tap, then shows the temperature', async ({
    page,
    context,
  }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 38.7223, longitude: -9.1393 });
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({
        json: { current: { temperature_2m: 17.6, weather_code: 61, is_day: 1 } },
      }),
    );
    await seed(page, { visited: true, tempUnit: 'c' });
    await page.goto('./');
    await expect(page.locator('#ask')).toBeHidden();
    await page.mouse.click(640, 300);
    await expect(page.locator('#ask')).toBeVisible({ timeout: 12_000 });
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.locator('#weather')).toBeVisible();
    await expect(page.locator('.weather__temp')).toHaveText('18°');
    await expect(page.locator('.weather__cond')).toHaveText('Light rain');
    const stored = await page.evaluate(() => JSON.parse(localStorage.getItem('hearth:weather')!));
    expect(stored).toMatchObject({ lat: 38.72, lon: -9.14 });
    await page.reload();
    await expect(page.locator('.weather__temp')).toHaveText('18°');
    await page.mouse.click(640, 300);
    await page.waitForTimeout(9000);
    await expect(page.locator('#ask')).toBeHidden(); // asked once only
  });

  test('12h / 24h clock formats', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 5, 0) });
    await seed(page, { visited: true });
    await page.goto('./');
    await expect(page.locator('.clock__hm')).toHaveText('9:05');
    await expect(page.locator('.clock__period')).toHaveText('PM');
    await expect(page.locator('.clock__date')).toHaveText('Sunday · December 20');
    await page.locator('#btn-settings').click();
    await page
      .locator('#settings')
      .getByRole('button', { name: /Appearance/ })
      .click();
    await page.locator('#settings').getByRole('radio', { name: '24h' }).check();
    await expect(page.locator('.clock__hm')).toHaveText('21:05');
    await expect(page.locator('.clock__period')).toBeHidden();
    await page.clock.runFor(60_000);
    await expect(page.locator('.clock__hm')).toHaveText('21:06');
  });

  test('keyboard shortcuts on laptops', async ({ page }) => {
    await trackAudio(page);
    await seed(page, { visited: true });
    await page.goto('./');
    await page.keyboard.press('3');
    expect(await currentScene(page)).toContain('/ocean/');
    await page.keyboard.press('s');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await page.locator('#btn-settings').click();
    await expect(page.locator('#settings')).toBeVisible();
    await expect(page.locator('#settings .shortcuts')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.locator('#settings')).toBeHidden();
  });

  test('installable: manifest and icons', async ({ page, request }) => {
    await page.goto('./');
    const href = await page.locator('link[rel="manifest"]').getAttribute('href');
    expect(href).toBeTruthy();
    const res = await request.get(href!);
    expect(res.ok()).toBe(true);
    const m = await res.json();
    expect(m.name).toBe('Hearth');
    expect(m.display).toBe('fullscreen');
    for (const icon of m.icons) expect((await request.get(icon.src)).ok()).toBe(true);
  });

  test('works offline after the first visit', async ({ page, context }) => {
    test.setTimeout(120_000);
    await seed(page, { visited: true });
    await page.goto('./');
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    // Reload so the now-active service worker controls the page, then let the scene cache.
    await page.reload();
    await page.waitForFunction(() => !!navigator.serviceWorker.controller);
    await videoPlaying(page);
    // The app downloads the scene's video once, ~12 s after it starts playing.
    await expect
      .poll(
        () =>
          page.evaluate(async () => {
            const c = await caches.open('hearth-media-v1');
            for (const r of await c.keys()) {
              if (!new URL(r.url).pathname.endsWith('.mp4')) continue;
              const res = await c.match(r);
              const len = Number(res?.headers.get('content-length') ?? -1);
              if (res && (await res.clone().blob()).size === len) return true;
            }
            return false;
          }),
        { timeout: 60_000, intervals: [1000] },
      )
      .toBe(true);
    await context.setOffline(true);
    await page.reload();
    await expect(page.locator('.clock__hm')).toHaveText(/^\d{1,2}:\d{2}$/);
    await expect(page.locator('.layer').first()).toHaveCSS('background-image', /poster\.webp/);
    await videoPlaying(page);
    await context.setOffline(false);
  });
});
