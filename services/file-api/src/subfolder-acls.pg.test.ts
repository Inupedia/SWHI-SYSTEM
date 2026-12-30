import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient, RedeemedTicketPayload } from './auth/platform-client.js';
import type { FileApiConfig } from './config/env.js';
import { runMigrations } from './scripts/migrate.js';
import { seedFilesData } from './scripts/seed.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter } from './storage/adapter.js';

const PG_TEST_URL = process.env.FILES_TEST_DATABASE_URL?.trim();
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';

function assertSafeTestDatabaseUrl(url: string): void {
  const parsed = new URL(url);
  const dbName = parsed.pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) {
    throw new Error(
      `Refusing to run destructive PostgreSQL tests against non-test DB "${dbName}" (must end with "_test").`
    );
  }
}

const shouldRun = Boolean(PG_TEST_URL) || REQUIRE_PG_TESTS;
const describePg = shouldRun ? describe : describe.skip;
const ORIGIN = 'http://127.0.0.1:3083';

function extractCookieValue(setCookieHeader: string | string[] | undefined, cookieName: string): string {
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : setCookieHeader ? [setCookieHeader] : [];
  for (const raw of list) {
    const match = raw.match(new RegExp(`^${cookieName}=([^;]+)`));
    if (match?.[1]) return match[1];
  }
  throw new Error(`Missing Set-Cookie "${cookieName}"`);
}

