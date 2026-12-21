import { Readable } from 'node:stream';
import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import type { FileApiConfig } from '../config/env.js';
import { StorageError } from '../storage/adapter.js';
import type { FileRouteAdapters } from '../storage/registry.js';
import { registerInternalBridgeRoutes } from './internal-bridge.js';
import { parseInternalActorRolesHeader } from './internal-bridge-helpers.js';
import { resolveProviderActor } from './providers.js';

const TOKEN = 'file-provider-secret-token-for-unit-tests-123456';
const NODE_ID = '11111111-1111-4111-8111-111111111111';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';

const CONFIG = {
  providerToken: TOKEN,
  maxUploadBytes: 1024 * 1024,
  officePreviewSocket: null,
} as unknown as FileApiConfig;

function makeNodeRow(overrides: Record<string, unknown> = {}) {
  return {
    id: NODE_ID,
    location_id: 'space.project',
    parent_id: null,
    kind: 'file',
    name: '设计报告.docx',
    virtual_path: '/设计报告.docx',
    storage_key: 'wg-oss/9001',
    external_fingerprint: null,
    external_identity: null,
    mime_type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    extension: 'docx',
    size_bytes: '12',
    sha256: null,
    etag: '"abc"',
    version: 1,
    owner_login: 'owner',
    owner_user_id: '99999999-9999-4999-8999-999999999999',
    status: 'active',
    created_at: new Date('2026-12-20T00:00:00.000Z'),
    updated_at: new Date('2026-12-20T00:00:00.000Z'),
    purge_started_at: null,
    location_category: 'project',
    location_read_only: false,
    location_adapter_kind: 'managed_posix',
    hidden_by_parent: false,
    membership: 'read',
    directly_shared: false,
    acl_chain: [{ id: NODE_ID, depth: 0, aclInherit: true }],
    acl_rules: [],
    ...overrides,
  };
}

function makeMockAdapters(overrides: Partial<FileRouteAdapters['managed']> = {}): FileRouteAdapters {
  return {
    managed: {
      mode: 'managed',
      readOnly: false,
      stat: vi.fn(async () => ({ exists: true, sizeBytes: 12, mtimeMs: 0, fingerprint: 'fp' })),
      openReadStream: vi.fn(async () => ({
        stream: Readable.from(Buffer.from('hello-report')),
        totalSize: 12,
        start: 0,
        end: 11,
        isPartial: false,
      })),
      ...overrides,
    },
    externalNas: { mode: 'external', readOnly: true },
  } as unknown as FileRouteAdapters;
}

function buildTestApp(pool: Pool, adapters: FileRouteAdapters) {
  const app = Fastify({ logger: false });
  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);
  registerInternalBridgeRoutes(app, pool, CONFIG, adapters);
  return app;
}

