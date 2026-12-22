import { generateKeyPairSync } from 'node:crypto';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { Client } from 'pg';
import { buildPlatformApiApp, type PlatformApiInstance } from './app.js';
import { sha256Hex } from './auth/crypto.js';
import { loadConfig } from './config/env.js';
import { assertIsolatedTestDatabaseUrl } from './test-utils/test-db-guard.js';
import { bootstrapAdmin } from './scripts/bootstrap-admin.js';
import { runMigrations } from './scripts/migrate.js';
import { TodoAggregatorService } from './todos/todo-routes.js';
import { ProviderRunner } from './providers/provider-runner.js';

const EXPLICIT_PG_URL = Boolean(
  process.env.DATABASE_MIGRATION_URL?.trim() || process.env.DATABASE_URL?.trim()
);
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';
const describePg = EXPLICIT_PG_URL || REQUIRE_PG_TESTS ? describe : describe.skip;
const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system_test';
const APP_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system_test';
const ORIGIN = 'http://127.0.0.1:5173';
const APP_ORIGIN = 'http://127.0.0.1:5174';
const TEST_CREDENTIALS = [
  { id: 'sdk-current', appId: 'example.sdk-test', audienceOrigin: APP_ORIGIN, secret: 'a'.repeat(43) },
  { id: 'sdk-next', appId: 'example.sdk-test', audienceOrigin: APP_ORIGIN, secret: 'b'.repeat(43) },
  { id: 'other-current', appId: 'other.app', audienceOrigin: APP_ORIGIN, secret: 'c'.repeat(43) },
] as const;

const serviceHeaders = ({ id, secret }: typeof TEST_CREDENTIALS[number]) => ({
  'x-swhi-service-id': id,
  'x-swhi-service-secret': secret,
});

function extractCookie(res: { headers: Record<string, unknown> }, name: string): string | null {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [String(raw)] : [];
  for (const item of list) {
    const first = item.split(';')[0] ?? '';
    if (first.startsWith(`${name}=`)) return first;
  }
  return null;
}

describe('Platform API configuration security (T24)', () => {
  it('rejects incomplete enterprise configuration and insecure production endpoints', () => {
    const env = { DATABASE_URL: APP_DB_URL, AUTH_PROVIDER: 'enterprise' };
    expect(() => loadConfig(env)).toThrow();
    expect(() => loadConfig({ ...env, AUTH_PROVIDER: 'unknown' })).toThrow(/AUTH_PROVIDER/);
    expect(() => loadConfig({
      ...env, NODE_ENV: 'production', SESSION_COOKIE_NAME: '__Host-session',
      TRUSTED_ORIGINS: 'https://workspace.example.test', SESSION_CSRF_SECRET: 'a'.repeat(40),
      ENTERPRISE_BASE_URL: 'http://identity.example.test', ENTERPRISE_APP_ID: 'pc', ENTERPRISE_PUBLIC_KEY: 'invalid',
    })).toThrow(/HTTPS/);
  });

  it('refuses insecure production startup configs', () => {
    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: APP_DB_URL,
        SESSION_COOKIE_NAME: 'insecure_name',
        TRUSTED_ORIGINS: 'https://workspace.example.internal',
        SESSION_CSRF_SECRET: 'a'.repeat(40),
      })
    ).toThrow(/__Host-/);

    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: APP_DB_URL,
        SESSION_COOKIE_NAME: '__Host-swhi_session',
        TRUSTED_ORIGINS: 'http://workspace.example.internal',
        SESSION_CSRF_SECRET: 'a'.repeat(40),
      })
    ).toThrow(/https:\/\//);

    expect(() =>
      loadConfig({
        NODE_ENV: 'production',
        DATABASE_URL: APP_DB_URL,
        SESSION_COOKIE_NAME: '__Host-swhi_session',
        TRUSTED_ORIGINS: 'https://workspace.example.internal',
      })
    ).toThrow(/SESSION_CSRF_SECRET/);
  });

  it('refuses destructive tests against non-test databases (P0-01)', () => {
    expect(() =>
      assertIsolatedTestDatabaseUrl('postgresql://swhi_migrator:pw@127.0.0.1:54329/swhi_system')
    ).toThrow(/SAFETY GUARD/);
    expect(() =>
      assertIsolatedTestDatabaseUrl('postgresql://swhi_migrator:pw@127.0.0.1:54329/swhi_prod')
    ).toThrow(/SAFETY GUARD/);
    expect(
      assertIsolatedTestDatabaseUrl('postgresql://swhi_migrator:pw@127.0.0.1:54329/swhi_system_test')
    ).toBe('swhi_system_test');
  });

  it('rejects service credentials reused across apps', () => {
    const [first, , other] = TEST_CREDENTIALS;
    expect(() => loadConfig({
      DATABASE_URL: APP_DB_URL,
      ALLOWED_APP_ORIGINS: APP_ORIGIN,
      INTERNAL_SERVICE_CREDENTIALS: JSON.stringify([first, other].map(({ secret: _secret, ...credential }) => ({
        ...credential,
        secretHash: sha256Hex(first.secret),
      }))),
    })).toThrow(/unique IDs and secret hashes/);
  });
});

