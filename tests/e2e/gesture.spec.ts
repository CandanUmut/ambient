import { expect, test, type Browser } from '@playwright/test';
import { audioState, seed, stored, trackAudio } from './helpers';

// Most browsers refuse sound before the first gesture; the main suite allows it. Here they don't.
test.use({ launchOptions: { args: ['--autoplay-policy=document-user-activation-required'] } });

test.describe('returning with sound on, before any gesture', () => {
  test.beforeEach(async ({ page }) => {
    await trackAudio(page);
    await seed(page, { visited: true, weather: false, sound: true });
    await page.goto('./');
    await expect(page.locator('#hint')).toHaveText('Click for sound');
    await expect(page.locator('#hint')).toBeVisible();
  });

  test('the speaker admits it is silent, and clicking it starts the sound', async ({ page }) => {
    const speaker = page.getByRole('button', { name: 'Start the sound' });
    await speaker.click();
    await expect.poll(() => audioState(page)).toBe('running');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-label', 'Sound on');
    expect(await stored(page)).toMatchObject({ sound: true });
    await expect(page.locator('#hint')).toBeHidden();
    // The next click means what it says.
    await page.locator('#btn-sound').click();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-label', 'Sound off');
  });

  test('S as the first key starts it too', async ({ page }) => {
    await page.keyboard.press('s');
    await expect.poll(() => audioState(page)).toBe('running');
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
  });
});

test('Enter on the welcome screen begins with sound', async ({ page }) => {
  await trackAudio(page);
  await page.goto('./');
  await page.keyboard.press('Enter');
  await expect.poll(() => audioState(page)).toBe('running');
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
});

test('leaving full screen is remembered', async ({ page }) => {
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  const full = () => page.evaluate(() => !!document.fullscreenElement);
  await page.mouse.click(640, 300);
  await expect.poll(full).toBe(true);
  await page.keyboard.press('f');
  await expect.poll(full).toBe(false);
  await expect.poll(() => stored(page)).toMatchObject({ autoFullscreen: false });
  await page.reload();
  await page.mouse.click(640, 300);
  await page.waitForTimeout(500);
  expect(await full()).toBe(false);
});

test.describe('on an iPhone', () => {
  // Safari there sends no click for a tap on something that isn't a control, such as the picture.
  const open = async (browser: Browser) => {
    const context = await browser.newContext({
      viewport: { width: 390, height: 844 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await page.addInitScript(() =>
      window.addEventListener(
        'click',
        (e) => {
          if (!(e.target as Element).closest('button, a, input, label')) {
            e.stopImmediatePropagation();
          }
        },
        { capture: true },
      ),
    );
    await trackAudio(page);
    await seed(page, { visited: true, weather: false, sound: true });
    await page.goto('./');
    await expect(page.locator('#hint')).toHaveText('Tap for sound');
    await expect(page.locator('#hint')).toHaveCSS('opacity', '1');
    return page;
  };

  test('"Tap for sound" means a tap anywhere', async ({ browser }) => {
    const page = await open(browser);
    await page.touchscreen.tap(200, 150);
    await expect.poll(() => audioState(page)).toBe('running');
    await expect(page.locator('#hint')).toBeHidden();
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    await page.context().close();
  });

  test('and a tap on the words themselves', async ({ browser }) => {
    const page = await open(browser);
    const box = (await page.locator('#hint').boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
    await expect.poll(() => audioState(page)).toBe('running');
    await expect(page.locator('#hint')).toBeHidden();
    await page.context().close();
  });

  test('a tap on the speaker starts it, once', async ({ browser }) => {
    const page = await open(browser);
    await page.locator('#btn-sound').tap();
    await expect.poll(() => audioState(page)).toBe('running');
    await page.waitForTimeout(400);
    await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');
    expect(await stored(page)).toMatchObject({ sound: true });
    await page.context().close();
  });
});
