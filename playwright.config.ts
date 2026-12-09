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
  expect: {
    timeout: 12_000,
    toHaveScreenshot: {
      animations: 'disabled',
      caret: 'hide',
      scale: 'css',
      maxDiffPixelRatio: 0.02,
    },
  },
  // Never auto-write snapshots: on CI Playwright otherwise defaults to "missing",
  // which would silently create baselines instead of comparing them. Updating is
  // always an explicit `--update-snapshots` run.
  updateSnapshots: 'none',
  // Visual baselines are per platform: font rasterisation and scrollbars differ
  // between macOS and the Linux CI image. Platforms without committed baselines
  // skip the visual matrix instead of failing (see tests/e2e/visual.e2e.spec.ts).
  snapshotPathTemplate: `tests/e2e/__screenshots__/${process.platform}/{projectName}/{arg}{ext}`,
  fullyParallel: false,
  workers: 1,
  retries: 0,
  reporter: [['list']],
  use: {
    baseURL: 'http://127.0.0.1:5173',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    // A deadlocked browser must fail the test instead of waiting forever.
    actionTimeout: 25_000,
    navigationTimeout: 30_000,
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
