import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { fileCsrfToken, sha256Hex } from './auth/session.js';
import type { FileApiConfig } from './config/env.js';
import { ManagedPosixStorageAdapter } from './storage/adapter.js';
import type { VersionRetentionState } from './storage/retention.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_COOKIE = 'swhi_files_session';
const OWNER_ID = '11111111-1111-4111-8111-111111111111';
const EDITOR_ID = '22222222-2222-4222-8222-222222222222';
const NODE_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1';
const VER_1_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc1';
const VER_2_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc2';
const VER_3_ID = 'cccccccc-cccc-4ccc-8ccc-ccccccccccc3';
const OWNER_TOKEN = 'raw-session-token-owner-pointer-delete-0001';
const EDITOR_TOKEN = 'raw-session-token-editor-pointer-delete-0002';
const OWNER_HASH = sha256Hex(OWNER_TOKEN);
const EDITOR_HASH = sha256Hex(EDITOR_TOKEN);

function createTestConfig(managedRoot: string): FileApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3003,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://127.0.0.1:3001',
    serviceId: 'files.workspace',
    serviceSecret: 'file-service-secret-1234567890-abcdef',
    providerToken: 'file-provider-secret-token-for-pointer-tests-123456',
    appId: 'files.workspace',
    audienceOrigin: ORIGIN,
    sessionCookieName: SESSION_COOKIE,
    csrfSecret: 'csrf-secret-for-pointer-deletion-tests-123456',
    trustedOrigins: [ORIGIN],
    managedStorageRoot: managedRoot,
    externalNasRoot: managedRoot,
    maxUploadBytes: 10 * 1024 * 1024,
    managedBackend: 'posix',
  };
}

const activePlatformClient: PlatformAuthClient = {
  redeemLaunchTicket: async () => null,
  checkBusinessSessionStatus: async () => ({
    status: 'active',
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  }),
};

