import { createHash } from 'node:crypto';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { ManagedPosixStorageAdapter, type ManagedStorageAdapter } from './storage/adapter.js';
import { runBlobHasherCycle } from './storage/blob-hasher.js';
import { reconcileOrphanObjects } from './storage/orphan-reconcile.js';
import type { FileRouteAdapters } from './storage/registry.js';
import { resolveReadableTarget } from './storage/resolve-readable.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const PROVIDER_TOKEN = 'file-provider-secret-token-for-instant-destroy-1234';
const ALICE_ID = '11111111-1111-4111-8111-111111111111';
const BOB_ID = '22222222-2222-4222-8222-222222222222';
const ALICE_TOKEN = 'raw-session-token-alice-instant-0001';
const BOB_TOKEN = 'raw-session-token-bob-instant-0002';
const ALICE_HASH = sha256Hex(ALICE_TOKEN);
const BACKEND_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const BLOB_ID = 'dddddddd-dddd-4ddd-8ddd-ddddddddddd1';
const SOURCE_NODE_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1';
const VERSION_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';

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
    csrfSecret: 'csrf-secret-for-instant-destroy-tests-123456',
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

describe('Restricted Instant Upload, Compliance Destroy, S3 Hasher & Orphan Reconcile (ADR-034 Phases 4-5)', () => {
  it('POST /api/v1/uploads/instant prevents SHA oracle & watermark laundering, blocks cross-project noExternalShare, and inherits MAC policy for full access', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-instant-test-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const payload = Buffer.from('confidential-turbine-blueprint-payload-2026');
      const stored = await posix.putBuffer(payload);
      const exactSha = stored.sha256!;
      const missingSha = 'f'.repeat(64);

      const config = createTestConfig(tmpDir);
      const aliceCsrf = fileCsrfToken(ALICE_TOKEN, config);
      const bobCsrf = fileCsrfToken(BOB_TOKEN, config);

      let bobGrantTier: 'none' | 'download_watermarked' | 'full' = 'none';
      let sourceNoExternalShare = false;
      let insertedPolicy: { sensitivity: string; noExternalShare: boolean; maxTier: string } | null = null;
      let replaceUpdateSql = '';
      let replaceUpdateParams: unknown[] = [];
      const REPLACE_TARGET_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb9';

      const blobRow = {
        id: BLOB_ID,
        backend_id: BACKEND_ID,
        storage_key: stored.storageKey,
        sha256: exactSha,
        size_bytes: String(stored.sizeBytes),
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

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS') && sql.includes('acl_chain')) {
          const targetNodeId = String(params?.[0] ?? '');
          if (targetNodeId === REPLACE_TARGET_ID) {
            return {
              rows: [
                {
                  id: REPLACE_TARGET_ID,
                  location_id: 'space.personal',
                  parent_id: null,
                  kind: 'file',
                  name: 'target-restricted.dwg',
                  virtual_path: '/target-restricted.dwg',
                  storage_key: stored.storageKey,
                  external_identity: null,
                  external_fingerprint: null,
                  mime_type: 'application/acad',
                  extension: 'dwg',
                  size_bytes: String(stored.sizeBytes),
                  sha256: exactSha,
                  etag: '"target-v1"',
                  version: 1,
                  current_version_id: VERSION_ID,
                  owner_login: 'alice',
                  owner_user_id: ALICE_ID,
                  status: 'active',
                  created_at: new Date(),
                  updated_at: new Date(),
                  trashed_at: null,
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
                  max_access_tier: 'preview_only',
                  db_actor_clearance: 'controlled',
                  acl_chain: [{ id: REPLACE_TARGET_ID, depth: 0, aclInherit: true }],
                  acl_rules: [],
                  matched_grants: [],
                },
              ],
              rowCount: 1,
            } as unknown as QueryResult;
          }
          return {
            rows: [
              {
                id: SOURCE_NODE_ID,
                location_id: 'space.projects',
                parent_id: null,
                kind: 'file',
                name: 'turbine.dwg',
                virtual_path: '/turbine.dwg',
                storage_key: stored.storageKey,
                external_identity: null,
                external_fingerprint: null,
                mime_type: 'application/acad',
                extension: 'dwg',
                size_bytes: String(stored.sizeBytes),
                sha256: exactSha,
                etag: stored.etag,
                version: 1,
                current_version_id: VERSION_ID,
                owner_login: 'alice',
                owner_user_id: ALICE_ID,
                status: 'active',
                created_at: new Date(),
                updated_at: new Date(),
                trashed_at: null,
                purge_started_at: null,
                hidden_by_parent: false,
                location_read_only: false,
                location_adapter_kind: 'managed_posix',
                location_category: 'project',
                owning_project_id: 'proj-alpha',
                owning_dept_id: null,
                membership: String(params?.[1] ?? '') === ALICE_ID ? 'admin' : null,
                directly_shared: bobGrantTier !== 'none',
                is_favorite: false,
                acl_inherit: true,
                sensitivity_level: 'controlled',
                no_external_share: sourceNoExternalShare,
                max_access_tier: 'full',
                db_actor_clearance: 'controlled',
                acl_chain: [{ id: SOURCE_NODE_ID, depth: 0, aclInherit: true }],
                acl_rules: [],
                matched_grants:
                  bobGrantTier === 'none'
                    ? []
                    : [
                        {
                          id: '77777777-7777-4777-8777-777777777771',
                          versionId: VERSION_ID,
                          subjectType: 'user',
                          subjectId: BOB_ID,
                          actions: ['browse', 'preview', 'download'],
                          accessTier: bobGrantTier,
                          watermark: bobGrantTier === 'download_watermarked',
                          sourceType: 'share',
                          sourceId: null,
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
        if (sql.includes('FROM fs_business_sessions')) {
          const hash = String(params?.[0] ?? '');
          const isAlice = hash === ALICE_HASH;
          return {
            rows: [
              {
                id: isAlice ? '99999999-9999-4999-8999-999999999991' : '99999999-9999-4999-8999-999999999992',
                token_hash: hash,
                platform_business_session_id: '88888888-8888-4888-8888-888888888888',
                user_id: isAlice ? ALICE_ID : BOB_ID,
                user_login: isAlice ? 'alice' : 'bob',
                user_display_name: isAlice ? 'Alice' : 'Bob',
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
        if (sql.includes('FROM fs_locations l') && sql.includes('WHERE l.id = $1')) {
          return {
            rows: [
              {
                id: 'space.personal',
                name: '个人空间',
                category: 'personal',
                adapter_kind: 'managed_posix',
                read_only: false,
                permission: 'write',
                root_subpath: null,
                sort_order: 1,
                membership: null,
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes("FROM fs_storage_backends WHERE state = 'active'")) {
          return {
            rows: [
              {
                id: BACKEND_ID,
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
        if (sql.includes('FROM fs_blobs') && sql.includes('AND sha256 = $2')) {
          const sha = String(params?.[1] ?? '');
          if (sha !== exactSha) return { rows: [], rowCount: 0 } as unknown as QueryResult;
          return { rows: [blobRow], rowCount: 1 } as unknown as QueryResult;
        }
        if (
          (sql.includes('FROM fs_blobs') || sql.includes('UPDATE fs_blobs')) &&
          sql.includes('WHERE id = $1::uuid')
        ) {
          return { rows: [blobRow], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('SELECT v.id AS version_id, v.node_id, v.etag')) {
          return {
            rows: [{ version_id: VERSION_ID, node_id: SOURCE_NODE_ID, etag: stored.etag }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE node_id = $1')) {
          return {
            rows: [
              {
                id: VERSION_ID,
                node_id: SOURCE_NODE_ID,
                version: 1,
                storage_key: stored.storageKey,
                size_bytes: String(stored.sizeBytes),
                sha256: exactSha,
                etag: stored.etag,
                mime_type: 'application/acad',
                retention_state: 'standard',
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_nodes') && sql.includes('sensitivity_level')) {
          insertedPolicy = {
            sensitivity: String(params?.[13]),
            noExternalShare: Boolean(params?.[14]),
            maxTier: String(params?.[15]),
          };
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('UPDATE fs_nodes SET version = version + 1')) {
          return { rows: [{ version: 2 }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_file_versions')) {
          return { rows: [{ id: 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2' }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('UPDATE fs_nodes') && sql.includes('max_access_tier = CASE')) {
          replaceUpdateSql = sql;
          replaceUpdateParams = params ?? [];
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_event_outbox')) {
          return { rows: [{ seq: '1', event_id: SOURCE_NODE_ID }], rowCount: 1 } as unknown as QueryResult;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      };

      const fakeClient = { query: vi.fn(handleQuery), release: vi.fn() } as unknown as PoolClient;
      const fakePool = {
        query: vi.fn(handleQuery),
        connect: vi.fn(async () => fakeClient),
        end: vi.fn(),
      } as unknown as Pool;

      const app = await buildApp({
        config,
        pool: fakePool,
        platformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      try {
        const postInstant = (sha: string, asBob = true) =>
          app.inject({
            method: 'POST',
            url: '/api/v1/uploads/instant',
            headers: {
              origin: ORIGIN,
              cookie: `${SESSION_COOKIE}=${asBob ? BOB_TOKEN : ALICE_TOKEN}`,
              'x-csrf-token': asBob ? bobCsrf : aliceCsrf,
              'content-type': 'application/json',
            },
            payload: {
              locationId: 'space.personal',
              parentId: null,
              name: 'copy-turbine.dwg',
              mime: 'application/acad',
              sizeBytes: stored.sizeBytes,
              sha256: sha,
              conflict: 'keepBoth',
            },
          });

        // 1. Non-existent SHA -> 200 { instant: false }
        const missRes = await postInstant(missingSha);
        expect(missRes.statusCode).toBe(200);
        expect(missRes.json()).toEqual({ instant: false });

        // 2. Existing SHA, but Bob has NO permission -> identical 200 { instant: false } (zero oracle leak)
        bobGrantTier = 'none';
        const unauthRes = await postInstant(exactSha);
        expect(unauthRes.statusCode).toBe(200);
        expect(unauthRes.json()).toEqual({ instant: false });

        // 3. Existing SHA, Bob holds download_watermarked -> identical 200 { instant: false } (no watermark laundering!)
        bobGrantTier = 'download_watermarked';
        const watermarkRes = await postInstant(exactSha);
        expect(watermarkRes.statusCode).toBe(200);
        expect(watermarkRes.json()).toEqual({ instant: false });

        // 4a. Read-only grant on `controlled` sensitivity automatically triggers MAC watermark floor -> { instant: false }
        bobGrantTier = 'full';
        sourceNoExternalShare = false;
        const controlledReadOnlyRes = await postInstant(exactSha, true);
        expect(controlledReadOnlyRes.statusCode).toBe(200);
        expect(controlledReadOnlyRes.json()).toEqual({ instant: false });

        // 4b. Even project member/editor with full unwatermarked access is blocked when noExternalShare=true crosses out of proj-alpha!
        sourceNoExternalShare = true;
        const crossScopeRes = await postInstant(exactSha, false);
        expect(crossScopeRes.statusCode).toBe(200);
        expect(crossScopeRes.json()).toEqual({ instant: false });

        // 5. Full unwatermarked access (project editor/owner Alice) with noExternalShare=false -> 200 { instant: true, nodeId } + inherits controlled sensitivity!
        sourceNoExternalShare = false;
        const hitRes = await postInstant(exactSha, false);
        expect(hitRes.statusCode).toBe(200);
        const hitBody = hitRes.json() as { instant: boolean; nodeId?: string };
        expect(hitBody.instant).toBe(true);
        expect(hitBody.nodeId).toMatch(/^[0-9a-f-]{36}$/i);
        expect(insertedPolicy).toEqual({
          sensitivity: 'controlled',
          noExternalShare: false,
          maxTier: 'full',
        });

        // 6. Replacing an existing preview_only node via replaceId NEVER downgrades target max_access_tier to 'full'!
        const replaceRes = await app.inject({
          method: 'POST',
          url: '/api/v1/uploads/instant',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
            'x-csrf-token': aliceCsrf,
            'content-type': 'application/json',
          },
          payload: {
            locationId: 'space.personal',
            parentId: null,
            replaceId: REPLACE_TARGET_ID,
            name: 'target-restricted.dwg',
            mime: 'application/acad',
            sizeBytes: stored.sizeBytes,
            sha256: exactSha,
            conflict: 'fail',
          },
        });
        expect(replaceRes.statusCode, replaceRes.body).toBe(200);
        expect(replaceRes.json()).toEqual({ instant: true, nodeId: REPLACE_TARGET_ID });
        expect(replaceUpdateSql).toContain("WHEN max_access_tier = 'preview_only'");
        expect(replaceUpdateParams[0]).toBe(REPLACE_TARGET_ID);
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('Admin Compliance Destroy blocks pinned_submission unless overrideRetention=true, destroys physical object, and gates content reads with 410 BLOB_DESTROYED', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-destroy-test-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const stored = await posix.putBuffer(Buffer.from('classified-geology-report'));
      const config = createTestConfig(tmpDir);

      let blobState: 'active' | 'destroyed' = 'active';
      let protectedCount = 1;

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          return {
            rows: [
              {
                id: SOURCE_NODE_ID,
                location_id: 'space.personal',
                parent_id: null,
                kind: 'file',
                name: 'geology.pdf',
                virtual_path: '/geology.pdf',
                storage_key: stored.storageKey,
                external_identity: null,
                external_fingerprint: null,
                mime_type: 'application/pdf',
                extension: 'pdf',
                size_bytes: String(stored.sizeBytes),
                sha256: stored.sha256,
                etag: stored.etag,
                version: 1,
                current_version_id: VERSION_ID,
                owner_login: 'alice',
                owner_user_id: ALICE_ID,
                status: 'active',
                created_at: new Date(),
                updated_at: new Date(),
                trashed_at: null,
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
                acl_chain: [{ id: SOURCE_NODE_ID, depth: 0, aclInherit: true }],
                acl_rules: [],
                matched_grants: [],
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions')) {
          const isAlice = String(params?.[0] ?? '') === ALICE_HASH;
          return {
            rows: [
              {
                id: isAlice ? '99999999-9999-4999-8999-999999999991' : '99999999-9999-4999-8999-999999999992',
                token_hash: String(params?.[0] ?? ''),
                platform_business_session_id: '88888888-8888-4888-8888-888888888888',
                user_id: isAlice ? ALICE_ID : BOB_ID,
                user_login: isAlice ? 'alice' : 'bob',
                user_display_name: isAlice ? 'Alice' : 'Bob',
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
        if (sql.includes('FOR UPDATE OF b')) {
          return {
            rows: [
              {
                id: BLOB_ID,
                backend_id: BACKEND_ID,
                storage_key: stored.storageKey,
                sha256: stored.sha256,
                size_bytes: stored.sizeBytes,
                canonical: blobState === 'active',
                state: blobState,
                orphaned_at: null,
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
                backend_state: 'active',
                backend_created_at: new Date(),
                backend_updated_at: new Date(),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('AS protected_count')) {
          return {
            rows: [{ protected_count: String(protectedCount) }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('SELECT id, node_id FROM fs_file_versions WHERE blob_id')) {
          return { rows: [{ id: VERSION_ID, node_id: SOURCE_NODE_ID }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes("SET state = 'destroyed'")) {
          blobState = 'destroyed';
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('b.state AS blob_state')) {
          return {
            rows: [
              {
                blob_id: BLOB_ID,
                storage_key: stored.storageKey,
                blob_state: blobState,
                destroy_reason: '涉密误传合规销毁',
                backend_id: BACKEND_ID,
                backend_kind: 'posix',
                backend_label: 'POSIX',
                backend_identity_key: 'posix:default',
                backend_config_ref: {},
                backend_state: 'active',
                backend_created_at: new Date(),
                backend_updated_at: new Date(),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('SELECT b.state') || sql.includes('SELECT state FROM fs_blobs')) {
          return {
            rows: [{ state: blobState }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_locations l') && sql.includes('WHERE l.id = $1')) {
          return {
            rows: [
              {
                id: 'space.personal',
                name: '个人空间',
                category: 'personal',
                adapter_kind: 'managed_posix',
                read_only: false,
                permission: 'write',
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (
          sql.includes('FROM fs_file_versions') &&
          (sql.includes('WHERE node_id = $1 AND version = $2') ||
            sql.includes('WHERE node_id = $1 AND id = $2'))
        ) {
          return {
            rows: [
              {
                id: VERSION_ID,
                version: 1,
                blob_id: BLOB_ID,
                storage_key: stored.storageKey,
                size_bytes: stored.sizeBytes,
                sha256: stored.sha256,
                etag: stored.etag,
                mime_type: 'application/pdf',
                retention_state: 'standard',
                created_at: new Date(),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      };

      const fakeClient = { query: vi.fn(handleQuery), release: vi.fn() } as unknown as PoolClient;
      const fakePool = {
        query: vi.fn(handleQuery),
        connect: vi.fn(async () => fakeClient),
        end: vi.fn(),
      } as unknown as Pool;

      const app = await buildApp({
        config,
        pool: fakePool,
        platformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      try {
        // 1. Default destroy blocked with 409 CONFLICT when pinned_submission exists
        const blocked = await app.inject({
          method: 'POST',
          url: `/api/v1/internal/storage/blobs/${BLOB_ID}/destroy`,
          headers: {
            authorization: `Bearer ${PROVIDER_TOKEN}`,
            'content-type': 'application/json',
          },
          payload: { reason: '涉密误传合规销毁', confirmDestroy: true, overrideRetention: false },
        });
        expect(blocked.statusCode).toBe(409);
        expect((await posix.stat(stored.storageKey)).exists).toBe(true);

        // 2. Explicit overrideRetention: true destroys physical object and marks blob destroyed
        protectedCount = 1;
        const destroyed = await app.inject({
          method: 'POST',
          url: `/api/v1/internal/storage/blobs/${BLOB_ID}/destroy`,
          headers: {
            authorization: `Bearer ${PROVIDER_TOKEN}`,
            'content-type': 'application/json',
          },
          payload: { reason: '涉密误传合规销毁', confirmDestroy: true, overrideRetention: true },
        });
        expect(destroyed.statusCode, destroyed.body).toBe(200);
        expect(destroyed.json()).toMatchObject({
          blobId: BLOB_ID,
          state: 'destroyed',
          physicalDeleted: true,
          queuedForRetry: false,
          affectedVersions: 1,
        });
        expect((await posix.stat(stored.storageKey)).exists).toBe(false);

        // 3. Subsequent download request returns 410 BLOB_DESTROYED via resolveReadableTarget gate!
        const readAfterDestroy = await app.inject({
          method: 'GET',
          url: `/api/v1/files/${SOURCE_NODE_ID}/content`,
          headers: {
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
          },
        });
        expect(readAfterDestroy.statusCode, readAfterDestroy.body).toBe(410);
        expect(readAfterDestroy.json().error.code).toBe('BLOB_DESTROYED');

        // 4. Copying or restoring a version backed by a destroyed blob also returns 410 BLOB_DESTROYED (never 500 PG 23514!)
        const aliceCsrf = fileCsrfToken(ALICE_TOKEN, config);
        const copyDestroyed = await app.inject({
          method: 'POST',
          url: `/api/v1/nodes/${SOURCE_NODE_ID}/copy`,
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
            'x-csrf-token': aliceCsrf,
            'content-type': 'application/json',
          },
          payload: { locationId: 'space.personal', parentId: null, conflict: 'keepBoth' },
        });
        expect(copyDestroyed.statusCode, copyDestroyed.body).toBe(410);
        expect(copyDestroyed.json().error.code).toBe('BLOB_DESTROYED');

        const restoreDestroyed = await app.inject({
          method: 'POST',
          url: `/api/v1/nodes/${SOURCE_NODE_ID}/versions/1/restore`,
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
            'x-csrf-token': aliceCsrf,
          },
        });
        expect(restoreDestroyed.statusCode, restoreDestroyed.body).toBe(410);
        expect(restoreDestroyed.json().error.code).toBe('BLOB_DESTROYED');

        // 5. Unauthorized actor Bob calling POST /api/v1/references (pinned) gets 403 FORBIDDEN (never 410 BLOB_DESTROYED oracle!)
        const bobCsrf = fileCsrfToken(BOB_TOKEN, config);
        const unauthRefRes = await app.inject({
          method: 'POST',
          url: '/api/v1/references',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${BOB_TOKEN}`,
            'x-csrf-token': bobCsrf,
            'content-type': 'application/json',
          },
          payload: { nodeId: SOURCE_NODE_ID, mode: 'pinned', versionId: VERSION_ID },
        });
        expect(unauthRefRes.statusCode, unauthRefRes.body).toBe(403);
        expect(unauthRefRes.json().error.code).toBe('FORBIDDEN');

        // While authorized owner Alice calling POST /api/v1/references (pinned & latest) gets 410 BLOB_DESTROYED
        const ownerRefPinned = await app.inject({
          method: 'POST',
          url: '/api/v1/references',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
            'x-csrf-token': aliceCsrf,
            'content-type': 'application/json',
          },
          payload: { nodeId: SOURCE_NODE_ID, mode: 'pinned', versionId: VERSION_ID },
        });
        expect(ownerRefPinned.statusCode, ownerRefPinned.body).toBe(410);
        expect(ownerRefPinned.json().error.code).toBe('BLOB_DESTROYED');

        const ownerRefLatest = await app.inject({
          method: 'POST',
          url: '/api/v1/references',
          headers: {
            origin: ORIGIN,
            cookie: `${SESSION_COOKIE}=${ALICE_TOKEN}`,
            'x-csrf-token': aliceCsrf,
            'content-type': 'application/json',
          },
          payload: { nodeId: SOURCE_NODE_ID, mode: 'latest' },
        });
        expect(ownerRefLatest.statusCode, ownerRefLatest.body).toBe(410);
        expect(ownerRefLatest.json().error.code).toBe('BLOB_DESTROYED');
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('runBlobHasherCycle computes authentic whole-file SHA-256 and deduplicates against canonical blob; reconcileOrphanObjects deletes only aged untracked orphans', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-hasher-reconcile-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();

      const content = Buffer.from('multipart-s3-uploaded-stream-bytes-exact-sha');
      const expectedSha = createHash('sha256').update(content).digest('hex');

      const canonicalObj = await posix.putBuffer(content);
      const duplicateMultipartObj = await posix.putBuffer(content);
      const inflightPendingId = '55555555-5555-4555-8555-555555555555';
      const inflightPendingObj = await posix.putStream(
        Readable.from(Buffer.from('pending-upload-in-flight')),
        1024,
        inflightPendingId
      );
      const recentUntrackedObj = await posix.putBuffer(Buffer.from('recent-untracked-file'));
      const agedOrphanObj = await posix.putBuffer(Buffer.from('aged-crash-orphan-48h-old'));

      // Age ONLY agedOrphanObj to 48 hours ago so minAgeMs (24h) protects recentUntrackedObj!
      const agedPath = path.join(tmpDir, ...agedOrphanObj.storageKey.split('/'));
      const twoDaysAgo = new Date(Date.now() - 48 * 3600_000);
      await fsp.utimes(agedPath, twoDaysAgo, twoDaysAgo);

      let repointedToWinnerId: string | null = null;

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        // Hasher candidate query (sha256 IS NULL)
        if (sql.includes('WHERE b.sha256 IS NULL')) {
          return {
            rows: [
              {
                id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
                backend_id: BACKEND_ID,
                storage_key: duplicateMultipartObj.storageKey,
                size_bytes: String(content.byteLength),
                state: 'active',
                backend_kind: 'posix',
                backend_label: 'POSIX',
                backend_identity_key: 'posix:default',
                backend_config_ref: {},
                backend_state: 'active',
                backend_created_at: new Date(),
                backend_updated_at: new Date(),
              },
            ],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('SELECT id, backend_id, storage_key, size_bytes::text AS size_bytes, state, canonical, sha256')) {
          return {
            rows: [
              {
                id: BLOB_ID,
                backend_id: BACKEND_ID,
                storage_key: canonicalObj.storageKey,
                size_bytes: String(content.byteLength),
                state: 'active',
                canonical: true,
                sha256: expectedSha,
              },
              {
                id: 'dddddddd-dddd-4ddd-8ddd-ddddddddddd9',
                backend_id: BACKEND_ID,
                storage_key: duplicateMultipartObj.storageKey,
                size_bytes: String(content.byteLength),
                state: 'active',
                canonical: false,
                sha256: null,
              },
            ],
            rowCount: 2,
          } as unknown as QueryResult;
        }
        if (sql.includes('AND canonical = true') && sql.includes('LIMIT 1')) {
          expect(params?.[1]).toBe(expectedSha);
          return {
            rows: [{ id: BLOB_ID, storage_key: canonicalObj.storageKey }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('UPDATE fs_file_versions') && sql.includes('blob_id = $3::uuid')) {
          repointedToWinnerId = String(params?.[2]);
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }

        // Orphan reconcile queries
        if (sql.includes('FROM fs_storage_backends') && sql.includes('ORDER BY')) {
          return {
            rows: [
              {
                id: BACKEND_ID,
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
        if (sql.includes('FROM fs_pending_uploads') && !sql.includes('WHERE EXISTS')) {
          return {
            rows: [{ key: inflightPendingObj.storageKey }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_resumable_uploads') && !sql.includes('WHERE EXISTS')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WHERE backend_id IS NULL')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('UNION') && sql.includes('SELECT storage_key FROM fs_nodes')) {
          return { rows: [{ storage_key: canonicalObj.storageKey }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('WHERE backend_id = $1::uuid')) {
          return {
            rows: [
              { storage_key: canonicalObj.storageKey },
              { storage_key: duplicateMultipartObj.storageKey },
            ],
            rowCount: 2,
          } as unknown as QueryResult;
        }
        if (sql.includes('WHERE EXISTS') && sql.includes('FROM fs_pending_uploads')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      };

      const fakeClient = { query: vi.fn(handleQuery), release: vi.fn() } as unknown as PoolClient;
      const fakePool = {
        query: vi.fn(handleQuery),
        connect: vi.fn(async () => fakeClient),
      } as unknown as Pool;
      const adapters: FileRouteAdapters = {
        managed: posix as ManagedStorageAdapter,
        externalNas: null as never,
      };

      // 1. Authentic S3/multipart hasher computes exact whole-file SHA-256 and repoints duplicate to canonical winner
      const hashRes = await runBlobHasherCycle(fakePool, adapters, { batchSize: 5 });
      expect(hashRes).toEqual({
        scannedCount: 1,
        hashedCount: 1,
        deduplicatedCount: 1,
        failedCount: 0,
      });
      expect(repointedToWinnerId).toBe(BLOB_ID);

      // 2. Orphan reconcile dry-run identifies ONLY agedOrphanObj, skipping tracked, pending, and recent objects
      const dryReconcile = await reconcileOrphanObjects(fakePool, tmpDir, adapters);
      expect(dryReconcile.dryRun).toBe(true);
      expect(dryReconcile.totalOrphansFound).toBe(1);
      expect(dryReconcile.totalDeleted).toBe(0);
      expect(dryReconcile.backends[0]?.orphanKeys).toEqual([agedOrphanObj.storageKey]);
      expect(dryReconcile.backends[0]?.inflightSkippedCount).toBe(1);
      expect(dryReconcile.backends[0]?.recentSkippedCount).toBe(1);
      expect((await posix.stat(agedOrphanObj.storageKey)).exists).toBe(true);

      // 3. Orphan reconcile apply deletes ONLY agedOrphanObj!
      const applyReconcile = await reconcileOrphanObjects(fakePool, tmpDir, adapters, { dryRun: false });
      expect(applyReconcile.totalDeleted).toBe(1);
      expect((await posix.stat(agedOrphanObj.storageKey)).exists).toBe(false);
      expect((await posix.stat(canonicalObj.storageKey)).exists).toBe(true);
      expect((await posix.stat(inflightPendingObj.storageKey)).exists).toBe(true);
      expect((await posix.stat(recentUntrackedObj.storageKey)).exists).toBe(true);
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('resolveReadableTarget fails closed by propagating DB errors instead of falling back to physical storage', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-fail-closed-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const stored = await posix.putBuffer(Buffer.from('destroyed-secret-still-pending-gc'));

      const brokenDb = {
        query: vi.fn(async () => {
          throw new Error('pg connection reset during queryBlobForTarget');
        }),
      } as unknown as Pool;

      await expect(
        resolveReadableTarget({
          db: brokenDb,
          adapters: { managed: posix, externalNas: null as never },
          locationAdapterKind: 'managed_posix',
          locationId: 'space.personal',
          storageKey: stored.storageKey,
          nodeId: SOURCE_NODE_ID,
        })
      ).rejects.toThrow('pg connection reset during queryBlobForTarget');
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
