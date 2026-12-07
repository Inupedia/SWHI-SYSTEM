import { describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import type { ProductionApiConfig } from './config/env.js';

const TEST_CONFIG: ProductionApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3002,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_production_test',
  platformApiInternalUrl: 'http://127.0.0.1:3001',
  serviceId: 's01.production',
  serviceSecret: 's'.repeat(40),
  appId: 's01.production',
  audienceOrigin: 'http://127.0.0.1:3082',
  providerToken: 'p'.repeat(40),
  sessionCookieName: 'swhi_s01_session',
  trustedOrigins: ['http://127.0.0.1:3082'],
  statusRevalidateMs: 1_000,
};

function makeFakePool() {
  const sessions = new Map<string, Record<string, unknown>>();
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.includes('SELECT 1')) return { rows: [{ '?column?': 1 }] };
    if (sql.includes('INSERT INTO s01_business_sessions')) {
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
      });
      return { rows: [] };
    }
    if (sql.includes('FROM s01_business_sessions')) {
      const tokenHash = String(params?.[0] ?? '');
      const row = sessions.get(tokenHash);
      return { rows: row ? [row] : [] };
    }
    if (sql.includes('UPDATE s01_business_sessions')) return { rows: [] };
    if (sql.includes('INSERT INTO s01_platform_users')) return { rows: [] };
    if (sql.includes('FROM s01_platform_users')) return { rows: [] };
    if (sql.includes('INSERT INTO s01_audit_events')) return { rows: [] };
    if (sql.includes('AS active_projects')) {
      return { rows: [{ active_projects: '21', overdue_tasks: '5', open_tasks: '14' }] };
    }
    if (sql.includes('COUNT(*)::text AS total FROM s01_projects')) {
      return { rows: [{ total: '1' }] };
    }
    if (sql.includes('FROM s01_projects p')) {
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
    if (sql.includes('FROM s01_tasks t')) {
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
  it('completes Launch Ticket redemption -> HttpOnly cookie -> paginated projects & domain validation', async () => {
    const pool = makeFakePool();
    const platformClient: PlatformAuthClient = {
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
              appId: 's01.production',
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

    const app = await buildApp({ pool, config: TEST_CONFIG, platformClient, logger: false });

    // Unauthenticated project list MUST fail closed (401)
    const unauth = await app.inject({ method: 'GET', url: '/api/v1/projects' });
    expect(unauth.statusCode).toBe(401);

    // Redeem valid Launch Ticket -> sets HttpOnly cookie
    const redeemRes = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: TEST_CONFIG.audienceOrigin },
      payload: { ticket: 't'.repeat(40) },
    });
    expect(redeemRes.statusCode).toBe(200);
    const cookieHeader = redeemRes.headers['set-cookie'];
    expect(String(cookieHeader)).toContain('swhi_s01_session=');
    expect(String(cookieHeader)).toContain('HttpOnly');
    const cookiePair = String(cookieHeader).split(';')[0]!;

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
      headers: { origin: TEST_CONFIG.audienceOrigin, cookie: cookiePair },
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

  it('enforces Bearer token on ADR-012 Widget & Todo Provider endpoints', async () => {
    const pool = makeFakePool();
    const app = await buildApp({ pool, config: TEST_CONFIG, logger: false });

    const denied = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      payload: { appId: 's01.production' },
    });
    expect(denied.statusCode).toBe(401);

    const unknownWidget = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: { appId: 's01.production', userId: 'unknown-user', widgetId: 's01.production.summary' },
    });
    expect(unknownWidget.statusCode).toBe(200);
    expect(unknownWidget.json().value).toBe('0');

    const widgetOk = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/widget-summary',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: {
        appId: 's01.production',
        userId: 'u1',
        userLogin: 'admin',
        userRoles: ['admin'],
        widgetId: 's01.production.summary',
      },
    });
    expect(widgetOk.statusCode).toBe(200);
    expect(widgetOk.json().kind).toBe('metric');
    expect(widgetOk.json().value).toBe('21');

    const unknownTodos = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: { appId: 's01.production', providerId: 's01.production.todos', status: 'open' },
    });
    expect(unknownTodos.statusCode).toBe(200);
    expect(unknownTodos.json()).toEqual([]);

    const todosOk = await app.inject({
      method: 'POST',
      url: '/api/v1/internal/providers/todos',
      headers: { authorization: `Bearer ${TEST_CONFIG.providerToken}` },
      payload: {
        appId: 's01.production',
        userId: 'u1',
        userLogin: 'admin',
        userRoles: ['admin'],
        providerId: 's01.production.todos',
        status: 'open',
      },
    });
    expect(todosOk.statusCode).toBe(200);
    expect(todosOk.json()).toHaveLength(1);
    expect(todosOk.json()[0].deepLink.appId).toBe('s01.production');

    await app.close();
  });
});
