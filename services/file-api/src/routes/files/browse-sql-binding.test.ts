import cookie from '@fastify/cookie';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { PlatformAuthClient } from '../../auth/platform-client.js';
import { sha256Hex } from '../../auth/session.js';
import type { FileApiConfig } from '../../config/env.js';
import { encodeNodesCursor } from '../cursor.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { registerNodeBrowseRoutes } from './browse.js';
import { registerLocationRoutes } from './locations.js';
import { formatDisplayName } from './shared.js';
import { registerNodeSourcesRoutes } from './sources.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const TOKEN = 'browse-test-session-token-0123456789abcdef';
const TOKEN_HASH = sha256Hex(TOKEN);
const USER_ID = '11111111-1111-4111-8111-111111111111';

const CONFIG: FileApiConfig = {
  nodeEnv: 'test',
  host: '127.0.0.1',
  port: 3003,
  databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
  platformApiInternalUrl: 'http://127.0.0.1:3001',
  serviceId: 'system.files',
  serviceSecret: 'file-service-secret-1234567890',
  providerToken: 'provider-secret-token-1234567890',
  appId: 'system.files',
  audienceOrigin: ORIGIN,
  sessionCookieName: SESSION_COOKIE,
  trustedOrigins: [ORIGIN],
  managedStorageRoot: '/tmp/swhi-browse-test-managed',
  externalNasRoot: '/tmp/swhi-browse-test-nas',
  maxUploadBytes: 10 * 1024 * 1024,
  managedBackend: 'posix',
};

/**
 * Enforces PostgreSQL extended query protocol (`exec_bind_message` 08P01 & `42P18`) invariants:
 * 1. Maximum `$N` placeholder index in `sql` must equal `params.length` (when `params.length > 0` or any `$N` exists).
 * 2. Every placeholder `$1 .. $params.length` must appear at least once (no unreferenced parameter holes).
 */
export function assertPgExtendedBindProtocol(rawSql: string, params: readonly unknown[] = []): void {
  // Strip single-quoted SQL literals before scanning `$N` placeholders
  const stripped = rawSql.replace(/'(?:''|[^'])*'/g, "''");
  const used = new Set<number>();
  let maxIdx = 0;
  for (const match of stripped.matchAll(/\$(\d+)\b/g)) {
    const idx = Number(match[1]);
    if (idx > 0) {
      used.add(idx);
      if (idx > maxIdx) maxIdx = idx;
    }
  }
  if (params.length !== maxIdx) {
    throw new Error(
      `bind message supplies ${params.length} parameters, but prepared statement "" requires ${maxIdx} | SQL: ${rawSql.replace(/\s+/g, ' ').slice(0, 180)}`
    );
  }
  for (let i = 1; i <= maxIdx; i += 1) {
    if (!used.has(i)) {
      throw new Error(
        `could not determine data type of parameter $${i} (hole in $1..$${maxIdx}) | SQL: ${rawSql.replace(/\s+/g, ' ').slice(0, 180)}`
      );
    }
  }
}

