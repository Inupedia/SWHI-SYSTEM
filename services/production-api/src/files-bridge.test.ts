import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { productionCsrfToken, sha256Hex } from './auth/session.js';
import type { ProductionApiConfig } from './config/env.js';

const SESSION_TOKEN = 'pm-files-bridge-session-token-0123456789abcdef';
const SESSION_HASH = sha256Hex(SESSION_TOKEN);
const CSRF_TOKEN = productionCsrfToken(SESSION_TOKEN);
const USER_ID = '11111111-1111-4111-8111-111111111111';
const PLATFORM_BIZ_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const RES_ID = '33333333-3333-4333-8333-333333333333';
const VER_ID = '44444444-4444-4444-8444-444444444444';
const LINK_ID = '55555555-5555-4555-8555-555555555555';
const HOLD_ID = '66666666-6666-4666-8666-666666666666';
const ORIGIN = 'http://127.0.0.1:5177';

function makeConfig(withFileApi = true): ProductionApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 3002,
    databaseUrl: 'postgresql://test:test@127.0.0.1:5432/test',
    platformApiInternalUrl: 'http://platform-api:3001',
    serviceId: 'production.management',
    serviceSecret: 'production-service-secret-0123456789abcdef',
    appId: 'production.management',
    audienceOrigin: ORIGIN,
    providerToken: 'production-provider-token-0123456789abcdef',
    sessionCookieName: 'swhi_production_session',
    trustedOrigins: [ORIGIN],
    statusRevalidateMs: 60_000,
    enterprise: null,
    fileApi: withFileApi
      ? {
          internalUrl: 'http://file-api.internal:3003',
          providerToken: 'files-provider-token-0123456789abcdef',
        }
      : null,
  };
}

function makeMockPool() {
  const bindings = new Map<string, { resource_id: string; version_id: string; enterprise_oss_id: string; sync_status: string }>();
  const attachments: Array<Record<string, unknown>> = [];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM pm_business_sessions')) {
        if (params[0] === SESSION_HASH) {
          return {
            rows: [
              {
                id: '77777777-7777-4777-8777-777777777777',
                platform_business_session_id: PLATFORM_BIZ_SESSION_ID,
                user_id: USER_ID,
                user_login: 'pm_engineer',
                user_display_name: '水工设总',
                user_roles: ['employee'],
                granted_capabilities: ['session:summary', 'files:pick', 'files:preview', 'files:reveal'],
                expires_at: new Date(Date.now() + 3600_000),
                last_verified_at: new Date(),
                revoked_at: null,
              },
            ],
          };
        }
        return { rows: [] };
      }
      if (sql.includes('INSERT INTO pm_enterprise_file_bindings')) {
        const row = {
          resource_id: String(params[0]),
          version_id: String(params[1]),
          enterprise_oss_id: String(params[2]),
          sync_status: 'local_only',
        };
        bindings.set(`${row.resource_id}:${row.version_id}`, row);
        return { rows: [row] };
      }
      if (sql.includes('FROM pm_enterprise_file_bindings WHERE resource_id = $1 AND version_id = $2')) {
        const found = bindings.get(`${String(params[0])}:${String(params[1])}`);
        return { rows: found ? [found] : [] };
      }
      if (sql.includes('FROM pm_enterprise_file_bindings WHERE enterprise_oss_id = ANY')) {
        const ids = (params[0] as string[]) ?? [];
        return {
          rows: [...bindings.values()].filter((b) => ids.includes(b.enterprise_oss_id)),
        };
      }
      if (sql.includes('FROM pm_enterprise_file_bindings WHERE resource_id = ANY')) {
        const ids = (params[0] as string[]) ?? [];
        return {
          rows: [...bindings.values()].filter((b) => ids.includes(b.resource_id)),
        };
      }
      if (sql.includes('FROM pm_business_attachments')) {
        return { rows: attachments };
      }
      if (sql.includes('INSERT INTO pm_business_attachments')) {
        attachments.push({
          id: '88888888-8888-4888-8888-888888888888',
          resource_id: params[3],
          version_id: params[4],
          revision_mode: params[5],
          purpose: params[6],
          file_link_id: params[7],
          enterprise_oss_id: params[8],
        });
        return { rows: [] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, bindings, attachments };
}

const mockPlatformClient: PlatformAuthClient = {
  redeemLaunchTicket: vi.fn(),
  checkBusinessSessionStatus: vi.fn(async () => ({
    active: true,
    locked: false,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  })),
};