describe('file-api internal bridge permission & role enforcement', () => {
  it('parses x-swhi-actor-roles header from JSON array or CSV safely', () => {
    expect(parseInternalActorRolesHeader(undefined)).toBeUndefined();
    expect(parseInternalActorRolesHeader('')).toBeUndefined();
    expect(parseInternalActorRolesHeader('["employee","reviewer","employee"]')).toEqual([
      'employee',
      'reviewer',
    ]);
    expect(parseInternalActorRolesHeader('employee, designer ,')).toEqual(['employee', 'designer']);
    expect(parseInternalActorRolesHeader('[]')).toEqual([]);
    expect(parseInternalActorRolesHeader('[invalid-json')).toBeUndefined();
  });

  it('preserves persisted user_roles in fs_platform_users when caller omits userRoles', async () => {
    const querySpy = vi.fn(async (sql: string) => {
      if (sql.includes('INSERT INTO fs_platform_users')) {
        return { rows: [{ user_roles: ['project_lead', 'employee'] }] };
      }
      return { rows: [] };
    });
    const resolved = await resolveProviderActor({ query: querySpy } as unknown as Pool, {
      userId: ACTOR_ID,
      userLogin: 'alice',
    });
    expect(resolved).toEqual({
      id: ACTOR_ID,
      login: 'alice',
      roles: ['project_lead', 'employee'],
    });
    const upsertSql = String(querySpy.mock.calls[0]?.[0] ?? '');
    expect(upsertSql).not.toContain('user_roles = EXCLUDED.user_roles');
  });

  it('propagates x-swhi-actor-roles and enforces fine-grained preview vs download ACL on /content', async () => {
    const aclChecks: Array<{ roles: string[] }> = [];
    const nodeWithDenyDownload = makeNodeRow({
      name: '规范.txt',
      extension: 'txt',
      mime_type: 'text/plain',
      membership: 'none',
      acl_rules: [
        {
          nodeId: NODE_ID,
          principalType: 'role',
          principalId: 'reviewer',
          effect: 'allow',
          actions: ['browse', 'preview'],
          inherit: true,
        },
        {
          nodeId: NODE_ID,
          principalType: 'role',
          principalId: 'reviewer',
          effect: 'deny',
          actions: ['download'],
          inherit: true,
        },
      ],
    });

    const pool = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql.includes('INSERT INTO fs_platform_users')) return { rows: [] };
        if (sql.includes('WITH RECURSIVE anc')) {
          const roles = (params?.[3] as string[] | undefined) ?? [];
          aclChecks.push({ roles });
          const matchedRules = (nodeWithDenyDownload.acl_rules as Array<{ principalId: string }>).filter((r) =>
            roles.includes(r.principalId)
          );
          return { rows: [{ ...nodeWithDenyDownload, acl_rules: matchedRules }] };
        }
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = buildTestApp(pool, makeMockAdapters());
    try {
      // Without reviewer role -> 403
      const deniedNoRole = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/content?actorUserId=${ACTOR_ID}&actorLogin=alice`,
        headers: {
          authorization: `Bearer ${TOKEN}`,
          'x-swhi-actor-roles': JSON.stringify(['employee']),
        },
      });
      expect(deniedNoRole.statusCode).toBe(403);

      // With reviewer role -> inline preview allowed (200)
      const allowedPreview = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/content?actorUserId=${ACTOR_ID}&actorLogin=alice`,
        headers: {
          authorization: `Bearer ${TOKEN}`,
          'x-swhi-actor-roles': JSON.stringify(['employee', 'reviewer']),
        },
      });
      expect(allowedPreview.statusCode).toBe(200);
      expect(allowedPreview.body).toBe('hello-report');

      // With reviewer role -> download=1 blocked by deny download (403)
      const deniedDownload = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/content?actorUserId=${ACTOR_ID}&actorLogin=alice&download=1`,
        headers: {
          authorization: `Bearer ${TOKEN}`,
          'x-swhi-actor-roles': JSON.stringify(['employee', 'reviewer']),
        },
      });
      expect(deniedDownload.statusCode).toBe(403);
      expect(aclChecks.map((c) => c.roles)).toEqual([
        ['employee'],
        ['employee', 'reviewer'],
        ['employee', 'reviewer'],
      ]);
    } finally {
      await app.close();
    }
  });

  it('blocks /content inline preview and /preview/:rep when ACL denies preview, and maps StorageError cleanly', async () => {
    const denyPreviewNode = makeNodeRow({
      acl_rules: [
        {
          nodeId: NODE_ID,
          principalType: 'user',
          principalId: ACTOR_ID,
          effect: 'deny',
          actions: ['preview'],
          inherit: true,
        },
      ],
    });
    const pool = {
      query: vi.fn(async (sql: string) => {
        if (sql.includes('INSERT INTO fs_platform_users')) return { rows: [] };
        if (sql.includes('WITH RECURSIVE anc')) return { rows: [denyPreviewNode] };
        return { rows: [] };
      }),
    } as unknown as Pool;

    const app = buildTestApp(
      pool,
      makeMockAdapters({
        openReadStream: vi.fn(async () => {
          throw new StorageError('MOUNT_UNAVAILABLE', '上游对象存储令牌暂不可用', 503);
        }),
      })
    );

    try {
      // Inline preview via /content must be denied (403)
      const contentPreview = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/content?actorUserId=${ACTOR_ID}&actorLogin=alice`,
        headers: { authorization: `Bearer ${TOKEN}`, 'x-swhi-actor-roles': '["employee"]' },
      });
      expect(contentPreview.statusCode).toBe(403);

      // Office preview via /preview/office must also be denied (403)
      const officePreview = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/preview/office?actorUserId=${ACTOR_ID}&actorLogin=alice`,
        headers: { authorization: `Bearer ${TOKEN}`, 'x-swhi-actor-roles': '["employee"]' },
      });
      expect(officePreview.statusCode).toBe(403);

      // Download is still allowed by ACL, and StorageError maps to 503 (not 500)
      const downloadRes = await app.inject({
        method: 'GET',
        url: `/api/v1/internal/files/${NODE_ID}/content?actorUserId=${ACTOR_ID}&actorLogin=alice&download=1`,
        headers: { authorization: `Bearer ${TOKEN}`, 'x-swhi-actor-roles': '["employee"]' },
      });
      expect(downloadRes.statusCode).toBe(503);
      expect(downloadRes.json()).toMatchObject({
        error: { code: 'MOUNT_UNAVAILABLE' },
      });
    } finally {
      await app.close();
    }
  });
});
