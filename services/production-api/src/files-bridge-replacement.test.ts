import { afterEach, describe, expect, it, vi } from 'vitest';
import type { Pool } from 'pg';
import { buildApp } from './app.js';
import type { PlatformAuthClient } from './auth/platform-client.js';
import { productionCsrfToken, sha256Hex } from './auth/session.js';
import type { ProductionApiConfig } from './config/env.js';

const ORIGIN = 'http://127.0.0.1:5177';
const SESSION_TOKEN = 'pm-replacement-test-session-token-0123456789abcdef';
const SESSION_HASH = sha256Hex(SESSION_TOKEN);
const CSRF_TOKEN = productionCsrfToken(SESSION_TOKEN, makeConfig());
const USER_ID = '11111111-1111-4111-8111-111111111111';
const PLATFORM_BIZ_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const RES_A = '33333333-3333-4333-8333-333333333331';
const VER_A = '44444444-4444-4444-8444-444444444441';
const LINK_A = '55555555-5555-4555-8555-555555555551';
const RES_B = '33333333-3333-4333-8333-333333333332';
const VER_B = '44444444-4444-4444-8444-444444444442';
const LINK_B = '55555555-5555-4555-8555-555555555552';
const RES_C = '33333333-3333-4333-8333-333333333333';
const VER_C = '44444444-4444-4444-8444-444444444443';

function makeConfig(): ProductionApiConfig {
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
    fileApi: {
      internalUrl: 'http://file-api.internal:3003',
      providerToken: 'files-provider-token-0123456789abcdef',
    },
  };
}

const mockPlatformClient: PlatformAuthClient = {
  redeemLaunchTicket: vi.fn(),
  checkBusinessSessionStatus: vi.fn(async () => ({
    active: true,
    locked: false,
    expiresAt: new Date(Date.now() + 3600_000).toISOString(),
  })),
};

function makePoolWithCommittedA() {
  const attachments: Array<Record<string, unknown>> = [
    {
      id: 'row-a',
      business_type: 'pm.submission',
      business_id: 'sub-ydjm-01',
      project_id: 'proj-ydjm',
      resource_id: RES_A,
      version_id: VER_A,
      revision_mode: 'pinned',
      purpose: 'submission',
      file_link_id: LINK_A,
      enterprise_oss_id: null,
      created_by_user_id: USER_ID,
      commit_status: 'committed',
      retry_count: 0,
    },
  ];

  const pool = {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('FROM pm_business_sessions')) {
        if (params[0] === SESSION_HASH) {
          return {
            rows: [
              {
                id: 'sess-1',
                platform_business_session_id: PLATFORM_BIZ_SESSION_ID,
                user_id: USER_ID,
                user_login: 'pm_engineer',
                user_display_name: '水工设总',
                user_roles: ['employee'],
                granted_capabilities: ['session:summary', 'files:pick'],
                expires_at: new Date(Date.now() + 3600_000),
                last_verified_at: new Date(),
                revoked_at: null,
              },
            ],
          };
        }
        return { rows: [] };
      }
      if (sql.includes('DELETE FROM pm_business_attachments')) {
        const idx = attachments.findIndex((a) => a.id === params[0]);
        if (idx >= 0) attachments.splice(idx, 1);
        return { rows: [] };
      }
      if (sql.includes('FROM pm_business_attachments')) {
        return { rows: [...attachments] };
      }
      if (sql.includes('INSERT INTO pm_business_attachments')) {
        const id = `row-new-${attachments.length + 1}`;
        attachments.push({
          id,
          resource_id: params[3],
          version_id: params[4],
          revision_mode: params[5],
          purpose: params[6],
          file_link_id: null,
          commit_status: 'pending',
          retry_count: 0,
        });
        return { rows: [{ id }] };
      }
      if (sql.includes('UPDATE pm_business_attachments')) {
        const row = attachments.find((a) => a.id === params[0]);
        if (row) {
          if (sql.includes("SET commit_status = 'committed'")) {
            row.commit_status = 'committed';
            row.file_link_id = params[1];
          } else if (sql.includes("SET commit_status = 'failed'")) {
            row.commit_status = 'failed';
            row.last_error = params[1];
          } else if (sql.includes("SET commit_status = 'deleting'")) {
            row.commit_status = 'deleting';
          }
        }
        return { rows: [] };
      }
      return { rows: [] };
    }),
  } as unknown as Pool;

  return { pool, attachments };
}

describe('Batch 05: submission replacement protection', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('preserves existing committed deliverable A and never calls remote DELETE when replacing A with B+C fails on C', async () => {
    const deleteCalls: string[] = [];
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = String(input);
      if (init?.method === 'DELETE') {
        deleteCalls.push(url);
        return new Response(null, { status: 204 });
      }
      if (url.endsWith('/api/v1/internal/references/resolve-batch')) {
        return new Response(JSON.stringify({ items: [] }), { status: 200 });
      }
      if (url.endsWith('/api/v1/internal/links')) {
        const body = JSON.parse(String(init?.body ?? '{}')) as { ref?: { resourceId?: string } };
        if (body.ref?.resourceId === RES_B) {
          return new Response(JSON.stringify({ link: { id: LINK_B } }), { status: 201 });
        }
        return new Response(
          JSON.stringify({ error: { code: 'HOLD_EXPIRED', message: 'Hold expired for C' } }),
          { status: 409 }
        );
      }
      return new Response(JSON.stringify({ ok: true }), { status: 200 });
    });

    const { pool, attachments } = makePoolWithCommittedA();
    const app = await buildApp({
      pool,
      config: makeConfig(),
      platformClient: mockPlatformClient,
      logger: false,
    });
    try {
      const res = await app.inject({
        method: 'POST',
        url: '/api/v1/files-bridge/commit-links',
        headers: {
          origin: ORIGIN,
          cookie: `swhi_production_session=${SESSION_TOKEN}`,
          'x-csrf-token': CSRF_TOKEN,
        },
        payload: {
          businessType: 'pm.submission',
          businessId: 'sub-ydjm-01',
          purpose: 'submission',
          attachments: [
            { ref: { v: 1, resourceId: RES_B, revision: { mode: 'pinned', versionId: VER_B } } },
            { ref: { v: 1, resourceId: RES_C, revision: { mode: 'pinned', versionId: VER_C } } },
          ],
        },
      });

      expect(res.statusCode).toBe(502);
      expect(deleteCalls).toHaveLength(0);
      const rowA = attachments.find((a) => a.id === 'row-a');
      expect(rowA).toBeDefined();
      expect(rowA?.commit_status).toBe('committed');
      expect(rowA?.file_link_id).toBe(LINK_A);
    } finally {
      await app.close();
    }
  });
});
