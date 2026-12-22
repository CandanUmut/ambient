import { expect, test } from '@playwright/test';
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
