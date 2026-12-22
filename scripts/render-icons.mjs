// Renders public/icons/icon.svg to the PNG sizes the PWA manifest needs (uses Playwright + Chrome).
import { chromium } from '@playwright/test';
import { readFileSync } from 'node:fs';

const svg = readFileSync('public/icons/icon.svg', 'utf8');
const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
const browser = await chromium.launch({ channel });
const page = await browser.newPage();
const shots = [
  ['icon-192.png', 192, false],
  ['icon-512.png', 512, false],
  ['icon-maskable-512.png', 512, true],
];
for (const [name, size, maskable] of shots) {
  await page.setViewportSize({ width: size, height: size });
  // Maskable icons need a full-bleed background and the art inside the 80% safe zone.
  const inner = maskable ? svg.replace('rx="116"', 'rx="0"') : svg;
  const scale = 1; // the mark already sits inside the 80% safe zone
  await page.setContent(
    `<html><body style="margin:0;background:${maskable ? '#0d0a08' : 'transparent'}">
      <div style="width:${size}px;height:${size}px;display:grid;place-items:center">
        <div style="width:${size * scale}px;height:${size * scale}px">${inner.replace('<svg ', '<svg width="100%" height="100%" ')}</div>
      </div></body></html>`,
  );
  await page.screenshot({ path: `public/icons/${name}`, omitBackground: !maskable });
}
await browser.close();
console.log('icons rendered');
