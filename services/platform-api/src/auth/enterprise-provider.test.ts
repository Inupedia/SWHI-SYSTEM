import { generateKeyPairSync } from 'node:crypto';
import type { Pool, PoolClient, QueryResult } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { encryptUpstreamToken, sha256Hex } from './crypto.js';
import type { EnterpriseConfig } from './enterprise-client.js';
import { EnterpriseAuthProvider } from './enterprise-provider.js';
import { buildPlatformApiApp } from '../app.js';
import type { PlatformApiConfig } from '../config/env.js';

const CSRF_SECRET = 'test-csrf-secret-for-enterprise-sync-32-chars!!';
const SESSION_RAW_TOKEN = 'session-raw-token-enterprise-sync-test-0123456789';
const SESSION_TOKEN_HASH = sha256Hex(SESSION_RAW_TOKEN);
const SESSION_ID = '11111111-1111-4111-8111-111111111111';
const FAMILY_ID = '22222222-2222-4222-8222-222222222222';
const USER_ID = '33333333-3333-4333-8333-333333333333';
const REALM = 'enterprise:test-realm-hash';

const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 });
const ENTERPRISE_CONFIG: EnterpriseConfig = {
  baseUrl: 'https://enterprise.example.internal/wg-api',
  tenantId: '000000',
  appId: 'app-swhi-test',
  publicKey,
  realm: REALM,
};

interface FakeDbState {
  sessionRevoked: boolean;
  familyRevoked: boolean;
  upstreamTokenEnc: string | null;
  upstreamSyncedAt: Date | null;
  roles: Set<'employee' | 'platform_admin'>;
  systemPermissions: string[] | null;
  appGrants: Map<string, string[]>;
  apps: Array<{ id: string; manifest: Record<string, unknown>; enabled: boolean; revision: number }>;
}

