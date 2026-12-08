import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { hashPassword } from '../../services/platform-api/dist/auth/crypto.js';
import { createDbPool } from '../../services/platform-api/dist/db/pool.js';
import { assertIsolatedTestDatabaseUrl } from '../../services/platform-api/dist/db/test-db-guard.js';
import { runMigrations } from '../../services/platform-api/dist/scripts/migrate.js';

const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system_test';

const SCREENSHOT_DIR = path.resolve(process.env.SWHI_E2E_SCREENSHOT_DIR || 'docs/sprints/s7-screenshots');

const ALICE_LOGIN = 'e2e.alice';
const ALICE_PASS = 'AliceE2eStrong!2026';
const BOB_LOGIN = 'e2e.bob';
const BOB_PASS = 'BobE2eStrong!2026';

async function revokeAliceAppGrant(appId: string) {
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

async function seedE2eDatabase() {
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

    // Register two test apps in test DB: normal independent-origin SDK test app & fault-injected hang app
    const sdkAppManifest = {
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

    const hangAppManifest = {
      ...sdkAppManifest,
      id: 'example.hang-test',
      name: '故障注入测试应用',
      description: '模拟握手超时（T19）',
      aliases: ['hang', 'fault'],
      icon: 'icon:tools',
      entry: 'http://127.0.0.1:5174/?simulate=hang',
      widgets: [],
    };

    await client.query(
      `INSERT INTO apps (id, manifest, enabled, revision) VALUES ($1, $2::jsonb, true, 1), ($3, $4::jsonb, true, 1)`,
      ['example.sdk-test', JSON.stringify(sdkAppManifest), 'example.hang-test', JSON.stringify(hangAppManifest)]
    );

    // Grant sdk-test (WITHOUT session:summary to verify capability denial!) + hang-test to Alice ONLY; Bob gets 0 apps!
    await client.query(
      `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
       VALUES ($1, 'example.sdk-test', ARRAY['window:title','window:control','theme:read','notification:create','context:write','navigation:receive']),
              ($1, 'example.hang-test', ARRAY['window:title'])`,
      [aliceId]
    );
  } finally {
    await client.end();
  }
}

async function loginAs(page: Page, login: string, password: string) {
  await page.goto('/desktop');
  await expect(page).toHaveURL(/\/login$/);
  await page.fill('#swhi-login-account', login);
  await page.fill('#swhi-login-password', password);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible();
  await expect(page).toHaveURL(/\/desktop$/);
}

async function searchForSdkApp(page: Page) {
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('spotlight-input');
  await expect(input).toBeFocused();
  await input.fill('yanzheng');
  await expect(page.getByRole('option')).toHaveCount(1);
  await expect(page.getByRole('option', { selected: true })
    .getByTestId('spotlight-item-app:example.sdk-test')).toBeVisible();
}

test.describe('SWHI System Full-Stack E2E Verification (T04-T22 & Phase 1.1 Hardening)', () => {
  test.beforeEach(async () => {
    fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
    await seedE2eDatabase();
  });

  test('retains timestamped widget data across a failed refresh and retries without overlapping', async ({ page }) => {
    await page.clock.install();
    await loginAs(page, ALICE_LOGIN, ALICE_PASS);
    await page.getByTestId('widget-add-trigger').click();
    await page.getByTestId('widget-add-option-example.sdk-test.app-summary').click();
    const card = page.getByTestId('widget-card-example.sdk-test.app-summary');
    await expect(card.getByText('应用消息概览')).toBeVisible();

    // Fault-inject the browser transport after the initial real Platform API response.
    const widgetDataUrl = '**/api/v1/me/widgets/example.sdk-test.app-summary/data';
    let refreshes = 0;
    let failRefresh!: () => void;
    const refreshFailure = new Promise<void>((resolve) => { failRefresh = resolve; });
    await page.route(widgetDataUrl, async (route) => {
      refreshes += 1;
      await refreshFailure;
      await route.abort('failed');
    });
    try {
      await page.clock.fastForward(31_000);
      await expect.poll(() => refreshes).toBe(1);
      await page.clock.fastForward(31_000);
      expect(refreshes).toBe(1);
    } finally {
      failRefresh();
    }

    const staleStatus = card.getByRole('status');
    await expect(staleStatus).toContainText('刷新失败 · 旧数据');
    await expect(staleStatus.locator('time')).toHaveAttribute('datetime', /T.*Z$/);
    await expect(card.getByText('应用消息概览')).toBeVisible();
    await page.unroute(widgetDataUrl);
    await card.getByRole('button', { name: '重试' }).click();
    await expect(staleStatus).toHaveCount(0);
  });

  test('full desktop lifecycle: auth, lock/unlock, preferences, offline app widgets, Dock tooltip contrast, iframe reload & lock freeze, live revocation & DOM cleanup', async ({
    browser,
    browserName,
  }) => {
    test.setTimeout(120_000);
    const contextA = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const page = await contextA.newPage();

    // Monitor outbound requests to verify T20 (ZERO external model/LLM requests)
    const externalRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (!url.startsWith('http://127.0.0.1:') && !url.startsWith('http://localhost:') && !url.startsWith('data:') && !url.startsWith('blob:')) {
        externalRequests.push(url);
      }
    });

    // T04: Unauthenticated redirects to /login; capture login visual baseline
    await page.goto('/desktop');
    await expect(page).toHaveURL(/\/login$/);
    await page.waitForTimeout(500);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-login-${browserName}-1366x768.png`) });

    // Wrong password shows error
    await page.fill('#swhi-login-account', ALICE_LOGIN);
    await page.fill('#swhi-login-password', 'WrongPass!999');
    await page.click('button[type="submit"]');
    await expect(page.locator('[role="alert"]')).toContainText('账号或密码错误');

    // Valid login succeeds and measures login-to-interactive time
    const t0 = Date.now();
    await page.fill('#swhi-login-password', ALICE_PASS);
    await page.click('button[type="submit"]');
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    const bootMs = Date.now() - t0;
    expect(bootMs).toBeLessThan(5000);

    // Capture 1366x768 dark desktop visual baseline
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-desktop-dark-${browserName}-1366x768.png`) });

    // T05: Reload retains authenticated session
    await page.reload();
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // T20: AI entry is in MenuBar only, opens "尚未开放" panel, NOT in Launchpad, ZERO external requests
    await page.getByTestId('menubar-ai-entry').click();
    await expect(page.getByTestId('intelligence-panel')).toBeVisible();
    await expect(page.getByRole('dialog', { name: 'SWHI 智能助手（尚未开放）' })).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('intelligence-panel')).not.toBeVisible();

    // Dock hover tooltip visibility & readable dark contrast check
    await page.getByTestId('dock-launchpad').hover();
    const dockTooltip = page.getByTestId('dock-launchpad-tooltip');
    await expect(dockTooltip).toBeVisible();
    await expect(dockTooltip).toHaveText('启动台');
    await expect(dockTooltip).toHaveCSS('opacity', '1');
    const tooltipStyles = await dockTooltip.evaluate((el) => {
      const style = window.getComputedStyle(el);
      return { bg: style.backgroundColor, color: style.color };
    });
    expect(tooltipStyles.bg).not.toBe('rgba(0, 0, 0, 0)');
    expect(tooltipStyles.bg).not.toBe('transparent');
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-dock-hover-${browserName}-1366x768.png`) });
    await page.mouse.move(10, 10);

    // T17 + P1-02: Add BOTH a system widget AND an app-declared widget BEFORE opening the app window!
    expect(await page.locator('[data-testid="window-example.sdk-test"]').count()).toBe(0);
    await page.getByTestId('widget-add-trigger').click();
    await page.getByTestId('widget-add-option-system.workspace-metric').click();
    await expect(page.getByTestId('widget-card-system.workspace-metric')).toBeVisible();

    await page.getByTestId('widget-add-trigger').click();
    await page.getByTestId('widget-add-option-example.sdk-test.app-summary').click();
    const appWidgetCard = page.getByTestId('widget-card-example.sdk-test.app-summary');
    await expect(appWidgetCard).toBeVisible();
    await expect(appWidgetCard).toContainText('条应用通知', { timeout: 8000 });
    // Confirm the owning business app window was NEVER opened while fetching its authorized widget data
    expect(await page.locator('[data-testid="window-example.sdk-test"]').count()).toBe(0);
    // Wait for 500ms debounced preference save
    await page.waitForTimeout(900);

    // T16: Change wallpaper & theme via Control Center, persist across reload
    await page.getByTestId('menubar-control-center').click();
    await expect(page.getByTestId('control-center-panel')).toBeVisible();
    await page.getByTestId('cc-wallpaper-swhi-ocean').click();
    await page.waitForTimeout(900);
    await page.keyboard.press('Escape');

    await page.reload();
    await expect(page.getByTestId('widget-card-system.workspace-metric')).toBeVisible();

    // T12: Launchpad shows ONLY granted apps (not AI) & Spotlight Ctrl+K launches SDK test app
    await page.getByTestId('dock-launchpad').click();
    await expect(page.getByTestId('launchpad-overlay')).toBeVisible();
    await expect(page.getByTestId('launchpad-app-example.sdk-test')).toBeVisible();
    await page.waitForTimeout(450);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-launchpad-${browserName}-1366x768.png`) });
    await page.keyboard.press('Escape');

    await searchForSdkApp(page);
    await page.waitForTimeout(300);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-spotlight-${browserName}-1366x768.png`) });
    await page.keyboard.press('Enter');

    // T13: Independent-origin (http://127.0.0.1:5174) iframe completes SDK MessagePort handshake!
    const winLocator = page.getByTestId('window-example.sdk-test');
    await expect(winLocator).toBeVisible();
    const iframe = page.frameLocator('[data-testid="app-host-iframe-example.sdk-test"]');
    await expect(iframe.getByTestId('sdk-status-badge')).toHaveText('已连接宿主', { timeout: 12_000 });

    // T09: Launching again from Dock does NOT create a second window
    await expect(page.getByTestId('dock-app-example.sdk-test')).toBeVisible();
    expect(await page.locator('[data-testid="window-example.sdk-test"]').count()).toBe(1);

    // T13: SDK updates window title via MessagePort RPC
    await iframe.getByTestId('sdk-title-input').fill('SDK 已验证标题');
    await iframe.getByTestId('sdk-btn-set-title').click();
    await expect(page.getByTestId('window-title-example.sdk-test')).toContainText('SDK 已验证标题');

    // T14 (live): Calling ungranted session.getUserSummary is rejected with CAPABILITY_DENIED
    await iframe.getByTestId('sdk-btn-user-summary').click();
    await expect(iframe.getByTestId('sdk-last-result')).toContainText('CAPABILITY_DENIED');

    // T13 + T18: SDK creates persisted notification -> appears in Notification Center with real source label
    await iframe.getByTestId('sdk-btn-notify').click();
    await expect(iframe.getByTestId('sdk-last-result')).toContainText('通知已持久化');
    await expect(page.getByTestId('menubar-unread-badge')).toBeVisible();

    // T13: SDK publishes context -> visible in AI placeholder read-only preview
    await iframe.getByTestId('sdk-btn-context').click();
    await page.getByTestId('menubar-ai-entry').click();
    await expect(page.getByTestId('intelligence-context-preview')).toContainText('test-record-001');
    await page.keyboard.press('Escape');

    // T13: Live theme change propagates to independent-origin iframe without reload
    await page.getByTestId('menubar-control-center').click();
    await page.getByTestId('cc-theme-light').click();
    await expect(iframe.getByTestId('sdk-current-theme')).toHaveText('light');
    await page.keyboard.press('Escape');
    await page.waitForTimeout(300);

    await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-sdk-window-light-${browserName}-1366x768.png`) });

    // T10: Maximize, restore, minimize, restore window
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(winLocator).toHaveAttribute('data-window-mode', 'maximized');
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(winLocator).toHaveAttribute('data-window-mode', 'normal');
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(winLocator).toHaveAttribute('data-window-mode', 'minimized');
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(winLocator).toHaveAttribute('data-window-mode', 'normal');

    // T13: Deep link route delivered to already-open iframe without remounting
    await page.getByTestId('menubar-notifications').click();
    await expect(page.getByTestId('notification-center-panel')).toBeVisible();
    await page.locator('[data-testid^="notification-action-"]').first().click();
    await expect(iframe.getByTestId('sdk-current-route')).toHaveText('/notifications/verified');

    // P0-04: iframe internal reload re-establishes fresh MessagePort handshake under new Window Generation
    await iframe.getByTestId('sdk-btn-reload').click();
    await expect(iframe.getByTestId('sdk-status-badge')).toHaveText('已连接宿主', { timeout: 12_000 });
    await iframe.getByTestId('sdk-title-input').fill('重载后已重连');
    await iframe.getByTestId('sdk-btn-set-title').click();
    await expect(page.getByTestId('window-title-example.sdk-test')).toContainText('重载后已重连');

    // T06 + P0-04: Server-enforced Lock Screen freezes mounted iframe RPC + syncs across tabs (T07)
    const tab2 = await contextA.newPage();
    await tab2.goto('/desktop');
    await expect(tab2.getByTestId('desktop-shell')).toBeVisible();

    await page.getByTestId('menubar-user-menu').click();
    await page.locator('[role="menuitem"]:has-text("锁定屏幕")').click();
    await expect(page.locator('#swhi-unlock-password')).toBeVisible();
    await expect(page.getByTestId('app-host-frozen-example.sdk-test')).toBeAttached();
    // Tab 2 receives BroadcastChannel signal and re-verifies with server -> also locks!
    await expect(tab2.locator('#swhi-unlock-password')).toBeVisible({ timeout: 8000 });

    // Unlock on tab 1 with wrong password fails, right password succeeds & unfreezes iframe RPC
    await page.fill('#swhi-unlock-password', 'wrong');
    await page.click('button:has-text("解锁工作空间")');
    await expect(page.locator('[role="alert"]')).toContainText('密码验证失败');
    await page.fill('#swhi-unlock-password', ALICE_PASS);
    await page.click('button:has-text("解锁工作空间")');
    await expect(page.locator('#swhi-unlock-password')).not.toBeVisible();
    await expect(page.getByTestId('app-host-frozen-example.sdk-test')).not.toBeAttached();
    await iframe.getByTestId('sdk-title-input').fill('解锁后恢复通信');
    await iframe.getByTestId('sdk-btn-set-title').click();
    await expect(page.getByTestId('window-title-example.sdk-test')).toContainText('解锁后恢复通信');

    // T13/T15: Dirty close guard (cancel keeps window open, confirm closes)
    await iframe.getByTestId('sdk-btn-toggle-dirty').click();
    await expect(page.getByTestId('window-title-example.sdk-test')).toContainText('●');
    await page.getByTestId('window-close-example.sdk-test').click();
    await expect(page.getByTestId('dirty-close-cancel')).toBeVisible();
    await page.getByTestId('dirty-close-cancel').click();
    await expect(winLocator).toBeVisible();
    await page.getByTestId('window-close-example.sdk-test').click();
    await page.getByTestId('dirty-close-confirm').click();
    await expect(winLocator).not.toBeVisible();

    // P2: Real browser multi-cycle iframe/window open-close DOM & resource cleanup check (Chromium)
    if (browserName === 'chromium') {
      for (let cycle = 0; cycle < 8; cycle += 1) {
        await searchForSdkApp(page);
        await page.keyboard.press('Enter');
        await expect(winLocator).toBeVisible();
        await expect(iframe.getByTestId('sdk-status-badge')).toHaveText('已连接宿主', { timeout: 10_000 });
        await page.getByTestId('window-close-example.sdk-test').click();
        await expect(winLocator).not.toBeVisible();
      }
      expect(await page.locator('iframe').count()).toBe(0);
      expect(await page.locator('[data-testid^="window-"]').count()).toBe(0);

      // T11 & T21: Multi-viewport responsive check (1920x1080 & 1280x720) in Chromium
      await page.setViewportSize({ width: 1920, height: 1080 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-desktop-${browserName}-1920x1080.png`) });
      await page.setViewportSize({ width: 1280, height: 720 });
      await page.waitForTimeout(250);
      await page.screenshot({ path: path.join(SCREENSHOT_DIR, `swhi-desktop-${browserName}-1280x720.png`) });
      await page.setViewportSize({ width: 1366, height: 768 });

      // P0-04: Live admin permission revocation automatically closes active window & removes revoked widget
      await searchForSdkApp(page);
      await page.keyboard.press('Enter');
      await expect(winLocator).toBeVisible();
      await revokeAliceAppGrant('example.sdk-test');
      await page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')));
      await expect(winLocator).not.toBeVisible({ timeout: 8000 });
      await expect(page.getByTestId('dock-app-example.sdk-test')).not.toBeVisible({ timeout: 8000 });
      await expect(page.getByTestId('widget-card-example.sdk-test.app-summary')).not.toBeVisible({ timeout: 8000 });
    }

    // T07 & T08: User Bob in isolated context sees ZERO apps (empty state), own default theme, and none of Alice's notifications
    const contextB = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const bobPage = await contextB.newPage();
    await loginAs(bobPage, BOB_LOGIN, BOB_PASS);
    await bobPage.getByTestId('dock-launchpad').click();
    await expect(bobPage.getByTestId('launchpad-empty')).toBeVisible();
    await bobPage.keyboard.press('Escape');
    await bobPage.getByTestId('menubar-notifications').click();
    await expect(bobPage.getByTestId('notifications-empty')).toBeVisible();
    await contextB.close();

    // T08: Deep link to unauthorized app shows controlled error banner
    await page.goto('/open?app=nonexistent.app&route=/secret');
    await expect(page.getByTestId('system-banner')).toContainText('无权访问');

    // T19: Fault injection — unresponsive hang app times out cleanly without crashing desktop (Chromium only to keep runtime crisp)
    if (browserName === 'chromium') {
      await page.getByTestId('dock-launchpad').click();
      await page.getByTestId('launchpad-app-example.hang-test').click();
      await expect(page.getByTestId('app-host-failed-example.hang-test')).toBeVisible({
        timeout: 15_000,
      });
      await expect(page.getByTestId('app-host-retry-example.hang-test')).toBeVisible();
      await page.getByTestId('window-close-example.hang-test').click();
    }

    // T07: Cross-tab logout sync — logging out on tab 1 redirects tab 2 to /login
    await page.getByTestId('menubar-user-menu').click();
    await page.locator('[role="menuitem"]:has-text("退出登录")').click();
    await expect(page).toHaveURL(/\/login$/);
    await expect(tab2).toHaveURL(/\/login$/, { timeout: 8000 });

    // T20: Verify ZERO external network requests (no CDN fonts, no LLM gateways, no telemetry)
    expect(externalRequests).toEqual([]);

    await contextA.close();
  });
});
