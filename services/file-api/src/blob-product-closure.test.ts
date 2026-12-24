import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { ManagedPosixStorageAdapter, type ManagedStorageAdapter } from './storage/adapter.js';
import { isTargetBlobLive } from './storage/resolve-readable.js';
import { cleanPendingUpload, cleanupExpiredResumableUploads } from './storage/uploads.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const PROVIDER_TOKEN = 'file-provider-secret-token-for-product-closure-1234';
const ALICE_ID = '11111111-1111-4111-8111-111111111111';
const BOB_ID = '22222222-2222-4222-8222-222222222222';
const BOB_TOKEN = 'raw-session-token-bob-closure-0002';
const BOB_HASH = sha256Hex(BOB_TOKEN);
const NODE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb2';
const VERSION_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
const GRANT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeee2';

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
    csrfSecret: 'csrf-secret-for-product-closure-tests-123456',
    trustedOrigins: [ORIGIN],
    managedStorageRoot: managedRoot,
    externalNasRoot: managedRoot,
    maxUploadBytes: 50 * 1024 * 1024,
    managedBackend: 'posix',
  };
}

const platformClient: PlatformAuthClient = {
  redeemLaunchTicket: async () => null,
  checkBusinessSessionStatus: async () => ({
    status: 'active',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  }),
};

