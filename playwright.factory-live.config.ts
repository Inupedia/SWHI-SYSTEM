import { defineConfig, devices } from '@playwright/test';

/**
 * Live App Factory acceptance against the deployed Local Server. This config
 * intentionally has no webServer: it must exercise the real System, Platform
 * API, Factory BFF, Runner, Gateway and PostgreSQL stack.
 *
 * Required:
 *   FACTORY_SYSTEM_URL   e.g. http://<local-server-ip>:3080 (defaults to http://127.0.0.1:3080)
 *   FACTORY_TEST_LOGIN / FACTORY_TEST_PASSWORD
 */
const baseURL = process.env.FACTORY_SYSTEM_URL || 'http://127.0.0.1:3080';

export default defineConfig({
  testDir: './tests/app-factory/e2e',
  timeout: 90 * 60_000,
  expect: { timeout: 30_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    actionTimeout: 30_000,
    navigationTimeout: 120_000,
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1440, height: 900 } },
    },
  ],
});
