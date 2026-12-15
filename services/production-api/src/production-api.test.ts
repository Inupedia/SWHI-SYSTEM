import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import type { ProductionApiConfig } from './config/env.js';

const TEST_CONFIG: ProductionApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3002,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_production_test',
  platformApiInternalUrl: 'http://127.0.0.1:3001',
  serviceId: 'production.management',
  serviceSecret: 's'.repeat(40),
  appId: 'production.management',
  audienceOrigin: 'http://127.0.0.1:3082',
  providerToken: 'p'.repeat(40),
  sessionCookieName: 'swhi_production_session',
  trustedOrigins: ['http://127.0.0.1:3082'],
  statusRevalidateMs: 1_000,
};

function makePlatformClient(): PlatformAuthClient {
  return {
    redeemLaunchTicket: vi.fn(async (ticket) =>
      ticket === 't'.repeat(40)
        ? {
            verified: true as const,
            user: {
              id: '11111111-1111-4111-8111-111111111111',
              login: 'admin',
              displayName: '系统管理员',
              roles: ['admin'],
            },
            appId: 'production.management',
            audienceOrigin: 'http://127.0.0.1:3082',
            grantedCapabilities: ['window:title', 'session:summary'],
            businessSessionId: '22222222-2222-4222-8222-222222222222',
            sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
          }
        : null
    ),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    })),
  };
}

function makeFakePool() {
  const sessions = new Map<string, Record<string, unknown>>();
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
    if (sql.includes('INSERT INTO pm_business_sessions')) {
      const tokenHash = String(params?.[1] ?? '');
      sessions.set(tokenHash, {
        id: params?.[0],
        platform_business_session_id: params?.[2],
        user_id: params?.[3],
        user_login: params?.[4],
        user_display_name: params?.[5],
        user_roles: JSON.parse(String(params?.[6] ?? '[]')),
        granted_capabilities: JSON.parse(String(params?.[7] ?? '[]')),
        expires_at: params?.[8],
        last_verified_at: new Date(),
        revoked: false,
      });
      return { rows: [] };
    }
    if (sql.includes('FROM pm_business_sessions')) {
      const tokenHash = String(params?.[0] ?? '');
      const row = sessions.get(tokenHash);
      if (!row || row.revoked) return { rows: [] };
      return { rows: [row] };
    }
    if (sql.includes('UPDATE pm_business_sessions SET revoked_at')) {
      const tokenHash = String(params?.[0] ?? '');
      const row = sessions.get(tokenHash);
      if (row) row.revoked = true;
      return { rows: [] };
    }
    if (sql.includes('UPDATE pm_business_sessions')) return { rows: [] };
    if (sql.includes('INSERT INTO pm_platform_users')) return { rows: [] };
    if (sql.includes('FROM pm_platform_users')) return { rows: [] };
    if (sql.includes('INSERT INTO pm_audit_events')) return { rows: [] };
    if (sql.includes('AS active_projects')) {
      return { rows: [{ active_projects: '21', overdue_tasks: '5', open_tasks: '14' }] };
    }
    if (sql.includes('COUNT(*)::text AS total FROM pm_projects')) {
      return { rows: [{ total: '1' }] };
    }
    if (sql.includes('SELECT id, accessible FROM pm_projects')) {
      return { rows: [{ id: 'project-1', accessible: true }] };
    }
    if (sql.includes('FROM pm_projects\n         WHERE id = $1') || sql.includes('FROM pm_projects WHERE id = $1')) {
      return {
        rows: [
          {
            id: 'project-1',
            code: 'DEMO-2026-001',
            name: '清源水库除险加固工程',
            type: '水库工程',
            region: '湖州市',
            basin: '太湖流域',
            owner_name: '清源水利工程管理中心',
            contract_ref: 'HT-DEMO-001',
            lead_id: 'person-chen',
            lead_name: '陈文远',
            status: '进行中',
            current_stage_id: 'project-1-preliminary',
            description: '水库除险加固',
            updated_at: new Date('2026-11-10T01:59:00Z'),
          },
        ],
      };
    }
    if (sql.includes('FROM pm_stages WHERE project_id')) {
      return {
        rows: [
          {
            id: 'project-1-preliminary',
            project_id: 'project-1',
            name: '初步设计',
            status: '进行中',
            start_date: new Date('2026-09-01T00:00:00Z'),
            end_date: new Date('2026-12-25T00:00:00Z'),
            approved_hours: 320,
          },
        ],
      };
    }
    if (sql.includes('FROM pm_milestones WHERE project_id')) {
      return {
        rows: [
          {
            id: 'ms-1',
            stage_id: 'project-1-preliminary',
            title: '成果交付',
            target_date: new Date('2026-12-20T00:00:00Z'),
            done: false,
          },
        ],
      };
    }
    if (sql.includes('SELECT m.id, m.project_id')) {
      return {
        rows: [
          {
            id: 'ms-1',
            project_id: 'project-1',
            project_name: '清源水库除险加固工程',
            title: '成果交付',
            target_date: new Date('2026-12-20T00:00:00Z'),
          },
        ],
      };
    }
    if (sql.includes('FROM pm_tasks WHERE project_id')) {
      return { rows: [{ active: '8', completed: '2' }] };
    }
    if (sql.includes('FROM pm_projects p')) {
      return {
        rows: [
          {
            id: 'project-1',
            code: 'DEMO-2026-001',
            name: '清源水库除险加固工程',
            type: '水库工程',
            region: '湖州市',
            basin: '太湖流域',
            owner_name: '清源水利工程管理中心',
            contract_ref: 'HT-DEMO-001',
            lead_id: 'person-chen',
            lead_name: '陈文远',
            status: '进行中',
            current_stage_id: 'project-1-preliminary',
            current_stage_name: '初步设计',
            current_stage_start: new Date('2026-09-01'),
            current_stage_end: new Date('2026-12-25'),
            description: '水库除险加固',
            updated_at: new Date('2026-11-10T01:59:00Z'),
            active_task_count: '8',
            completed_task_count: '2',
            next_milestone_title: '成果交付',
            next_milestone_date: new Date('2026-12-20'),
          },
        ],
      };
    }
    if (sql.includes('FROM pm_tasks t')) {
      return {
        rows: [
          {
            id: 'project-1-task-1',
            project_id: 'project-1',
            stage_id: 'project-1-preliminary',
            project_name: '清源水库除险加固工程',
            stage_name: '初步设计',
            title: '溢洪道结构计算书',
            state: '待审查',
            role_label: '审查主办',
            due_date: new Date('2026-11-09T10:00:00Z'),
            updated_at: new Date('2026-11-10T01:59:00Z'),
          },
        ],
      };
    }
    return { rows: [] };
  });

  return { query } as unknown as Pool;
}

