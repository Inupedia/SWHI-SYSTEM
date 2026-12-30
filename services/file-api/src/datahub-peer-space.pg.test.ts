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
import { UpstreamOssTokenResolver } from './storage/actor-context.js';
import { upsertStorageBackend } from './storage/blobs.js';
import { DynamicManagedStorageAdapter } from './storage/dynamic-managed-adapter.js';
import { handleFilesOrganizeTool } from './routes/ai-tools/organize-handler.js';
import { handleFilesSearchTool } from './routes/ai-tools/search-preview-handlers.js';

const PG_TEST_URL = process.env.FILES_TEST_DATABASE_URL?.trim();
const REQUIRE_PG_TESTS = process.env.REQUIRE_PG_TESTS === '1' || process.env.CI === 'true';

function assertSafeTestDatabaseUrl(url: string): void {
  const dbName = new URL(url).pathname.replace(/^\//, '');
  if (!dbName.endsWith('_test')) throw new Error(`Refusing non-test DB "${dbName}"`);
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

function buildMultipartUploadPayload(params: { filename: string; content: Buffer }) {
  const boundary = '----SwhiDatahubPeerBoundary2026';
  return {
    boundary,
    payload: Buffer.concat([
      Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${params.filename}"\r\nContent-Type: text/csv\r\n\r\n`, 'utf8'),
      params.content,
      Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
    ]),
  };
}

describePg('Peer space "数据中台" (space.datahub), upstream menu permissions & dedicated bucket routing (real PG)', () => {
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

    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-datahub-peer-pg-'));
    const managedStorageRoot = path.join(tmpDir, 'managed-core');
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

  it('enforces peer menu permissions between 项目空间 and 数据中台, routes space.datahub to swhi-datahub, and supports subfolder ACLs inside space.datahub', async () => {
    const coreRoot = path.join(tmpDir, 'bucket-core');
    const datahubRoot = path.join(tmpDir, 'bucket-datahub');

    const dynamicManaged = new DynamicManagedStorageAdapter(
      config,
      pool,
      new UpstreamOssTokenResolver(platformClient)
    );
    await dynamicManaged.ensureReady();

    await upsertStorageBackend(pool, {
      kind: 'posix',
      label: '核心项目与知识存储桶 (swhi-core)',
      identityKey: 'posix:swhi-core',
      configRef: { rootDir: coreRoot, bucket: 'swhi-core' },
      activate: true,
      preserveOtherActive: true,
      setAsDefault: true,
    });
    const datahubBackend = (await upsertStorageBackend(pool, {
      kind: 'posix',
      label: '数据中台专项存储桶 (swhi-datahub)',
      identityKey: 'posix:swhi-datahub',
      configRef: { rootDir: datahubRoot, bucket: 'swhi-datahub' },
      activate: true,
      preserveOtherActive: true,
      setAsDefault: false,
    }))!;

    const coreAdapter = new ManagedPosixStorageAdapter(coreRoot);
    const datahubAdapter = new ManagedPosixStorageAdapter(datahubRoot);
    await Promise.all([coreAdapter.ensureReady(), datahubAdapter.ensureReady()]);
    dynamicManaged.getAdapterForBackendRecord = (record) =>
      record.id === datahubBackend.id ? datahubAdapter : coreAdapter;

    const app = await buildApp({
      pool,
      config,
      platformClient,
      logger: false,
      enableBackgroundWorkers: false,
      adapters: {
        managed: coreAdapter,
        dynamicManaged,
        externalNas: new MountedDirectoryAdapter(config.externalNasRoot),
      },
    });

    try {
      await app.ready();

      // Verify 0024 default 500 GiB quota & auto-binding of space.datahub when swhi-datahub is activated
      const locMeta = await pool.query<{ storage_backend_id: string | null; quota_bytes: string | null }>(
        `SELECT storage_backend_id::text, quota_bytes::text FROM fs_locations WHERE id = 'space.datahub'`
      );
      expect(locMeta.rows[0]?.storage_backend_id).toBe(datahubBackend.id);
      expect(Number(locMeta.rows[0]?.quota_bytes)).toBe(536_870_912_000);

      const adminUser = { id: '11111111-1111-4111-8111-111111111111', login: 'admin', displayName: '平台管理员', roles: ['platform_admin', 'employee'] };
      const zhouyuUser = {
        id: '22222222-2222-4222-8222-222222222222', login: 'enterprise.8a9f0c1d2e3b4a5c', enterpriseLogin: 'zhouyu',
        displayName: '周钰', roles: ['employee'], enterpriseRoles: ['datahub_member', 'swhi_role'], deptId: 'dept-datahub-01', deptName: '数据中台',
      };
      const yuedwViewer = {
        id: '33333333-3333-4333-8333-333333333333', login: 'enterprise.9b0c1d2e3f4a5b6c', enterpriseLogin: 'yuedw',
        displayName: '岳德维', roles: ['employee'], enterpriseRoles: ['datahub_member', 'swhi_role'], deptId: 'dept-datahub-01', deptName: '数据中台',
      };
      const engineerUser = { id: '44444444-4444-4444-8444-444444444444', login: 'alice', displayName: '水工李工', roles: ['employee'] };

      registerTicket('1'.repeat(40), adminUser, 'aaaa1111-1111-4111-8111-111111111111');
      registerTicket('2'.repeat(40), zhouyuUser, 'bbbb2222-2222-4222-8222-222222222222', ['files:personal:view', 'files:datahub:view', 'files:datahub:write', 'files:datahub:manage']);
      registerTicket('3'.repeat(40), yuedwViewer, 'cccc3333-3333-4333-8333-333333333333', ['files:personal:view', 'files:datahub:view']);
      registerTicket('4'.repeat(40), engineerUser, 'dddd4444-4444-4444-8444-444444444444', ['files:personal:view', 'files:project:view']);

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
      const yuedwAuth = await loginClient('3'.repeat(40));
      const engineerAuth = await loginClient('4'.repeat(40));

      // 1. Platform admin sees BOTH peer spaces side-by-side in order: space.project (30) then space.datahub (35)
      const adminLocs = (
        (await app.inject({ method: 'GET', url: '/api/v1/locations', headers: adminAuth.readHeaders })).json() as {
          locations: Array<{ id: string; category: string; canCreate: boolean }>;
        }
      ).locations;
      const projIdx = adminLocs.findIndex((l) => l.id === 'space.project');
      const dhIdx = adminLocs.findIndex((l) => l.id === 'space.datahub');
      expect(projIdx).toBeGreaterThanOrEqual(0);
      expect(dhIdx).toBeGreaterThan(projIdx);
      expect(adminLocs[dhIdx]?.category).toBe('datahub');

      // 2. Ordinary engineer sees space.project, NOT space.datahub or external NAS; browsing space.datahub is 403
      const engLocIds = (
        (await app.inject({ method: 'GET', url: '/api/v1/locations', headers: engineerAuth.readHeaders })).json() as {
          locations: Array<{ id: string }>;
        }
      ).locations.map((l) => l.id);
      expect(engLocIds).toContain('space.project');
      expect(engLocIds).not.toContain('space.datahub');
      expect(engLocIds).not.toContain('loc.nas.enterprise');
      const engBrowseDatahub = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.datahub',
        headers: engineerAuth.readHeaders,
      });
      expect(engBrowseDatahub.statusCode).toBe(403);

      // 3. DataHub specialist (zhouyu) sees space.personal & space.datahub (canCreate: true), NOT space.project!
      const zhouyuLocs = (
        (await app.inject({ method: 'GET', url: '/api/v1/locations', headers: zhouyuAuth.readHeaders })).json() as {
          locations: Array<{ id: string; canCreate: boolean }>;
        }
      ).locations;
      expect(zhouyuLocs.map((l) => l.id)).toContain('space.personal');
      expect(zhouyuLocs.find((l) => l.id === 'space.datahub')?.canCreate).toBe(true);
      expect(zhouyuLocs.map((l) => l.id)).not.toContain('space.project');
      expect(zhouyuLocs.map((l) => l.id)).not.toContain('loc.nas.enterprise');

      const zhouyuBrowseProject = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.project',
        headers: zhouyuAuth.readHeaders,
      });
      expect(zhouyuBrowseProject.statusCode).toBe(403);

      // 4. Zhouyu creates folders & uploads directly in peer space.datahub -> physically lands in swhi-datahub!
      const publicFolderRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.datahub', parentId: null, name: '01-公共主题域' },
      });
      expect(publicFolderRes.statusCode).toBe(201);
      const publicFolderId = (publicFolderRes.json() as { node: { id: string } }).node.id;

      const isolatedFolderRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.datahub', parentId: null, name: '02-敏感治理沙箱' },
      });
      expect(isolatedFolderRes.statusCode).toBe(201);
      const isolatedFolderId = (isolatedFolderRes.json() as { node: { id: string } }).node.id;

      const mp = buildMultipartUploadPayload({
        filename: 'datahub-catalog.csv',
        content: Buffer.from('asset_id,domain\nDH-001,hydrology\n', 'utf8'),
      });
      const uploadRes = await app.inject({
        method: 'POST',
        url: `/api/v1/files/upload?locationId=space.datahub&parentId=${publicFolderId}`,
        headers: {
          ...zhouyuAuth.writeHeaders,
          'content-type': `multipart/form-data; boundary=${mp.boundary}`,
        },
        payload: mp.payload,
      });
      expect(uploadRes.statusCode).toBe(201);
      const uploadedNodeId = (uploadRes.json() as { node: { id: string } }).node.id;

      const blobRow = await pool.query<{ backend_id: string; storage_key: string }>(
        `SELECT b.backend_id::text AS backend_id, b.storage_key
         FROM fs_file_versions v JOIN fs_blobs b ON b.id = v.blob_id
         WHERE v.node_id = $1::uuid`,
        [uploadedNodeId]
      );
      expect(blobRow.rows[0]?.backend_id).toBe(datahubBackend.id);
      await expect(fsp.stat(path.join(datahubRoot, blobRow.rows[0]!.storage_key))).resolves.toBeDefined();

      // 5. Zhouyu (files:datahub:manage) can query /api/v1/acl/principals (with zero projectRoles leak) and isolate subfolder
      const principalsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/acl/principals?q=',
        headers: zhouyuAuth.readHeaders,
      });
      expect(principalsRes.statusCode).toBe(200);
      expect((principalsRes.json() as { projectRoles: unknown[] }).projectRoles).toEqual([]);

      const isolateRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${isolatedFolderId}/acl`,
        headers: zhouyuAuth.writeHeaders,
        payload: {
          aclInherit: false,
          entries: [
            {
              principalType: 'user',
              principalId: 'zhouyu',
              effect: 'allow',
              actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'manage'],
              inherit: true,
            },
          ],
        },
      });
      expect(isolateRes.statusCode).toBe(200);

      // 6. Read-only DataHub viewer (yuedw, only files:datahub:view) gets read-only at root & sees only non-isolated folder
      const yuedwRoot = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=browse&locationId=space.datahub',
        headers: yuedwAuth.readHeaders,
      });
      expect(yuedwRoot.statusCode).toBe(200);
      const yuedwRootJson = yuedwRoot.json() as { canCreate: boolean; items: Array<{ name: string }> };
      expect(yuedwRootJson.canCreate).toBe(false);
      expect(yuedwRootJson.items.map((i) => i.name)).toEqual(['01-公共主题域']);

      const yuedwWriteRoot = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: yuedwAuth.writeHeaders,
        payload: { locationId: 'space.datahub', parentId: null, name: '越权新建' },
      });
      expect(yuedwWriteRoot.statusCode).toBe(403);

      // 7. Sources isolation, smart-view search, folder shortcuts & deep subfolder traverse inside space.datahub
      const secretSubRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.datahub', parentId: isolatedFolderId, name: '02-B-机密底表' },
      });
      const secretSubId = (secretSubRes.json() as { node: { id: string } }).node.id;
      const dupMp = buildMultipartUploadPayload({
        filename: 'secret-copy.csv',
        content: Buffer.from('asset_id,domain\nDH-001,hydrology\n', 'utf8'),
      });
      const secretUpload = await app.inject({
        method: 'POST',
        url: `/api/v1/files/upload?locationId=space.datahub&parentId=${secretSubId}`,
        headers: { ...zhouyuAuth.writeHeaders, 'content-type': `multipart/form-data; boundary=${dupMp.boundary}` },
        payload: dupMp.payload,
      });
      expect(secretUpload.statusCode).toBe(201);

      const yuedwSources = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes/${uploadedNodeId}/sources`,
        headers: yuedwAuth.readHeaders,
      });
      expect(yuedwSources.statusCode).toBe(200);
      expect(
        (yuedwSources.json() as { locations: Array<{ virtualPath: string }> }).locations.map((l) => l.virtualPath)
      ).toEqual(['/01-公共主题域/datahub-catalog.csv']);

      const zhouyuSearch = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=search&search=secret-copy',
        headers: zhouyuAuth.readHeaders,
      });
      expect((zhouyuSearch.json() as { items: Array<{ name: string }> }).items.map((i) => i.name)).toEqual([
        'secret-copy.csv',
      ]);
      const yuedwSearch = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=search&search=secret-copy',
        headers: yuedwAuth.readHeaders,
      });
      expect((yuedwSearch.json() as { items: unknown[] }).items).toEqual([]);

      await app.inject({
        method: 'PUT',
        url: `/api/v1/folder-shortcuts/${publicFolderId}`,
        headers: zhouyuAuth.writeHeaders,
      });
      const shortcutsRes = await app.inject({
        method: 'GET',
        url: '/api/v1/folder-shortcuts',
        headers: zhouyuAuth.readHeaders,
      });
      expect((shortcutsRes.json() as { shortcuts: Array<{ id: string }> }).shortcuts.map((s) => s.id)).toEqual([
        publicFolderId,
      ]);

      const openSubRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.datahub', parentId: isolatedFolderId, name: '02-A-对外开放子表' },
      });
      const openSubId = (openSubRes.json() as { node: { id: string } }).node.id;
      await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${openSubId}/acl`,
        headers: zhouyuAuth.writeHeaders,
        payload: {
          aclInherit: true,
          entries: [{ principalType: 'user', principalId: 'yuedw', effect: 'allow', actions: ['browse', 'preview', 'download'], inherit: true }],
        },
      });
      const yuedwTraverseMid = await app.inject({
        method: 'GET',
        url: `/api/v1/nodes?view=browse&locationId=space.datahub&parentId=${isolatedFolderId}`,
        headers: yuedwAuth.readHeaders,
      });
      expect(yuedwTraverseMid.statusCode).toBe(200);
      expect((yuedwTraverseMid.json() as { items: Array<{ name: string }> }).items.map((i) => i.name)).toEqual([
        '02-A-对外开放子表',
      ]);

      // 8. AI tool handlers respect grantedPermissions (positive hit vs revoked datahub menu vs read-only viewer organize)
      const allowedSearch = await handleFilesSearchTool(pool, {
        requestId: 'req-allowed', phase: 'query', input: { query: 'datahub-catalog' }, activeContext: null, audienceScope: null,
        actor: { userId: zhouyuUser.id, login: zhouyuUser.login, displayName: zhouyuUser.displayName, roles: ['employee'], grantedPermissions: ['files:datahub:view'] },
        signal: new AbortController().signal,
      });
      expect((allowedSearch.output as { totalCount?: number } | undefined)?.totalCount).toBe(1);

      const revokedSearch = await handleFilesSearchTool(pool, {
        requestId: 'req-revoked', phase: 'query', input: { query: 'datahub-catalog' }, activeContext: null, audienceScope: null,
        actor: { userId: zhouyuUser.id, login: zhouyuUser.login, displayName: zhouyuUser.displayName, roles: ['employee'], grantedPermissions: ['files:personal:view', 'files:project:view'] },
        signal: new AbortController().signal,
      });
      expect((revokedSearch.output as { totalCount?: number; items?: unknown[] } | undefined)?.totalCount).toBe(0);

      const roOrganize = await handleFilesOrganizeTool(pool, undefined, {
        requestId: 'req-ro-org', phase: 'plan', input: { folderId: publicFolderId, strategy: 'by_category' }, activeContext: null, audienceScope: null,
        actor: { userId: yuedwViewer.id, login: yuedwViewer.login, displayName: yuedwViewer.displayName, roles: ['employee'], grantedPermissions: ['files:personal:view', 'files:datahub:view'] },
        signal: new AbortController().signal,
      });
      expect(roOrganize.ok).toBe(false);
    } finally {
      await app.close();
    }
  });
});