describe('Blob Layer Product Closure — Detached Inspector, 410 Download/Stream Gates & Out-of-Tx Cleanup', () => {
  it('commits DB delete BEFORE calling storage discard/remove in cleanPendingUpload & cleanupExpiredResumableUploads (Invariant 1)', async () => {
    const events: string[] = [];
    const client = {
      query: vi.fn(async (sql: string) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          events.push(`db:${sql}`);
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('DELETE FROM fs_pending_uploads')) {
          events.push('db:delete_pending');
          return { rows: [{ id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9' }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('DELETE FROM fs_resumable_uploads')) {
          events.push('db:delete_resumable');
          return {
            rows: [
              {
                id: 'ffffffff-ffff-4fff-8fff-fffffffffff9',
                mode: 'multipart',
                storage_key: 'objects/ff/ffffffff-ffff-4fff-8fff-fffffffffff9',
                storage_upload_id: 'mp-1',
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }),
      release: () => events.push('db:release'),
    } as unknown as PoolClient;

    const fakePool = {
      connect: vi.fn(async () => client),
    } as unknown as Pool;

    const fakeAdapter = {
      discardUpload: vi.fn(async () => {
        events.push('storage:discardUpload');
      }),
      abortMultipartUpload: vi.fn(async () => {
        events.push('storage:abortMultipartUpload');
      }),
      removeResumableUpload: vi.fn(async () => {
        events.push('storage:removeResumableUpload');
      }),
    } as unknown as ManagedStorageAdapter;

    await cleanPendingUpload(fakePool, fakeAdapter, 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa9');
    expect(events).toEqual([
      'db:BEGIN',
      'db:delete_pending',
      'db:COMMIT',
      'db:release',
      'storage:discardUpload',
    ]);

    events.length = 0;
    const cleaned = await cleanupExpiredResumableUploads(fakePool, fakeAdapter);
    expect(cleaned).toBe(1);
    expect(events).toEqual([
      'db:BEGIN',
      'db:delete_resumable',
      'db:COMMIT',
      'db:release',
      'storage:abortMultipartUpload',
      'storage:removeResumableUpload',
    ]);
  });

  it('allows valid grant recipients on detached nodes to inspect version history & provenance, and blocks POST /api/v1/downloads with 410 on destroyed blobs', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-closure-test-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const stored = await posix.putBuffer(Buffer.from('shared-contract-spec-v1'));
      const config = createTestConfig(tmpDir);
      const bobCsrf = fileCsrfToken(BOB_TOKEN, config);

      let blobState: 'active' | 'destroyed' = 'active';

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          return {
            rows: [
              {
                id: NODE_ID,
                location_id: 'space.personal',
                parent_id: null,
                name: 'contract-spec.pdf',
                kind: 'file',
                virtual_path: '/contract-spec.pdf',
                mime_type: 'application/pdf',
                extension: 'pdf',
                size_bytes: String(stored.sizeBytes),
                sha256: stored.sha256,
                etag: stored.etag,
                storage_key: stored.storageKey,
                external_rel_path: null,
                external_fingerprint: null,
                external_identity: null,
                status: 'detached',
                purge_started_at: null,
                version: 1,
                current_version_id: VERSION_ID,
                owner_user_id: ALICE_ID,
                owner_login: 'alice',
                created_at: new Date(),
                updated_at: new Date(),
                trashed_at: new Date(),
                sensitivity: 'internal',
                no_external_share: false,
                max_access_tier: 'full',
                location_category: 'personal',
                location_mode: 'managed',
                location_adapter_kind: 'managed_posix',
                location_read_only: false,
                location_enabled: true,
                membership: null,
                hidden_by_parent: false,
                has_active_hold: false,
                has_pinned_version: false,
                matched_grants: [
                  {
                    id: GRANT_ID,
                    versionId: null,
                    subjectType: 'user',
                    subjectId: BOB_ID,
                    actions: ['preview', 'download'],
                    accessTier: 'full',
                    watermark: false,
                    sourceType: 'share',
                    sourceId: GRANT_ID,
                    sourceSeq: null,
                    projectId: null,
                    grantedByLogin: 'alice',
                  },
                ],
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions') && sql.includes('token_hash')) {
          if (params?.[0] === BOB_HASH) {
            return {
              rows: [
                {
                  id: 'sess-bob',
                  platform_session_id: 'plat-bob',
                  user_id: BOB_ID,
                  user_login: 'bob',
                  user_display_name: 'Bob',
                  roles: ['employee'],
                  expires_at: new Date(Date.now() + 3600_000),
                  revoked_at: null,
                },
              ],
              rowCount: 1,
            } as unknown as QueryResult;
          }
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_user_clearance')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('SELECT g.id, g.resource_id')) {
          // Provenance shares query in sources.ts
          return {
            rows: [
              {
                id: GRANT_ID,
                resource_id: NODE_ID,
                version_number: 1,
                subject_type: 'user',
                subjectId: BOB_ID,
                subject_id: BOB_ID,
                subject_label: 'Bob',
                source_type: 'share',
                source_id: GRANT_ID,
                source_seq: null,
                access_tier: 'full',
                watermark: false,
                granted_by_user_id: ALICE_ID,
                granted_by_login: 'alice',
                granted_by_display_name: 'Alice',
                granted_at: new Date(),
                expires_at: null,
                conversation_title: null,
                conversation_kind: null,
                direction: 'received',
                node_status: 'detached',
                node_owner_user_id: ALICE_ID,
                node_owner_login: 'alice',
                node_location_category: 'personal',
                node_membership: null,
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('SELECT n.id, n.name, n.kind, n.size_bytes::text')) {
          return {
            rows: [
              {
                id: NODE_ID,
                name: 'contract-spec.pdf',
                kind: 'file',
                size_bytes: String(stored.sizeBytes),
                sha256: stored.sha256,
                version: 1,
                owner_user_id: ALICE_ID,
                owner_login: 'alice',
                owner_display_name: 'Alice',
                status: 'detached',
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_file_versions v') && sql.includes('JOIN fs_blobs b')) {
          return {
            rows: [{ state: blobState }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_file_versions v')) {
          return {
            rows: [
              {
                id: VERSION_ID,
                version: 1,
                size_bytes: String(stored.sizeBytes),
                sha256: stored.sha256,
                author_login: 'alice',
                author_display_name: 'Alice',
                retention_state: 'standard',
                created_at: new Date(),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      };

      const fakePool = {
        query: vi.fn(handleQuery),
        connect: vi.fn(async () => ({
          query: vi.fn(handleQuery),
          release: () => {},
        })),
        end: vi.fn(),
      } as unknown as Pool;

      expect(await isTargetBlobLive(fakePool, { nodeId: NODE_ID })).toBe(true);

      const app = await buildApp({
        config,
        pool: fakePool,
        platformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      try {
        // 1. Recipient Bob can inspect version history of a `detached` file
        const verRes = await app.inject({
          method: 'GET',
          url: `/api/v1/nodes/${NODE_ID}/versions`,
          headers: { cookie: `${SESSION_COOKIE}=${BOB_TOKEN}` },
        });
        expect(verRes.statusCode, verRes.body).toBe(200);
        expect(verRes.json().versions).toHaveLength(1);

        // 2. Recipient Bob can inspect share provenance of a `detached` file, with canRevoke=false
        const srcRes = await app.inject({
          method: 'GET',
          url: `/api/v1/nodes/${NODE_ID}/sources`,
          headers: { cookie: `${SESSION_COOKIE}=${BOB_TOKEN}` },
        });
        expect(srcRes.statusCode, srcRes.body).toBe(200);
        expect(srcRes.json().shares).toMatchObject([
          {
            grantId: GRANT_ID,
            direction: 'received',
            canRevoke: false,
          },
        ]);

        // 3. Once physical blob is compliance-destroyed, stream liveness returns false and POST /api/v1/downloads fails closed with 410 BLOB_DESTROYED
        blobState = 'destroyed';
        expect(await isTargetBlobLive(fakePool, { nodeId: NODE_ID })).toBe(false);

        const dlRes = await app.inject({
          method: 'POST',
          url: '/api/v1/downloads',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${BOB_TOKEN}`,
            'x-csrf-token': bobCsrf,
            'content-type': 'application/json',
          },
          payload: { kind: 'file', id: NODE_ID },
        });
        expect(dlRes.statusCode, dlRes.body).toBe(410);
        expect(dlRes.json().error.code).toBe('BLOB_DESTROYED');
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
