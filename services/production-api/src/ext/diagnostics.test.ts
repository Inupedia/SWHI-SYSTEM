import http, { type IncomingMessage, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { ProductionApiConfig } from '../config/env.js';
import { EnterpriseProxyTraceBuffer, redactJsonPreview, sanitizeExtPathForTrace } from './trace-buffer.js';
import { validateSafeDiagnosticProbe } from './diagnostics-probe.js';

const AUDIENCE_ORIGIN = 'http://127.0.0.1:5177';
const PROVIDER_TOKEN = 'p'.repeat(40);
const SERVICE_SECRET = 's'.repeat(40);
const SECRET_BEARER = 'TOP_SECRET_ENTERPRISE_BEARER_TOKEN_DO_NOT_LEAK';

function makeFakePool() {
  const sessions = new Map<string, Record<string, unknown>>();

  return {
    query: vi.fn(async (sql: string, params: unknown[] = []) => {
      if (sql.includes('INSERT INTO pm_business_sessions')) {
        const tokenHash = String(params[1] ?? '');
        sessions.set(tokenHash, {
          id: params[0],
          platform_business_session_id: params[2],
          user_id: params[3],
          user_login: params[4],
          user_display_name: params[5],
          user_roles: JSON.parse(String(params[6] ?? '[]')),
          granted_capabilities: JSON.parse(String(params[7] ?? '[]')),
          expires_at: params[8],
          last_verified_at: new Date(),
          revoked_at: null,
        });
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('FROM pm_business_sessions') && sql.includes('WHERE token_hash = $1')) {
        const row = sessions.get(String(params[0] ?? ''));
        if (!row || row.revoked_at) return { rows: [], rowCount: 0 };
        return { rows: [row], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    }),
  } as unknown as Pool;
}

describe('EnterpriseProxyTraceBuffer & diagnostics probe security', () => {
  it('redacts sensitive query params and JSON preview secrets and enforces user isolation', () => {
    expect(sanitizeExtPathForTrace('/api/v1/ext/system/user/list?pageNum=1&token=abc123&secretKey=xyz')).toBe(
      '/api/v1/ext/system/user/list?pageNum=1&token=%5BREDACTED%5D&secretKey=%5BREDACTED%5D'
    );

    const preview = redactJsonPreview({
      code: 200,
      data: {
        accessToken: SECRET_BEARER,
        password: 'pw',
        userName: 'alice',
      },
    });
    expect(preview).toContain('"[REDACTED]"');
    expect(preview).toContain('"alice"');
    expect(preview).not.toContain(SECRET_BEARER);
    expect(preview).not.toContain('"pw"');

    const buf = new EnterpriseProxyTraceBuffer(10);
    buf.record({
      requestId: 'req-a',
      actorUserId: 'user-a',
      actorLogin: 'alice',
      domain: 'pm',
      method: 'POST',
      extPath: '/api/v1/ext/pm/workbench/calendar',
      upstreamPath: '/sw-pm/workbench/calendar',
      forwardedHeaderNames: ['Authorization', 'AppId'],
      appIdConfigured: true,
      clientIdConfigured: false,
      requestBodyBytes: 2,
      upstreamStatus: 200,
      upstreamCode: 500,
      statusCode: 502,
      errorCode: 'UPSTREAM_BUSINESS_ERROR',
      upstreamMessage: '服务器内部错误',
      durationMs: 42,
      outcome: 'upstream_error',
      source: 'proxy',
    });
    buf.record({
      requestId: 'req-b',
      actorUserId: 'user-b',
      actorLogin: 'bob',
      domain: 'system',
      method: 'GET',
      extPath: '/api/v1/ext/system/user/getInfo',
      upstreamPath: '/system/user/getInfo',
      forwardedHeaderNames: ['authorization'],
      appIdConfigured: true,
      clientIdConfigured: false,
      requestBodyBytes: 0,
      upstreamStatus: 200,
      upstreamCode: 200,
      statusCode: 200,
      errorCode: null,
      upstreamMessage: null,
      durationMs: 18,
      outcome: 'success',
      source: 'proxy',
    });

    const aliceOnly = buf.query({ userId: 'user-a', scope: 'self' });
    expect(aliceOnly).toHaveLength(1);
    expect(aliceOnly[0]?.requestId).toBe('req-a');
    expect(aliceOnly[0]?.forwardedHeaderNames).toEqual(['appid', 'authorization']);

    const allTraces = buf.query({ scope: 'all' });
    expect(allTraces).toHaveLength(2);
  });

  it('rejects mutating and SSRF diagnostic probes while allowing read-only query probes', () => {
    const enterprise = {
      pmBaseUrl: 'http://127.0.0.1:9999/wg-api',
      systemBaseUrl: 'http://127.0.0.1:9999/wg-api',
      resourceBaseUrl: 'http://127.0.0.1:9999/wg-api',
      appId: 'app-1',
      clientId: null,
      requestTimeoutMs: 5000,
      streamTimeoutMs: 10000,
      maxUploadBytes: 1024,
      tokenCacheTtlMs: 5000,
      tokenCacheMaxEntries: 100,
    };

    expect(validateSafeDiagnosticProbe('GET', '/api/v1/ext/pm/hello/', enterprise).ok).toBe(true);
    expect(validateSafeDiagnosticProbe('POST', '/api/v1/ext/pm/workbench/calendar', enterprise).ok).toBe(true);
    expect(validateSafeDiagnosticProbe('POST', '/api/v1/ext/pm/engineering/v1/page', enterprise).ok).toBe(true);

    // Mutating probes MUST be rejected
    expect(validateSafeDiagnosticProbe('POST', '/api/v1/ext/pm/engineering/v1/add', enterprise)).toMatchObject({
      ok: false,
      statusCode: 403,
      code: 'PROBE_ROUTE_NOT_ALLOWED',
    });
    expect(validateSafeDiagnosticProbe('DELETE', '/api/v1/ext/pm/project/v1/delete', enterprise)).toMatchObject({
      ok: false,
      statusCode: 403,
      code: 'PROBE_METHOD_NOT_ALLOWED',
    });
    expect(validateSafeDiagnosticProbe('GET', '/api/v1/ext/pm/../auth/login', enterprise)).toMatchObject({
      ok: false,
      statusCode: 400,
      code: 'INVALID_UPSTREAM_PATH',
    });
    expect(validateSafeDiagnosticProbe('GET', '/api/v1/ext/resource/oss/download/123', enterprise)).toMatchObject({
      ok: false,
      statusCode: 403,
      code: 'PROBE_ROUTE_NOT_ALLOWED',
    });
  });
});

describe('production-api internal diagnostics routes (dual-gate & trace capture)', () => {
  let upstreamServer: http.Server;
  let upstreamBaseUrl = '';
  let upstreamHandler: (req: IncomingMessage, res: ServerResponse) => void;

  beforeAll(async () => {
    upstreamHandler = (_req, res) => {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ code: 200, data: { ok: true } }));
    };
    upstreamServer = http.createServer((req, res) => upstreamHandler(req, res));
    await new Promise<void>((resolve) => upstreamServer.listen(0, '127.0.0.1', resolve));
    const addr = upstreamServer.address() as AddressInfo;
    upstreamBaseUrl = `http://127.0.0.1:${addr.port}/wg-api`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) =>
      upstreamServer.close((err) => (err ? reject(err) : resolve()))
    );
  });

  beforeEach(() => {
    upstreamHandler = (_req, res) => {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ code: 200, data: { ok: true } }));
    };
  });

  function makeConfig(diagnosticsEnabled: boolean): ProductionApiConfig {
    return {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 0,
      databaseUrl: 'postgres://localhost/test',
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'production.management',
      serviceSecret: SERVICE_SECRET,
      appId: 'production.management',
      audienceOrigin: AUDIENCE_ORIGIN,
      providerToken: PROVIDER_TOKEN,
      sessionCookieName: 'swhi_production_session',
      trustedOrigins: [AUDIENCE_ORIGIN],
      statusRevalidateMs: 60_000,
      diagnosticsEnabled,
      enterprise: {
        pmBaseUrl: upstreamBaseUrl,
        systemBaseUrl: upstreamBaseUrl,
        resourceBaseUrl: upstreamBaseUrl,
        appId: 'ent-app-01',
        clientId: null,
        requestTimeoutMs: 5_000,
        streamTimeoutMs: 10_000,
        maxUploadBytes: 64 * 1024,
        tokenCacheTtlMs: 5_000,
        tokenCacheMaxEntries: 64,
      },
    };
  }

  function makePlatformClient(): PlatformAuthClient {
    return {
      redeemLaunchTicket: vi.fn(async () => ({
        businessSessionId: '22222222-2222-4222-8222-222222222222',
        user: { id: '11111111-1111-4111-8111-111111111111', login: 'dev1', displayName: '联调开发', roles: ['employee'] },
        grantedCapabilities: ['session:summary'],
        sessionExpiresAt: new Date(Date.now() + 600_000).toISOString(),
      })),
      checkBusinessSessionStatus: vi.fn(async () => ({ status: 'active' as const })),
      getBusinessSessionUpstreamToken: vi.fn(async () => ({
        ok: true as const,
        accessToken: SECRET_BEARER,
        expiresAt: new Date(Date.now() + 600_000).toISOString(),
        enterpriseRealm: 'enterprise:test',
      })),
    };
  }

  it('fails closed with 404 when DIAGNOSTICS_ENABLED is false', async () => {
    const app = await buildApp({
      pool: makeFakePool(),
      config: makeConfig(false),
      platformClient: makePlatformClient(),
      logger: false,
    });
    try {
      const res = await app.inject({
        method: 'GET',
        url: '/api/v1/internal/diagnostics/traces?scope=all',
        headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
      });
      expect(res.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });

  it('captures live /api/v1/ext/* failures in traces and executes allowlisted probes without leaking tokens', async () => {
    const app = await buildApp({
      pool: makeFakePool(),
      config: makeConfig(true),
      platformClient: makePlatformClient(),
      logger: false,
    });
    try {
      // Unauthenticated call -> 401
      const noAuth = await app.inject({
        method: 'GET',
        url: '/api/v1/internal/diagnostics/traces?scope=all',
      });
      expect(noAuth.statusCode).toBe(401);

      // 1. Trigger a real /api/v1/ext/pm/workbench/calendar call that receives RuoYi 500
      const redeem = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/redeem-ticket',
        headers: { origin: AUDIENCE_ORIGIN },
        payload: { ticket: 't'.repeat(40) },
      });
      expect(redeem.statusCode).toBe(200);
      const cookiePair = redeem.headers['set-cookie']!.toString().split(';')[0]!;
      const csrfToken = redeem.json().csrfToken as string;

      upstreamHandler = (req, res) => {
        if (req.url === '/wg-api/sw-pm/v3/api-docs') {
          res.statusCode = 200;
          res.setHeader('content-type', 'application/json');
          res.end(JSON.stringify({ info: { title: '项目管理' }, paths: { '/sw-pm/hello/': {} } }));
          return;
        }
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 500, msg: '服务器内部错误，请联系管理员。' }));
      };

      const extRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ext/pm/workbench/calendar',
        headers: {
          origin: AUDIENCE_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
          'content-type': 'application/json',
        },
        payload: {},
      });
      expect(extRes.statusCode).toBe(502);

      // 2. Query traces for user-1 -> should contain the sanitized 502 entry without any token
      const traceRes = await app.inject({
        method: 'GET',
        url: '/api/v1/internal/diagnostics/traces?userId=11111111-1111-4111-8111-111111111111&scope=self',
        headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
      });
      expect(traceRes.statusCode).toBe(200);
      expect(traceRes.body).not.toContain(SECRET_BEARER);
      expect(traceRes.body).not.toContain(SERVICE_SECRET);
      const traceBody = traceRes.json();
      expect(traceBody.traces).toHaveLength(1);
      expect(traceBody.traces[0]).toMatchObject({
        domain: 'pm',
        method: 'POST',
        upstreamPath: '/sw-pm/workbench/calendar',
        upstreamStatus: 200,
        upstreamCode: 500,
        statusCode: 502,
        errorCode: 'UPSTREAM_BUSINESS_ERROR',
        upstreamMessage: '服务器内部错误，请联系管理员。',
        outcome: 'upstream_error',
        source: 'proxy',
      });
      expect(traceBody.traces[0].forwardedHeaderNames).toContain('appid');
      expect(traceBody.traces[0].forwardedHeaderNames).toContain('authorization');

      // 3. Execute an authenticated allowlisted probe & public docs check
      const probeRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/diagnostics/probe',
        headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
        payload: {
          actorUserId: '11111111-1111-4111-8111-111111111111',
          actorLogin: 'dev1',
          platformBusinessSessionId: '22222222-2222-4222-8222-222222222222',
          method: 'POST',
          extPath: '/api/v1/ext/pm/engineering/v1/page',
          body: { pageNum: 1, pageSize: 10 },
        },
      });
      expect(probeRes.statusCode).toBe(200);
      expect(probeRes.body).not.toContain(SECRET_BEARER);
      expect(probeRes.json()).toMatchObject({
        ok: false,
        domain: 'pm',
        upstreamPath: '/sw-pm/engineering/v1/page',
        upstreamStatus: 200,
        upstreamCode: 500,
        statusCode: 502,
        errorCode: 'UPSTREAM_BUSINESS_ERROR',
      });

      const docsRes = await app.inject({
        method: 'POST',
        url: '/api/v1/internal/diagnostics/public-docs-check',
        headers: { authorization: `Bearer ${PROVIDER_TOKEN}` },
        payload: { domain: 'pm' },
      });
      expect(docsRes.statusCode).toBe(200);
      expect(docsRes.json()).toMatchObject({
        domain: 'pm',
        upstreamPath: '/sw-pm/v3/api-docs',
        reachable: true,
        statusCode: 200,
        title: '项目管理',
        pathCount: 1,
      });
    } finally {
      await app.close();
    }
  });
});
