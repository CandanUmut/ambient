import { expect, test, type Page } from '@playwright/test';
import { audioState, seed, trackAudio, videoPlaying } from './helpers';

const time = (page: Page) =>
  page.evaluate(
    () => document.querySelector<HTMLVideoElement>('.loop video.is-active')!.currentTime,
  );
const moving = async (page: Page) => {
  const a = await time(page);
  await page.waitForTimeout(400);
  return (await time(page)) !== a;
};

test.describe('a phone can stop a video by itself, and the picture comes back', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page, { visited: true, weather: false, scene: 'ocean', quality: '720' });
    await page.goto('./');
    await videoPlaying(page);
    await page.waitForTimeout(2500); // it has been seen moving
  });
  const faults: Record<string, (v: HTMLVideoElement) => void> = {
    'paused from outside': (v) => v.pause(),
    'the decoder stops without a word': (v) => (v.playbackRate = 0),
    'the decoder reports an error': (v) => (v.src = 'data:video/mp4;base64,AAAA'),
  };
  for (const [name, fault] of Object.entries(faults)) {
    test(name, async ({ page }) => {
      await page.locator('.loop video.is-active').evaluate(fault);
      await page.waitForTimeout(300);
      expect(await moving(page)).toBe(false);
      await expect.poll(() => moving(page), { timeout: 20_000 }).toBe(true);
    });
  }
});

test('and when its clock runs on without pictures', async ({ page }) => {
  await seed(page, { visited: true, weather: false, scene: 'ocean', quality: '720' });
  await page.goto('./');
  await videoPlaying(page);
  await page.waitForTimeout(2500);
  const stuck = await page.locator('.loop video.is-active').elementHandle();
  await stuck!.evaluate((v: HTMLVideoElement) => {
    const count = v.getVideoPlaybackQuality();
    v.getVideoPlaybackQuality = () => count;
  });
  await expect
    .poll(() => stuck!.evaluate((v) => v.classList.contains('is-active')), { timeout: 20_000 })
    .toBe(false);
  await expect.poll(() => moving(page)).toBe(true);
});

test('pause rests the picture and the sound, and play brings both back', async ({ page }) => {
  await trackAudio(page);
  await seed(page, { visited: true, weather: false, sound: true });
  await page.goto('./');
  await videoPlaying(page);
  await page.mouse.click(640, 300);
  await expect.poll(() => audioState(page)).toBe('running');

  await page.getByRole('button', { name: 'Pause', exact: true }).click();
  await expect.poll(() => audioState(page)).toBe('suspended');
  expect(await moving(page)).toBe(false);
  // The way back stays in sight, and nothing starts by itself.
  await page.mouse.move(300, 200);
  await page.waitForTimeout(6000);
  await expect(page.locator('#app')).toHaveAttribute('data-controls', 'visible');
  expect(await moving(page)).toBe(false);
  await expect(page.locator('#btn-sound')).toHaveAttribute('aria-pressed', 'true');

  await page.getByRole('button', { name: 'Play', exact: true }).click();
  await expect.poll(() => audioState(page)).toBe('running');
  await expect.poll(() => moving(page)).toBe(true);

  await page.keyboard.press('p');
  await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', 'Play');
  // Choosing another place is asking to see it.
  await page.keyboard.press('ArrowRight');
  await expect(page.locator('#btn-pause')).toHaveAttribute('aria-label', 'Pause');
  await videoPlaying(page);
  await expect.poll(() => audioState(page)).toBe('running');
});

test('phone: the bar fits with everything in it', async ({ browser }) => {
  for (const width of [320, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 700 },
      hasTouch: true,
      isMobile: true,
    });
    const page = await context.newPage();
    await seed(page, { visited: true, weather: false, sound: true, keepControls: true });
    await page.goto('./');
    const fits = async () => {
      const b = (await page.locator('#bar').boundingBox())!;
      return b.x >= 0 && b.x + b.width <= width;
    };
    await expect.poll(fits).toBe(true);
    await page.locator('#btn-scenes').tap();
    await page.getByRole('radio', { name: '60 minutes' }).check({ force: true });
    await expect(page.locator('#btn-sleep')).not.toHaveAttribute('hidden');
    await page.waitForTimeout(500);
    expect(await fits()).toBe(true);
    await context.close();
  }
});
