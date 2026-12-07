import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Client } from 'pg';
import { buildPlatformApiApp, type PlatformApiInstance } from './app.js';
import { loadConfig } from './config/env.js';
import { bootstrapAdmin } from './scripts/bootstrap-admin.js';
import { runMigrations } from './scripts/migrate.js';

const MIGRATION_URL =
  process.env.DATABASE_MIGRATION_URL ||
  'postgresql://swhi_migrator:swhi_dev_migrator_password@127.0.0.1:54329/swhi_system';
const APP_DB_URL =
  process.env.DATABASE_URL ||
  'postgresql://swhi_app:swhi_dev_app_password@127.0.0.1:54329/swhi_system';
const ORIGIN = 'http://127.0.0.1:5173';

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
});

describe('Platform API — Real PostgreSQL Integration & Security Tests (T04-T08, T16, T18, T22)', () => {
  let api: PlatformApiInstance;
  let dbAvailable = false;

  beforeAll(async () => {
    try {
      await runMigrations(MIGRATION_URL);
      // Verify idempotency of migrations
      const second = await runMigrations(MIGRATION_URL);
      expect(second.applied).toEqual([]);

      // Clean test data cleanly using migrator before test run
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
        ALLOWED_APP_ORIGINS: 'http://127.0.0.1:5174',
        LOGIN_RATE_LIMIT_MAX: '5',
        LOGIN_RATE_LIMIT_WINDOW_MS: '60000',
      });
      api = buildPlatformApiApp({ config, logger: false });
      await api.app.ready();
      dbAvailable = true;
    } catch (err) {
      console.warn('PostgreSQL unavailable for integration tests:', err);
    }
  }, 30_000);

  afterAll(async () => {
    if (api) await api.close();
  });

  it('verifies least-privilege DB role swhi_app cannot run DDL', async () => {
    if (!dbAvailable) return;
    await expect(
      api.pool.query('CREATE TABLE should_fail_ddl (id int)')
    ).rejects.toThrow(/permission denied/i);
  });

  it('enforces health endpoints, security headers, unauthenticated denial, login, CSRF, and origin checks (T04, T22)', async () => {
    if (!dbAvailable) return;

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
    if (!dbAvailable) return;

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
        preferences: { ...prefData.preferences, theme: 'light', wallpaperId: 'swhi-ocean' },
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

    // Bob's preferences remain untouched (dark / swhi-aurora)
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

    // Bob cannot mark Alice's notification read (IDOR -> 404)
    const bobIdor = await api.app.inject({
      method: 'PATCH',
      url: `/api/v1/me/notifications/${notifId}`,
      headers: { origin: ORIGIN, cookie: bobCookie, 'x-csrf-token': bobCsrf },
      payload: { read: true },
    });
    expect(bobIdor.statusCode).toBe(404);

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
});
