import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient, RedeemedTicketPayload } from './auth/platform-client.js';
import type { ProductionApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedProductionData } from './scripts/seed.js';

const PG_TEST_URL = process.env.PRODUCTION_TEST_DATABASE_URL?.trim();
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';

function assertSafeTestDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run destructive PostgreSQL integration tests against non-test database "${dbName}". Database name must end with "_test".`
    );
  }
}

const shouldRun = Boolean(PG_TEST_URL) || REQUIRE_PG_TESTS;
const describePg = shouldRun ? describe : describe.skip;

describePg('@swhi/production-api real PostgreSQL integration (zero fake pool)', () => {
  let pool: Pool;
  let config: ProductionApiConfig;

  const tickets = new Map<string, RedeemedTicketPayload>();
  const sessionStatuses = new Map<string, 'active' | 'locked' | 'revoked' | 'expired'>();

  const platformClient: PlatformAuthClient = {
    async redeemLaunchTicket(ticket: string) {
      const payload = tickets.get(ticket) ?? null;
      if (payload) {
        tickets.delete(ticket); // One-time ticket enforcement
      }
      return payload;
    },
    async checkBusinessSessionStatus(businessSessionId: string) {
      const status = sessionStatuses.get(businessSessionId) ?? 'revoked';
      return {
        status,
        expiresAt: status === 'active' ? new Date(Date.now() + 3_600_000).toISOString() : undefined,
      };
    },
  };

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error(
        'PRODUCTION_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true (no silent skip allowed).'
      );
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);

    pool = new Pool({ connectionString: PG_TEST_URL });
    // Verify live PostgreSQL connectivity (fails loudly if unreachable!)
    await pool.query('SELECT 1');

    // Clean schema & run real SQL migrations + real seed
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(PG_TEST_URL);
    await seedProductionData(PG_TEST_URL);

    config = {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3002,
      databaseUrl: PG_TEST_URL,
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'production.management',
      serviceSecret: 's'.repeat(40),
      appId: 'production.management',
      audienceOrigin: 'http://127.0.0.1:3082',
      providerToken: 'p'.repeat(40),
      sessionCookieName: 'swhi_production_session',
      trustedOrigins: ['http://127.0.0.1:3082'],
      statusRevalidateMs: 60_000,
    };
  });

  afterAll(async () => {
    if (pool) {
      await pool.end();
    }
  });

  function registerTicket(
    ticket: string,
    user: { id: string; login: string; displayName: string; roles: string[] },
    businessSessionId: string
  ) {
    sessionStatuses.set(businessSessionId, 'active');
    tickets.set(ticket, {
      verified: true,
      user,
      appId: 'production.management',
      audienceOrigin: 'http://127.0.0.1:3082',
      grantedCapabilities: ['window:title', 'session:summary'],
      businessSessionId,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  it('enforces real per-user project list, export, detail (403), and workbench scoping in PostgreSQL', async () => {
    const app = await buildApp({ pool, config, platformClient, logger: false });

    const aliceUser = {
      id: '11111111-1111-4111-8111-111111111111',
      login: 'alice',
      displayName: '林晓',
      roles: ['employee'],
    };
    const bobUser = {
      id: '22222222-2222-4222-8222-222222222222',
      login: 'bob',
      displayName: '周航',
      roles: ['employee'],
    };
    const adminUser = {
      id: '33333333-3333-4333-8333-333333333333',
      login: 'admin',
      displayName: '系统管理员',
      roles: ['platform_admin'],
    };

    registerTicket('a'.repeat(40), aliceUser, 'aaaa1111-1111-4111-8111-111111111111');
    registerTicket('b'.repeat(40), bobUser, 'bbbb2222-2222-4222-8222-222222222222');
    registerTicket('c'.repeat(40), adminUser, 'cccc3333-3333-4333-8333-333333333333');

    const aliceCookie = String(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: config.audienceOrigin },
          payload: { ticket: 'a'.repeat(40) },
        })
      ).headers['set-cookie']
    ).split(';')[0]!;

    const bobCookie = String(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: config.audienceOrigin },
          payload: { ticket: 'b'.repeat(40) },
        })
      ).headers['set-cookie']
    ).split(';')[0]!;

    const adminCookie = String(
      (
        await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: config.audienceOrigin },
          payload: { ticket: 'c'.repeat(40) },
        })
      ).headers['set-cookie']
    ).split(';')[0]!;

    // 1. Alice sees ONLY her 2 assigned projects (project-1, project-2)
    const aliceList = await app.inject({
      method: 'GET',
      url: '/api/v1/projects?page=1&pageSize=20',
      headers: { cookie: aliceCookie },
    });
    expect(aliceList.statusCode).toBe(200);
    expect(aliceList.json().total).toBe(2);
    expect(aliceList.json().ids.sort()).toEqual(['project-1', 'project-2']);

    // 2. Bob sees ONLY his 2 assigned projects (project-3, project-4)
    const bobList = await app.inject({
      method: 'GET',
      url: '/api/v1/projects?page=1&pageSize=20',
      headers: { cookie: bobCookie },
    });
    expect(bobList.statusCode).toBe(200);
    expect(bobList.json().total).toBe(2);
    expect(bobList.json().ids.sort()).toEqual(['project-3', 'project-4']);

    // 3. Admin sees all 23 accessible projects (project-24 has accessible = false)
    const adminList = await app.inject({
      method: 'GET',
      url: '/api/v1/projects?page=1&pageSize=50',
      headers: { cookie: adminCookie },
    });
    expect(adminList.statusCode).toBe(200);
    expect(adminList.json().total).toBe(23);
    expect(adminList.json().ids).not.toContain('project-24');

    // 4. Unauthorized project detail MUST return 403 FORBIDDEN (not 200 or 404)
    const aliceForbidden = await app.inject({
      method: 'GET',
      url: '/api/v1/projects/project-3',
      headers: { cookie: aliceCookie },
    });
    expect(aliceForbidden.statusCode).toBe(403);
    expect(aliceForbidden.json().error.code).toBe('FORBIDDEN');

    const aliceAllowed = await app.inject({
      method: 'GET',
      url: '/api/v1/projects/project-1',
      headers: { cookie: aliceCookie },
    });
    expect(aliceAllowed.statusCode).toBe(200);
    expect(aliceAllowed.json().project.id).toBe('project-1');

    const missingProject = await app.inject({
      method: 'GET',
      url: '/api/v1/projects/does-not-exist',
      headers: { cookie: aliceCookie },
    });
    expect(missingProject.statusCode).toBe(404);

    // 5. Export enforces identical user scope
    const aliceExport = await app.inject({
      method: 'GET',
      url: '/api/v1/projects/export',
      headers: { cookie: aliceCookie },
    });
    expect(aliceExport.statusCode).toBe(200);
    expect(aliceExport.json().items.map((p: { id: string }) => p.id).sort()).toEqual([
      'project-1',
      'project-2',
    ]);

    // 6. ADR-012 Widget & Todo providers return user-scoped data and fail closed for unknown users
    const aliceWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'production.management', userId: aliceUser.id, widgetId: 'production.management.summary' },
    });
    expect(aliceWidget.statusCode).toBe(200);
    expect(aliceWidget.json().value).toBe('2');

    const adminWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'production.management', userId: adminUser.id, widgetId: 'production.management.summary' },
    });
    expect(adminWidget.statusCode).toBe(200);
    expect(Number(adminWidget.json().value)).toBeGreaterThan(10);

    const unknownWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'production.management', userId: '99999999-9999-4999-8999-999999999999', widgetId: 'production.management.summary' },
    });
    expect(unknownWidget.statusCode).toBe(200);
    expect(unknownWidget.json().value).toBe('0');

    const aliceTodos = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'production.management', providerId: 'production.management.todos', userId: aliceUser.id, status: 'open' },
    });
    expect(aliceTodos.statusCode).toBe(200);
    const aliceTodoItems = aliceTodos.json() as Array<{ deepLink: { route: string } }>;
    expect(aliceTodoItems.length).toBeGreaterThan(0);
    for (const item of aliceTodoItems) {
      expect(item.deepLink.route).toMatch(/^\/projects\/project-[12]\//);
    }

    const bobTodos = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${config.providerToken}` },
      payload: { appId: 'production.management', providerId: 'production.management.todos', userId: bobUser.id, status: 'open' },
    });
    expect(bobTodos.statusCode).toBe(200);
    const bobTodoItems = bobTodos.json() as Array<{ deepLink: { route: string } }>;
    expect(bobTodoItems.length).toBeGreaterThan(0);
    for (const item of bobTodoItems) {
      expect(item.deepLink.route).toMatch(/^\/projects\/project-[34]\//);
    }

    await app.close();
  });

  it('rejects old cookie after fast user switch / logout and enforces live platform lock & revocation', async () => {
    const app = await buildApp({ pool, config, platformClient, logger: false });

    const aliceSessionId = 'dddd4444-4444-4444-8444-444444444444';
    registerTicket(
      'd'.repeat(40),
      { id: '11111111-1111-4111-8111-111111111111', login: 'alice', displayName: '林晓', roles: ['employee'] },
      aliceSessionId
    );
    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: config.audienceOrigin },
      payload: { ticket: 'd'.repeat(40) },
    });
    const aliceCookie = String(redeemRes.headers['set-cookie']).split(';')[0]!;
    const aliceCsrfToken = String(redeemRes.json().csrfToken ?? '');
    expect(aliceCsrfToken.length).toBeGreaterThanOrEqual(16);

    // Platform locks session -> forceVerify immediately returns 423 SESSION_LOCKED even within cache window
    sessionStatuses.set(aliceSessionId, 'locked');
    const lockedMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me?forceVerify=1',
      headers: { cookie: aliceCookie },
    });
    expect(lockedMe.statusCode).toBe(423);

    // High-risk endpoint also enforces immediate platform lock check
    const lockedValidate = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: {
        origin: config.audienceOrigin,
        cookie: aliceCookie,
        'x-csrf-token': aliceCsrfToken,
      },
      payload: { nodes: [] },
    });
    expect(lockedValidate.statusCode).toBe(423);

    // Platform revokes session (logout / disable) -> forceVerify returns 401 and revokes business session in DB
    sessionStatuses.set(aliceSessionId, 'revoked');
    const revokedMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me?forceVerify=1',
      headers: { cookie: aliceCookie },
    });
    expect(revokedMe.statusCode).toBe(401);

    // Even subsequent non-forceVerify request fails with 401 because DB row is now revoked
    const afterRevoke = await app.inject({
      method: 'GET',
      url: '/api/v1/projects',
      headers: { cookie: aliceCookie },
    });
    expect(afterRevoke.statusCode).toBe(401);

    // Fast user switch: Bob logs in with a new ticket and never inherits Alice's session
    registerTicket(
      'e'.repeat(40),
      { id: '22222222-2222-4222-8222-222222222222', login: 'bob', displayName: '周航', roles: ['employee'] },
      'eeee5555-5555-4555-8555-555555555555'
    );
    const bobRedeem = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: config.audienceOrigin },
      payload: { ticket: 'e'.repeat(40) },
    });
    const bobCookie = String(bobRedeem.headers['set-cookie']).split(';')[0]!;

    const bobMe = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me?forceVerify=1',
      headers: { cookie: bobCookie },
    });
    expect(bobMe.statusCode).toBe(200);
    expect(bobMe.json().user.login).toBe('bob');

    await app.close();
  });
});