describePg('Subfolder ACL isolation ("数据中台") & nested path traversal (real PG)', () => {
  let pool: Pool;
  let tmpDir: string;
  let config: FileApiConfig;

  const tickets = new Map<string, RedeemedTicketPayload>();
  const sessionStatuses = new Map<string, 'active' | 'locked' | 'inactive'>();

  const platformClient: PlatformAuthClient = {
    async redeemLaunchTicket(ticket: string) {
      const payload = tickets.get(ticket) ?? null;
      if (payload) tickets.delete(ticket);
      return payload;
    },
    async checkBusinessSessionStatus(businessSessionId: string) {
      const status = sessionStatuses.get(businessSessionId) ?? 'inactive';
      const expiresAt = new Date(Date.now() + 3_600_000).toISOString();
      if (status === 'active') return { status: 'active' as const, expiresAt };
      if (status === 'locked') return { status: 'locked' as const, expiresAt };
      return { status: 'inactive' as const };
    },
  };

  function registerTicket(
    ticket: string,
    user: RedeemedTicketPayload['user'],
    businessSessionId: string,
    grantedPermissions?: string[]
  ) {
    sessionStatuses.set(businessSessionId, 'active');
    tickets.set(ticket, {
      verified: true,
      user,
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      grantedCapabilities: ['window:title', 'session:summary'],
      ...(grantedPermissions !== undefined ? { grantedPermissions } : {}),
      businessSessionId,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true.');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);

    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-subfolder-acls-pg-'));
    const managedStorageRoot = path.join(tmpDir, 'managed');
    const externalNasRoot = path.join(tmpDir, 'external-nas');

    pool = new Pool({ connectionString: PG_TEST_URL });
    await pool.query('DROP SCHEMA public CASCADE; CREATE SCHEMA public;');
    await runMigrations(PG_TEST_URL);
    await seedFilesData({
      databaseUrl: PG_TEST_URL,
      managedStorageRoot,
      externalNasRoot,
    });

    config = {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3003,
      databaseUrl: PG_TEST_URL,
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'files.workspace',
      serviceSecret: 'f'.repeat(40),
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      providerToken: 'p'.repeat(40),
      sessionCookieName: 'swhi_files_session',
      trustedOrigins: [ORIGIN],
      managedStorageRoot,
      externalNasRoot,
      maxUploadBytes: 10 * 1024 * 1024,
      managedBackend: 'posix',
    };
  });

  afterAll(async () => {
    if (pool) await pool.end();
    if (tmpDir) await fsp.rm(tmpDir, { recursive: true, force: true });
  });

  it('grants subfolder-only accounts isolated access to 数据中台 and supports deep nested path traversal without leaking siblings', async () => {
    const managed = new ManagedPosixStorageAdapter(config.managedStorageRoot);
    await managed.ensureReady();
    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
      adapters: {
        managed,
        externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
      },
    });

    try {
      await app.ready();

      const adminUser = {
        id: '11111111-1111-4111-8111-111111111111',
        login: 'admin',
        displayName: '平台管理员',
        roles: ['platform_admin', 'employee'],
      };
      const zhouyuUser = {
        id: '22222222-2222-4222-8222-222222222222',
        login: 'enterprise.8a9f0c1d2e3b4a5c',
        enterpriseLogin: 'zhouyu',
        displayName: '周钰',
        roles: ['employee'],
        enterpriseRoles: ['datahub_member', 'swhi_role'],
        deptId: 'dept-datahub-01',
        deptName: '数据中台',
      };
      const zhangmmUser = {
        id: '33333333-3333-4333-8333-333333333333',
        login: 'enterprise.7b8e9d0c1a2f3e4d',
        enterpriseLogin: 'zhangmm',
        displayName: '张曼曼',
        roles: ['employee'],
        enterpriseRoles: ['datahub_specialist'],
        deptId: 'dept-external-02',
        deptName: '数据协同组',
      };

      registerTicket('1'.repeat(40), adminUser, 'aaaa1111-1111-4111-8111-111111111111');
      registerTicket(
        '2'.repeat(40),
        zhouyuUser,
        'bbbb2222-2222-4222-8222-222222222222',
        ['files:personal:view', 'files:project:view']
      );
      registerTicket(
        '3'.repeat(40),
        zhangmmUser,
        'cccc3333-3333-4333-8333-333333333333',
        ['files:personal:view', 'files:project:view']
      );

      async function loginClient(ticket: string) {
        const res = await app.inject({
          method: 'POST',
          url: '/api/v1/auth/redeem-ticket',
          headers: { origin: ORIGIN },
          payload: { ticket },
        });
        expect(res.statusCode).toBe(200);
        const cookieVal = extractCookieValue(res.headers['set-cookie'], config.sessionCookieName);
        const body = res.json() as { csrfToken: string };
        return {
          readHeaders: { cookie: `${config.sessionCookieName}=${cookieVal}` },
          writeHeaders: {
            origin: ORIGIN,
            cookie: `${config.sessionCookieName}=${cookieVal}`,
            'x-csrf-token': body.csrfToken,
          },
        };
      }

      const adminAuth = await loginClient('1'.repeat(40));
      const zhouyuAuth = await loginClient('2'.repeat(40));
      const zhangmmAuth = await loginClient('3'.repeat(40));

      const createEngineeringRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: adminAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: null, name: 'XM20260004 一期一步信息化可研' },
      });
      expect(createEngineeringRes.statusCode).toBe(201);
      const xmNode = (createEngineeringRes.json() as { node: { id: string } }).node;

      const createDatahubRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: adminAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: null, name: '数据中台' },
      });
      expect(createDatahubRes.statusCode).toBe(201);
      const datahubNode = (createDatahubRes.json() as { node: { id: string } }).node;

      // Before explicit isolation, folder inherits space baseline; PUT /acl isolates BOTH XM20260004 and 数据中台 (`aclInherit: false`)
      const initialAclRes = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${datahubNode.id}/acl`,
        headers: adminAuth.readHeaders,
      });
      expect(initialAclRes.statusCode).toBe(200);
      expect((initialAclRes.json() as { aclInherit: boolean }).aclInherit).toBe(true);

      await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${xmNode.id}/acl`,
        headers: adminAuth.writeHeaders,
        payload: {
          aclInherit: false,
          entries: [
            {
              principalType: 'project_role',
              principalId: 'XM20260004#member',
              effect: 'allow',
              actions: ['browse', 'preview', 'download'],
              inherit: true,
            },
          ],
        },
      });
      // Also isolate seeded demo project folder so space.project root has zero public folders
      await pool.query(
        `UPDATE fs_nodes SET acl_inherit = false WHERE location_id = 'space.project' AND parent_id IS NULL AND id <> $1::uuid`,
        [datahubNode.id]
      );

      // Verify GET /api/v1/acl/principals lists synced enterprise user, department, and role
      const principalsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/acl/principals?q=',
        headers: adminAuth.readHeaders,
      });
      expect(principalsRes.statusCode).toBe(200);
      const principalsJson = principalsRes.json() as {
        users: Array<{ enterpriseLogin?: string | null }>;
        departments: Array<{ deptId: string; name: string }>;
        roles: Array<{ roleId: string }>;
      };
      expect(principalsJson.users.some((u) => u.enterpriseLogin === 'zhouyu')).toBe(true);
      expect(
        principalsJson.departments.some(
          (d) => d.deptId === 'dept-datahub-01' && d.name === '数据中台'
        )
      ).toBe(true);
      expect(principalsJson.roles.some((r) => r.roleId === 'datahub_member')).toBe(true);

      // Grant department `dept-datahub-01` full autonomous permissions on `数据中台`
      const putDatahubAcl = await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${datahubNode.id}/acl`,
        headers: adminAuth.writeHeaders,
        payload: {
          aclInherit: false,
          entries: [
            {
              principalType: 'dept',
              principalId: 'dept-datahub-01',
              effect: 'allow',
              actions: [
                'browse',
                'preview',
                'download',
                'upload',
                'edit',
                'delete',
                'share',
                'submit',
                'manage',
              ],
              inherit: true,
            },
          ],
        },
      });
      expect(putDatahubAcl.statusCode).toBe(200);

      // Zhouyu sees space.project in /api/v1/locations via subfolder ACL despite zero fs_space_memberships rows
      const zhouyuLocsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/locations',
        headers: zhouyuAuth.readHeaders,
      });
      expect(zhouyuLocsRes.statusCode).toBe(200);
      const zhouyuLocIds = (
        zhouyuLocsRes.json() as { locations: Array<{ id: string }> }
      ).locations.map((l) => l.id);
      expect(zhouyuLocIds).toContain('space.project');
      expect(zhouyuLocIds).toContain('space.personal');

      // At root of space.project, ONLY "数据中台" is visible (sibling XM20260004 & seeded projects hidden!)
      const zhouyuRootBrowse = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.project',
        headers: zhouyuAuth.readHeaders,
      });
      expect(zhouyuRootBrowse.statusCode).toBe(200);
      const zhouyuRootJson = zhouyuRootBrowse.json() as {
        items: Array<{ id: string; name: string; capabilities: string[] }>;
        canCreate: boolean;
      };
      expect(zhouyuRootJson.canCreate).toBe(false);
      expect(zhouyuRootJson.items.map((n) => n.name)).toEqual(['数据中台']);
      expect(zhouyuRootJson.items[0]?.capabilities).toContain('manageAcl');

      const forbiddenSibling = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${xmNode.id}`,
        headers: zhouyuAuth.readHeaders,
      });
      expect(forbiddenSibling.statusCode).toBe(403);

      // Inside "数据中台", zhouyu autonomously creates two subfolders and isolates one
      const sub1Res = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: datahubNode.id, name: '01-水情共享数据集' },
      });
      expect(sub1Res.statusCode).toBe(201);
      const sub1Node = (sub1Res.json() as { node: { id: string } }).node;

      const sub2Res = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: datahubNode.id, name: '02-内部清洗台账' },
      });
      expect(sub2Res.statusCode).toBe(201);
      const sub2Node = (sub2Res.json() as { node: { id: string } }).node;

      await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${sub2Node.id}/acl`,
        headers: zhouyuAuth.writeHeaders,
        payload: {
          aclInherit: false,
          entries: [
            {
              principalType: 'dept',
              principalId: 'dept-datahub-01',
              effect: 'allow',
              actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete'],
              inherit: true,
            },
          ],
        },
      });

      // Zhouyu delegates nested subfolder "01-水情共享数据集" to zhangmm by enterprise login
      const grantSub1ToZhangmm = await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${sub1Node.id}/acl`,
        headers: zhouyuAuth.writeHeaders,
        payload: {
          aclInherit: true,
          entries: [
            {
              principalType: 'user',
              principalId: 'zhangmm',
              effect: 'allow',
              actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete'],
              inherit: true,
            },
          ],
        },
      });
      expect(grantSub1ToZhangmm.statusCode).toBe(200);

      // Deep path traversal verification for zhangmm:
      const zhangRoot = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.project',
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangRoot.statusCode).toBe(200);
      const zhangRootItems = (
        zhangRoot.json() as { items: Array<{ name: string; capabilities: string[] }> }
      ).items;
      expect(zhangRootItems.map((i) => i.name)).toEqual(['数据中台']);
      expect(zhangRootItems[0]?.capabilities).toEqual(['open']);

      const zhangInsideDatahub = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes?view=browse&locationId=space.project&parentId=${datahubNode.id}`,
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangInsideDatahub.statusCode).toBe(200);
      const zhangMidJson = zhangInsideDatahub.json() as {
        items: Array<{ name: string }>;
        canCreate: boolean;
      };
      expect(zhangMidJson.canCreate).toBe(false);
      expect(zhangMidJson.items.map((i) => i.name)).toEqual(['01-水情共享数据集']);

      const zhangLeaf = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes?view=browse&locationId=space.project&parentId=${sub1Node.id}`,
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangLeaf.statusCode).toBe(200);
      expect((zhangLeaf.json() as { canCreate: boolean }).canCreate).toBe(true);

      // Security regression 1: non-manager cannot enumerate ACL principals (403); subfolder manager sees zero unrelated projectRoles
      const zhangPrincipals = await app.inject({
        method: 'GET',
        url: '/api/v1/acl/principals?q=',
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangPrincipals.statusCode).toBe(403);

      const zhouyuPrincipals = await app.inject({
        method: 'GET',
        url: '/api/v1/acl/principals?q=',
        headers: zhouyuAuth.readHeaders,
      });
      expect(zhouyuPrincipals.statusCode).toBe(200);
      expect((zhouyuPrincipals.json() as { projectRoles: unknown[] }).projectRoles).toEqual([]);

      // Security regression 2: subfolder manager CANNOT move a subfolder to space.project root (`parentId: null` -> 403)
      const rootEscapeMove = await app.inject({
        method: 'PATCH',
        url: `/api/v1/nodes/${sub1Node.id}`,
        headers: zhouyuAuth.writeHeaders,
        payload: { parentId: null },
      });
      expect(rootEscapeMove.statusCode).toBe(403);

      // Security regression 3: explicit `deny` overrides inherited allow in both search and ancestor traversal
      await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${sub1Node.id}/acl`,
        headers: zhouyuAuth.writeHeaders,
        payload: {
          aclInherit: true,
          entries: [
            {
              principalType: 'user',
              principalId: 'zhangmm',
              effect: 'deny',
              actions: ['browse', 'preview', 'download'],
              inherit: true,
            },
          ],
        },
      });
      const zhangSearchAfterDeny = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=search&search=水情',
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangSearchAfterDeny.statusCode).toBe(200);
      expect((zhangSearchAfterDeny.json() as { items: unknown[] }).items).toEqual([]);
      const zhangRootAfterDeny = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.project',
        headers: zhangmmAuth.readHeaders,
      });
      expect(zhangRootAfterDeny.statusCode).toBe(403);
    } finally {
      await app.close();
    }
  });
});