describePg('Platform API — Real PostgreSQL Integration & Security Tests (T04-T08, T16, T18, T22)', () => {
  let api: PlatformApiInstance;

  beforeAll(async () => {
    // P0-01: Hard-fail if DB is unreachable or not an isolated *_test database — NEVER silently skip!
    assertIsolatedTestDatabaseUrl(MIGRATION_URL, 'DATABASE_MIGRATION_URL');
    assertIsolatedTestDatabaseUrl(APP_DB_URL, 'DATABASE_URL');

    await runMigrations(MIGRATION_URL);
    // Verify idempotency of migrations
    const second = await runMigrations(MIGRATION_URL);
    expect(second.applied).toEqual([]);

    // Clean isolated test database cleanly using migrator before test run
    const cleaner = new Client({ connectionString: MIGRATION_URL });
    await cleaner.connect();
    await cleaner.query(
      `TRUNCATE TABLE notifications, user_preferences, app_grants, apps, sessions, user_roles, audit_events, users CASCADE`
    );
    await cleaner.end();

    await bootstrapAdmin({
      connectionString: MIGRATION_URL,
      login: 'admin.test',
      displayName: '测试管理员',
      password: 'AdminStrongPassword!2026',
    });

    const config = loadConfig({
      NODE_ENV: 'test',
      DATABASE_URL: APP_DB_URL,
      TRUSTED_ORIGINS: ORIGIN,
      ALLOWED_APP_ORIGINS: APP_ORIGIN,
      INTERNAL_SERVICE_CREDENTIALS: JSON.stringify(TEST_CREDENTIALS.map(({ secret, ...credential }) => ({
        ...credential,
        secretHash: sha256Hex(secret),
      }))),
      LOGIN_RATE_LIMIT_MAX: '5',
      LOGIN_RATE_LIMIT_WINDOW_MS: '60000',
    });
    api = buildPlatformApiApp({ config, logger: false });
    await api.app.ready();
  }, 30_000);

  afterAll(async () => {
    if (api) await api.close();
  });

  it('verifies least-privilege DB role swhi_app cannot run DDL', async () => {
    await expect(
      api.pool.query('CREATE TABLE should_fail_ddl (id int)')
    ).rejects.toThrow(/permission denied/i);
  });

  it('enforces health endpoints, security headers, unauthenticated denial, login, CSRF, and origin checks (T04, T22)', async () => {

    const ready = await api.app.inject({ method: 'GET', url: '/health/ready' });
    expect(ready.statusCode).toBe(200);
    expect(ready.headers['x-content-type-options']).toBe('nosniff');
    expect(ready.headers['x-frame-options']).toBe('DENY');
    expect(String(ready.headers['content-security-policy'])).toContain("frame-ancestors 'none'");

    // Unauthenticated protected endpoints must return 401
    const noAuth = await api.app.inject({ method: 'GET', url: '/api/v1/me/apps' });
    expect(noAuth.statusCode).toBe(401);

    // Untrusted origin on login must return 403
    const badOrigin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: 'https://evil.example.com' },
      payload: { login: 'admin.test', password: 'AdminStrongPassword!2026' },
    });
    expect(badOrigin.statusCode).toBe(403);

    // Wrong password returns unified 401
    const badPass = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'admin.test', password: 'WrongPassword123!' },
    });
    expect(badPass.statusCode).toBe(401);

    // Valid admin login succeeds and sets HttpOnly cookie
    const loginRes = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'admin.test', password: 'AdminStrongPassword!2026' },
    });
    expect(loginRes.statusCode).toBe(200);
    const cookie = extractCookie(loginRes, 'swhi_dev_session');
    expect(cookie).toBeTruthy();
    const loginBody = loginRes.json() as { status: string; csrfToken: string; user: { id: string } };
    expect(loginBody.status).toBe('authenticated');
    expect(loginBody.csrfToken.length).toBeGreaterThanOrEqual(20);

    // Mutation without CSRF token must fail 403
    const noCsrf = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/lock',
      headers: { origin: ORIGIN, cookie: cookie! },
    });
    expect(noCsrf.statusCode).toBe(403);

    // Rate limiting triggers 429 on repeated failed logins
    for (let i = 0; i < 6; i++) {
      await api.app.inject({
        method: 'POST',
        url: '/api/v1/auth/login',
        headers: { origin: ORIGIN },
        payload: { login: 'ratelimit.victim', password: 'wrong' },
      });
    }
    const limited = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'ratelimit.victim', password: 'wrong' },
    });
    expect(limited.statusCode).toBe(429);
  });

  it('enforces server-side lock screen, unlock token rotation, catalog grants, preference revisions, and user isolation (T05-T08, T16, T18, T22)', async () => {

    // 1. Login as admin
    const adminLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'admin.test', password: 'AdminStrongPassword!2026' },
    });
    const adminCookie = extractCookie(adminLogin, 'swhi_dev_session')!;
    const adminCsrf = (adminLogin.json() as { csrfToken: string }).csrfToken;

    // 2. Create two employee accounts (Alice & Bob)
    const aliceRes = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        login: 'alice',
        displayName: '张敏',
        password: 'AliceStrongPassword!2026',
        roles: ['employee'],
      },
    });
    expect(aliceRes.statusCode).toBe(201);
    const aliceId = (aliceRes.json() as { id: string }).id;

    const bobRes = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/users',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        login: 'bob',
        displayName: '李明',
        password: 'BobStrongPassword!2026',
        roles: ['employee'],
      },
    });
    expect(bobRes.statusCode).toBe(201);

    // 3. Register SDK test app in catalog & grant ONLY to Alice with subset of capabilities
    const appUpsert = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/example.sdk-test',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        enabled: true,
        manifest: {
          schemaVersion: 1,
          id: 'example.sdk-test',
          version: '0.1.0',
          name: 'SDK 验证应用',
          description: '独立 origin 验证',
          icon: 'icon:terminal',
          category: 'testing',
          entry: 'http://127.0.0.1:5174/',
          allowedOrigins: ['http://127.0.0.1:5174'],
          defaultRoute: '/',
          window: { defaultMode: 'normal', minWidth: 480, minHeight: 320, singleton: true },
          capabilities: ['window:title', 'theme:read', 'notification:create', 'context:write'],
          sdkVersion: { min: 1, max: 1 },
        },
      },
    });
    expect(appUpsert.statusCode).toBe(200);

    const grantRes = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/grants',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        userId: aliceId,
        appId: 'example.sdk-test',
        allowedCapabilities: ['window:title', 'theme:read', 'notification:create'],
      },
    });
    expect(grantRes.statusCode).toBe(200);

    // 4. Login as Alice & Bob
    const aliceLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'alice', password: 'AliceStrongPassword!2026' },
    });
    let aliceCookie = extractCookie(aliceLogin, 'swhi_dev_session')!;
    let aliceCsrf = (aliceLogin.json() as { csrfToken: string }).csrfToken;

    const bobLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'bob', password: 'BobStrongPassword!2026' },
    });
    const bobCookie = extractCookie(bobLogin, 'swhi_dev_session')!;
    const bobCsrf = (bobLogin.json() as { csrfToken: string }).csrfToken;

    // Employee must not access /admin/* (T22)
    const forbiddenAdmin = await api.app.inject({
      method: 'GET',
      url: '/api/v1/admin/users',
      headers: { cookie: aliceCookie },
    });
    expect(forbiddenAdmin.statusCode).toBe(403);

    // T08: Alice sees granted app with intersected capabilities; Bob sees empty catalog (default deny)
    const aliceApps = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: aliceCookie },
    });
    expect(aliceApps.statusCode).toBe(200);
    const aliceAppList = (aliceApps.json() as { apps: Array<{ manifest: { id: string }; grantedCapabilities: string[] }> }).apps;
    expect(aliceAppList).toHaveLength(1);
    expect(aliceAppList[0]!.grantedCapabilities).toEqual(['window:title', 'theme:read', 'notification:create']);

    const bobApps = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: bobCookie },
    });
    expect((bobApps.json() as { apps: unknown[] }).apps).toHaveLength(0);

    // T06: Lock screen blocks protected APIs (423), wrong password fails, right password rotates cookie & CSRF
    const lockRes = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/lock',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
    });
    expect(lockRes.statusCode).toBe(200);

    const lockedApps = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: aliceCookie },
    });
    expect(lockedApps.statusCode).toBe(423);

    const badUnlock = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/unlock',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
      payload: { password: 'wrong-password' },
    });
    expect(badUnlock.statusCode).toBe(401);

    const goodUnlock = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/unlock',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
      payload: { password: 'AliceStrongPassword!2026' },
    });
    expect(goodUnlock.statusCode).toBe(200);
    const rotatedCookie = extractCookie(goodUnlock, 'swhi_dev_session')!;
    const rotatedCsrf = (goodUnlock.json() as { csrfToken: string }).csrfToken;
    expect(rotatedCookie).not.toBe(aliceCookie);
    expect(rotatedCsrf).not.toBe(aliceCsrf);

    // Old pre-unlock cookie is now revoked
    const oldCookieCheck = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: aliceCookie },
    });
    expect(oldCookieCheck.statusCode).toBe(401);
    aliceCookie = rotatedCookie;
    aliceCsrf = rotatedCsrf;

    // T16: Preferences optimistic concurrency (revision conflict returns 409) & isolation
    const pref1 = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/preferences',
      headers: { cookie: aliceCookie },
    });
    expect(pref1.statusCode).toBe(200);
    const prefData = pref1.json() as { revision: number; preferences: Record<string, unknown> };
    expect(prefData.revision).toBe(1);

    const putOk = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/me/preferences',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
      payload: {
        expectedRevision: 1,
        preferences: { ...prefData.preferences, theme: 'light', wallpaperId: 'wp-vector-horizon' },
      },
    });
    expect(putOk.statusCode).toBe(200);
    expect((putOk.json() as { revision: number }).revision).toBe(2);

    // Stale revision 1 must return 409
    const putConflict = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/me/preferences',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
      payload: {
        expectedRevision: 1,
        preferences: { ...prefData.preferences, theme: 'dark' },
      },
    });
    expect(putConflict.statusCode).toBe(409);

    // Bob's preferences remain untouched (dark / wp-jingwei)
    const bobPref = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/preferences',
      headers: { cookie: bobCookie },
    });
    expect((bobPref.json() as { preferences: { theme: string } }).preferences.theme).toBe('dark');

    // T18 & T22: Notifications isolation, granted app check, cross-user IDOR denied (404)
    const aliceNotif = await api.app.inject({
      method: 'POST',
      url: '/api/v1/me/notifications',
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
      payload: {
        sourceAppId: 'example.sdk-test',
        title: '验证消息',
        body: '来自 SDK 测试应用的受控通知',
      },
    });
    expect(aliceNotif.statusCode).toBe(201);
    const notifId = (aliceNotif.json() as { id: string }).id;

    // Bob cannot create notification claiming ungranted app
    const bobSpoofApp = await api.app.inject({
      method: 'POST',
      url: '/api/v1/me/notifications',
      headers: { origin: ORIGIN, cookie: bobCookie, 'x-csrf-token': bobCsrf },
      payload: { sourceAppId: 'example.sdk-test', title: '伪造', body: '越权' },
    });
    expect(bobSpoofApp.statusCode).toBe(403);

    // Bob cannot mark or delete Alice's notification (IDOR -> 404)
    const bobIdor = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/me/notifications/${notifId}`,
      headers: { origin: ORIGIN, cookie: bobCookie, 'x-csrf-token': bobCsrf },
      payload: { read: true },
    });
    expect(bobIdor.statusCode).toBe(404);

    const bobDeleteIdor = await api.app.inject({
      method: 'DELETE',
      url: `/api/v1/me/notifications/${notifId}`,
      headers: { origin: ORIGIN, cookie: bobCookie, 'x-csrf-token': bobCsrf },
    });
    expect(bobDeleteIdor.statusCode).toBe(404);

    // Alice can delete her own notification
    const aliceDeleteNotif = await api.app.inject({
      method: 'DELETE',
      url: `/api/v1/me/notifications/${notifId}`,
      headers: { origin: ORIGIN, cookie: aliceCookie, 'x-csrf-token': aliceCsrf },
    });
    expect(aliceDeleteNotif.statusCode).toBe(200);
    expect(aliceDeleteNotif.json()).toEqual({ id: notifId, deleted: true });

    // Alice disables -> active session immediately revoked (T05, T22)
    const disableRes = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/admin/users/${aliceId}`,
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: { status: 'disabled' },
    });
    expect(disableRes.statusCode).toBe(200);

    const aliceAfterDisable = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/apps',
      headers: { cookie: aliceCookie },
    });
    expect(aliceAfterDisable.statusCode).toBe(401);
  });

  it('enforces trustMode/origin allowlist, single-use launch tickets, dynamic app widget providers, and TodoProvider boundary (P0-02, P0-03, P1-02, P1-03, P1-04)', async () => {
    const adminLogin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/login',
      headers: { origin: ORIGIN },
      payload: { login: 'admin.test', password: 'AdminStrongPassword!2026' },
    });
    expect(adminLogin.statusCode).toBe(200);
    const adminCookie = extractCookie(adminLogin, 'swhi_dev_session')!;
    const adminBody = adminLogin.json() as { csrfToken: string; user: { id: string } };
    const adminCsrf = adminBody.csrfToken;
    const adminId = adminBody.user.id;

    // P0-03: restricted_external is explicitly rejected in Phase 1.1
    const badTrust = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/ext.restricted',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        manifest: {
          schemaVersion: 1,
          id: 'ext.restricted',
          version: '0.1.0',
          name: '受限外部应用',
          icon: 'icon:compass',
          trustMode: 'restricted_external',
          entry: 'http://127.0.0.1:5174/',
          allowedOrigins: ['http://127.0.0.1:5174'],
          sandbox: { allowSameOrigin: false, allowForms: false },
          capabilities: [],
          sdkVersion: { min: 1, max: 1 },
        },
        enabled: true,
      },
    });
    expect(badTrust.statusCode).toBe(400);

    // P1-04: unallowlisted origin is rejected by ALLOWED_APP_ORIGINS
    const unallowlisted = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/evil.app',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        manifest: {
          schemaVersion: 1,
          id: 'evil.app',
          version: '0.1.0',
          name: '未备案应用',
          icon: 'icon:compass',
          trustMode: 'trusted_internal',
          entry: 'https://unapproved.example.com/',
          allowedOrigins: ['https://unapproved.example.com'],
          sandbox: { allowSameOrigin: true, allowForms: true },
          capabilities: ['theme:read'],
          sdkVersion: { min: 1, max: 1 },
        },
        enabled: true,
      },
    });
    expect(unallowlisted.statusCode).toBe(400);

    // Register example.sdk-test WITH an app-declared widget (P1-02)
    const upsertSdk = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/example.sdk-test',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        manifest: {
          schemaVersion: 1,
          id: 'example.sdk-test',
          version: '0.2.0',
          name: 'SDK 验证应用',
          icon: 'icon:terminal',
          category: 'testing',
          trustMode: 'trusted_internal',
          entry: 'http://127.0.0.1:5174/',
          allowedOrigins: ['http://127.0.0.1:5174'],
          sandbox: { allowSameOrigin: true, allowForms: true },
          capabilities: ['window:title', 'theme:read', 'notification:create'],
          widgets: [
            {
              id: 'example.sdk-test.workspace-probe',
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
        },
        enabled: true,
      },
    });
    expect(upsertSdk.statusCode).toBe(200);
    const sdkManifest = upsertSdk.json().manifest;
    const scopedWidget = sdkManifest.widgets[0];
    const crossNamespace = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/example.sdk-test',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        manifest: { ...sdkManifest, widgets: [{ ...scopedWidget, id: 'other.app.workspace-probe' }] },
      },
    });
    expect(crossNamespace.statusCode).toBe(400);
    const foreignProvider = await api.app.inject({
      method: 'PUT',
      url: '/api/v1/admin/apps/example.sdk-test',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: { manifest: { ...sdkManifest, widgets: [
        scopedWidget,
        { ...scopedWidget, id: 'example.sdk-test.foreign', dataProviderKey: 'system.workspace-metric' },
      ] } },
    });
    expect(foreignProvider.statusCode).toBe(200);

    // Grant example.sdk-test to admin
    const grantAdmin = await api.app.inject({
      method: 'POST',
      url: '/api/v1/admin/grants',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: {
        userId: adminId,
        appId: 'example.sdk-test',
        allowedCapabilities: ['window:title', 'theme:read', 'notification:create'],
      },
    });
    expect(grantAdmin.statusCode).toBe(200);

    // P0-02: Mint single-use Launch Assertion Ticket and redeem server-to-server
    const mint = (cookie = adminCookie, csrf = adminCsrf) => api.app.inject({
      method: 'POST',
      url: '/api/v1/apps/example.sdk-test/launch-ticket',
      headers: { origin: ORIGIN, cookie, 'x-csrf-token': csrf },
    });
    const ticketRes = await mint();
    expect(ticketRes.statusCode).toBe(201);
    const { ticket, audienceOrigin } = ticketRes.json() as { ticket: string; audienceOrigin: string };
    expect(audienceOrigin).toBe('http://127.0.0.1:5174');

    const [currentKey, nextKey, otherKey] = TEST_CREDENTIALS;
    const redeem = (
      headers: Record<string, string>,
      payload: object = { ticket, appId: 'example.sdk-test', audienceOrigin }
    ) => api.app.inject({
      method: 'POST',
      url: '/api/v1/internal/launch-tickets/redeem',
      headers,
      payload,
    });
    expect((await redeem({ ...serviceHeaders(currentKey), 'x-swhi-service-secret': nextKey.secret })).statusCode).toBe(401);
    expect((await redeem(serviceHeaders(otherKey))).statusCode).toBe(401);
    expect((await redeem(serviceHeaders(otherKey), { ticket, appId: otherKey.appId, audienceOrigin })).statusCode).toBe(401);
    expect((await redeem({ ...serviceHeaders(currentKey), origin: ORIGIN })).statusCode).toBe(401);
    expect((await redeem(serviceHeaders(currentKey), {
      ticket, appId: currentKey.appId, audienceOrigin: 'https://other.example.com',
    })).statusCode).toBe(401);

    // Overlapping rotation credentials can both authenticate; the ticket can still succeed only once.
    const attempts = await Promise.all([redeem(serviceHeaders(currentKey)), redeem(serviceHeaders(nextKey))]);
    expect(attempts.map((attempt) => attempt.statusCode).sort()).toEqual([200, 401]);
    const redeemed = attempts.find((attempt) => attempt.statusCode === 200)!.json();
    expect(redeemed.verified).toBe(true);
    expect(redeemed.user.login).toBe('admin.test');
    expect(redeemed.grantedCapabilities).toContain('window:title');

    const businessStatus = async (credential = nextKey as typeof TEST_CREDENTIALS[number]) => {
      const response = await api.app.inject({
        method: 'POST',
        url: '/api/v1/internal/business-sessions/status',
        headers: serviceHeaders(credential),
        payload: { businessSessionId: redeemed.businessSessionId },
      });
      expect(response.statusCode).toBe(200);
      return response.json();
    };
    expect(await businessStatus()).toEqual({ status: 'active', expiresAt: redeemed.sessionExpiresAt });
    expect(await businessStatus(otherKey)).toEqual({ status: 'inactive' });
    const mintedBeforeLock = await mint();
    expect(mintedBeforeLock.statusCode).toBe(201);
    const pendingTicket = mintedBeforeLock.json();
    const lock = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/lock',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
    });
    expect(lock.statusCode).toBe(200);
    expect((await businessStatus()).status).toBe('locked');
    expect((await redeem(serviceHeaders(nextKey), pendingTicket)).statusCode).toBe(401);
    const unlock = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/unlock',
      headers: { origin: ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      payload: { password: 'AdminStrongPassword!2026' },
    });
    expect(unlock.statusCode).toBe(200);
    const rotatedCookie = extractCookie(unlock, 'swhi_dev_session')!;
    expect(rotatedCookie).not.toBe(adminCookie);
    expect(await businessStatus(currentKey)).toEqual({ status: 'active', expiresAt: redeemed.sessionExpiresAt });
    expect((await redeem(serviceHeaders(nextKey), pendingTicket)).statusCode).toBe(401);

    // P1-02: App-declared widget appears in dynamic catalog and returns live validated data
    const widgetCat = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/widgets/catalog',
      headers: { cookie: rotatedCookie },
    });
    expect(widgetCat.statusCode).toBe(200);
    const widgets = (widgetCat.json() as { widgets: Array<{ id: string }> }).widgets;
    expect(widgets.some((w) => w.id === 'example.sdk-test.workspace-probe')).toBe(true);
    expect(widgets.some((w) => w.id === 'example.sdk-test.foreign')).toBe(false);

    const widgetData = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/widgets/example.sdk-test.workspace-probe/data',
      headers: { cookie: rotatedCookie },
    });
    expect(widgetData.statusCode).toBe(200);
    expect((widgetData.json() as { data: { kind: string; headline: string } }).data.kind).toBe('metric');

    // P1-03: /api/v1/me/todos returns empty list by default (zero fabricated todos)
    const todosRes = await api.app.inject({
      method: 'GET',
      url: '/api/v1/me/todos',
      headers: { cookie: rotatedCookie },
    });
    expect(todosRes.statusCode).toBe(200);
    expect((todosRes.json() as { items: unknown[]; providers: unknown[] }).items).toEqual([]);

    // P1-03: TodoAggregatorService enforces app authorization, ownership & error isolation
    const aggregator = new TodoAggregatorService(new ProviderRunner(40, 2));
    aggregator.registerProvider({
      id: 'production.mgmt',
      appId: 'production.management',
      label: '生产项目管理',
      fetchUserTodos: async () => [
        {
          id: 't1',
          providerId: 'production.mgmt',
          appId: 'production.management',
          externalId: 'EXT-1',
          title: '待审批生产计划',
          status: 'pending',
          priority: 'high',
          dueAt: null,
          sourceLabel: '生产项目管理',
          deepLink: { appId: 'production.management', route: '/projects/1' },
          updatedAt: new Date().toISOString(),
        },
        {
          id: 't-spoof',
          providerId: 'production.mgmt',
          appId: 'other.app',
          externalId: 'EXT-2',
          title: '越权冒充其他应用',
          status: 'pending',
          priority: 'normal',
          dueAt: null,
          sourceLabel: 'Spoof',
          deepLink: { appId: 'other.app', route: '/' },
          updatedAt: new Date().toISOString(),
        },
      ],
    });
    let didCancel = false;
    aggregator.registerProvider({
      id: 'hanging.provider',
      appId: 'example.sdk-test',
      label: '超时数据源',
      fetchUserTodos: ({ signal }) => new Promise<never>((_resolve, reject) => {
        signal.addEventListener('abort', () => {
          didCancel = true;
          reject(signal.reason);
        }, { once: true });
      }),
    });
    aggregator.registerProvider({
      id: 'broken.provider',
      appId: 'example.sdk-test',
      label: '故障数据源',
      fetchUserTodos: async () => {
        throw new Error('upstream timeout');
      },
    });
    const aggOut = await aggregator.aggregateForUser({
      userId: adminId,
      grantedAppIds: new Set(['production.management', 'example.sdk-test']),
      status: 'open',
      limit: 20,
    });
    expect(aggOut.items).toHaveLength(1);
    expect(aggOut.items[0]!.id).toBe('t1');
    expect(aggOut.providers.find((p) => p.id === 'broken.provider')?.status).toBe('degraded');
    expect(aggOut.providers.find((p) => p.id === 'hanging.provider')?.status).toBe('degraded');
    expect(didCancel).toBe(true);

    const logout = await api.app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: ORIGIN, cookie: rotatedCookie, 'x-csrf-token': unlock.json().csrfToken },
    });
    expect(logout.statusCode).toBe(200);
    expect(await businessStatus()).toEqual({ status: 'inactive' });
  });

  it('isolates enterprise accounts, rechecks identity at unlock and never falls back to local auth', async () => {
    const publicKey = generateKeyPairSync('rsa', { modulusLength: 2048 })
      .publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
    const config = loadConfig({
      NODE_ENV: 'test', DATABASE_URL: APP_DB_URL, AUTH_PROVIDER: 'enterprise',
      ENTERPRISE_BASE_URL: 'https://identity.example.test', ENTERPRISE_APP_ID: 'workspace',
      ENTERPRISE_PUBLIC_KEY: publicKey, TRUSTED_ORIGINS: ORIGIN,
    });
    const enterprise = buildPlatformApiApp({ config, pool: api.pool });
    const login = 'admin.test';
    const password = 'AdminStrongPassword!2026';
    const subject = '9223372036854775806';
    let userId = subject;
    let unavailable = false;
    let denied = false;
    let tenantId = '000000';
    let status = '0';
    const token = 'upstream-token-only';
    const upstream = vi.fn(async (url: string, _options: RequestInit) => {
      if (unavailable) throw new Error('network error');
      if (url.endsWith('/auth/login')) {
        if (denied) return Response.json({ code: 500, msg: 'denied', data: null });
        return Response.json({ code: 200, data: {
          loginStatus: true, app_id: 'workspace', access_token: token, expire_in: 300,
        } });
      }
      return Response.json({ code: 200, data: {
        user: { userId, userName: login, tenantId, nickName: '企业用户', status },
        roles: ['platform_admin'], permissions: ['*:*:*'],
      } });
    });
    vi.stubGlobal('fetch', upstream);
    const signIn = () => enterprise.app.inject({
      method: 'POST', url: '/api/v1/auth/login', headers: { origin: ORIGIN }, payload: { login, password },
    });
    try {
      const res = await signIn();
      expect(res.statusCode).toBe(200);
      const info = res.json();
      expect(info.user).toMatchObject({ enterpriseLogin: login, roles: ['employee'] });
      expect(info.user.login).not.toBe(login);
      expect(Date.parse(info.expiresAt)).toBeLessThanOrEqual(Date.now() + 300_000);
      expect(res.body).not.toContain(token);
      expect(upstream.mock.calls[0]?.[0]).toBe('https://identity.example.test/auth/login');
      expect(upstream.mock.calls[0]?.[1].body).not.toContain(password);
      expect(upstream.mock.calls[0]?.[1].headers).toHaveProperty('encrypt-key');
      expect(upstream.mock.calls[1]?.[1].headers).toEqual({
        authorization: 'Bearer ' + token,
        appid: 'workspace',
      });
      const account = await api.pool.query('SELECT external_subject, password_hash FROM users WHERE id = $1', [info.user.id]);
      expect(account.rows[0]).toEqual({ external_subject: subject, password_hash: null });
      const cookie = extractCookie(res, config.sessionCookieName)!;
      const headers = { cookie, origin: ORIGIN, 'x-csrf-token': info.csrfToken };
      const local = await api.app.inject({ method: 'GET', url: '/api/v1/auth/session', headers });
      expect(local.json().status).toBe('unauthenticated');
      const post = (route: string) => enterprise.app.inject({
        method: 'POST', url: '/api/v1/auth/' + route, headers, payload: { password },
      });
      expect((await post('change-password')).statusCode).toBe(403);
      expect((await post('lock')).statusCode).toBe(200);
      userId = '123';
      expect((await post('unlock')).statusCode).toBe(401);
      userId = subject;
      expect((await post('unlock')).statusCode).toBe(200);
      expect((await signIn()).json().user.id).toBe(info.user.id);
      tenantId = 'different-tenant';
      expect((await signIn()).statusCode).toBe(401);
      tenantId = '000000';
      status = '1';
      expect((await signIn()).statusCode).toBe(401);
      status = '0';
      await api.pool.query("UPDATE users SET status = 'disabled' WHERE id = $1", [info.user.id]);
      expect((await signIn()).statusCode).toBe(401);
      denied = true;
      expect((await signIn()).statusCode).toBe(401);
      unavailable = true;
      expect((await signIn()).statusCode).toBe(503);
    } finally {
      vi.unstubAllGlobals();
      await enterprise.close();
    }
  });
});