function buildBrowseTestApp(locationMode: {
  id: string;
  name: string;
  category: 'personal' | 'project' | 'department' | 'datahub' | 'knowledge';
  permission: 'read' | 'write' | 'admin';
}) {
  const pool = {
    query: vi.fn(async (rawSql: string, params: unknown[] = []) => {
      assertPgExtendedBindProtocol(rawSql, params);
      const sql = rawSql.replace(/\s+/g, ' ').trim();
      if (
        sql.includes('FROM fs_business_sessions') &&
        sql.includes('token_hash = $1') &&
        params[0] === TOKEN_HASH
      ) {
        return {
          rows: [
            {
              id: 'sess-1',
              platform_business_session_id: 'pbs-1',
              user_id: USER_ID,
              user_login: 'engineer_li',
              user_display_name: '李工',
              user_roles: ['employee'],
              granted_capabilities: [],
              expires_at: new Date(Date.now() + 3600_000),
            },
          ],
        };
      }
      if (sql.includes('FROM fs_locations l') && sql.includes('WHERE l.id = $1 AND l.enabled')) {
        return {
          rows: [
            {
              id: locationMode.id,
              name: locationMode.name,
              category: locationMode.category,
              read_only: false,
              adapter_kind: 'managed_posix',
              permission: locationMode.permission,
            },
          ],
        };
      }
      if (sql.startsWith('SELECT COUNT(*)::text AS total') || sql.startsWith('SELECT count(*)::text AS total')) {
        return { rows: [{ total: '0' }] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  const platformClient: PlatformAuthClient = {
    redeemLaunchTicket: vi.fn(async () => null),
    checkBusinessSessionStatus: vi.fn(async () => ({
      status: 'active' as const,
      expiresAt: new Date(Date.now() + 3600_000).toISOString(),
    })),
  };

  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  void app.register(cookie);
  registerNodeBrowseRoutes(app, pool, CONFIG, platformClient);
  registerNodeSourcesRoutes(app, pool, CONFIG, platformClient);
  registerLocationRoutes(
    app,
    pool,
    CONFIG,
    platformClient,
    { mounts: new Map() } as unknown as FileRouteAdapters
  );
  return { app, pool };
}

describe('GET /api/v1/nodes PostgreSQL parameter binding invariants across spaces & smart views', () => {
  it('rejects surplus parameters (08P01) and unreferenced placeholder holes (42P18) in assertPgExtendedBindProtocol', () => {
    expect(() => assertPgExtendedBindProtocol('SELECT $1, $2, $3', ['a', 'b', 'c', 'd'])).toThrow(
      /bind message supplies 4 parameters, but prepared statement "" requires 3/
    );
    expect(() => assertPgExtendedBindProtocol('SELECT $1, $2, $4', ['a', 'b', 'c', 'd'])).toThrow(
      /could not determine data type of parameter \$3/
    );
    expect(() => assertPgExtendedBindProtocol("SELECT '$99', $1, $2", ['a', 'b'])).not.toThrow();
  });

  it('binds exact contiguous $1..$N parameters for personal space browse (cursor & offset), admin space browse, member space browse, and all smart views', async () => {
    const { app: personalApp, pool: personalPool } = buildBrowseTestApp({
      id: 'space.personal',
      name: '个人空间',
      category: 'personal',
      permission: 'write',
    });
    const { app: adminProjectApp } = buildBrowseTestApp({
      id: 'space.project.p1',
      name: '引大济岷项目空间',
      category: 'project',
      permission: 'admin',
    });
    const { app: memberDeptApp } = buildBrowseTestApp({
      id: 'space.dept.hyd',
      name: '水工设计处',
      category: 'department',
      permission: 'read',
    });
    const { app: datahubApp } = buildBrowseTestApp({
      id: 'space.datahub',
      name: '数据中台',
      category: 'datahub',
      permission: 'write',
    });

    try {
      const cookieHeader = { cookie: `${SESSION_COOKIE}=${TOKEN}` };

      // 1. Default opening request in Files App: cursor browse on space.personal (initial & keyset page 2)
      const personalCursor = await personalApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&limit=100&locationId=space.personal',
        headers: cookieHeader,
      });
      expect(personalCursor.statusCode, personalCursor.body).toBe(200);

      const personalNextToken = encodeNodesCursor(
        {
          v: 1,
          userId: USER_ID,
          locationId: 'space.personal',
          parentId: null,
          sort: 'name',
          search: '',
          foldersOnly: false,
          kind: 'file',
          name: '水工计算书.pdf',
          id: '33333333-3333-4333-8333-333333333333',
        },
        CONFIG.serviceSecret
      );
      const personalCursorPage2 = await personalApp.inject({
        method: 'GET',
        url: `/api/v1/nodes?view=browse&limit=100&locationId=space.personal&cursor=${encodeURIComponent(personalNextToken)}`,
        headers: cookieHeader,
      });
      expect(personalCursorPage2.statusCode, personalCursorPage2.body).toBe(200);

      // 2. Offset browse, search & focusId/imageStep on space.personal
      const personalOffset = await personalApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&page=1&pageSize=50&locationId=space.personal&search=计算书',
        headers: cookieHeader,
      });
      expect(personalOffset.statusCode, personalOffset.body).toBe(200);

      const personalFocus = await personalApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&page=1&pageSize=50&locationId=space.personal&focusId=22222222-2222-4222-8222-222222222222&imageStep=next',
        headers: cookieHeader,
      });
      expect(personalFocus.statusCode, personalFocus.body).toBe(200);

      // 3. Space admin browsing project space (cursor page 1 & page 2, plus offset — acl_inherit filter skipped!)
      const adminProject = await adminProjectApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&limit=100&locationId=space.project.p1',
        headers: cookieHeader,
      });
      expect(adminProject.statusCode, adminProject.body).toBe(200);

      const adminNextToken = encodeNodesCursor(
        {
          v: 1,
          userId: USER_ID,
          locationId: 'space.project.p1',
          parentId: null,
          sort: 'name',
          search: '',
          foldersOnly: false,
          kind: 'folder',
          name: '01-水工专业',
          id: '44444444-4444-4444-8444-444444444444',
        },
        CONFIG.serviceSecret
      );
      const adminProjectPage2 = await adminProjectApp.inject({
        method: 'GET',
        url: `/api/v1/nodes?view=browse&limit=100&locationId=space.project.p1&cursor=${encodeURIComponent(adminNextToken)}`,
        headers: cookieHeader,
      });
      expect(adminProjectPage2.statusCode, adminProjectPage2.body).toBe(200);

      const adminProjectOffset = await adminProjectApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&page=1&pageSize=50&locationId=space.project.p1',
        headers: cookieHeader,
      });
      expect(adminProjectOffset.statusCode, adminProjectOffset.body).toBe(200);

      // 4. Non-admin member browsing department space (acl_inherit + ReBAC filter active!)
      const memberDept = await memberDeptApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&limit=100&locationId=space.dept.hyd',
        headers: cookieHeader,
      });
      expect(memberDept.statusCode, memberDept.body).toBe(200);

      const memberDeptOffset = await memberDeptApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&page=1&pageSize=50&locationId=space.dept.hyd',
        headers: cookieHeader,
      });
      expect(memberDeptOffset.statusCode, memberDeptOffset.body).toBe(200);

      const datahubCursor = await datahubApp.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&limit=100&locationId=space.datahub',
        headers: cookieHeader,
      });
      expect(datahubCursor.statusCode, datahubCursor.body).toBe(200);

      // 5. All smart views: shared (with direction/user/search filters), search (default, owner & relevance), recent, favorites, trash
      for (const url of [
        '/api/v1/nodes?view=shared&page=1&pageSize=50',
        '/api/v1/nodes?view=shared&sourceType=message&search=通知',
        '/api/v1/nodes?view=shared&shareDirection=received&shareUser=李工',
        '/api/v1/nodes?view=shared&shareDirection=sent&shareUser=11111111-1111-4111-8111-111111111111',
        '/api/v1/nodes?view=search&search=水工&owner=李工',
        '/api/v1/nodes?view=search&search=水工&sort=relevance',
        '/api/v1/nodes?view=recent',
        '/api/v1/nodes?view=favorites',
        '/api/v1/nodes?view=trash',
      ]) {
        const res = await personalApp.inject({ method: 'GET', url, headers: cookieHeader });
        expect(res.statusCode, `${url} -> ${res.body}`).toBe(200);
      }

      // 6. GET /api/v1/locations strictly counts active files only (excludes folders from item_count)
      const locRes = await personalApp.inject({ method: 'GET', url: '/api/v1/locations', headers: cookieHeader });
      expect(locRes.statusCode, locRes.body).toBe(200);
      const locQueryCall = (personalPool.query as ReturnType<typeof vi.fn>).mock.calls.find(
        (call: unknown[]) => typeof call[0] === 'string' && call[0].includes('AS item_count')
      );
      expect(locQueryCall).toBeTruthy();
      const locSql = String(locQueryCall![0]);
      const itemCountBlock = locSql.split('AS item_count')[0]?.split('SELECT COUNT(*) FROM fs_nodes n')[1] ?? '';
      expect(itemCountBlock).toContain("n.kind = 'file'");

      // 7. formatDisplayName never exposes opaque enterprise.<hex> logins when a real display name exists
      expect(formatDisplayName('超级管理员', 'enterprise.6cabad6c7fa8d06fe4ef35f82d9ba682')).toBe('超级管理员');
      expect(formatDisplayName(null, 'enterprise.24bd719e03220f0765e539bb86aabb11')).toBe('企业成员');
      expect(formatDisplayName('', 'alice')).toBe('alice');
    } finally {
      await personalApp.close();
      await adminProjectApp.close();
      await memberDeptApp.close();
      await datahubApp.close();
    }
  });
});
