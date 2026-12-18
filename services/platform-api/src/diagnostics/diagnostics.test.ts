import crypto from 'node:crypto';
import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildPlatformApiApp } from '../app.js';
import { encryptUpstreamToken, sha256Hex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import {
  deriveDiagnosticsCsrfToken,
  DIAGNOSTICS_APP_ID,
  signDiagnosticsCookie,
} from './session.js';

const SYSTEM_ORIGIN = 'http://127.0.0.1:5173';
const DIAG_ORIGIN = 'http://127.0.0.1:5178';
const PM_ORIGIN = 'http://127.0.0.1:5177';
const CSRF_SECRET = 'diagnostics-unit-test-csrf-secret-0123456789abcdef';
const PROVIDER_TOKEN = 'p'.repeat(40);
const SECRET_UPSTREAM_TOKEN = 'TOP_SECRET_ENTERPRISE_ACCESS_TOKEN_MUST_NEVER_LEAK';
const ENTERPRISE_REALM = 'enterprise:test-realm-hash';

const USER_ID = '11111111-1111-4111-8111-111111111111';
const FAMILY_ID = '22222222-2222-4222-8222-222222222222';
const SESSION_ID = '33333333-3333-4333-8333-333333333333';
const DIAG_BINDING_ID = '44444444-4444-4444-8444-444444444444';
const PM_BINDING_ID = '55555555-5555-4555-8555-555555555555';

const DIAG_MANIFEST = {
  schemaVersion: 1,
  id: DIAGNOSTICS_APP_ID,
  version: '0.1.0',
  name: '网关与联调诊断',
  description: '联调诊断工具',
  icon: 'icon:terminal',
  category: 'engineering',
  trustMode: 'trusted_internal',
  entry: `${DIAG_ORIGIN}/`,
  allowedOrigins: [DIAG_ORIGIN],
  defaultRoute: '/',
  window: {
    defaultMode: 'normal',
    defaultWidth: 1180,
    defaultHeight: 760,
    minWidth: 780,
    minHeight: 560,
    singleton: true,
    resizable: true,
    maximizable: true,
  },
  sandbox: { allowSameOrigin: true, allowForms: true },
  appearance: { support: 'full' },
  capabilities: ['session:summary', 'theme:read', 'window:title'],
  widgets: [],
  sdkVersion: { min: 1, max: 1 },
};

const PM_MANIFEST = {
  ...DIAG_MANIFEST,
  id: 'production.management',
  name: '生产管理',
  entry: `${PM_ORIGIN}/`,
  allowedOrigins: [PM_ORIGIN],
};

function makeFakePool(opts: {
  roles?: string[];
  locked?: boolean;
  hasPmGrant?: boolean;
  upstreamTokenEnc?: string | null;
}) {
  const roles = opts.roles ?? ['employee'];
  const lockedAt = opts.locked ? new Date() : null;
  const hasPmGrant = opts.hasPmGrant ?? true;
  const upstreamTokenEnc =
    opts.upstreamTokenEnc !== undefined
      ? opts.upstreamTokenEnc
      : encryptUpstreamToken(CSRF_SECRET, SECRET_UPSTREAM_TOKEN);

  let deletedBindingId: string | null = null;
  const ticketStore = new Map<string, { consumed: boolean }>();
  ticketStore.set(sha256Hex('valid-launch-ticket-0123456789abcdef'), { consumed: false });

  const query = vi.fn(async (sql: string, params: unknown[] = []) => {
    if (sql.includes('UPDATE app_launch_tickets t SET consumed_at = now()')) {
      const hash = String(params[0] ?? '');
      const entry = ticketStore.get(hash);
      if (!entry || entry.consumed) return { rows: [], rowCount: 0 };
      entry.consumed = true;
      return {
        rows: [
          {
            user_id: USER_ID,
            login: 'dev1',
            external_login: 'ent_dev1',
            display_name: '联调工程师',
            auth_realm: ENTERPRISE_REALM,
            session_id: SESSION_ID,
            family_id: FAMILY_ID,
            expires_at: new Date(Date.now() + 3_600_000),
            upstream_token_enc: upstreamTokenEnc,
            manifest: DIAG_MANIFEST,
            allowed_capabilities: ['session:summary', 'theme:read', 'window:title'],
            granted_permissions: ['*'],
          },
        ],
        rowCount: 1,
      };
    }

    if (sql.includes('SELECT role_name FROM user_roles')) {
      return { rows: roles.map((r) => ({ role_name: r })), rowCount: roles.length };
    }

    if (sql.includes('INSERT INTO business_session_bindings')) {
      const appId = String(params[2] ?? '');
      return {
        rows: [{ id: appId === DIAGNOSTICS_APP_ID ? DIAG_BINDING_ID : PM_BINDING_ID }],
        rowCount: 1,
      };
    }

    if (sql.includes('DELETE FROM business_session_bindings')) {
      deletedBindingId = String(params[0] ?? '');
      return { rows: [], rowCount: 1 };
    }

    if (sql.includes('FROM business_session_bindings b') && sql.includes('INNER JOIN session_families f')) {
      const bid = String(params[0] ?? '');
      if (bid !== DIAG_BINDING_ID || deletedBindingId === bid) {
        return { rows: [], rowCount: 0 };
      }
      return {
        rows: [
          {
            binding_id: DIAG_BINDING_ID,
            family_id: FAMILY_ID,
            session_id: SESSION_ID,
            user_id: USER_ID,
            locked_at: lockedAt,
            expires_at: new Date(Date.now() + 3_600_000),
            upstream_token_enc: upstreamTokenEnc,
            login: 'dev1',
            external_login: 'ent_dev1',
            display_name: '联调工程师',
            auth_realm: ENTERPRISE_REALM,
            manifest: DIAG_MANIFEST,
            allowed_capabilities: ['session:summary', 'theme:read'],
            granted_permissions: ['*'],
            roles,
          },
        ],
        rowCount: 1,
      };
    }

    if (sql.includes('FROM app_grants g') && sql.includes("g.app_id = 'production.management'")) {
      return hasPmGrant
        ? { rows: [{ app_id: 'production.management' }], rowCount: 1 }
        : { rows: [], rowCount: 0 };
    }

    if (sql.includes('FROM business_session_bindings') && sql.includes("app_id = 'production.management'")) {
      return { rows: [{ id: PM_BINDING_ID }], rowCount: 1 };
    }

    if (sql.includes('FROM app_grants g') && sql.includes('ORDER BY a.id ASC')) {
      const rows = [
        {
          app_id: DIAGNOSTICS_APP_ID,
          enabled: true,
          manifest: DIAG_MANIFEST,
          allowed_capabilities: ['session:summary', 'theme:read'],
          granted_permissions: ['*'],
        },
        ...(hasPmGrant
          ? [
              {
                app_id: 'production.management',
                enabled: true,
                manifest: PM_MANIFEST,
                allowed_capabilities: ['session:summary'],
                granted_permissions: ['pm:engineering:list'],
              },
            ]
          : []),
      ];
      return { rows, rowCount: rows.length };
    }

    if (sql.includes('INSERT INTO audit_events')) {
      return { rows: [], rowCount: 1 };
    }

    return { rows: [], rowCount: 0 };
  });

  const pool = {
    query,
    connect: vi.fn(async () => ({
      query,
      release: vi.fn(),
    })),
    end: vi.fn(async () => {}),
  } as unknown as Pool;

  return { pool, query };
}

describe('platform-api /api/v1/diagnostics/* control plane', () => {
  let mockUpstreamServer: http.Server;
  let mockBaseUrl = '';
  let lastTraceRequestUrl = '';
  let lastProbePayload: Record<string, unknown> | null = null;

  beforeAll(async () => {
    mockUpstreamServer = http.createServer((req: IncomingMessage, res: ServerResponse) => {
      const url = req.url ?? '';
      const chunks: Buffer[] = [];
      req.on('data', (c) => chunks.push(Buffer.from(c)));
      req.on('end', () => {
        const rawBody = Buffer.concat(chunks).toString('utf8');
        // Enterprise identity endpoint
        if (url === '/wg-api/system/user/getInfo') {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ code: 200, data: { user: { userName: 'ent_dev1' } } }));
          return;
        }
        // production-api internal traces endpoint
        if (url.startsWith('/api/v1/internal/diagnostics/traces')) {
          lastTraceRequestUrl = url;
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              service: 'production-api',
              enterprise: {
                configured: true,
                pmBaseUrl: `${mockBaseUrl}/wg-api`,
                systemBaseUrl: `${mockBaseUrl}/wg-api`,
                resourceBaseUrl: `${mockBaseUrl}/wg-api`,
                appIdConfigured: true,
                clientIdConfigured: false,
                requestTimeoutMs: 15000,
                streamTimeoutMs: 60000,
              },
              totalBuffered: 2,
              traces: [
                {
                  id: 'trace-1',
                  timestamp: new Date().toISOString(),
                  requestId: 'req-trace-001',
                  actorLogin: 'dev1',
                  domain: 'pm',
                  method: 'POST',
                  extPath: '/api/v1/ext/pm/workbench/calendar',
                  upstreamPath: '/sw-pm/workbench/calendar',
                  forwardedHeaderNames: ['appid', 'authorization'],
                  appIdConfigured: true,
                  clientIdConfigured: false,
                  requestBodyBytes: 2,
                  upstreamStatus: 200,
                  upstreamCode: 500,
                  statusCode: 502,
                  errorCode: 'UPSTREAM_BUSINESS_ERROR',
                  upstreamMessage: '服务器内部错误，请联系管理员。',
                  durationMs: 25,
                  outcome: 'upstream_error',
                  source: 'proxy',
                },
              ],
            })
          );
          return;
        }
        // production-api internal public-docs-check
        if (url === '/api/v1/internal/diagnostics/public-docs-check') {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              domain: 'pm',
              upstreamPath: '/sw-pm/v3/api-docs',
              reachable: true,
              statusCode: 200,
              durationMs: 12,
              title: '项目管理',
              pathCount: 162,
              errorMessage: null,
            })
          );
          return;
        }
        // production-api internal probe
        if (url === '/api/v1/internal/diagnostics/probe') {
          const payload = JSON.parse(rawBody) as Record<string, unknown>;
          lastProbePayload = payload;
          const isCalendar = payload.extPath === '/api/v1/ext/pm/workbench/calendar';
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(
            JSON.stringify({
              requestId: isCalendar ? 'req-cal-500' : 'req-hello-200',
              ok: !isCalendar,
              domain: 'pm',
              method: payload.method,
              extPath: payload.extPath,
              upstreamPath: isCalendar ? '/sw-pm/workbench/calendar' : '/sw-pm/hello/',
              forwardedHeaderNames: ['appid', 'authorization'],
              appIdConfigured: true,
              clientIdConfigured: false,
              upstreamStatus: 200,
              upstreamCode: isCalendar ? 500 : 200,
              statusCode: isCalendar ? 502 : 200,
              errorCode: isCalendar ? 'UPSTREAM_BUSINESS_ERROR' : null,
              upstreamMessage: isCalendar ? '服务器内部错误，请联系管理员。' : null,
              durationMs: 18,
              responsePreview: isCalendar
                ? JSON.stringify({ code: 500, msg: '服务器内部错误，请联系管理员。' })
                : JSON.stringify({ code: 200, data: 'hello' }),
            })
          );
          return;
        }
        res.statusCode = 404;
        res.end();
      });
    });

    await new Promise<void>((resolve) => mockUpstreamServer.listen(0, '127.0.0.1', resolve));
    const addr = mockUpstreamServer.address() as AddressInfo;
    mockBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      mockUpstreamServer.close((err) => (err ? reject(err) : resolve()))
    );
  });

  beforeEach(() => {
    lastTraceRequestUrl = '';
    lastProbePayload = null;
  });

  function makeConfig(overrides: Partial<PlatformApiConfig> = {}): PlatformApiConfig {
    const { publicKey } = crypto.generateKeyPairSync('rsa', { modulusLength: 2048 });
    return {
      enterprise: {
        baseUrl: `${mockBaseUrl}/wg-api`,
        tenantId: '000000',
        appId: 'enterprise-app-01',
        publicKey,
        realm: ENTERPRISE_REALM,
      },
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3001,
      databaseUrl: 'postgresql://offline:offline@127.0.0.1:5432/offline_diag_test',
      sessionTtlMs: 8 * 3_600_000,
      sessionCookieName: 'swhi_dev_session',
      cookieSecure: false,
      csrfSecret: CSRF_SECRET,
      serviceCredentials: new Map([
        [
          'production-svc',
          {
            id: 'production-svc',
            appId: 'production.management',
            audienceOrigin: PM_ORIGIN,
            secretHash: sha256Hex('s'.repeat(40)),
            allowEnterpriseUpstreamToken: true,
          },
        ],
      ]),
      remoteProviders: [],
      trustedOrigins: [SYSTEM_ORIGIN],
      allowedAppOrigins: [PM_ORIGIN, DIAG_ORIGIN],
      businessTimezone: 'Asia/Shanghai',
      loginRateLimitMax: 10,
      loginRateLimitWindowMs: 60_000,
      appFactoryPublisherServiceId: 'factory.publisher',
      appFactoryInternalUrl: null,
      appFactoryInternalToken: null,
      diagnosticsEnabled: true,
      diagnosticsOrigin: DIAG_ORIGIN,
      diagnosticsSessionCookieName: 'swhi_diagnostics_session',
      productionDiagnosticsUrl: mockBaseUrl,
      productionDiagnosticsToken: PROVIDER_TOKEN,
      ...overrides,
    };
  }

  it('fails closed with 404 on every diagnostics route when DIAGNOSTICS_ENABLED is false', async () => {
    const { pool } = makeFakePool({});
    const instance = buildPlatformApiApp({
      config: makeConfig({ diagnosticsEnabled: false }),
      pool,
      logger: false,
    });
    try {
      const meRes = await instance.app.inject({ method: 'GET', url: '/api/v1/diagnostics/auth/me' });
      expect(meRes.statusCode).toBe(404);

      const ovRes = await instance.app.inject({ method: 'GET', url: '/api/v1/diagnostics/overview' });
      expect(ovRes.statusCode).toBe(404);

      const trRes = await instance.app.inject({ method: 'GET', url: '/api/v1/diagnostics/traces' });
      expect(trRes.statusCode).toBe(404);

      const chkRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/connectivity-check',
        headers: { origin: DIAG_ORIGIN },
      });
      expect(chkRes.statusCode).toBe(404);
    } finally {
      await instance.close();
    }
  });

  it('enforces exact Origin, CSRF, lock-screen (423), and user scope isolation with zero secret leakage', async () => {
    const { pool } = makeFakePool({ roles: ['employee'] });
    const instance = buildPlatformApiApp({
      config: makeConfig(),
      pool,
      logger: false,
    });
    try {
      // 1. System origin MUST be rejected on diagnostics redeem-ticket
      const badOrigin = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/auth/redeem-ticket',
        headers: { origin: SYSTEM_ORIGIN },
        payload: { ticket: 'valid-launch-ticket-0123456789abcdef' },
      });
      expect(badOrigin.statusCode).toBe(403);

      // 2. Correct diagnostics origin redeems ticket once and rejects replay
      const redeem = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/auth/redeem-ticket',
        headers: { origin: DIAG_ORIGIN },
        payload: { ticket: 'valid-launch-ticket-0123456789abcdef' },
      });
      expect(redeem.statusCode).toBe(200);
      const cookiePair = redeem.headers['set-cookie']!.toString().split(';')[0]!;
      const csrfToken = redeem.json().csrfToken as string;
      expect(redeem.body).not.toContain(SECRET_UPSTREAM_TOKEN);

      const replay = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/auth/redeem-ticket',
        headers: { origin: DIAG_ORIGIN },
        payload: { ticket: 'valid-launch-ticket-0123456789abcdef' },
      });
      expect(replay.statusCode).toBe(401);

      // 3. Non-admin requesting scope=all is FORCED to scope=self
      const tracesRes = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/traces?scope=all',
        headers: { cookie: cookiePair },
      });
      expect(tracesRes.statusCode).toBe(200);
      expect(tracesRes.json()).toMatchObject({
        effectiveScope: 'self',
        canViewAll: false,
        totalBuffered: 2,
      });
      expect(lastTraceRequestUrl).toContain('scope=self');
      expect(lastTraceRequestUrl).toContain(`userId=${USER_ID}`);
      expect(tracesRes.body).not.toContain(SECRET_UPSTREAM_TOKEN);
      expect(tracesRes.body).not.toContain(PROVIDER_TOKEN);

      // 4. Mutation without CSRF -> 403
      const noCsrf = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/connectivity-check',
        headers: { origin: DIAG_ORIGIN, cookie: cookiePair },
      });
      expect(noCsrf.statusCode).toBe(403);

      // 5. Layered connectivity check diagnoses sw-pm business error cleanly without leaking secrets
      const checkRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/connectivity-check',
        headers: {
          origin: DIAG_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
        },
      });
      expect(checkRes.statusCode).toBe(200);
      expect(checkRes.body).not.toContain(SECRET_UPSTREAM_TOKEN);
      expect(checkRes.body).not.toContain(PROVIDER_TOKEN);
      expect(checkRes.body).not.toContain(CSRF_SECRET);
      const checkJson = checkRes.json();
      expect(checkJson.overallStatus).toBe('degraded');
      expect(checkJson.diagnosis).toContain('sw-pm');
      expect(checkJson.stages).toHaveLength(6);

      // 6. Execute allowlisted probe via platform-api -> production-api
      const probeRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/probes/run',
        headers: {
          origin: DIAG_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
        },
        payload: {
          method: 'GET',
          extPath: '/api/v1/ext/pm/hello/',
        },
      });
      expect(probeRes.statusCode).toBe(200);
      expect(probeRes.json()).toMatchObject({
        ok: true,
        upstreamPath: '/sw-pm/hello/',
        upstreamCode: 200,
      });
      expect(lastProbePayload).toMatchObject({
        actorUserId: USER_ID,
        platformBusinessSessionId: PM_BINDING_ID,
        method: 'GET',
        extPath: '/api/v1/ext/pm/hello/',
      });
      expect(probeRes.body).not.toContain(SECRET_UPSTREAM_TOKEN);

      // 7. Logout invalidates diagnostics binding
      const logoutRes = await instance.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/auth/logout',
        headers: {
          origin: DIAG_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
        },
      });
      expect(logoutRes.statusCode).toBe(200);

      const afterLogout = await instance.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/overview',
        headers: { cookie: cookiePair },
      });
      expect(afterLogout.statusCode).toBe(401);
    } finally {
      await instance.close();
    }
  });

  it('allows platform_admin scope=all and blocks locked sessions with 423', async () => {
    const adminCookie = `swhi_diagnostics_session=${signDiagnosticsCookie(CSRF_SECRET, DIAG_BINDING_ID)}`;
    const adminCsrf = deriveDiagnosticsCsrfToken(CSRF_SECRET, DIAG_BINDING_ID);

    // Admin unlocked -> scope=all allowed
    const adminUnlocked = buildPlatformApiApp({
      config: makeConfig(),
      pool: makeFakePool({ roles: ['platform_admin'] }).pool,
      logger: false,
    });
    try {
      const res = await adminUnlocked.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/traces?scope=all',
        headers: { cookie: adminCookie },
      });
      expect(res.statusCode).toBe(200);
      expect(res.json()).toMatchObject({ effectiveScope: 'all', canViewAll: true });
      expect(lastTraceRequestUrl).toContain('scope=all');

      const ov = await adminUnlocked.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/overview',
        headers: { cookie: adminCookie },
      });
      expect(ov.statusCode).toBe(200);
      expect(ov.json().enterprise).toMatchObject({
        configured: true,
        hasUpstreamToken: true,
        tokenDecryptable: true,
      });
      expect(ov.body).not.toContain(SECRET_UPSTREAM_TOKEN);
    } finally {
      await adminUnlocked.close();
    }

    // Locked session -> 423 on overview & probes, locked:true on auth/me
    const lockedApp = buildPlatformApiApp({
      config: makeConfig(),
      pool: makeFakePool({ roles: ['platform_admin'], locked: true }).pool,
      logger: false,
    });
    try {
      const me = await lockedApp.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/auth/me',
        headers: { cookie: adminCookie },
      });
      expect(me.statusCode).toBe(200);
      expect(me.json()).toEqual({ authenticated: false, locked: true });

      const ov = await lockedApp.app.inject({
        method: 'GET',
        url: '/api/v1/diagnostics/overview',
        headers: { cookie: adminCookie },
      });
      expect(ov.statusCode).toBe(423);

      const chk = await lockedApp.app.inject({
        method: 'POST',
        url: '/api/v1/diagnostics/connectivity-check',
        headers: { origin: DIAG_ORIGIN, cookie: adminCookie, 'x-csrf-token': adminCsrf },
      });
      expect(chk.statusCode).toBe(423);
    } finally {
      await lockedApp.close();
    }
  });
});