describe('Historical version pointer deletion & API-only grant-revoking purge', () => {
  it('deletes unreferenced historical version pointers without physical I/O and blocks current, protected, or referenced versions', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-ver-del-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const v1Stored = await posix.putBuffer(Buffer.from('hydraulic-calc-v1'));
      const deleteObjectSpy = vi.spyOn(posix, 'deleteObject');

      const config = createTestConfig(tmpDir);
      const csrf = fileCsrfToken(OWNER_TOKEN, config);

      const versions = new Map<
        number,
        { id: string; version: number; retention_state: VersionRetentionState; referenced?: boolean }
      >([
        [1, { id: VER_1_ID, version: 1, retention_state: 'standard', referenced: false }],
        [2, { id: VER_2_ID, version: 2, retention_state: 'pinned_submission', referenced: false }],
        [3, { id: VER_3_ID, version: 3, retention_state: 'standard', referenced: false }],
      ]);

      const activeNodeRow = {
        id: NODE_ID,
        location_id: 'space.personal',
        parent_id: null,
        kind: 'file' as const,
        name: 'hydraulic-calc.xlsx',
        virtual_path: '/hydraulic-calc.xlsx',
        storage_key: v1Stored.storageKey,
        external_identity: null,
        external_fingerprint: null,
        mime_type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        extension: 'xlsx',
        size_bytes: String(v1Stored.sizeBytes),
        sha256: v1Stored.sha256,
        etag: '"v3-etag"',
        version: 3,
        current_version_id: VER_3_ID,
        owner_login: 'alice',
        owner_user_id: OWNER_ID,
        status: 'active' as const,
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
        acl_chain: [{ id: NODE_ID, depth: 0, aclInherit: true }],
        acl_rules: [],
        matched_grants: [],
      };

      const deletedVersionIds: string[] = [];

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          return { rows: [activeNodeRow], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions')) {
          return {
            rows: [
              {
                id: '99999999-9999-4999-8999-999999999991',
                token_hash: OWNER_HASH,
                platform_business_session_id: '88888888-8888-4888-8888-888888888881',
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
        if (sql.includes('FROM fs_edit_locks')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_file_versions') && sql.includes('WHERE node_id = $1 AND version = $2')) {
          const ver = versions.get(Number(params?.[1]));
          return { rows: ver ? [ver] : [], rowCount: ver ? 1 : 0 } as unknown as QueryResult;
        }
        if (sql.includes('AS referenced')) {
          const verId = String(params?.[0] ?? '');
          const entry = [...versions.values()].find((v) => v.id === verId);
          return {
            rows: [{ referenced: Boolean(entry?.referenced) }],
            rowCount: 1,
          } as unknown as QueryResult;
        }
        if (sql.includes('DELETE FROM fs_file_versions WHERE id = $1::uuid')) {
          const verId = String(params?.[0] ?? '');
          deletedVersionIds.push(verId);
          for (const [verNo, v] of versions) {
            if (v.id === verId) versions.delete(verNo);
          }
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_event_outbox')) {
          return { rows: [{ seq: '1', event_id: NODE_ID }], rowCount: 1 } as unknown as QueryResult;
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
        platformClient: activePlatformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      const headers = {
        origin: ORIGIN,
        cookie: `${SESSION_COOKIE}=${OWNER_TOKEN}`,
        'x-csrf-token': csrf,
      };

      try {
        // 1. Current version (V3) cannot be deleted -> 409 CANNOT_DELETE_CURRENT_VERSION
        const currentRes = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}/versions/3`,
          headers,
        });
        expect(currentRes.statusCode).toBe(409);
        expect(currentRes.json().error.code).toBe('CANNOT_DELETE_CURRENT_VERSION');

        // 2. Retention-protected version (V2 pinned_submission) -> 409 VERSION_RETENTION_PROTECTED
        const protectedRes = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}/versions/2`,
          headers,
        });
        expect(protectedRes.statusCode).toBe(409);
        expect(protectedRes.json().error.code).toBe('VERSION_RETENTION_PROTECTED');

        // 3. Grant/link/dependency-referenced version -> 409 VERSION_REFERENCED
        versions.get(1)!.referenced = true;
        const refRes = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}/versions/1`,
          headers,
        });
        expect(refRes.statusCode).toBe(409);
        expect(refRes.json().error.code).toBe('VERSION_REFERENCED');

        // 4. Unreferenced historical version (V1) -> 200 pointer-only delete, zero physical file I/O
        versions.get(1)!.referenced = false;
        const okRes = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}/versions/1`,
          headers,
        });
        expect(okRes.statusCode, okRes.body).toBe(200);
        expect(okRes.json()).toEqual({
          ok: true,
          deletedVersion: 1,
          deletedVersionId: VER_1_ID,
        });
        expect(deletedVersionIds).toEqual([VER_1_ID]);
        expect(deleteObjectSpy).not.toHaveBeenCalled();
        expect((await posix.stat(v1Stored.storageKey)).exists).toBe(true);
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });

  it('enforces owner/manager authorization on API-only revokeGrants=1 purge and disconnects fs_grants pointers instead of detaching', async () => {
    const tmpDir = await fsp.mkdtemp(path.join(os.tmpdir(), 'swhi-revoke-purge-'));
    try {
      const posix = new ManagedPosixStorageAdapter(tmpDir);
      await posix.ensureReady();
      const stored = await posix.putBuffer(Buffer.from('shared-project-file'));
      const deleteObjectSpy = vi.spyOn(posix, 'deleteObject');

      const config = createTestConfig(tmpDir);
      const ownerCsrf = fileCsrfToken(OWNER_TOKEN, config);
      const editorCsrf = fileCsrfToken(EDITOR_TOKEN, config);

      let retentionProtected = false;
      let revokedGrantsCalls = 0;
      let detachedTransitionCalls = 0;
      let deletedNodeCalls = 0;

      const makeTrashedProjectNode = (membership: 'write' | 'admin', ownerUserId: string) => ({
        id: NODE_ID,
        location_id: 'space.project',
        parent_id: null,
        kind: 'file' as const,
        name: 'shared-report.pdf',
        virtual_path: '/shared-report.pdf',
        storage_key: stored.storageKey,
        external_identity: null,
        external_fingerprint: null,
        mime_type: 'application/pdf',
        extension: 'pdf',
        size_bytes: String(stored.sizeBytes),
        sha256: stored.sha256,
        etag: '"v1"',
        version: 1,
        current_version_id: VER_1_ID,
        owner_login: 'alice',
        owner_user_id: ownerUserId,
        status: 'trashed' as const,
        created_at: new Date(),
        updated_at: new Date(),
        trashed_at: new Date(),
        purge_started_at: null,
        hidden_by_parent: false,
        location_read_only: false,
        location_adapter_kind: 'managed_posix',
        location_category: 'project',
        membership,
        directly_shared: true,
        is_favorite: false,
        acl_inherit: true,
        sensitivity_level: 'internal',
        no_external_share: false,
        max_access_tier: 'full',
        db_actor_clearance: 'controlled',
        acl_chain: [{ id: NODE_ID, depth: 0, aclInherit: true }],
        acl_rules: [],
        matched_grants: [],
      });

      const handleQuery = async (sql: string, params?: unknown[]): Promise<QueryResult> => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('WITH RECURSIVE anc AS')) {
          const actorId = String(params?.[1] ?? '');
          const node =
            actorId === EDITOR_ID
              ? makeTrashedProjectNode('write', OWNER_ID)
              : makeTrashedProjectNode('admin', OWNER_ID);
          return { rows: [node], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('FROM fs_business_sessions')) {
          const isEditor = String(params?.[0] ?? '') === EDITOR_HASH;
          return {
            rows: [
              {
                id: isEditor ? '99999999-9999-4999-8999-999999999992' : '99999999-9999-4999-8999-999999999991',
                token_hash: isEditor ? EDITOR_HASH : OWNER_HASH,
                platform_business_session_id: '88888888-8888-4888-8888-888888888881',
                user_id: isEditor ? EDITOR_ID : OWNER_ID,
                user_login: isEditor ? 'bob' : 'alice',
                user_display_name: isEditor ? 'Bob' : 'Alice',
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
        if (sql.includes('FROM fs_edit_locks')) {
          return { rows: [], rowCount: 0 } as unknown as QueryResult;
        }
        if (sql.includes('AS protected')) {
          return { rows: [{ protected: retentionProtected }], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('UPDATE fs_grants') && sql.includes('SET revoked_at = now()')) {
          revokedGrantsCalls += 1;
          return { rows: [], rowCount: 2 } as unknown as QueryResult;
        }
        if (sql.includes("SET status = 'detached'")) {
          detachedTransitionCalls += 1;
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('DELETE FROM fs_nodes WHERE id = $1')) {
          deletedNodeCalls += 1;
          return { rows: [], rowCount: 1 } as unknown as QueryResult;
        }
        if (sql.includes('INSERT INTO fs_event_outbox')) {
          return { rows: [{ seq: '1', event_id: NODE_ID }], rowCount: 1 } as unknown as QueryResult;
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
        platformClient: activePlatformClient,
        adapters: { managed: posix, externalNas: null as never },
        enableBackgroundWorkers: false,
        logger: false,
      });

      const ownerHeaders = {
        origin: ORIGIN,
        cookie: `${SESSION_COOKIE}=${OWNER_TOKEN}`,
        'x-csrf-token': ownerCsrf,
      };
      const editorHeaders = {
        origin: ORIGIN,
        cookie: `${SESSION_COOKIE}=${EDITOR_TOKEN}`,
        'x-csrf-token': editorCsrf,
      };

      try {
        // 1. revokeGrants=1 without permanent=1 -> 400 VALIDATION_ERROR
        const badQuery = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}?revokeGrants=1`,
          headers: ownerHeaders,
        });
        expect(badQuery.statusCode).toBe(400);
        expect(badQuery.json().error.code).toBe('VALIDATION_ERROR');

        // 2. Non-owner project writer (has delete, lacks manage/admin) -> 403 FORBIDDEN
        const editorDenied = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}?permanent=1&revokeGrants=1`,
          headers: editorHeaders,
        });
        expect(editorDenied.statusCode).toBe(403);
        expect(editorDenied.json().error.code).toBe('FORBIDDEN');
        expect(revokedGrantsCalls).toBe(0);

        // 3. Retention-protected subtree still blocks revokeGrants=1 -> 409 CONFLICT
        retentionProtected = true;
        const retentionBlocked = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}?permanent=1&revokeGrants=1`,
          headers: ownerHeaders,
        });
        expect(retentionBlocked.statusCode).toBe(409);
        expect(revokedGrantsCalls).toBe(0);

        // 4. Space admin / owner with revokeGrants=1 revokes active fs_grants pointers and deletes node
        retentionProtected = false;
        const purged = await app.inject({
          method: 'DELETE',
          url: `/api/v1/nodes/${NODE_ID}?permanent=1&revokeGrants=1`,
          headers: ownerHeaders,
        });
        expect(purged.statusCode, purged.body).toBe(200);
        expect(purged.json()).toEqual({ ok: true, purged: true });
        expect(revokedGrantsCalls).toBe(1);
        expect(detachedTransitionCalls).toBe(0);
        expect(deletedNodeCalls).toBe(1);
        expect(deleteObjectSpy).not.toHaveBeenCalled();
        expect((await posix.stat(stored.storageKey)).exists).toBe(true);
      } finally {
        await app.close();
      }
    } finally {
      await fsp.rm(tmpDir, { recursive: true, force: true });
    }
  });
});
