import { createHash } from 'node:crypto';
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

function buildMultipartUploadPayload(params: {
  filename: string;
  content: Buffer;
}): { boundary: string; payload: Buffer } {
  const boundary = '----SwhiDomainBucketsBoundary2026';
  const parts: Buffer[] = [
    Buffer.from(
      `--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="${params.filename}"\r\nContent-Type: text/csv\r\n\r\n`,
      'utf8'
    ),
    params.content,
    Buffer.from(`\r\n--${boundary}--\r\n`, 'utf8'),
  ];
  return { boundary, payload: Buffer.concat(parts) };
}

describePg('Multi-bucket domain routing, per-bucket instant dedup & subtree quotas (real PG)', () => {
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
    businessSessionId: string
  ) {
    sessionStatuses.set(businessSessionId, 'active');
    tickets.set(ticket, {
      verified: true,
      user,
      appId: 'files.workspace',
      audienceOrigin: ORIGIN,
      grantedCapabilities: ['window:title', 'session:summary'],
      businessSessionId,
      sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
    });
  }

  beforeAll(async () => {
    if (!PG_TEST_URL) {
      throw new Error('FILES_TEST_DATABASE_URL is required when REQUIRE_PG_TESTS=1 or CI=true.');
    }
    assertSafeTestDatabaseUrl(PG_TEST_URL);

    tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-domain-buckets-pg-'));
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

  it('routes uploads by space/folder subtree across active buckets, prevents cross-bucket instant dedup, and enforces subtree quotas', async () => {
    const coreRoot = path.join(tmpDir, 'bucket-core');
    const workspaceRoot = path.join(tmpDir, 'bucket-workspace');
    const datahubRoot = path.join(tmpDir, 'bucket-datahub');

    const dynamicManaged = new DynamicManagedStorageAdapter(
      config,
      pool,
      new UpstreamOssTokenResolver(platformClient)
    );
    await dynamicManaged.ensureReady();

    const coreBackend = (await upsertStorageBackend(pool, {
      kind: 'posix',
      label: '核心项目与知识存储桶 (swhi-core)',
      identityKey: 'posix:swhi-core',
      configRef: { rootDir: coreRoot, bucket: 'swhi-core' },
      activate: true,
      preserveOtherActive: true,
      setAsDefault: true,
    }))!;
    const workspaceBackend = (await upsertStorageBackend(pool, {
      kind: 'posix',
      label: '个人与协同工作区存储桶 (swhi-workspace)',
      identityKey: 'posix:swhi-workspace',
      configRef: { rootDir: workspaceRoot, bucket: 'swhi-workspace' },
      activate: true,
      preserveOtherActive: true,
      setAsDefault: false,
    }))!;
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
    const workspaceAdapter = new ManagedPosixStorageAdapter(workspaceRoot);
    const datahubAdapter = new ManagedPosixStorageAdapter(datahubRoot);
    await Promise.all([
      coreAdapter.ensureReady(),
      workspaceAdapter.ensureReady(),
      datahubAdapter.ensureReady(),
    ]);
    dynamicManaged.getAdapterForBackendRecord = (record) => {
      if (record.id === coreBackend.id) return coreAdapter;
      if (record.id === workspaceBackend.id) return workspaceAdapter;
      if (record.id === datahubBackend.id) return datahubAdapter;
      return coreAdapter;
    };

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
        enterpriseRoles: ['datahub_member'],
        deptId: 'dept-datahub-01',
        deptName: '数据中台',
      };

      registerTicket('1'.repeat(40), adminUser, 'aaaa1111-1111-4111-8111-111111111111');
      registerTicket('2'.repeat(40), zhouyuUser, 'bbbb2222-2222-4222-8222-222222222222');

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

      await app.inject({
        method: 'PUT',
        url: '/api/v1/internal/storage/locations/space.project/policy',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: { storageBackendId: coreBackend.id },
      });
      await app.inject({
        method: 'PUT',
        url: '/api/v1/internal/storage/locations/space.personal/policy',
        headers: { authorization: `Bearer ${config.providerToken}` },
        payload: { storageBackendId: workspaceBackend.id },
      });

      const createDatahubRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: adminAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: null, name: '数据中台' },
      });
      expect(createDatahubRes.statusCode).toBe(201);
      const datahubNode = (createDatahubRes.json() as { node: { id: string } }).node;

      const bindRes = await app.inject({
        method: 'PUT',
        url: `/api/v1/nodes/${datahubNode.id}/storage-policy`,
        headers: adminAuth.writeHeaders,
        payload: { storageBackendId: datahubBackend.id, quotaBytes: 1024 },
      });
      expect(bindRes.statusCode).toBe(200);

      await app.inject({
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
              actions: ['browse', 'preview', 'download', 'upload', 'edit', 'delete', 'manage'],
              inherit: true,
            },
          ],
        },
      });

      const subRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: datahubNode.id, name: '01-原始汇交' },
      });
      expect(subRes.statusCode).toBe(201);
      const subNode = (subRes.json() as { node: { id: string } }).node;

      const csvBytes = Buffer.from('station_id,water_level_m\nSWHI-001,428.65\n', 'utf8');
      const csvSha = createHash('sha256').update(csvBytes).digest('hex');

      // 1. Personal upload lands physically in `swhi-workspace`
      const personalMp = buildMultipartUploadPayload({
        filename: 'personal-draft.csv',
        content: csvBytes,
      });
      const personalUploadRes = await app.inject({
        method: 'POST',
        url: '/api/v1/files/upload?locationId=space.personal',
        headers: {
          ...zhouyuAuth.writeHeaders,
          'content-type': `multipart/form-data; boundary=${personalMp.boundary}`,
        },
        payload: personalMp.payload,
      });
      expect(personalUploadRes.statusCode).toBe(201);
      const personalNodeId = (personalUploadRes.json() as { node: { id: string } }).node.id;

      const personalBlobRow = await pool.query<{ backend_id: string; storage_key: string }>(
        `SELECT b.backend_id::text AS backend_id, b.storage_key
         FROM fs_file_versions v JOIN fs_blobs b ON b.id = v.blob_id
         WHERE v.node_id = $1::uuid`,
        [personalNodeId]
      );
      expect(personalBlobRow.rows[0]?.backend_id).toBe(workspaceBackend.id);
      await expect(
        fsp.stat(path.join(workspaceRoot, personalBlobRow.rows[0]!.storage_key))
      ).resolves.toBeDefined();

      // 2. Cross-bucket instant upload into `数据中台` returns `instant: false`
      const crossBucketInstant = await app.inject({
        method: 'POST',
        url: '/api/v1/uploads/instant',
        headers: zhouyuAuth.writeHeaders,
        payload: {
          locationId: 'space.project',
          parentId: subNode.id,
          name: '水位监测正式表.csv',
          mime: 'text/csv',
          sizeBytes: csvBytes.byteLength,
          sha256: csvSha,
        },
      });
      expect(crossBucketInstant.statusCode).toBe(200);
      expect(crossBucketInstant.json()).toEqual({ instant: false });

      // 3. Direct upload into `数据中台 / 01-原始汇交` lands physically in `swhi-datahub`
      const datahubMp = buildMultipartUploadPayload({
        filename: '水位监测正式表.csv',
        content: csvBytes,
      });
      const datahubUploadRes = await app.inject({
        method: 'POST',
        url: `/api/v1/files/upload?locationId=space.project&parentId=${subNode.id}`,
        headers: {
          ...zhouyuAuth.writeHeaders,
          'content-type': `multipart/form-data; boundary=${datahubMp.boundary}`,
        },
        payload: datahubMp.payload,
      });
      expect(datahubUploadRes.statusCode).toBe(201);
      const datahubFileId = (datahubUploadRes.json() as { node: { id: string } }).node.id;

      const datahubBlobRow = await pool.query<{ backend_id: string; storage_key: string }>(
        `SELECT b.backend_id::text AS backend_id, b.storage_key
         FROM fs_file_versions v JOIN fs_blobs b ON b.id = v.blob_id
         WHERE v.node_id = $1::uuid`,
        [datahubFileId]
      );
      expect(datahubBlobRow.rows[0]?.backend_id).toBe(datahubBackend.id);
      await expect(
        fsp.stat(path.join(datahubRoot, datahubBlobRow.rows[0]!.storage_key))
      ).resolves.toBeDefined();

      // 4. Same-bucket instant upload inside `数据中台` succeeds (`instant: true`)
      const sameBucketInstant = await app.inject({
        method: 'POST',
        url: '/api/v1/uploads/instant',
        headers: zhouyuAuth.writeHeaders,
        payload: {
          locationId: 'space.project',
          parentId: subNode.id,
          name: '水位监测副本.csv',
          mime: 'text/csv',
          sizeBytes: csvBytes.byteLength,
          sha256: csvSha,
        },
      });
      expect(sameBucketInstant.statusCode).toBe(200);
      expect((sameBucketInstant.json() as { instant: boolean }).instant).toBe(true);

      // 4b. Cross-bucket pointer move & copy are explicitly blocked with 409
      const coreFolderRes = await app.inject({
        method: 'POST',
        url: '/api/v1/folders',
        headers: adminAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: null, name: '常规项目目录' },
      });
      const coreFolderId = (coreFolderRes.json() as { node: { id: string } }).node.id;
      const crossBucketMove = await app.inject({
        method: 'PATCH',
        url: `/api/v1/nodes/${datahubFileId}`,
        headers: adminAuth.writeHeaders,
        payload: { parentId: coreFolderId },
      });
      expect(crossBucketMove.statusCode).toBe(409);
      const crossBucketCopy = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${personalNodeId}/copy`,
        headers: zhouyuAuth.writeHeaders,
        payload: { locationId: 'space.project', parentId: subNode.id, conflict: 'keepBoth' },
      });
      expect(crossBucketCopy.statusCode).toBe(409);

      // 5. Subtree quota enforcement (`1024`-byte cap -> `990`-byte upload rejected with 413 QUOTA_EXCEEDED)
      const oversizedMp = buildMultipartUploadPayload({
        filename: 'oversized.csv',
        content: Buffer.alloc(990, 'x'),
      });
      const quotaExceededRes = await app.inject({
        method: 'POST',
        url: `/api/v1/files/upload?locationId=space.project&parentId=${subNode.id}`,
        headers: {
          ...zhouyuAuth.writeHeaders,
          'content-type': `multipart/form-data; boundary=${oversizedMp.boundary}`,
        },
        payload: oversizedMp.payload,
      });
      expect(quotaExceededRes.statusCode).toBe(413);
      expect((quotaExceededRes.json() as { error: { code: string } }).error.code).toBe(
        'QUOTA_EXCEEDED'
      );

      // 6. Trash & restore + admin overview routedSubtrees
      const trashRes = await app.inject({
        method: 'DELETE',
        url: `/api/v1/nodes/${datahubFileId}`,
        headers: zhouyuAuth.writeHeaders,
      });
      expect(trashRes.statusCode).toBe(200);

      const trashListRes = await app.inject({
        method: 'GET',
        url: '/api/v1/nodes?view=trash',
        headers: zhouyuAuth.readHeaders,
      });
      expect(trashListRes.statusCode).toBe(200);
      expect(
        (trashListRes.json() as { items: Array<{ id: string }> }).items.some(
          (i) => i.id === datahubFileId
        )
      ).toBe(true);

      const restoreRes = await app.inject({
        method: 'POST',
        url: `/api/v1/nodes/${datahubFileId}/restore`,
        headers: zhouyuAuth.writeHeaders,
      });
      expect(restoreRes.statusCode).toBe(200);

      const overviewRes = await app.inject({
        method: 'GET',
        url: '/api/v1/internal/storage/overview',
        headers: { authorization: `Bearer ${config.providerToken}` },
      });
      expect(overviewRes.statusCode).toBe(200);
      const overviewJson = overviewRes.json() as {
        routedSubtrees?: Array<{ nodeId: string; virtualPath: string; storageBucket?: string | null; quotaBytes?: number | null }>;
      };
      expect(overviewJson.routedSubtrees).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            nodeId: datahubNode.id,
            virtualPath: '/数据中台',
            storageBucket: 'swhi-datahub',
            quotaBytes: 1024,
          }),
        ])
      );
    } finally {
      await app.close();
    }
  });
});