describe('@swhi/production-api', () => {
  it('completes Launch Ticket redemption -> HttpOnly cookie + csrfToken -> paginated projects, detail, workbench & domain validation', async () => {
    const pool = makeFakePool();
    const platformClient = makePlatformClient();
    const app = await buildApp({ pool, config: TEST_CONFIG, platformClient, logger: false });

    // Unauthenticated project list MUST fail closed (401)
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/projects' });
    expect(unauth.statusCode).toBe(401);
    expect(ApiErrorEnvelopeSchema.safeParse(unauth.json()).success).toBe(true);

    // Redeem valid Launch Ticket -> sets HttpOnly cookie and returns csrfToken
    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 't'.repeat(40) },
    });
    expect(redeemRes.statusCode).toBe(200);
    const redeemBody = redeemRes.json();
    expect(redeemBody.authenticated).toBe(true);
    expect(typeof redeemBody.csrfToken).toBe('string');
    expect(redeemBody.csrfToken.length).toBeGreaterThanOrEqual(32);

    const cookieHeader = redeemRes.headers['set-cookie'];
    expect(String(cookieHeader)).toContain('swhi_production_session=');
    expect(String(cookieHeader)).toContain('HttpOnly');
    const cookiePair = String(cookieHeader).split(';')[0]!;
    const csrfToken = redeemBody.csrfToken as string;

    // GET /api/v1/auth/me returns matching csrfToken
    const meRes = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: cookiePair },
    });
    expect(meRes.statusCode).toBe(200);
    expect(meRes.json().authenticated).toBe(true);
    expect(meRes.json().csrfToken).toBe(csrfToken);

    // Authenticated server-side paginated project list succeeds and computes completion rate via @swhi/production-domain
    const projRes = await app.inject({
      method: 'GET',
      url: '/api/v1/projects?search=清源&page=1&pageSize=20',
      headers: { cookie: cookiePair },
    });
    expect(projRes.statusCode).toBe(200);
    const projBody = projRes.json();
    expect(projBody.total).toBe(1);
    expect(projBody.items[0].code).toBe('DEMO-2026-001');
    expect(projBody.items[0].taskStats.ratio).toBe(25);

    // Single project detail & workbench summary serialize Date columns to ISO strings cleanly
    const detailRes = await app.inject({
      method: 'GET',
      url: '/api/v1/projects/project-1',
      headers: { cookie: cookiePair },
    });
    expect(detailRes.statusCode).toBe(200);
    expect(detailRes.json().project.updated_at).toBe('2026-11-10T01:59:00.000Z');
    expect(detailRes.json().stages[0].start_date).toBe('2026-09-01T00:00:00.000Z');
    expect(detailRes.json().milestones[0].target_date).toBe('2026-12-20T00:00:00.000Z');

    const wbRes = await app.inject({
      method: 'GET',
      url: '/api/v1/workbench/summary',
      headers: { cookie: cookiePair },
    });
    expect(wbRes.statusCode).toBe(200);
    expect(wbRes.json().counts.activeProjects).toBe(21);
    expect(wbRes.json().pendingTasks[0].due_date).toBe('2026-11-09T10:00:00.000Z');
    expect(wbRes.json().upcomingMilestones[0].target_date).toBe('2026-12-20T00:00:00.000Z');

    // Authoritative server-side WBS depth validation via @swhi/production-domain rejects depth > 3
    const baseNode = {
      stageId: 'project-1-preliminary',
      order: 1,
      discipline: '水工',
      ownerId: 'person-chen',
      ownerName: '陈文远',
      isMilestone: false,
      isWorkPackageRoot: false,
      startDate: '2026-09-01',
      endDate: '2026-10-01',
      baselineStartDate: null,
      baselineEndDate: null,
      deliverable: '设计说明',
      dependencies: [],
    };
    const planRes = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': csrfToken,
      },
      payload: {
        nodes: [
          { ...baseNode, id: 'n1', parentId: null, title: 'L1' },
          { ...baseNode, id: 'n2', parentId: 'n1', title: 'L2' },
          { ...baseNode, id: 'n3', parentId: 'n2', title: 'L3' },
          { ...baseNode, id: 'n4', parentId: 'n3', title: 'L4' },
        ],
      },
    });
    expect(planRes.statusCode).toBe(200);
    expect(planRes.json().valid).toBe(false);

    await app.close();
  });

  it('enforces x-csrf-token on logout and validate-plan with standard 403 error envelopes', async () => {
    const pool = makeFakePool();
    const platformClient = makePlatformClient();
    const app = await buildApp({ pool, config: TEST_CONFIG, platformClient, logger: false });

    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 't'.repeat(40) },
    });
    expect(redeemRes.statusCode).toBe(200);
    const cookiePair = String(redeemRes.headers['set-cookie']).split(';')[0]!;
    const csrfToken = String(redeemRes.json().csrfToken);

    // 1. validate-plan without x-csrf-token -> 403 INVALID_CSRF
    const validateMissingCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: { origin: TEST_CONFIG.audienceOrigin, cookie: cookiePair },
      payload: { nodes: [] },
    });
    expect(validateMissingCsrf.statusCode).toBe(403);
    const missingEnv = ApiErrorEnvelopeSchema.parse(validateMissingCsrf.json());
    expect(missingEnv.error.code).toBe('INVALID_CSRF');

    // 2. validate-plan with wrong x-csrf-token -> 403 INVALID_CSRF
    const validateWrongCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': 'wrong-csrf-token-value',
      },
      payload: { nodes: [] },
    });
    expect(validateWrongCsrf.statusCode).toBe(403);
    const wrongEnv = ApiErrorEnvelopeSchema.parse(validateWrongCsrf.json());
    expect(wrongEnv.error.code).toBe('INVALID_CSRF');

    // 3. validate-plan with valid x-csrf-token -> 200
    const validateOk = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': csrfToken,
      },
      payload: { nodes: [] },
    });
    expect(validateOk.statusCode).toBe(200);
    expect(validateOk.json()).toEqual({ valid: true, issues: [] });

    // 4. logout without x-csrf-token -> 403 INVALID_CSRF (session stays active)
    const logoutMissingCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: { origin: TEST_CONFIG.audienceOrigin, cookie: cookiePair },
    });
    expect(logoutMissingCsrf.statusCode).toBe(403);
    expect(ApiErrorEnvelopeSchema.parse(logoutMissingCsrf.json()).error.code).toBe('INVALID_CSRF');

    // 5. logout with wrong x-csrf-token -> 403 INVALID_CSRF
    const logoutWrongCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': '0'.repeat(64),
      },
    });
    expect(logoutWrongCsrf.statusCode).toBe(403);
    expect(ApiErrorEnvelopeSchema.parse(logoutWrongCsrf.json()).error.code).toBe('INVALID_CSRF');

    // Session is still valid after failed CSRF logout attempts
    const meStillValid = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: cookiePair },
    });
    expect(meStillValid.statusCode).toBe(200);
    expect(meStillValid.json().authenticated).toBe(true);
    expect(meStillValid.json().csrfToken).toBe(csrfToken);

    // 6. logout with valid x-csrf-token -> 200 { ok: true } and session is revoked
    const logoutOk = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/logout',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': csrfToken,
      },
    });
    expect(logoutOk.statusCode).toBe(200);
    expect(logoutOk.json()).toEqual({ ok: true });

    const meAfterLogout = await app.inject({
      method: 'GET',
      url: '/api/v1/auth/me',
      headers: { cookie: cookiePair },
    });
    expect(meAfterLogout.statusCode).toBe(401);

    await app.close();
  });

  it('maps Zod validation errors, malformed JSON, 413 payload limit, and unhandled 500 errors to ApiErrorEnvelopeSchema without leaking internals', async () => {
    const pool = makeFakePool();
    const platformClient = makePlatformClient();
    const app = await buildApp({ pool, config: TEST_CONFIG, platformClient, logger: false });

    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 't'.repeat(40) },
    });
    const cookiePair = String(redeemRes.headers['set-cookie']).split(';')[0]!;
    const csrfToken = String(redeemRes.json().csrfToken);

    // 1. Zod body validation error -> 400 VALIDATION_ERROR + fieldErrors
    const badTicket = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 'too-short' },
    });
    expect(badTicket.statusCode).toBe(400);
    const badTicketEnv = ApiErrorEnvelopeSchema.parse(badTicket.json());
    expect(badTicketEnv.error.code).toBe('VALIDATION_ERROR');
    expect(badTicketEnv.error.fieldErrors?.ticket?.length).toBeGreaterThan(0);

    // 2. Zod querystring validation error -> 400 VALIDATION_ERROR + fieldErrors
    const badQuery = await app.inject({
      method: 'GET',
      url: '/api/v1/projects?page=abc&pageSize=999',
      headers: { cookie: cookiePair },
    });
    expect(badQuery.statusCode).toBe(400);
    const badQueryEnv = ApiErrorEnvelopeSchema.parse(badQuery.json());
    expect(badQueryEnv.error.code).toBe('VALIDATION_ERROR');
    expect(badQueryEnv.error.fieldErrors?.page?.length).toBeGreaterThan(0);
    expect(badQueryEnv.error.fieldErrors?.pageSize?.length).toBeGreaterThan(0);

    // 3. Malformed JSON -> 400 INVALID_JSON standard envelope
    const badJson = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        'content-type': 'application/json',
      },
      payload: '{"ticket": invalid-json',
    });
    expect(badJson.statusCode).toBe(400);
    const badJsonEnv = ApiErrorEnvelopeSchema.parse(badJson.json());
    expect(badJsonEnv.error.code).toBe('INVALID_JSON');

    // 4. Payload exceeding 256 KiB bodyLimit -> 413 PAYLOAD_TOO_LARGE
    const hugeBody = await app.inject({
      method: 'POST',
      url: '/api/v1/rules/validate-plan',
      headers: {
        origin: TEST_CONFIG.audienceOrigin,
        cookie: cookiePair,
        'x-csrf-token': csrfToken,
        'content-type': 'application/json',
      },
      payload: JSON.stringify({ nodes: [], padding: 'x'.repeat(300 * 1024) }),
    });
    expect(hugeBody.statusCode).toBe(413);
    const hugeEnv = ApiErrorEnvelopeSchema.parse(hugeBody.json());
    expect(hugeEnv.error.code).toBe('PAYLOAD_TOO_LARGE');

    await app.close();

    // 5. Unhandled exception -> 500 INTERNAL_ERROR without leaking message or stack trace
    const secretMarker = 'SENSITIVE_PG_CONNECTION_SECRET_XYZ';
    const throwingPool = {
      query: vi.fn(async () => {
        throw new Error(`FATAL: ${secretMarker}`);
      }),
    } as unknown as Pool;
    const crashingApp = await buildApp({
      pool: throwingPool,
      config: TEST_CONFIG,
      platformClient,
      logger: false,
    });

    const crashRes = await crashingApp.inject({
      method: 'GET',
      url: '/api/v1/projects',
      headers: { cookie: cookiePair },
    });
    expect(crashRes.statusCode).toBe(500);
    const crashEnv = ApiErrorEnvelopeSchema.parse(crashRes.json());
    expect(crashEnv.error.code).toBe('INTERNAL_ERROR');
    expect(crashRes.body).not.toContain(secretMarker);
    expect(crashRes.body).not.toContain('Error:');
    expect(crashRes.body).not.toContain('at ');

    await crashingApp.close();
  });

  it('exports a valid OpenAPI 3.1.0 document offline with 10 public routes, 0 internal paths, and 0 DB queries', async () => {
    const query = vi.fn(() => {
      throw new Error('DB query must never be invoked during OpenAPI export');
    });
    const failClosedPool = { query } as unknown as Pool;
    const platformClient: PlatformAuthClient = {
      redeemLaunchTicket: vi.fn(async () => {
        throw new Error('PlatformAuthClient must not be called during OpenAPI export');
      }),
      checkBusinessSessionStatus: vi.fn(async () => {
        throw new Error('PlatformAuthClient must not be called during OpenAPI export');
      }),
    };

    const app = await buildApp({
      pool: failClosedPool,
      config: TEST_CONFIG,
      platformClient,
      logger: false,
    });

    try {
      await app.ready();
      const doc = app.swagger() as {
        openapi?: string;
        info?: { title?: string; version?: string };
        components?: { securitySchemes?: Record<string, unknown> };
        paths?: Record<string, Record<string, { operationId?: string }>>;
      };

      expect(query).not.toHaveBeenCalled();
      expect(doc.openapi).toBe('3.1.0');
      expect(doc.info?.title).toBe('SWHI Production API');
      expect(doc.components?.securitySchemes).toHaveProperty('sessionCookie');
      expect(doc.components?.securitySchemes).toHaveProperty('csrfToken');

      const paths = Object.keys(doc.paths ?? {}).sort();
      expect(paths).toEqual([
        '/api/v1/auth/logout',
        '/api/v1/auth/me',
        '/api/v1/auth/redeem-ticket',
        '/api/v1/projects',
        '/api/v1/projects/export',
        '/api/v1/projects/{projectId}',
        '/api/v1/rules/validate-plan',
        '/api/v1/workbench/summary',
        '/health/live',
        '/health/ready',
      ]);
      expect(paths.filter((p) => p.includes('/internal/'))).toEqual([]);

      const operationIds = Object.values(doc.paths ?? {})
        .flatMap((methods) => Object.values(methods).map((op) => op.operationId))
        .sort();
      expect(operationIds).toEqual([
        'exportProjects',
        'getAuthMe',
        'getHealthLive',
        'getHealthReady',
        'getProjectDetail',
        'getWorkbenchSummary',
        'listProjects',
        'logoutAuthSession',
        'redeemLaunchTicket',
        'validateWbsPlan',
      ]);
    } finally {
      await app.close();
    }
  });

  it('enforces Bearer token on ADR-012 Widget & Todo Provider endpoints', async () => {
    const pool = makeFakePool();
    const app = await buildApp({ pool, config: TEST_CONFIG, logger: false });

    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      payload: { appId: 'production.management' },
    });
    expect(denied.statusCode).toBe(401);

    const unknownWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: { appId: 'production.management', userId: 'unknown-user', widgetId: 'production.management.summary' },
    });
    expect(unknownWidget.statusCode).toBe(200);
    expect(unknownWidget.json().value).toBe('0');

    const widgetOk = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: {
        appId: 'production.management',
        userId: 'u1',
        userLogin: 'admin',
        userRoles: ['admin'],
        widgetId: 'production.management.summary',
      },
    });
    expect(widgetOk.statusCode).toBe(200);
    expect(widgetOk.json().kind).toBe('metric');
    expect(widgetOk.json().value).toBe('21');

    const unknownTodos = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: { appId: 'production.management', providerId: 'production.management.todos', status: 'open' },
    });
    expect(unknownTodos.statusCode).toBe(200);
    expect(unknownTodos.json()).toEqual([]);

    const todosOk = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: {
        appId: 'production.management',
        userId: 'u1',
        userLogin: 'admin',
        userRoles: ['admin'],
        providerId: 'production.management.todos',
        status: 'open',
      },
    });
    expect(todosOk.statusCode).toBe(200);
    expect(todosOk.json()).toHaveLength(1);
    expect(todosOk.json()[0].deepLink.appId).toBe('production.management');

    await app.close();
  });
});
