import { expect, test } from '@playwright/test';
import { seed, stored } from './helpers';

test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

test('phone: every scene fits in the picker without scrolling sideways', async ({ page }) => {
  await seed(page, { visited: true, weather: false, scene: 'snow' });
  await page.goto('./');
  await page.locator('#btn-scenes').tap();
  await page.waitForTimeout(500);
  for (const card of await page.locator('.card').all()) {
    const box = (await card.boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
    expect(box.y).toBeGreaterThanOrEqual(0);
  }
});

test('a tap on the picture puts the controls away; the swipe is mentioned once', async ({
  page,
}) => {
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  const app = page.locator('#app');
  await page.touchscreen.tap(200, 200); // the first tap begins
  await expect(app).toHaveAttribute('data-controls', 'visible');
  await expect(app).toHaveAttribute('data-controls', 'hidden', { timeout: 8000 });
  await expect(page.locator('#toast')).toHaveText('Swipe for another place.');
  await expect.poll(() => stored(page)).toMatchObject({ swipeHinted: true });
  await page.touchscreen.tap(200, 200);
  await expect(app).toHaveAttribute('data-controls', 'visible');
  await page.waitForTimeout(500); // a second tap, not the tail of the first
  await page.touchscreen.tap(200, 200);
  await expect(app).toHaveAttribute('data-controls', 'hidden', { timeout: 1000 });
});

test('the settings sheet follows a finger and closes when pulled down', async ({ page }) => {
  await seed(page, { visited: true, weather: false });
  await page.goto('./');
  await page.locator('#btn-settings').tap();
  const sheet = page.locator('#settings');
  await expect(sheet).toBeVisible();
  await page.waitForTimeout(600);
  const cdp = await page.context().newCDPSession(page);
  const drag = async (by: number) => {
    const box = (await sheet.locator('.view:not([hidden]) .sheet__title').boundingBox())!;
    const at = (y: number) => [{ x: box.x + 40, y }];
    const y0 = box.y + box.height / 2;
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: at(y0) });
    for (let i = 1; i <= 6; i++) {
      await cdp.send('Input.dispatchTouchEvent', {
        type: 'touchMove',
        touchPoints: at(y0 + (by * i) / 6),
      });
      await page.waitForTimeout(40);
    }
    await cdp.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  };
  await drag(40); // a small pull springs back
  await page.waitForTimeout(600);
  await expect(sheet).toHaveClass(/is-open/);
  await drag(180);
  await expect(sheet).toBeHidden();
});