describe('@swhi/production-api /api/v1/files-bridge/* unified Files & Enterprise OSS bridge', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('commits submission links with exact holdId, binds local_only ossId idempotently, and resolves bound ossId back to FileRef', async () => {
    const internalCalls: Array<{ url: string; body: unknown }> = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      const body = init?.body ? JSON.parse(String(init.body)) : null;
      internalCalls.push({ url, body });

      if (url.endsWith('/api/v1/internal/project-spaces/ensure')) {
        return new Response(
          JSON.stringify({
            projectId: 'proj-ydjm',
            projectName: '引大济岷工程',
            locationId: 'space.project',
            rootNodeId: '99999999-9999-4999-8999-999999999999',
            categoryNodes: {},
            status: 'active',
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString(),
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/v1/internal/references/resolve-batch')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                key: `ref:${RES_ID}:${VER_ID}`,
                ref: { v: 1, resourceId: RES_ID, revision: { mode: 'pinned', versionId: VER_ID } },
                name: '初步设计批复.pdf',
                sizeBytes: 8192,
                version: 2,
                versionId: VER_ID,
                retentionState: 'pinned_submission',
                status: 'available',
                actions: ['open', 'preview', 'download', 'reveal'],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/api/v1/internal/links')) {
        return new Response(
          JSON.stringify({
            link: { id: LINK_ID },
            created: true,
            retentionState: 'pinned_submission',
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const { pool } = makeMockPool();
    const app = await buildApp({
      pool,
      config: makeConfig(true),
      platformClient: mockPlatformClient,
      logger: false,
    });

    try {
      const commitRes = await app.inject({
        method: 'POST',
        url: '/api/v1/files-bridge/commit-links',
        headers: {
          origin: ORIGIN,
          cookie: `swhi_production_session=${SESSION_TOKEN}`,
          'x-csrf-token': CSRF_TOKEN,
        },
        payload: {
          businessType: 'pm.project.approval',
          businessId: 'proj-ydjm',
          projectId: 'proj-ydjm',
          projectName: '引大济岷工程',
          purpose: 'submission',
          syncEnterpriseOss: true,
          attachments: [
            {
              ref: { v: 1, resourceId: RES_ID, revision: { mode: 'pinned', versionId: VER_ID } },
              holdId: HOLD_ID,
              ossId: 'FORGED-CLIENT-OSS-ID-999',
            },
          ],
        },
      });

      expect(commitRes.statusCode).toBe(200);
      const committed = commitRes.json() as { ossIds: string[]; items: Array<{ ossId?: string; syncStatus?: string }> };
      expect(committed.ossIds).toHaveLength(1);
      expect(committed.ossIds[0]).not.toBe('FORGED-CLIENT-OSS-ID-999');
      expect(committed.ossIds[0]).toMatch(/^local-/);
      expect(committed.items[0]?.syncStatus).toBe('local_only');

      const linkCall = internalCalls.find((c) => c.url.endsWith('/api/v1/internal/links'));
      expect((linkCall?.body as { holdId?: string })?.holdId).toBe(HOLD_ID);

      // Resolving that ossId now upgrades directly to a full FileRef-backed attachment item!
      const resolveRes = await app.inject({
        method: 'POST',
        url: '/api/v1/files-bridge/resolve',
        headers: {
          origin: ORIGIN,
          cookie: `swhi_production_session=${SESSION_TOKEN}`,
          'x-csrf-token': CSRF_TOKEN,
        },
        payload: {
          ossIds: committed.ossIds,
        },
      });
      expect(resolveRes.statusCode).toBe(200);
      const resolved = resolveRes.json() as { items: Array<{ name: string; ossId?: string; ref?: { resourceId: string } }> };
      expect(resolved.items[0]?.name).toBe('初步设计批复.pdf');
      expect(resolved.items[0]?.ref?.resourceId).toBe(RES_ID);
      expect(resolved.items[0]?.ossId).toBe(committed.ossIds[0]);
    } finally {
      await app.close();
    }
  });

  it('fails closed with 503 FILE_SERVICE_NOT_CONFIGURED when file-api provider token is absent', async () => {
    const { pool } = makeMockPool();
    const app = await buildApp({
      pool,
      config: makeConfig(false),
      platformClient: mockPlatformClient,
      logger: false,
    });
    try {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/files-bridge/project-spaces/proj-ydjm',
        headers: {
          cookie: `swhi_production_session=${SESSION_TOKEN}`,
        },
      });
      expect(res.statusCode).toBe(503);
      expect(res.json().error.code).toBe('FILE_SERVICE_NOT_CONFIGURED');
    } finally {
      await app.close();
    }
  });
});
