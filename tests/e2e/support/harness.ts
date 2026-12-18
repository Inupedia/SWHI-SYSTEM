import { expect, type Page } from '@playwright/test';
import { hashPassword } from '../../../services/platform-api/dist/auth/crypto.js';
import { createDbPool } from '../../../services/platform-api/dist/db/pool.js';
import { runMigrations } from '../../../services/platform-api/dist/scripts/migrate.js';

function assertIsolatedTestDatabaseUrl(connectionString: string, label = 'DATABASE_URL'): string {
  let parsed: URL;
  try {
    parsed = new URL(connectionString);
  } catch {
    throw new Error(`[SAFETY GUARD] Invalid PostgreSQL connection URL in ${label}`);
  }
  const dbName = parsed.pathname.replace(/^\//, '').trim();
  if (!dbName || !dbName.endsWith('_test')) {
    throw new Error(
      `[SAFETY GUARD] Refusing destructive test operation on non-test database "${dbName || '(empty)'}" (${label}). Database name MUST end with "_test".`
    );
  }
  return dbName;
}

export const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system_test';

export const ALICE_LOGIN = 'e2e.alice';
export const ALICE_PASS = 'AliceE2eStrong!2026';
export const BOB_LOGIN = 'e2e.bob';
export const BOB_PASS = 'BobE2eStrong!2026';

/** Seconds the shell needs to persist debounced preference changes. */
export const PREFERENCES_SETTLE_MS = 900;

export async function revokeAliceAppGrant(appId: string) {
  assertIsolatedTestDatabaseUrl(MIGRATION_URL, 'DATABASE_MIGRATION_URL');
  const client = createDbPool(MIGRATION_URL);
  try {
    await client.query(
      `DELETE FROM app_grants g
       USING users u
       WHERE g.user_id = u.id AND u.login = $1 AND g.app_id = $2`,
      [ALICE_LOGIN, appId]
    );
  } finally {
    await client.end();
  }
}

const SDK_APP_MANIFEST = {
  schemaVersion: 1,
  id: 'example.sdk-test',
  version: '0.1.0',
  name: 'SDK 验证应用',
  description: '独立 origin 协议验证工作台',
  aliases: ['sdk', 'yanzheng', 'test'],
  icon: 'icon:terminal',
  accentColor: '#0ea5e9',
  category: 'testing',
  trustMode: 'trusted_internal',
  entry: 'http://127.0.0.1:5174/',
  allowedOrigins: ['http://127.0.0.1:5174'],
  defaultRoute: '/',
  window: {
    defaultMode: 'normal',
    defaultWidth: 820,
    defaultHeight: 540,
    minWidth: 480,
    minHeight: 320,
    singleton: true,
    resizable: true,
    maximizable: true,
  },
  sandbox: { allowSameOrigin: true, allowForms: true },
  capabilities: [
    'window:title',
    'window:control',
    'theme:read',
    'notification:create',
    'context:write',
    'navigation:receive',
    'session:summary',
  ],
  widgets: [
    {
      id: 'example.sdk-test.app-summary',
      title: 'SDK 应用受控指标',
      description: '无需打开窗口即可拉取授权业务指标',
      rendererKind: 'metric',
      allowedSizes: ['sm', 'md'],
      defaultSize: 'sm',
      dataProviderKey: 'app.notification-summary',
      refreshIntervalMs: 30000,
    },
  ],
  sdkVersion: { min: 1, max: 1 },
};

/**
 * Second windowed app on the same independent origin. Multi-window performance
 * and compositing checks need two real business windows plus the Settings window.
 */
const SDK_DOCS_MANIFEST = {
  ...SDK_APP_MANIFEST,
  id: 'example.sdk-docs',
  name: '文档工作台',
  description: '多应用并行窗口与材质合成验证',
  aliases: ['docs', 'wendang'],
  icon: 'icon:files',
  accentColor: '#7c3aed',
  category: 'productivity' as const,
  entry: 'http://127.0.0.1:5174/?app=docs',
  widgets: [],
  capabilities: [
    'window:title',
    'window:control',
    'theme:read',
    'notification:create',
    'context:write',
    'navigation:receive',
  ],
};

const HANG_APP_MANIFEST = {
  ...SDK_APP_MANIFEST,
  id: 'example.hang-test',
  name: '故障注入测试应用',
  description: '模拟握手超时（T19）',
  aliases: ['hang', 'fault'],
  icon: 'icon:tools',
  entry: 'http://127.0.0.1:5174/?simulate=hang',
  widgets: [],
};

export interface SeedOptions {
  /** Adds a second windowed app for multi-window performance and visual baselines. */
  includeDocsApp?: boolean;
}

export async function seedE2eDatabase({ includeDocsApp = false }: SeedOptions = {}) {
  assertIsolatedTestDatabaseUrl(MIGRATION_URL, 'DATABASE_MIGRATION_URL');
  await runMigrations(MIGRATION_URL);
  const client = createDbPool(MIGRATION_URL);
  try {
    await client.query(
      `TRUNCATE TABLE notifications, user_preferences, app_grants, apps, sessions, user_roles, audit_events, users CASCADE`
    );

    const aliceHash = await hashPassword(ALICE_PASS);
    const bobHash = await hashPassword(BOB_PASS);

    const aliceIns = await client.query<{ id: string }>(
      `INSERT INTO users (login, display_name, password_hash, status) VALUES ($1, '张敏', $2, 'active') RETURNING id`,
      [ALICE_LOGIN, aliceHash]
    );
    const bobIns = await client.query<{ id: string }>(
      `INSERT INTO users (login, display_name, password_hash, status) VALUES ($1, '李明', $2, 'active') RETURNING id`,
      [BOB_LOGIN, bobHash]
    );

    const aliceId = aliceIns.rows[0]!.id;
    const bobId = bobIns.rows[0]!.id;

    await client.query(
      `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'employee'), ($2, 'employee')`,
      [aliceId, bobId]
    );

    await client.query(
      `INSERT INTO apps (id, manifest, enabled, revision) VALUES
       ($1, $2::jsonb, true, 1),
       ($3, $4::jsonb, true, 1)`,
      [
        'example.sdk-test',
        JSON.stringify(SDK_APP_MANIFEST),
        'example.hang-test',
        JSON.stringify(HANG_APP_MANIFEST),
      ]
    );

    // Grant sdk-test (WITHOUT session:summary to verify capability denial!) and hang to Alice ONLY; Bob gets 0 apps!
    await client.query(
      `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
       VALUES ($1, 'example.sdk-test', ARRAY['window:title','window:control','theme:read','notification:create','context:write','navigation:receive']),
              ($1, 'example.hang-test', ARRAY['window:title'])`,
      [aliceId]
    );

    if (includeDocsApp) {
      await client.query(
        `INSERT INTO apps (id, manifest, enabled, revision) VALUES ($1, $2::jsonb, true, 1)`,
        ['example.sdk-docs', JSON.stringify(SDK_DOCS_MANIFEST)]
      );
      await client.query(
        `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
         VALUES ($1, 'example.sdk-docs', ARRAY['window:title','window:control','theme:read','notification:create','context:write','navigation:receive'])`,
        [aliceId]
      );
    }
  } finally {
    await client.end();
  }
}

export async function loginAs(page: Page, login: string, password: string) {
  await page.goto('/desktop');
  await expect(page).toHaveURL(/\/login$/);
  await page.fill('#swhi-login-account', login);
  await page.fill('#swhi-login-password', password);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible();
  await expect(page).toHaveURL(/\/desktop$/);
}

/**
 * The shell restores the previous session's windows from server preferences.
 * Perf and visual specs need a known desktop, so close anything that came back.
 */
export async function closeRestoredWindows(page: Page) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    // Restored windows animate in; a programmatic click is stable while the
    // titlebar is still moving (Playwright actionability would retry forever).
    const closed = await page.evaluate(() => {
      const button = document.querySelector<HTMLButtonElement>('[data-testid^="window-close-"]');
      if (!button) return false;
      button.click();
      return true;
    });
    if (!closed) {
      await page.waitForTimeout(200);
      const stillClosed = await page.evaluate(
        () => document.querySelector('[data-testid^="window-close-"]') === null
      );
      if (stillClosed) return;
      continue;
    }
    await page.waitForTimeout(150);
  }
}

/** Wait until the debounced preference write reached the server (no "未同步" badge). */
export async function waitForPreferencesSynced(page: Page) {
  await expect(page.getByTestId('pref-sync-status')).toHaveCount(0, { timeout: 10_000 });
}
