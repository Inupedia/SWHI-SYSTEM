import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import { authorize } from './auth/authorize.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { ManagedPosixStorageAdapter, type ManagedStorageAdapter } from './storage/adapter.js';
import {
  runWithStorageActorContext,
  UpstreamOssTokenResolver,
} from './storage/actor-context.js';
import { runBlobGcCycle, sweepActiveUnreferencedBlobs } from './storage/blob-gc.js';
import { locateUnassignedBlobs } from './storage/blob-locate.js';
import { acquireOrCreateManagedBlob, type BlobRecord, type StorageBackendRecord } from './storage/blobs.js';
import { detachOrPurgeTrashedSubtree, purgeDetachedNodeIfUnreferenced } from './storage/detached-nodes.js';
import type { DynamicManagedStorageAdapter } from './storage/dynamic-managed-adapter.js';
import type { FileRouteAdapters } from './storage/registry.js';
import { resolveReadableTarget } from './storage/resolve-readable.js';
import { WgOssStorageAdapter } from './storage/wg-oss-adapter.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const PROVIDER_TOKEN = 'file-provider-secret-token-for-blob-tests-123456';
const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const RECIPIENT_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_TOKEN = 'raw-session-token-blob-lifecycle-test-0001';
const SESSION_HASH = sha256Hex(SESSION_TOKEN);
const NODE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const POSIX_BACKEND_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const S3_OLD_BACKEND_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2';
const S3_NEW_BACKEND_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3';

function createTestConfig(managedRoot: string): FileApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3003,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'files.workspace',
    serviceSecret: 'file-service-secret-1234567890-abcdef',
    providerToken: PROVIDER_TOKEN,
    appId: 'files.workspace',
    audienceOrigin: ORIGIN,
    sessionCookieName: SESSION_COOKIE,
    csrfSecret: 'csrf-secret-for-blob-lifecycle-tests-123456',
    trustedOrigins: [ORIGIN],
    managedStorageRoot: managedRoot,
    externalNasRoot: managedRoot,
    maxUploadBytes: 10 * 1024 * 1024,
    managedBackend: 'posix',
  };
}

function makeFakeAdapter(kind: 'posix' | 's3' | 'wg_oss', initialObjects: Record<string, Buffer> = {}) {
  const objects = new Map<string, Buffer>(Object.entries(initialObjects));
  const deletedKeys: string[] = [];
  const adapter = {
    mode: 'managed' as const,
    readOnly: false as const,
    backendKind: kind,
    objects,
    deletedKeys,
    stat: vi.fn(async (key: string) => {
      const buf = objects.get(key);
      return buf
        ? { exists: true, sizeBytes: buf.byteLength, mtimeMs: Date.now(), fingerprint: key }
        : { exists: false, sizeBytes: 0, mtimeMs: 0, fingerprint: '' };
    }),
    openReadStream: vi.fn(async (key: string) => {
      const buf = objects.get(key);
      if (!buf) throw new Error(`Missing key ${key}`);
      return {
        stream: Readable.from(buf),
        totalSize: buf.byteLength,
        start: 0,
        end: Math.max(0, buf.byteLength - 1),
        isPartial: false,
      };
    }),
    deleteObject: vi.fn(async (key: string) => {
      deletedKeys.push(key);
      objects.delete(key);
    }),
  } as unknown as ManagedStorageAdapter & {
    objects: Map<string, Buffer>;
    deletedKeys: string[];
  };
  return adapter;
}