function createFakePool(initial?: Partial<FakeDbState>): { pool: Pool; state: FakeDbState } {
  const state: FakeDbState = {
    sessionRevoked: false,
    familyRevoked: false,
    upstreamTokenEnc: encryptUpstreamToken(CSRF_SECRET, 'upstream-jwt-valid-token'),
    upstreamSyncedAt: new Date(Date.now() - 60_000),
    roles: new Set(['employee', 'platform_admin']),
    systemPermissions: ['swhi:admin:access', 'swhi:admin:storage:view', 'swhi:admin:storage:switch'],
    appGrants: new Map([
      ['production.management', ['pm:projects:list']],
      ['factory.workspace', ['factory:jobs:run']],
    ]),
    apps: [
      {
        id: 'production.management',
        enabled: true,
        revision: 1,
        manifest: {
          schemaVersion: 1,
          id: 'production.management',
          name: '生产项目管理',
          icon: 'icon:folder-kanban',
          version: '1.0.0',
          entry: 'http://127.0.0.1:3082/',
          allowedOrigins: ['http://127.0.0.1:3082'],
          trustMode: 'trusted_internal',
          category: 'operations',
          capabilities: ['window:title', 'theme:read'],
          window: { defaultWidth: 1000, defaultHeight: 700, minWidth: 640, minHeight: 480 },
          sdkVersion: { min: 1, max: 1 },
        },
      },
      {
        id: 'factory.workspace',
        enabled: true,
        revision: 1,
        manifest: {
          schemaVersion: 1,
          id: 'factory.workspace',
          name: '应用工厂',
          icon: 'icon:sparkles',
          version: '1.0.0',
          entry: 'http://127.0.0.1:3085/',
          allowedOrigins: ['http://127.0.0.1:3085'],
          trustMode: 'trusted_internal',
          category: 'productivity',
          capabilities: ['window:title', 'theme:read'],
          window: { defaultWidth: 1000, defaultHeight: 700, minWidth: 640, minHeight: 480 },
          sdkVersion: { min: 1, max: 1 },
        },
      },
    ],
    ...initial,
  };

  const runQuery = async (sql: string, params: unknown[] = []): Promise<QueryResult> => {
    const normalized = sql.replace(/\s+/g, ' ').trim();

    if (normalized === 'BEGIN' || normalized === 'COMMIT' || normalized === 'ROLLBACK') {
      return { rows: [], rowCount: 0 } as unknown as QueryResult;
    }

    // resolveActiveSession
    if (normalized.includes('FROM sessions s INNER JOIN session_families f')) {
      if (state.familyRevoked || state.sessionRevoked || params[0] !== SESSION_TOKEN_HASH) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      return {
        rows: [
          {
            session_id: SESSION_ID,
            family_id: FAMILY_ID,
            user_id: USER_ID,
            csrf_hash: sha256Hex('csrf-seed'),
            expires_at: new Date(Date.now() + 3_600_000),
            locked_at: null,
            login: 'enterprise.testalias',
            external_login: 'swhi_test',
            display_name: 'SWHI权限测试员',
            status: 'active',
            system_permissions: state.systemPermissions,
            roles: [...state.roles].sort(),
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult;
    }

    // refreshSessionAuthorization SELECT
    if (normalized.includes('SELECT') && normalized.includes('s.upstream_token_enc')) {
      if (state.familyRevoked || state.sessionRevoked) {
        return { rows: [], rowCount: 0 } as unknown as QueryResult;
      }
      return {
        rows: [
          {
            family_id: FAMILY_ID,
            upstream_token_enc: state.upstreamTokenEnc,
            upstream_synced_at: state.upstreamSyncedAt,
            external_subject: '2132440820122828802',
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult;
    }

    // Revoke family
    if (normalized.includes('UPDATE session_families SET revoked_at = now()')) {
      state.familyRevoked = true;
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Clear upstream_token_enc
    if (normalized.includes('UPDATE sessions SET upstream_token_enc = NULL')) {
      state.upstreamTokenEnc = null;
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Update upstream_synced_at
    if (normalized.includes('UPDATE sessions SET upstream_synced_at = now()')) {
      state.upstreamSyncedAt = new Date();
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Update users
    if (normalized.startsWith('UPDATE users SET display_name')) {
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }
    if (normalized.startsWith('UPDATE users SET system_permissions')) {
      state.systemPermissions = (params[1] as string[]) ?? [];
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Roles sync
    if (normalized.includes("INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'employee')")) {
      state.roles.add('employee');
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }
    if (normalized.includes("INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'platform_admin')")) {
      state.roles.add('platform_admin');
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }
    if (normalized.includes("DELETE FROM user_roles WHERE user_id = $1 AND role_name = 'platform_admin'")) {
      state.roles.delete('platform_admin');
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Apps allowlist lookup
    if (normalized.includes('SELECT id, manifest FROM apps WHERE enabled = true AND id = ANY')) {
      const requested = params[0] as string[];
      const matched = state.apps.filter((a) => a.enabled && requested.includes(a.id));
      return { rows: matched, rowCount: matched.length } as unknown as QueryResult;
    }

    // Upsert app_grants
    if (normalized.startsWith('INSERT INTO app_grants')) {
      state.appGrants.set(params[1] as string, params[3] as string[]);
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // Delete revoked app_grants
    if (normalized.includes('DELETE FROM app_grants WHERE user_id = $1 AND NOT')) {
      const keep = new Set(params[1] as string[]);
      for (const appId of [...state.appGrants.keys()]) {
        if (!keep.has(appId)) state.appGrants.delete(appId);
      }
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }
    if (normalized === 'DELETE FROM app_grants WHERE user_id = $1') {
      state.appGrants.clear();
      return { rows: [], rowCount: 1 } as unknown as QueryResult;
    }

    // selectUserSummary
    if (normalized.includes('u.external_login AS "enterpriseLogin"')) {
      return {
        rows: [
          {
            id: USER_ID,
            login: 'enterprise.testalias',
            enterpriseLogin: 'swhi_test',
            displayName: 'SWHI权限测试员',
            status: 'active',
            system_permissions: state.systemPermissions,
            roles: [...state.roles].sort(),
          },
        ],
        rowCount: 1,
      } as unknown as QueryResult;
    }

    // GET /api/v1/me/apps query
    if (normalized.includes('FROM app_grants g INNER JOIN apps a ON a.id = g.app_id')) {
      const rows = state.apps
        .filter((a) => a.enabled && state.appGrants.has(a.id))
        .map((a) => ({
          id: a.id,
          manifest: a.manifest,
          enabled: a.enabled,
          revision: a.revision,
          allowed_capabilities: a.manifest.capabilities,
          granted_permissions: state.appGrants.get(a.id) ?? [],
        }));
      return { rows, rowCount: rows.length } as unknown as QueryResult;
    }

    throw new Error(`Unhandled fake query: ${normalized}`);
  };

  const client = {
    query: runQuery,
    release: () => undefined,
  } as unknown as PoolClient;

  const pool = {
    query: runQuery,
    connect: async () => client,
  } as unknown as Pool;

  return { pool, state };
}

function makeTestConfig(): PlatformApiConfig {
  return {
    nodeEnv: 'test',
    host: '127.0.0.1',
    port: 0,
    databaseUrl: 'postgres://test',
    csrfSecret: CSRF_SECRET,
    trustedOrigins: ['http://127.0.0.1:3080'],
    allowedAppOrigins: ['http://127.0.0.1:3082', 'http://127.0.0.1:3085'],
    sessionCookieName: 'swhi_session',
    sessionTtlMs: 8 * 3600_000,
    cookieSecure: false,
    businessTimezone: 'Asia/Shanghai',
    serviceCredentials: [],
    remoteProviders: [],
    enterprise: ENTERPRISE_CONFIG,
  };
}

describe('EnterpriseAuthProvider live authorization refresh & revocation', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('revokes the SWHI session family and forces re-login when enterprise kicks the token (401) after role demotion', async () => {
    const { pool, state } = createFakePool();
    const provider = new EnterpriseAuthProvider(pool, ENTERPRISE_CONFIG, CSRF_SECRET);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(JSON.stringify({ code: 401, msg: '认证失败，无法访问系统资源' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
    );

    const api = buildPlatformApiApp({
      pool,
      config: makeTestConfig(),
      authProvider: provider,
      logger: false,
    });

    try {
      const sessionRes = await api.app.inject({
        method: 'GET',
        url: '/api/v1/auth/session',
        headers: { cookie: `swhi_session=${SESSION_RAW_TOKEN}` },
      });

      expect(sessionRes.statusCode).toBe(200);
      expect(sessionRes.json().status).toBe('unauthenticated');
      expect(sessionRes.json().user).toBeNull();
      expect(state.familyRevoked).toBe(true);
      expect(state.upstreamTokenEnc).toBeNull();
    } finally {
      await api.close();
    }
  });

  it('returns 401 and revokes session on GET /api/v1/me/apps when enterprise session has no upstream token', async () => {
    const { pool, state } = createFakePool({ upstreamTokenEnc: null });
    const provider = new EnterpriseAuthProvider(pool, ENTERPRISE_CONFIG, CSRF_SECRET);

    const api = buildPlatformApiApp({
      pool,
      config: makeTestConfig(),
      authProvider: provider,
      logger: false,
    });

    try {
      const appsRes = await api.app.inject({
        method: 'GET',
        url: '/api/v1/me/apps?refresh=1',
        headers: { cookie: `swhi_session=${SESSION_RAW_TOKEN}` },
      });

      expect(appsRes.statusCode).toBe(401);
      expect(state.familyRevoked).toBe(true);
    } finally {
      await api.close();
    }
  });

  it('returns 503 IDENTITY_UNAVAILABLE on forced refresh (?refresh=1) when enterprise upstream is unreachable', async () => {
    const { pool, state } = createFakePool();
    const provider = new EnterpriseAuthProvider(pool, ENTERPRISE_CONFIG, CSRF_SECRET);
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('fetch failed: connect ECONNREFUSED');
      })
    );

    const api = buildPlatformApiApp({
      pool,
      config: makeTestConfig(),
      authProvider: provider,
      logger: false,
    });

    try {
      const forcedRes = await api.app.inject({
        method: 'GET',
        url: '/api/v1/me/apps?refresh=1',
        headers: { cookie: `swhi_session=${SESSION_RAW_TOKEN}` },
      });
      expect(forcedRes.statusCode).toBe(503);
      expect(forcedRes.json().error.code).toBe('IDENTITY_UNAVAILABLE');
      // Outage must NOT revoke the user's session family
      expect(state.familyRevoked).toBe(false);

      // Non-forced session check still degrades gracefully so workspace doesn't hard-crash on a blip
      const sessionRes = await api.app.inject({
        method: 'GET',
        url: '/api/v1/auth/session',
        headers: { cookie: `swhi_session=${SESSION_RAW_TOKEN}` },
      });
      expect(sessionRes.statusCode).toBe(200);
      expect(sessionRes.json().status).toBe('authenticated');
    } finally {
      await api.close();
    }
  });

  it('demotes roles and removes revoked apps immediately when enterprise returns updated routers', async () => {
    const { pool, state } = createFakePool();
    const provider = new EnterpriseAuthProvider(pool, ENTERPRISE_CONFIG, CSRF_SECRET);
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        const url = String(input);
        if (url.endsWith('/system/user/getInfo')) {
          return new Response(
            JSON.stringify({
              code: 200,
              data: {
                user: {
                  userId: '2132440820122828802',
                  tenantId: '000000',
                  userName: 'swhi_test',
                  nickName: 'SWHI权限测试员',
                  status: '0',
                },
                roles: ['employee'],
                permissions: ['swhi:app:production.management', 'pm:projects:list'],
              },
            }),
            { status: 200, headers: { 'content-type': 'application/json' } }
          );
        }
        return new Response(
          JSON.stringify({
            code: 200,
            data: [
              {
                path: '/production.management',
                meta: { perms: 'swhi:app:production.management' },
                children: [{ path: 'pm/projects', meta: { perms: 'pm:projects:list' } }],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      })
    );

    const api = buildPlatformApiApp({
      pool,
      config: makeTestConfig(),
      authProvider: provider,
      logger: false,
    });

    try {
      const appsRes = await api.app.inject({
        method: 'GET',
        url: '/api/v1/me/apps?refresh=1',
        headers: { cookie: `swhi_session=${SESSION_RAW_TOKEN}` },
      });
      expect(appsRes.statusCode).toBe(200);
      const apps = appsRes.json().apps as Array<{ manifest: { id: string } }>;
      expect(apps.map((a) => a.manifest.id)).toEqual(['production.management']);
      expect([...state.roles]).toEqual(['employee']);
    } finally {
      await api.close();
    }
  });
});
