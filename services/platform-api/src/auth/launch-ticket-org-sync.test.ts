import { generateKeyPairSync } from 'node:crypto';
import type { Pool } from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildPlatformApiApp } from '../app.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sha256Hex } from './crypto.js';
import { fetchEnterpriseAuthorization, loadEnterpriseConfig } from './enterprise-client.js';
import { loadServiceCredentials } from './service-credentials.js';

const ORIGIN = 'http://127.0.0.1:5173';
const FILES_ORIGIN = 'http://127.0.0.1:3083';
const FILES_SECRET = 'f'.repeat(48);

const RSA_PUBLIC_KEY_B64 = generateKeyPairSync('rsa', { modulusLength: 2048 })
  .publicKey.export({ type: 'spki', format: 'der' })
  .toString('base64');

const ENTERPRISE_CONFIG = loadEnterpriseConfig(
  {
    AUTH_PROVIDER: 'enterprise',
    ENTERPRISE_BASE_URL: 'https://enterprise.example.internal/wg-api',
    ENTERPRISE_APP_ID: '9037fb99a21ec54d52a8824e5ad1e7ef',
    ENTERPRISE_TENANT_ID: '000000',
    ENTERPRISE_PUBLIC_KEY: RSA_PUBLIC_KEY_B64,
  },
  true
)!;

describe('Enterprise dept/org_role extraction & Launch Ticket redemption forwarding', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts deptId, deptName, and enterpriseRoles from wg-api /system/user/getInfo', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: string | URL | Request) => {
      const url = String(input);
      if (url.endsWith('/system/user/getInfo')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: {
              user: {
                userId: '2138178723110817793',
                userName: 'zhouyu',
                nickName: '周钰',
                tenantId: '000000',
                status: '0',
                deptId: 'dept-datahub-01',
                deptName: '数据中台',
                roles: [{ roleKey: 'datahub_member' }, { roleKey: 'swhi_role' }],
              },
              roles: ['datahub_member', 'common'],
              permissions: ['swhi:app:files.workspace', 'files:personal:view', 'files:project:view'],
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      if (url.endsWith('/system/menu/getRouters')) {
        return new Response(
          JSON.stringify({
            code: 200,
            data: [
              {
                path: '/files.workspace',
                meta: { perms: 'swhi:app:files.workspace' },
                children: [
                  { path: 'personal', meta: { perms: 'files:personal:view' } },
                  { path: 'project', meta: { perms: 'files:project:view' } },
                ],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response('not found', { status: 404 });
    });

    const snapshot = await fetchEnterpriseAuthorization(ENTERPRISE_CONFIG, 'jwt-token', {
      login: 'zhouyu',
    });
    expect(snapshot).not.toBeNull();
    expect(snapshot?.deptId).toBe('dept-datahub-01');
    expect(snapshot?.deptName).toBe('数据中台');
    expect(snapshot?.enterpriseRoles).toEqual(['common', 'datahub_member', 'swhi_role']);
    expect(snapshot?.appGrants).toEqual([
      {
        appId: 'files.workspace',
        permissions: ['files:personal:view', 'files:project:view'],
      },
    ]);
  });

  it('includes enterpriseLogin, enterpriseRoles, deptId, deptName, and grantedPermissions when redeeming a launch ticket', async () => {
    const rawTicket = 't'.repeat(64);
    const ticketHash = sha256Hex(rawTicket);
    const userId = '22222222-2222-4222-8222-222222222222';
    const familyId = '33333333-3333-4333-8333-333333333333';
    const bindingId = '44444444-4444-4444-8444-444444444444';

    const filesManifest = {
      schemaVersion: 1,
      id: 'files.workspace',
      name: '文件中心',
      version: '1.0.0',
      entry: `${FILES_ORIGIN}/`,
      allowedOrigins: [FILES_ORIGIN],
      icon: 'icon:folder',
      trustMode: 'trusted_internal',
      capabilities: ['window:title', 'session:summary'],
      window: { defaultWidth: 1200, defaultHeight: 780 },
      widgets: [],
      sdkVersion: { min: 1, max: 1 },
    };

    const fakeClient = {
      query: vi.fn(async (sql: string, params?: unknown[]) => {
        if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') return { rows: [] };
        if (sql.includes('UPDATE app_launch_tickets t SET consumed_at = now()')) {
          expect(params?.[0]).toBe(ticketHash);
          return {
            rows: [
              {
                user_id: userId,
                login: 'enterprise.zhouyu123',
                auth_realm: ENTERPRISE_CONFIG.realm,
                external_login: 'zhouyu',
                dept_id: 'dept-datahub-01',
                dept_name: '数据中台',
                enterprise_roles: ['datahub_member', 'swhi_role'],
                display_name: '周钰',
                avatar_config: null,
                avatar_revision: 0,
                family_id: familyId,
                expires_at: new Date('2027-01-01T00:00:00.000Z'),
                manifest: filesManifest,
                allowed_capabilities: ['window:title', 'session:summary'],
                granted_permissions: ['files:personal:view', 'files:project:view'],
              },
            ],
          };
        }
        if (sql.includes('FROM user_roles')) {
          return { rows: [{ role_name: 'employee' }] };
        }
        if (sql.includes('INSERT INTO business_session_bindings')) {
          return { rows: [{ id: bindingId }] };
        }
        return { rows: [] };
      }),
      release: vi.fn(),
    };

    const pool = {
      query: vi.fn(async () => ({ rows: [] })),
      connect: vi.fn(async () => fakeClient),
    } as unknown as Pool;

    const config: PlatformApiConfig = {
      enterprise: ENTERPRISE_CONFIG,
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3001,
      databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_platform_test',
      sessionTtlMs: 8 * 3_600_000,
      sessionCookieName: 'swhi_dev_session',
      cookieSecure: false,
      csrfSecret: 'c'.repeat(48),
      serviceCredentials: loadServiceCredentials(
        JSON.stringify([
          {
            id: 'files.workspace',
            appId: 'files.workspace',
            audienceOrigin: FILES_ORIGIN,
            secretHash: sha256Hex(FILES_SECRET),
          },
        ]),
        [FILES_ORIGIN]
      ),
      remoteProviders: [],
      trustedOrigins: [ORIGIN],
      allowedAppOrigins: [FILES_ORIGIN],
      businessTimezone: 'Asia/Shanghai',
      loginRateLimitMax: 10,
      loginRateLimitWindowMs: 60_000,
      appFactoryPublisherServiceId: 'factory.publisher',
      appFactoryInternalUrl: null,
      appFactoryInternalToken: null,
    };

    const instance = buildPlatformApiApp({ pool, config, logger: false });
    try {
      const res = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/internal/launch-tickets/redeem',
        headers: {
          'x-swhi-service-id': 'files.workspace',
          'x-swhi-service-secret': FILES_SECRET,
        },
        payload: {
          ticket: rawTicket,
          appId: 'files.workspace',
          audienceOrigin: FILES_ORIGIN,
        },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({
        verified: true,
        user: {
          id: userId,
          login: 'enterprise.zhouyu123',
          enterpriseLogin: 'zhouyu',
          displayName: '周钰',
          roles: ['employee'],
          enterpriseRoles: ['datahub_member', 'swhi_role'],
          deptId: 'dept-datahub-01',
          deptName: '数据中台',
        },
        grantedPermissions: ['files:personal:view', 'files:project:view'],
        businessSessionId: bindingId,
      });
    } finally {
      await instance.close();
    }
  });
});