describe('Blob layer & pointer-only delete invariants (ADR-034 Phases 1-3)', () => {
  it('P0-1 regression: permanent delete never deletes physical object inside DB transaction when SQL fails', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-p0-1-repro-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const stored = await posix.putBuffer(Buffer.from('critical-hydraulic-design-v1'));
      expect((await posix.stat(stored.storageKey)).exists).toBe(true);

      const config = createTestConfig(tmpDir);
      const csrf = fileCsrfToken(SESSION_TOKEN, config);

      const trashedNodeRow = {
        id: NODE_ID,
        location_id: 'space.personal',
        parent_id: null,
        kind: 'file' as const,
        name: 'dam-section.pdf',
        virtual_path: '/dam-section.pdf',
        storage_key: stored.storageKey,
        external_identity: null,
        external_fingerprint: null,
        mime_type: 'application/pdf',
        extension: 'pdf',
        size_bytes: String(stored.sizeBytes),
        sha256: stored.sha256,
        etag: stored.etag,
        version: 1,
        current_version_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1',
        owner_login: 'alice',
        owner_user_id: OWNER_ID,
        status: 'trashed' as const,
        created_at: new Date(),
        updated_at: new Date(),
        trashed_at: new Date(),
        purge_started_at: null,
        hidden_by_parent: false,
        location_read_only: false,
        location_adapter_kind: 'managed_posix',
        location_category: 'personal',
        membership: null,
        directly_shared: false,
        is_favorite: false,
        acl_inherit: true,
        sensitivity_level: 'internal',
        no_external_share: false,
        max_access_tier: 'full',
        db_actor_clearance: 'controlled',
        acl_chain: [{ id: NODE_ID, depth: 0, aclInherit: true }],
        acl_rules: [],
        matched_grants: [],
      };

      const handleQuery = async (sql: string): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          return { rows: [trashedNodeRow], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions')) {
          return {
            rows: [
              {
                id: '99999999-9999-4999-8999-999999999999',
                token_hash: SESSION_HASH,
                platform_business_session_id: '88888888-8888-4888-8888-888888888888',
                user_id: OWNER_ID,
                user_login: 'alice',
                user_display_name: 'Alice',
                user_roles: [],
                granted_capabilities: [],
                expires_at: new Date(Date.now() + 3600_000),
                last_verified_at: new Date(),
                revoked_at: null,
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_event_outbox')) {
          return { rows: [{ seq: '1', event_id: NODE_ID }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_edit_locks')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('AS protected')) {
          return { rows: [{ protected: false }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('DELETE FROM fs_nodes WHERE id = $1')) {
          throw Object.assign(
            new Error('update or delete on table "fs_nodes" violates foreign key constraint'),
            { code: '23503' }
          );
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      };

      const fakeClient = { query: vi.fn(handleQuery), release: vi.fn() } as unknown as PoolClient;
      const fakePool = {
        query: vi.fn(handleQuery),
        connect: vi.fn(async () => fakeClient),
        end: vi.fn(),
      } as unknown as Pool;

      const platformClient: PlatformAuthClient = {
        redeemLaunchTicket: async () => null,
        checkBusinessSessionStatus: async () => ({
          status: 'active',
          expiresAt: new Date(Date.now() + 3600_000).toISOString(),
        }),
      };

      const app = await buildApp({
        config,
        pool: fakePool,
        platformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      try {
        const res = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}?permanent=1`,
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${SESSION_TOKEN}`,
            'x-csrf-token': csrf,
          },
        });
        expect(res.statusCode, res.body).toBe(409);
        expect((await posix.stat(stored.storageKey)).exists).toBe(true);
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('P1-3: WgOssStorageAdapter.deleteObject fails closed without credentials, uses serviceToken in background GC, and refreshes serviceUserId on 401', async () => {
    let mintedSeq = 0;
    const tokens = new UpstreamOssTokenResolver({
      redeemLaunchTicket: async () => null,
      checkBusinessSessionStatus: async () => ({
        status: 'active',
        expiresAt: new Date(Date.now() + 60_000).toISOString(),
      }),
      getUserUpstreamToken: async () => {
        mintedSeq += 1;
        return {
          ok: true,
          accessToken: `svc-user-jwt-${mintedSeq}`,
          expiresAt: new Date(Date.now() + 60_000).toISOString(),
          enterpriseRealm: 'wg',
        };
      },
    });

    // 1. No credentials in background GC context -> fail closed (MOUNT_UNAVAILABLE 503) with ZERO network calls
    const noCredFetch = vi.fn(async () => new Response('{}', { status: 200 }));
    const noCredAdapter = new WgOssStorageAdapter(
      {
        baseUrl: 'http://127.0.0.1:65535/wg-api',
        resourceBaseUrl: 'http://127.0.0.1:65535/wg-api',
        timeoutMs: 5000,
      },
      tokens,
      undefined,
      { fetchImpl: noCredFetch as unknown as typeof fetch }
    );
    await expect(
      runWithStorageActorContext({}, () =>
        noCredAdapter.deleteObject('wg-oss/1899876543210987654')
      )
    ).rejects.toMatchObject({
      code: 'MOUNT_UNAVAILABLE',
    });
    expect(noCredFetch).not.toHaveBeenCalled();

    // 2. Service user token refreshes on initial 401 and succeeds on retry
    const authHeadersSeen: string[] = [];
    const fetchMock = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      const auth = new Headers(init?.headers).get('Authorization') ?? '';
      authHeadersSeen.push(auth);
      if (authHeadersSeen.length === 1) {
        return new Response(JSON.stringify({ code: 401, msg: 'token expired' }), { status: 401 });
      }
      return new Response(JSON.stringify({ code: 200, msg: 'ok' }), { status: 200 });
    });

    const serviceAdapter = new WgOssStorageAdapter(
      {
        baseUrl: 'http://127.0.0.1:65535/wg-api',
        resourceBaseUrl: 'http://127.0.0.1:65535/wg-api',
        timeoutMs: 5000,
        serviceUserId: '33333333-3333-4333-8333-333333333333',
      },
      tokens,
      undefined,
      { fetchImpl: fetchMock as unknown as typeof fetch }
    );

    await runWithStorageActorContext({}, () =>
      serviceAdapter.deleteObject('wg-oss/1899876543210987654')
    );
    expect(authHeadersSeen).toEqual(['Bearer svc-user-jwt-1', 'Bearer svc-user-jwt-2']);
  });

  it('Blob GC reactivates resurrected blobs without deleting, protects external refs, supports dry-run, and isolates multi-backend deletes', async () => {
    const sharedKey = 'objects/ab/shared-collision-key';
    const resurrectedKey = 'objects/cd/resurrected-key';
    const wgProtectedKey = 'wg-oss/9001';

    const posixAdapter = makeFakeAdapter('posix', {
      [sharedKey]: Buffer.from('posix-copy-must-survive'),
      [resurrectedKey]: Buffer.from('resurrected-must-survive'),
    });
    const s3OldAdapter = makeFakeAdapter('s3', {
      [sharedKey]: Buffer.from('s3-orphan-eligible-for-gc'),
    });
    const wgAdapter = makeFakeAdapter('wg_oss', {
      [wgProtectedKey]: Buffer.from('wg-external-ref-protected'),
    });

    const dynamicManaged = {
      getAdapterForBackendRecord: (b: Pick<StorageBackendRecord, 'kind' | 'identityKey'>) => {
        if (b.kind === 'posix') return posixAdapter;
        if (b.identityKey === 's3:http://minio-old:9000/bucket-a') return s3OldAdapter;
        if (b.kind === 'wg_oss') return wgAdapter;
        return null;
      },
    } as unknown as DynamicManagedStorageAdapter;

    const adapters: FileRouteAdapters = {
      managed: posixAdapter,
      dynamicManaged,
      externalNas: null as never,
    };

    const blobStates = new Map<string, string>([
      ['dddddddd-dddd-4ddd-8ddd-ddddddddddd1', 'orphaned'], // S3 orphan (no refs -> delete ONLY on S3)
      ['dddddddd-dddd-4ddd-8ddd-ddddddddddd2', 'orphaned'], // Resurrected POSIX blob (has version ref -> reactivate)
      ['dddddddd-dddd-4ddd-8ddd-ddddddddddd3', 'orphaned'], // wg-oss blob with external ref -> reactivate
      ['dddddddd-dddd-4ddd-8ddd-ddddddddddd4', 'active'], // unreferenced active blob for sweepActiveUnreferencedBlobs
    ]);

    const gcRows = [
      {
        id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1',
        backend_id: S3_OLD_BACKEND_ID,
        storage_key: sharedKey,
        sha256: 'a'.repeat(64),
        size_bytes: 25,
        canonical: false,
        state: 'orphaned',
        orphaned_at: new Date(Date.now() - 48 * 3600_000),
        delete_attempts: 0,
        next_retry_at: null,
        last_error: null,
        destroyed_at: null,
        destroyed_by_user_id: null,
        destroy_reason: null,
        created_at: new Date(),
        updated_at: new Date(),
        backend_kind: 's3',
        backend_label: 'Old S3',
        backend_identity_key: 's3:http://minio-old:9000/bucket-a',
        backend_config_ref: {},
        backend_state: 'readonly',
        backend_created_at: new Date(),
        backend_updated_at: new Date(),
      },
      {
        id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2',
        backend_id: POSIX_BACKEND_ID,
        storage_key: resurrectedKey,
        sha256: 'b'.repeat(64),
        size_bytes: 24,
        canonical: false,
        state: 'orphaned',
        orphaned_at: new Date(Date.now() - 48 * 3600_000),
        delete_attempts: 0,
        next_retry_at: null,
        last_error: null,
        destroyed_at: null,
        destroyed_by_user_id: null,
        destroy_reason: null,
        created_at: new Date(),
        updated_at: new Date(),
        backend_kind: 'posix',
        backend_label: 'POSIX',
        backend_identity_key: 'posix:default',
        backend_config_ref: {},
        backend_state: 'readonly',
        backend_created_at: new Date(),
        backend_updated_at: new Date(),
      },
      {
        id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3',
        backend_id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4',
        storage_key: wgProtectedKey,
        sha256: 'c'.repeat(64),
        size_bytes: 25,
        canonical: false,
        state: 'orphaned',
        orphaned_at: new Date(Date.now() - 48 * 3600_000),
        delete_attempts: 0,
        next_retry_at: null,
        last_error: null,
        destroyed_at: null,
        destroyed_by_user_id: null,
        destroy_reason: null,
        created_at: new Date(),
        updated_at: new Date(),
        backend_kind: 'wg_oss',
        backend_label: 'WG OSS',
        backend_identity_key: 'wg_oss:default',
        backend_config_ref: {},
        backend_state: 'readonly',
        backend_created_at: new Date(),
        backend_updated_at: new Date(),
      },
    ];

    const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      if (sql.includes('JOIN fs_storage_backends sb ON sb.id = b.backend_id')) {
        const eligible = gcRows.filter((r) => blobStates.get(r.id) === 'orphaned');
        return { rows: eligible, rowCount: eligible.length } as unknown as QueryResult;
      }
      if (sql.includes('FROM fs_blobs b') && sql.includes("WHERE b.state = 'active'")) {
        return {
          rows: [{ id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd4' }],
          rowCount: 1,
        } as unknown as QueryResult;
      }
      if (sql.includes('EXISTS (SELECT 1 FROM fs_file_versions v WHERE v.blob_id = $1::uuid)')) {
        const id = String(params?.[0] ?? '');
        // Blob 2 gained a version reference (resurrected); Blob 3 has an external ref!
        const hasRef =
          id === 'dddddddd-dddd-4ddd-8ddd-ddddddddddd2' ||
          id === 'dddddddd-dddd-4ddd-8ddd-ddddddddddd3';
        return { rows: hasRef ? [{ '?column?': 1 }] : [], rowCount: hasRef ? 1 : 0 } as unknown as QueryResult;
      }
      if (sql.includes('FROM fs_resumable_uploads r')) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      if (sql.includes("SET state = 'active'")) {
        blobStates.set(String(params?.[0]), 'active');
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      if (sql.includes("SET state = 'orphaned'")) {
        blobStates.set(String(params?.[0]), 'orphaned');
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      if (sql.includes("SET state = 'deleting'")) {
        blobStates.set(String(params?.[0]), 'deleting');
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      if (sql.includes("THEN 'destroyed' ELSE 'deleted'")) {
        blobStates.set(String(params?.[0]), 'deleted');
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    };

    const client = { query: vi.fn(handleQuery), release: vi.fn() } as unknown as PoolClient;
    const pool = {
      query: vi.fn(handleQuery),
      connect: vi.fn(async () => client),
    } as unknown as Pool;

    // 1. Dry-run reports eligible S3 blob, reactivates resurrected + external-ref blobs, deletes 0 physical objects
    const dryReport = await runBlobGcCycle(pool, adapters, { dryRun: true, graceMs: 60_000 });
    expect(dryReport.dryRun).toBe(true);
    expect(dryReport.reactivatedCount).toBe(2);
    expect(dryReport.wouldDeleteIds).toEqual(['dddddddd-dddd-4ddd-8ddd-ddddddddddd1']);
    expect(s3OldAdapter.objects.has(sharedKey)).toBe(true);
    expect(posixAdapter.objects.has(sharedKey)).toBe(true);

    // 2. Real GC cycle deletes ONLY on s3OldAdapter, leaving identical key on posixAdapter untouched!
    const liveReport = await runBlobGcCycle(pool, adapters, { dryRun: false, graceMs: 60_000 });
    expect(liveReport.deletedCount).toBe(1);
    expect(s3OldAdapter.deletedKeys).toEqual([sharedKey]);
    expect(s3OldAdapter.objects.has(sharedKey)).toBe(false);
    expect(posixAdapter.objects.has(sharedKey)).toBe(true);
    expect(posixAdapter.objects.has(resurrectedKey)).toBe(true);
    expect(wgAdapter.deletedKeys).toEqual([]);

    // 3. Active unreferenced sweep transitions unreferenced active blob to orphaned
    const swept = await sweepActiveUnreferencedBlobs(pool, 10);
    expect(swept).toBe(1);
    expect(blobStates.get('dddddddd-dddd-4ddd-8ddd-ddddddddddd4')).toBe('orphaned');
  });

  it('resolveReadableTarget routes historical readonly S3 blobs directly without probing active S3 bucket', async () => {
    const oldS3 = makeFakeAdapter('s3', { 'objects/11/historical': Buffer.from('from-old-bucket') });
    const newS3 = makeFakeAdapter('s3', {});

    const dynamicManaged = {
      getAdapterForBackendRecord: (b: Pick<StorageBackendRecord, 'identityKey'>) => {
        if (b.identityKey === 's3:http://minio-1:9000/old-bucket') return oldS3;
        if (b.identityKey === 's3:http://minio-2:9000/new-bucket') return newS3;
        return null;
      },
    } as unknown as DynamicManagedStorageAdapter;

    const db = {
      query: vi.fn(async () => ({
        rows: [
          {
            blob_id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee1',
            storage_key: 'objects/11/historical',
            blob_state: 'active',
            destroy_reason: null,
            backend_id: S3_OLD_BACKEND_ID,
            backend_kind: 's3',
            backend_label: 'Historical S3',
            backend_identity_key: 's3:http://minio-1:9000/old-bucket',
            backend_config_ref: {},
            backend_state: 'readonly',
            backend_created_at: new Date(),
            backend_updated_at: new Date(),
          },
        ],
        rowCount: 1,
      })),
    };

    const resolved = await resolveReadableTarget({
      db: db as unknown as Pool,
      adapters: {
        managed: newS3,
        dynamicManaged,
        externalNas: null as never,
      },
      locationAdapterKind: 'managed_posix',
      locationId: 'space.personal',
      storageKey: 'objects/11/historical',
      nodeId: NODE_ID,
    });

    expect(resolved.adapter).toBe(oldS3);
    expect(resolved.backendId).toBe(S3_OLD_BACKEND_ID);
    expect(newS3.stat).not.toHaveBeenCalled();
  });

  it('acquireOrCreateManagedBlob resolves concurrent canonical race cleanly and records duplicate upload as orphaned for GC', async () => {
    const contentSha = createHash('sha256').update('duplicate-bim-payload').digest('hex');
    const canonicalWinnerRow = {
      id: 'ffffffff-ffff-4fff-8fff-fffffffffff1',
      backend_id: S3_NEW_BACKEND_ID,
      storage_key: 'objects/aa/winner-key',
      sha256: contentSha,
      size_bytes: 21,
      canonical: true,
      state: 'active',
      orphaned_at: null,
      delete_attempts: 0,
      next_retry_at: null,
      last_error: null,
      destroyed_at: null,
      destroyed_by_user_id: null,
      destroy_reason: null,
      created_at: new Date(),
      updated_at: new Date(),
    };

    let findCalls = 0;
    const recordedOrphans: string[] = [];
    const db = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('FROM fs_blobs') && sql.includes('FOR UPDATE')) {
          findCalls += 1;
          // 1st call: before race, none found; 2nd call: after ON CONFLICT DO NOTHING, winner appears!
          return findCalls === 1
            ? { rows: [], rowCount: 0 }
            : { rows: [canonicalWinnerRow], rowCount: 1 };
        }
        if (sql.includes('ON CONFLICT DO NOTHING')) {
          // Simulate losing concurrent first-upload canonical insert race (0 rows returned, no PG tx abort!)
          return { rows: [], rowCount: 0 };
        }
        if (sql.includes("'orphaned', now()")) {
          recordedOrphans.push(String(params?.[1]));
          return { rows: [], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
      }),
    };

    const result: { blob: BlobRecord; deduplicated: boolean } = await acquireOrCreateManagedBlob(
      db as unknown as PoolClient,
      {
        backendId: S3_NEW_BACKEND_ID,
        storageKey: 'objects/bb/loser-duplicate-key',
        sha256: contentSha,
        sizeBytes: 21,
      }
    );

    expect(result.deduplicated).toBe(true);
    expect(result.blob.id).toBe(canonicalWinnerRow.id);
    expect(result.blob.storageKey).toBe('objects/aa/winner-key');
    expect(recordedOrphans).toEqual(['objects/bb/loser-duplicate-key']);
  });

  it('Detached node lifecycle: owner permanent delete with active IM grant transitions to detached (owner 404, recipient 200), then purges on grant revocation', async () => {
    let currentStatus: 'trashed' | 'detached' | 'deleted' = 'trashed';
    let activeGrantsExist = true;

    const makeAuthorizeRow = (actorId: string) => ({
      id: NODE_ID,
      location_id: 'space.personal',
      parent_id: null,
      kind: 'file' as const,
      name: 'shared-to-chat.pdf',
      virtual_path: '/shared-to-chat.pdf',
      storage_key: 'objects/ab/chat-shared',
      external_identity: null,
      external_fingerprint: null,
      mime_type: 'application/pdf',
      extension: 'pdf',
      size_bytes: '1024',
      sha256: 'e'.repeat(64),
      etag: '"v1"',
      version: 1,
      current_version_id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc9',
      owner_login: 'alice',
      owner_user_id: OWNER_ID,
      status: currentStatus === 'deleted' ? ('missing' as const) : currentStatus,
      created_at: new Date(),
      updated_at: new Date(),
      trashed_at: null,
      purge_started_at: null,
      hidden_by_parent: false,
      location_read_only: false,
      location_adapter_kind: 'managed_posix',
      location_category: 'personal',
      membership: null,
      directly_shared: activeGrantsExist,
      is_favorite: false,
      acl_inherit: true,
      sensitivity_level: 'internal',
      no_external_share: false,
      max_access_tier: 'full',
      db_actor_clearance: 'controlled',
      acl_chain: [{ id: NODE_ID, depth: 0, aclInherit: true }],
      acl_rules: [],
      matched_grants:
        activeGrantsExist && actorId === RECIPIENT_ID
          ? [
              {
                id: '77777777-7777-4777-8777-777777777777',
                versionId: null,
                subjectType: 'user',
                subjectId: RECIPIENT_ID,
                actions: ['browse', 'preview', 'download'],
                accessTier: 'full',
                watermark: false,
                sourceType: 'message',
                sourceId: 'msg-1001',
                sourceSeq: null,
                projectId: null,
                grantedByLogin: 'alice',
              },
            ]
          : [],
    });

    const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
      if (sql.includes('FROM fs_grants g') && sql.includes('FOR UPDATE OF n')) {
        return {
          rows: activeGrantsExist ? [{ id: NODE_ID }] : [],
          rowCount: activeGrantsExist ? 1 : 0,
        } as unknown as QueryResult;
      }
      if (sql.includes("SET status = 'detached'")) {
        currentStatus = 'detached';
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      if (sql.includes('WITH RECURSIVE anc AS')) {
        if (currentStatus === 'deleted') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        return { rows: [makeAuthorizeRow(String(params?.[1] ?? ''))], rowCount: 1 } as unknown as QueryResult;
      }
      if (sql.includes("WHERE n.id = $1::uuid\n       AND n.status = 'detached'")) {
        const unreferenced = currentStatus === 'detached' && !activeGrantsExist;
        return {
          rows: unreferenced ? [{ id: NODE_ID }] : [],
          rowCount: unreferenced ? 1 : 0,
        } as unknown as QueryResult;
      }
      if (sql.includes("DELETE FROM fs_nodes WHERE id = $1::uuid AND status = 'detached'")) {
        currentStatus = 'deleted';
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    };

    const db = { query: vi.fn(handleQuery) } as unknown as PoolClient;

    // 1. Owner permanently deletes trashed node while recipient B holds an active IM grant -> transitions to detached!
    const detachRes = await detachOrPurgeTrashedSubtree(db, NODE_ID, 'managed_posix');
    expect(detachRes).toEqual({ detachedNodeIds: [NODE_ID], deletedRootCount: 0 });
    expect(currentStatus).toBe('detached');

    // 2. Former owner Alice now gets NOT_FOUND (404) when attempting to read the detached node!
    const ownerDecision = await authorize(
      db,
      { id: OWNER_ID, login: 'alice', displayName: 'Alice', roles: [] },
      'read',
      { resourceId: NODE_ID }
    );
    expect(ownerDecision.allowed).toBe(false);
    expect(ownerDecision.reason).toBe('NOT_FOUND');

    // 3. Recipient Bob holding the active message grant still gets allowed read/preview/download access!
    const recipientDecision = await authorize(
      db,
      { id: RECIPIENT_ID, login: 'bob', displayName: 'Bob', roles: [] },
      'download',
      { resourceId: NODE_ID }
    );
    expect(recipientDecision.allowed).toBe(true);
    expect(recipientDecision.effectiveActions.has('download')).toBe(true);

    // 4. Recipient Bob can create a tracked download task (POST /api/v1/downloads -> 201) for the detached node!
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-detached-dl-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const config = createTestConfig(tmpDir);
      const bobToken = 'raw-session-token-bob-detached-dl-0002';
      const bobHash = sha256Hex(bobToken);
      const bobCsrf = fileCsrfToken(bobToken, config);

      const dlQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql.includes('WITH RECURSIVE anc AS')) {
          return { rows: [makeAuthorizeRow(String(params?.[1] ?? ''))], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions')) {
          const isBob = String(params?.[0] ?? '') === bobHash;
          return {
            rows: [
              {
                id: isBob ? '99999999-9999-4999-8999-999999999992' : '99999999-9999-4999-8999-999999999991',
                token_hash: String(params?.[0] ?? ''),
                platform_business_session_id: '88888888-8888-4888-8888-888888888888',
                user_id: isBob ? RECIPIENT_ID : OWNER_ID,
                user_login: isBob ? 'bob' : 'alice',
                user_display_name: isBob ? 'Bob' : 'Alice',
                user_roles: [],
                granted_capabilities: [],
                expires_at: new Date(Date.now() + 3600_000),
                last_verified_at: new Date(),
                revoked_at: null,
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        return handleQuery(sql, params);
      };

      const dlPool = {
        query: vi.fn(dlQuery),
        connect: vi.fn(async () => ({ query: vi.fn(dlQuery), release: vi.fn() } as unknown as PoolClient)),
        end: vi.fn(),
      } as unknown as Pool;

      const app = await buildApp({
        config,
        pool: dlPool,
        platformClient: {
          redeemLaunchTicket: async () => null,
          checkBusinessSessionStatus: async () => ({
            status: 'active',
            expiresAt: new Date(Date.now() + 3600_000).toISOString(),
          }),
        },
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      try {
        const bobDl = await app.inject({
          method: 'POST',
          url: '/api/v1/downloads',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${bobToken}`,
            'x-csrf-token': bobCsrf,
            'content-type': 'application/json',
          },
          payload: { kind: 'file', id: NODE_ID },
        });
        expect(bobDl.statusCode, bobDl.body).toBe(201);

        const aliceCsrf = fileCsrfToken(SESSION_TOKEN, config);
        const aliceDl = await app.inject({
          method: 'POST',
          url: '/api/v1/downloads',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${SESSION_TOKEN}`,
            'x-csrf-token': aliceCsrf,
            'content-type': 'application/json',
          },
          payload: { kind: 'file', id: NODE_ID },
        });
        expect(aliceDl.statusCode).toBe(404);
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }

    // 5. Message recall revokes the last active grant -> purgeDetachedNodeIfUnreferenced deletes the detached node!
    activeGrantsExist = false;
    const purged = await purgeDetachedNodeIfUnreferenced(db, NODE_ID);
    expect(purged).toBe(true);
    expect(currentStatus).toBe('deleted');
  });

  it('locateUnassignedBlobs advances past missing/ambiguous rows via keyset cursor in a single O(N) pass without starvation', async () => {
    const posixAdapter = makeFakeAdapter('posix', {
      'objects/03/locatable-third': Buffer.from('ok'),
    });
    const allRows = [
      {
        id: '00000000-0000-4000-8000-000000000001',
        storage_key: 'objects/01/missing-first',
        sha256: '1'.repeat(64),
        size_bytes: '10',
        state: 'active',
        created_at: new Date('2026-01-01T00:00:01.000Z'),
        any_multipart_etag: false,
      },
      {
        id: '00000000-0000-4000-8000-000000000002',
        storage_key: 'objects/02/missing-second',
        sha256: '2'.repeat(64),
        size_bytes: '10',
        state: 'active',
        created_at: new Date('2026-01-01T00:00:02.000Z'),
        any_multipart_etag: false,
      },
      {
        id: '00000000-0000-4000-8000-000000000003',
        storage_key: 'objects/03/locatable-third',
        sha256: '3'.repeat(64),
        size_bytes: '2',
        state: 'active',
        created_at: new Date('2026-01-01T00:00:03.000Z'),
        any_multipart_etag: false,
      },
    ];

    const assignedIds: string[] = [];
    const handleLocateQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      if (sql.includes('FROM fs_storage_backends')) {
        return {
          rows: [
            {
              id: POSIX_BACKEND_ID,
              kind: 'posix',
              label: 'POSIX',
              identity_key: 'posix:default',
              config_ref: {},
              state: 'active',
              created_at: new Date(),
              updated_at: new Date(),
            },
          ],
          rowCount: 1,
        } as unknown as QueryResult;
      }
      if (sql.includes('WHERE b.backend_id IS NULL') && sql.includes('ORDER BY b.created_at ASC')) {
        const limit = Number(params?.[0] ?? 2);
        const afterTs = params?.[1] ? new Date(String(params[1])).getTime() : null;
        const afterId = params?.[2] ? String(params[2]) : null;
        const filtered = allRows
          .filter((r) => !assignedIds.includes(r.id))
          .filter((r) => {
            if (afterTs === null || afterId === null) return true;
            const ts = r.created_at.getTime();
            return ts > afterTs || (ts === afterTs && r.id > afterId);
          })
          .slice(0, limit);
        return { rows: filtered, rowCount: filtered.length } as unknown as QueryResult;
      }
      if (sql.includes('FOR UPDATE SKIP LOCKED')) {
        return {
          rows: [{ id: String(params?.[0]), sha256: '3'.repeat(64), state: 'active' }],
          rowCount: 1,
        } as unknown as QueryResult;
      }
      if (sql.includes('SET backend_id = $2::uuid')) {
        assignedIds.push(String(params?.[0]));
        return { rows: [], rowCount: 1 } as unknown as QueryResult;
      }
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    };

    const pool = {
      query: vi.fn(handleLocateQuery),
      connect: vi.fn(async () => ({ query: vi.fn(handleLocateQuery), release: vi.fn() } as unknown as PoolClient)),
    } as unknown as Pool;

    // Batch 1 (limit=2): hits 2 missing rows (locatedCount === 0!), returns non-null nextCursor
    const page1 = await locateUnassignedBlobs(
      pool,
      { managed: posixAdapter, externalNas: null as never },
      { limit: 2, dryRun: false }
    );
    expect(page1.locatedCount).toBe(0);
    expect(page1.missingCount).toBe(2);
    expect(page1.nextCursor).not.toBeNull();

    // Batch 2 using page1.nextCursor advances cleanly to row 3 and assigns its backend!
    const page2 = await locateUnassignedBlobs(
      pool,
      { managed: posixAdapter, externalNas: null as never },
      { limit: 2, dryRun: false, cursor: page1.nextCursor }
    );
    expect(page2.locatedCount).toBe(1);
    expect(page2.nextCursor).toBeNull();
    expect(assignedIds).toEqual(['00000000-0000-4000-8000-000000000003']);
  });
});
