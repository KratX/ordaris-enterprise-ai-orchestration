import { defineConfig, devices } from '@playwright/test';

/**
 * Playwright E2E Smoke Configuration (`playwright.config.ts`)
 *
 * Runs against `E2E_BASE_URL` if provided, or automatically starts the built
 * Ordaris Runtime server in demo sandbox mode for local/CI smoke verification.
 */
const baseURL = process.env.E2E_BASE_URL || 'http://127.0.0.1:3000';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 30_000,
  retries: process.env.CI ? 1 : 0,
  reporter: 'list',
  use: {
    baseURL,
    trace: 'retain-on-failure',
  },
  ...(process.env.E2E_BASE_URL
    ? {}
    : {
        webServer: {
          command: 'node dist/server.js',
          url: `${baseURL}/api/v1/health/live`,
          reuseExistingServer: true,
          timeout: 60_000,
          env: {
            NODE_ENV: 'production',
            SERVE_STATIC: 'true',
            PUBLIC_DEMO_SANDBOX: 'true',
            DEMO_MODE: 'true',
            AI_MODE: 'demo',
            DB_DRIVER: 'pglite',
            PORT: '3000',
          },
        },
      }),
  projects: [
    {
      name: 'chrome',
      use: {
        ...devices['Desktop Chrome'],
        channel: process.env.PLAYWRIGHT_CHANNEL || 'chrome',
      },
    },
  ],
});
