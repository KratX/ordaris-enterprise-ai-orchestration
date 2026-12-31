import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Smoke Configuration (`playwright.config.ts`)
 *
 * Install Playwright separately when running browser smoke tests:
 *   pnpm add -D @playwright/test && pnpm exec playwright install chromium
 *   pnpm exec playwright test
 */
export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL: process.env.E2E_BASE_URL || 'http://127.0.0.1:3000',
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
});
