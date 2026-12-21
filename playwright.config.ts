import { defineConfig, devices } from '@playwright/test';

// Playwright's bundled Chromium has no H.264/AAC, so tests run in real Google Chrome.
const port = 4173;
// Real Chrome in CI; Edge (also Chromium with proprietary codecs) on Windows dev machines.
const channel = process.env.PW_CHANNEL ?? (process.platform === 'win32' ? 'msedge' : 'chrome');
export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  expect: { timeout: 15_000 },
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: `http://localhost:${port}/`,
    channel,
    viewport: { width: 1280, height: 800 },
    launchOptions: { args: ['--autoplay-policy=no-user-gesture-required'] },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'laptop',
      testIgnore: /screenshots\.spec/,
      use: { ...devices['Desktop Chrome'], channel, viewport: { width: 1280, height: 800 } },
    },
    {
      name: 'screenshots',
      testMatch: /screenshots\.spec/,
      use: { ...devices['Desktop Chrome'], channel },
    },
  ],
  webServer: {
    command: `npx vite preview --port ${port} --strictPort`,
    port,
    reuseExistingServer: !process.env.CI,
    timeout: 60_000,
  },
});
