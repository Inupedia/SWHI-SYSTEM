import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { defineConfig, devices } from '@playwright/test';

const cachedWebkit = path.join(os.homedir(), 'Library/Caches/ms-playwright/webkit-2336/pw_run.sh');
const webkitLaunchOptions = fs.existsSync(cachedWebkit)
  ? { executablePath: cachedWebkit }
  : undefined;

const testDbAppUrl =
  process.env.DATABASE_URL ||
  'postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system_test';

export default defineConfig({
  testDir: './tests/e2e',
  timeout: 60_000,
  expect: { timeout: 12_000 },
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1366, height: 768 },
      },
    },
    {
      name: 'webkit',
      use: {
        ...devices['Desktop Safari'],
        viewport: { width: 1366, height: 768 },
        launchOptions: webkitLaunchOptions,
      },
    },
  ],
  webServer: [
    {
      command: 'node services/platform-api/dist/server.js',
      url: 'http://127.0.0.1:3001/health/ready',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      env: {
        NODE_ENV: 'development',
        PLATFORM_API_HOST: '127.0.0.1',
        PLATFORM_API_PORT: '3001',
        DATABASE_URL: testDbAppUrl,
        TRUSTED_ORIGINS: 'http://127.0.0.1:5173,http://localhost:5173',
        ALLOWED_APP_ORIGINS: 'http://127.0.0.1:5174,http://localhost:5174',
        LOGIN_RATE_LIMIT_MAX: '200',
      },
    },
    {
      command: 'pnpm --filter @swhi/system dev',
      url: 'http://127.0.0.1:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
    {
      command: 'pnpm --filter @swhi/sdk-test-app dev',
      url: 'http://127.0.0.1:5174',
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
