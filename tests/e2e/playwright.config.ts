import { defineConfig, devices } from '@playwright/test';

// Browser tests over the examples. Run from the repository root after `yarn build`:
//
//   yarn playwright install chromium   (once)
//   yarn test:e2e
//
// CHROMIUM_PATH selects an installed Chromium instead of the one Playwright downloads.
const executablePath = process.env.CHROMIUM_PATH || undefined;

export default defineConfig({
  testDir: '.',
  testMatch: '*.e2e.ts',
  globalSetup: './global-setup.ts',
  forbidOnly: !!process.env.CI,
  workers: process.env.CI ? 1 : 2,
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: { ...devices['Desktop Chrome'], viewport: { width: 1280, height: 800 }, launchOptions: { executablePath } },
  projects: [{ name: 'chromium' }],
});
