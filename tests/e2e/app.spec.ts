import { expect, test } from '@playwright/test';
import {
  audioState,
  currentScene,
  seed,
  seedPlace,
  sky,
  stored,
  trackAudio,
  videoPlaying,
} from './helpers';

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
    await expect(page.locator('.clock__date')).toHaveText(/morning|afternoon|evening|night|Early/);
    expect(await stored(page)).toMatchObject({ visited: true, sound: false });
  });

  test('first visit: "Begin with sound" turns the sound on', async ({ page }) => {
    await trackAudio(page);
    await page.goto('./');
    await page.locator('#begin').click();
    await expect(page.locator('#welcome')).toBeHidden();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    expect(await stored(page)).toMatchObject({ visited: true, sound: true });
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
    await expect(cards).toHaveCount(7);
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

  test('sleep timer: a flame counts down, the room fades, and a tap wakes it', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    await page.getByRole('radio', { name: '30 minutes' }).check();
    await expect(page.locator('#btn-sleep')).toHaveText('30 min');
    await page.keyboard.press('Escape');
    const dim = () =>
      page.evaluate(() =>
        Number(getComputedStyle(document.getElementById('app')!).getPropertyValue('--dim')),
      );
    await page.clock.runFor(15 * 60_000);
    await expect(page.locator('#btn-sleep')).toHaveText('15 min');
    expect(await dim()).toBe(0); // nothing changes until the last ten minutes
    await page.clock.runFor(10 * 60_000);
    expect(await dim()).toBeCloseTo(0.3, 1);
    await page.clock.runFor(5 * 60_000 + 1000);
    await expect(page.locator('#app')).toHaveAttribute('data-asleep', '');
    await expect(page.locator('#btn-sleep')).toBeHidden();
    // Once the light is out, the video stops decoding too.
    await page.clock.runFor(61_000);
    const paused = () =>
      page.evaluate(() => [...document.querySelectorAll('video')].every((v) => v.paused));
    expect(await paused()).toBe(true);
    // The key that wakes the room does nothing else.
    await page.keyboard.press('s');
    await expect(page.locator('#app')).not.toHaveAttribute('data-asleep', '');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
    await expect.poll(paused).toBe(false);
    expect(await dim()).toBe(0);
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
    expect(Number(dim)).toBeCloseTo(0.4);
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
    await page.locator('#btn-scenes').click();
    const tray = page.locator('#tray');
    // The scene's own sound is not offered.
    await expect(tray.getByRole('button', { name: 'Fire', exact: true })).toBeHidden();
    const rain = tray.getByRole('button', { name: 'Rain', exact: true });
    await rain.click();
    await blendRequest;
    await expect(rain).toHaveAttribute('aria-pressed', 'true');
    await expect(tray.getByRole('slider', { name: /added sound/ })).toBeVisible();
    await expect.poll(() => stored(page)).toMatchObject({ blend: 'rain' });
    expect(new URL(page.url()).hash).toBe('#fireplace+rain');
    await rain.click(); // the same tap takes it away
    await expect(tray.getByRole('slider', { name: /added sound/ })).toBeHidden();
    await expect.poll(() => stored(page)).toMatchObject({ blend: '' });
  });

  test('stepping through: Begin opens the arch until the place fills the screen', async ({
    page,
  }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 14, 0, 0) });
    await page.goto('./');
    const clip = () => page.locator('#stage').evaluate((e) => getComputedStyle(e).clipPath);
    expect(await clip()).toMatch(/^inset\(/);
    await expect(page.locator('#bar')).toBeHidden(); // one decision at a time
    await page.locator('#begin-quiet').click();
    await page.clock.runFor(4000);
    expect(await clip()).toBe('none');
    await expect(page.locator('.clock-frame')).toHaveCSS('opacity', '1');
    await expect(page.locator('#bar')).toBeVisible();
  });

  test('a scene opens from the card that was chosen, then says its name', async ({ page }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    // The picker opens on the scene that is playing.
    await expect(page.locator('[data-scene="fireplace"]')).toBeFocused();
    await page.locator('[data-scene="snow"]').click();
    const animated = page.waitForFunction(() =>
      document
        .getAnimations()
        .some((a) =>
          (a.effect as KeyframeEffect).getKeyframes().some((k) => /inset/.test(String(k.clipPath))),
        ),
    );
    await animated;
    await expect(page.locator('.scene-title')).toHaveClass(/is-shown/);
    await expect(page.locator('.scene-title__name')).toHaveText('Snowfall');
    await expect(page.locator('.clock')).toHaveCSS('opacity', '0');
    await expect(page.locator('.clock')).toHaveCSS('opacity', '1', { timeout: 8000 });
    // A click leaves no focus behind that would hold the controls on screen.
    expect(await page.evaluate(() => document.activeElement === document.body)).toBe(true);
  });

  test('outside now: the scene follows the sky until one is chosen by hand', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 12, 0, 0) });
    let code = 61;
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({ json: sky(code, 8, 16) }),
    );
    await seedPlace(page);
    await seed(page, { visited: true, tempUnit: 'c' });
    await page.goto('./');
    await expect(page.locator('.weather__cond')).toHaveText('Light rain');
    await page.locator('#btn-scenes').click();
    await page.getByRole('switch', { name: /Outside now/ }).check();
    await expect.poll(() => currentScene(page)).toContain('/rain/');
    // The picker steps aside, and only then is the place named, where it can be read.
    await expect(page.locator('#tray')).toBeHidden();
    await expect(page.locator('.scene-title')).toHaveClass(/is-shown/);
    await expect(page.locator('.scene-title__sub')).toHaveText('It’s raining outside');
    await expect(page.locator('#outside-sub')).toHaveText('Light rain in Oslo');
    expect(new URL(page.url()).hash).toBe('');
    // The rain turns to snow: the room follows, at most once an hour.
    code = 73;
    await page.clock.runFor(35 * 60_000);
    expect(await currentScene(page)).toContain('/rain/');
    await page.clock.runFor(40 * 60_000);
    await expect.poll(() => currentScene(page)).toContain('/snow/');
    // It is remembered, and right from the first frame next time.
    await page.reload();
    expect(await currentScene(page)).toContain('/snow/');
    // Choosing a place by hand is an answer.
    await page.keyboard.press('1');
    expect(await currentScene(page)).toContain('/fireplace/');
    await expect.poll(() => stored(page)).toMatchObject({ follow: false });
  });

  test('outside now without a location follows the hour and offers a city', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 13, 0, 0) });
    await seed(page, { visited: true });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    await page.getByRole('switch', { name: /Outside now/ }).check();
    await expect.poll(() => currentScene(page)).toContain('/forest/');
    // An offer, not a form: the switch did its job, and the picker makes way for the place.
    await expect(page.locator('#toast')).toContainText('choose a city in Settings');
    await expect(page.locator('#tray')).toBeHidden();
    await expect(page.locator('#settings')).toBeHidden();
    // And that is where the city is asked for.
    await page.locator('#btn-settings').click();
    await expect(page.locator('#toast')).not.toHaveClass(/is-shown/);
    await page.locator('[data-goto="weather"]').click();
    await expect(page.locator('#settings input[type="search"]')).toBeVisible();
  });

  test('a link opens its moment: scene and added sound', async ({ page }) => {
    await seed(page, { visited: true, scene: 'ocean', follow: true });
    await page.goto('./#snow+rain');
    expect(await currentScene(page)).toContain('/snow/');
    await page.locator('#btn-scenes').click();
    await expect(page.getByRole('button', { name: 'Rain', exact: true })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    await expect(page.getByRole('switch', { name: /Outside now/ })).not.toBeChecked();
    // Editing the address while it is open works too, and nonsense is ignored.
    await page.evaluate(() => (location.hash = '#rain'));
    await expect.poll(() => currentScene(page)).toContain('/rain/');
    await page.evaluate(() => (location.hash = '#nowhere'));
    await expect.poll(() => new URL(page.url()).hash).toBe('#rain');
  });

  test('sound carries on behind another tab on a laptop', async ({ page }) => {
    await trackAudio(page);
    await seed(page, { visited: true, weather: false, sound: true });
    await page.goto('./');
    await page.mouse.click(640, 300);
    await expect.poll(() => audioState(page)).toBe('running');
    await videoPlaying(page);
    await page.evaluate(() => {
      Object.defineProperty(document, 'visibilityState', { value: 'hidden', configurable: true });
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await page.waitForTimeout(600);
    expect(await audioState(page)).toBe('running');
    expect(await page.locator('video.is-active').evaluate((v: HTMLVideoElement) => v.paused)).toBe(
      true,
    );
  });

  test('offline: an unplayed place is marked, silent, and recovers by itself', async ({
    page,
    context,
  }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await videoPlaying(page);
    await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
    await context.setOffline(true);
    await page.locator('#btn-scenes').click();
    await expect(page.locator('[data-scene="ocean"] .card__sub')).toHaveText('Needs internet');
    await page.keyboard.press('Escape');
    await page.keyboard.press('3');
    await expect(page.locator('.layer')).toHaveCount(1, { timeout: 5000 });
    await context.setOffline(false);
    await videoPlaying(page);
    expect(await currentScene(page)).toContain('/ocean/');
  });

  test('the arch stays an arch until its curve has left the screen', async ({ page }) => {
    await seed(page, { visited: true, weather: false });
    await page.goto('./');
    await page.locator('#btn-scenes').click();
    await page.locator('[data-scene="rain"]').click();
    const covered = await page.waitForFunction(() => {
      const a = document
        .getAnimations()
        .find((x) =>
          /inset/.test(String((x.effect as KeyframeEffect).getKeyframes()[0]?.clipPath)),
        );
      if (!a) return null;
      const el = (a.effect as KeyframeEffect).target as HTMLElement;
      a.pause();
      a.currentTime = Number(a.effect!.getTiming().duration) - 0.01;
      // "inset(top sides bottom round rx … / ry …)": is the screen's corner inside the curve?
      const nums = (part: string) => part.match(/-?[\d.]+(?=px)/g)!.map(Number);
      const [box, radii] = getComputedStyle(el).clipPath.split('round');
      const [top, side] = nums(box!) as [number, number];
      const [across, down] = radii!.split('/');
      const rx = nums(across!)[0]!;
      const ry = nums(down ?? across!)[0]!;
      a.play();
      // Below the curve only the straight side counts; within it, the ellipse does.
      const y = Math.max(0, (top + ry) / ry);
      return { inside: side <= 0 && Math.hypot((side + rx) / rx, y) < 1 };
    });
    expect(await covered.jsonValue()).toEqual({ inside: true });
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
    // This browser allows sound without a gesture (see playwright.config.ts), so it is simply
    // on again, with no invitation to click; gesture.spec.ts covers the browsers that insist.
    await expect.poll(() => audioState(page)).toBe('running');
    await expect(page.locator('#hint')).toBeHidden();
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'false');
  });

  test('settings persist across reloads', async ({ page }) => {
    await seed(page, { visited: true, nightDim: false });
    await page.goto('./');
    await page.locator('#btn-settings').click();
    const sheet = page.locator('#settings');
    await expect(sheet).toBeVisible();
    await sheet.getByRole('slider', { name: 'Dim' }).fill('30');
    await sheet.getByRole('button', { name: /Appearance/ }).click();
    await sheet.getByRole('radio', { name: 'Top left' }).check();
    await sheet.getByRole('radio', { name: 'Serif' }).check();
    await sheet.getByRole('radio', { name: 'Ember' }).check();
    await sheet.getByRole('radio', { name: 'Light', exact: true }).check();
    await sheet.getByRole('radio', { name: 'L', exact: true }).check();
    await sheet.getByRole('radio', { name: '24h' }).check();
    await sheet.getByRole('switch', { name: 'Show seconds' }).check();
    await page.keyboard.press('Escape'); // back to the main view …
    await expect(sheet.getByRole('button', { name: /Appearance/ })).toBeFocused();
    await page.keyboard.press('Escape'); // … and out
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

  test('weather: set in Settings, it joins the quiet line', async ({ page, context }) => {
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 38.7223, longitude: -9.1393 });
    await page.route('https://api.open-meteo.com/**', (route) =>
      route.fulfill({ json: sky(61, 8, 17, 17.6) }),
    );
    await seed(page, { visited: true, tempUnit: 'c' });
    await page.goto('./');
    await expect(page.locator('#weather')).toBeHidden();
    await page.locator('#btn-settings').click();
    await page
      .locator('#settings')
      .getByRole('button', { name: /^Weather/ })
      .click();
    await page.getByRole('button', { name: 'Use my location' }).click();
    await expect(page.locator('#weather')).toBeVisible();
    await expect(page.locator('.weather__temp')).toHaveText('18°');
    await expect(page.locator('.weather__cond')).toHaveText('Light rain');
    const place = await page.evaluate(() => JSON.parse(localStorage.getItem('hearth:weather')!));
    expect(place).toMatchObject({ lat: 38.72, lon: -9.14 });
    await page.reload();
    await expect(page.locator('.weather__temp')).toHaveText('18°');
  });

  test('12h / 24h clock formats', async ({ page }) => {
    await page.clock.install({ time: new Date(2026, 11, 20, 21, 5, 0) });
    await seed(page, { visited: true });
    await page.goto('./');
    await expect(page.locator('.clock__hm')).toHaveText('9:05');
    // The line says which half of the day it is; AM/PM only shows without it.
    await expect(page.locator('.clock__date')).toHaveText('Sunday night, December 20');
    await expect(page.locator('.clock__period')).toBeHidden();
    await page.locator('#btn-settings').click();
    await page.locator('#settings').getByRole('checkbox', { name: 'Date' }).uncheck();
    await expect(page.locator('.clock__period')).toHaveText('PM');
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
    await page.keyboard.press('ArrowRight');
    expect(await currentScene(page)).toContain('/forest/');
    await page.keyboard.press('ArrowLeft');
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
