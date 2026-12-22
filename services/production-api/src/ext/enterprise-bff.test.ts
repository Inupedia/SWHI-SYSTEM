import { randomBytes } from 'node:crypto';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { Writable } from 'node:stream';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { buildApp } from '../app.js';
import {
  createPlatformAuthClient,
  type PlatformAuthClient,
  type UpstreamTokenResult,
} from '../auth/platform-client.js';
import { loadConfig, type ProductionApiConfig } from '../config/env.js';
import { parseJsonWithSafeInt64, stringifyUnsafeJsonIntegers } from './json-int64.js';
import { parseAndAuthorizeExtRequest } from './policy.js';
import { UpstreamTokenCache } from './token-cache.js';

interface CapturedUpstreamRequest {
  method: string;
  url: string;
  headers: http.IncomingHttpHeaders;
  body: Buffer;
}

const AUDIENCE_ORIGIN = 'http://127.0.0.1:3082';
const SERVICE_SECRET = 's'.repeat(40);
const PROVIDER_TOKEN = 'p'.repeat(40);
const LAUNCH_TICKET = 't'.repeat(40);
const BUSINESS_SESSION_ID = '22222222-2222-4222-8222-222222222222';
const ENTERPRISE_REALM = 'enterprise:mock-realm-digest';

function makeFakePool() {
  const sessions = new Map<string, Record<string, unknown>>();
  const query = vi.fn(async (sql: string, params?: unknown[]) => {
    if (sql.trim() === 'SELECT 1') return { rows: [{ '?column?': 1 }] };
    if (sql.includes('INSERT INTO pm_business_sessions')) {
      const tokenHash = String(params?.[1] ?? '');
      sessions.set(tokenHash, {
        id: params?.[0],
        platform_business_session_id: params?.[2],
        user_id: params?.[3],
        user_login: params?.[4],
        user_display_name: params?.[5],
        user_roles: JSON.parse(String(params?.[6] ?? '[]')),
        granted_capabilities: JSON.parse(String(params?.[7] ?? '[]')),
        expires_at: params?.[8],
        last_verified_at: new Date(),
        revoked: false,
      });
      return { rows: [] };
    }
    if (sql.includes('FROM pm_business_sessions')) {
      const tokenHash = String(params?.[0] ?? '');
      const row = sessions.get(tokenHash);
      if (!row || row.revoked) return { rows: [] };
      return { rows: [row] };
    }
    if (sql.includes('UPDATE pm_business_sessions SET revoked_at')) {
      const key = String(params?.[0] ?? '');
      for (const [hash, row] of sessions.entries()) {
        if (hash === key || row.id === key) {
          row.revoked = true;
          return { rows: [{ platform_business_session_id: row.platform_business_session_id }] };
        }
      }
      return { rows: [] };
    }
    if (sql.includes('UPDATE pm_business_sessions')) return { rows: [] };
    if (sql.includes('INSERT INTO pm_platform_users')) return { rows: [] };
    if (sql.includes('INSERT INTO pm_audit_events')) return { rows: [] };
    if (sql.includes('COUNT(*)::text AS total FROM pm_projects')) {
      return { rows: [{ total: '0' }] };
    }
    if (sql.includes('FROM pm_projects p')) return { rows: [] };
    return { rows: [] };
  });
  return { query } as unknown as Pool;
}

describe('ADR-023: Snowflake int64 JSON lexical state machine', () => {
  it('converts positive and negative integers outside IEEE-754 safe range without corrupting strings, escapes, or floats', () => {
    const raw =
      '{' +
      '"id":1901234567890123456,' +
      '"negId":-1901234567890123456,' +
      '"aboveMax":9007199254740992,' +
      '"belowMin":-9007199254740992,' +
      '"exactMax":9007199254740991,' +
      '"exactMin":-9007199254740991,' +
      '"floatNum":1901234567890123456.5,' +
      '"sciNum":1e20,' +
      '"zero":0,' +
      '"negZero":-0,' +
      '"textWithId":"raw 1901234567890123456 and \\"1901234567890123456\\"",' +
      '"escapedSlash":"ends-with-slash\\\\",' +
      '"afterSlashId":1901234567890123457,' +
      '"nested":{"rows":[{"ids":[1901234567890123458,-1901234567890123459,42,9007199254740991]}]}' +
      '}';

    const parsed = parseJsonWithSafeInt64(raw) as Record<string, unknown>;
    expect(parsed.id).toBe('1901234567890123456');
    expect(parsed.negId).toBe('-1901234567890123456');
    expect(parsed.aboveMax).toBe('9007199254740992');
    expect(parsed.belowMin).toBe('-9007199254740992');
    expect(parsed.exactMax).toBe(9007199254740991);
    expect(typeof parsed.exactMax).toBe('number');
    expect(parsed.exactMin).toBe(-9007199254740991);
    expect(typeof parsed.exactMin).toBe('number');
    expect(typeof parsed.floatNum).toBe('number');
    expect(typeof parsed.sciNum).toBe('number');
    expect(parsed.zero).toBe(0);
    expect(parsed.textWithId).toBe('raw 1901234567890123456 and "1901234567890123456"');
    expect(parsed.escapedSlash).toBe('ends-with-slash\\');
    expect(parsed.afterSlashId).toBe('1901234567890123457');
    expect(parsed.nested).toEqual({
      rows: [{ ids: ['1901234567890123458', '-1901234567890123459', 42, 9007199254740991] }],
    });
  });

  it('returns the exact same string reference when no unsafe integers exist', () => {
    const safeJson = '{"code":200,"rows":[{"id":12345,"name":"safe 1901234567890123456"}]}';
    expect(stringifyUnsafeJsonIntegers(safeJson)).toBe(safeJson);
  });
});

describe('ADR-023: UpstreamTokenCache & production-api enterprise env config', () => {
  it('enforces TTL <= 15s cap, bounded capacity, and dual-index eviction', () => {
    let clock = 1_000_000;
    const cache = new UpstreamTokenCache({
      ttlMs: 60_000, // must clamp to 15_000
      maxEntries: 2,
      now: () => clock,
    });
    const futureIso = new Date(clock + 3_600_000).toISOString();

    cache.set('s1', {
      accessToken: 'tok-1',
      expiresAt: futureIso,
      enterpriseRealm: ENTERPRISE_REALM,
      sessionTokenHash: 'hash-1',
    });
    cache.set('s2', {
      accessToken: 'tok-2',
      expiresAt: futureIso,
      enterpriseRealm: ENTERPRISE_REALM,
      sessionTokenHash: 'hash-2',
    });
    expect(cache.size).toBe(2);

    // Capacity bound evicts oldest (s1)
    cache.set('s3', {
      accessToken: 'tok-3',
      expiresAt: futureIso,
      enterpriseRealm: ENTERPRISE_REALM,
      sessionTokenHash: 'hash-3',
    });
    expect(cache.size).toBe(2);
    expect(cache.get('s1')).toBeNull();
    expect(cache.get('s2')?.accessToken).toBe('tok-2');

    // Dual-index eviction by sessionTokenHash
    cache.deleteByTokenHash('hash-2');
    expect(cache.get('s2')).toBeNull();

    // TTL clamped to 15s
    clock += 14_999;
    expect(cache.get('s3')?.accessToken).toBe('tok-3');
    clock += 1;
    expect(cache.get('s3')).toBeNull();
  });

  it('supports ENTERPRISE_BASE_URL fallback and per-service URL overrides in loadConfig', () => {
    const baseEnv: NodeJS.ProcessEnv = {
      NODE_ENV: 'development',
      DATABASE_URL: 'postgresql://test:test@127.0.0.1:5432/swhi_production_test',
      SWHI_SERVICE_SECRET: SERVICE_SECRET,
      PROVIDER_TOKEN,
      SWHI_AUDIENCE_ORIGIN: AUDIENCE_ORIGIN,
    };

    // No enterprise config -> enterprise is null (local dev & offline OpenAPI unaffected)
    expect(loadConfig(baseEnv).enterprise).toBeNull();

    // Shared ENTERPRISE_BASE_URL + selective override for resource
    const configured = loadConfig({
      ...baseEnv,
      ENTERPRISE_BASE_URL: 'http://127.0.0.1:9000/gw/',
      ENTERPRISE_RESOURCE_BASE_URL: 'http://127.0.0.1:9001/',
      ENTERPRISE_APP_ID: 'swhi-pc',
      ENTERPRISE_CLIENT_ID: 'pc-client-01',
      ENTERPRISE_TOKEN_CACHE_TTL_MS: '99999',
    });
    expect(configured.enterprise).toMatchObject({
      pmBaseUrl: 'http://127.0.0.1:9000/gw',
      systemBaseUrl: 'http://127.0.0.1:9000/gw',
      resourceBaseUrl: 'http://127.0.0.1:9001',
      appId: 'swhi-pc',
      clientId: 'pc-client-01',
      tokenCacheTtlMs: 15_000,
    });

    // Production refuses non-HTTPS enterprise base URL
    expect(() =>
      loadConfig({
        ...baseEnv,
        NODE_ENV: 'production',
        SESSION_CSRF_SECRET: 'production-csrf-secret-0123456789abcdef',
        ENTERPRISE_BASE_URL: 'http://enterprise.example.internal',
      })
    ).toThrow(/HTTPS required in production/);
  });

  it('blocks traversal, double-encoding, control chars, host injection, and unauthorized routes in policy guard', () => {
    const enterprise = {
      pmBaseUrl: 'http://127.0.0.1:18080',
      systemBaseUrl: 'http://127.0.0.1:18080',
      resourceBaseUrl: 'http://127.0.0.1:18080',
      appId: 'swhi-pc',
      clientId: null,
      requestTimeoutMs: 10_000,
      streamTimeoutMs: 30_000,
      maxUploadBytes: 1024 * 1024,
      tokenCacheTtlMs: 15_000,
      tokenCacheMaxEntries: 100,
    };

    expect(parseAndAuthorizeExtRequest('/api/v1/ext/pm/hello/', 'GET', enterprise)).toMatchObject({
      ok: true, upstreamPath: '/sw-pm/hello/',
    });
    const traversalCases = [
      '/api/v1/ext/pm/project/',
      '/api/v1/ext/pm/hello//',
      '/api/v1/ext/pm/../auth/login',
      '/api/v1/ext/pm/./project',
      '/api/v1/ext/pm/%2e%2e/auth/login',
      '/api/v1/ext/pm/%2E%2E/auth/login',
      '/api/v1/ext/pm/%252e%252e/auth/login',
      '/api/v1/ext/pm/project%2fsecret',
      '/api/v1/ext/pm/project\\secret',
      '/api/v1/ext/pm/project%5csecret',
      '/api/v1/ext/pm/project%00id',
      '/api/v1/ext/pm/project%0d%0aX-Injected:1',
      '/api/v1/ext/pm/@evil.example/steal',
      '/api/v1/ext/pm//evil.example/steal',
    ];
    for (const badPath of traversalCases) {
      const result = parseAndAuthorizeExtRequest(badPath, 'GET', enterprise);
      expect(result.ok, `Expected traversal/injection to be blocked: ${badPath}`).toBe(false);
      if (!result.ok) expect(result.statusCode).toBe(400);
    }

    const forbiddenCases: Array<[string, string]> = [
      ['POST', '/api/v1/ext/system/user'],
      ['PUT', '/api/v1/ext/system/dict/data'],
      ['DELETE', '/api/v1/ext/system/dept/1'],
      ['GET', '/api/v1/ext/system/role/list'],
      ['GET', '/api/v1/ext/system/menu/getRouters'],
      ['GET', '/api/v1/ext/system/config/list'],
      ['POST', '/api/v1/ext/auth/login'],
      ['POST', '/api/v1/ext/resource/sms/send'],
      ['POST', '/api/v1/ext/resource/mail/send'],
      ['GET', '/api/v1/ext/resource/oss/config'],
      ['PUT', '/api/v1/ext/resource/oss/config/1'],
      ['GET', '/api/v1/ext/resource/ossConfig/list'],
      ['DELETE', '/api/v1/ext/resource/oss/1901234567890123456'],
      ['PATCH', '/api/v1/ext/pm/project/v1/1'],
    ];
    for (const [method, path] of forbiddenCases) {
      const result = parseAndAuthorizeExtRequest(path, method, enterprise);
      expect(result.ok, `Expected route to be forbidden: ${method} ${path}`).toBe(false);
      if (!result.ok) {
        expect(result.statusCode).toBe(403);
        expect(result.code).toBe('UPSTREAM_ROUTE_NOT_ALLOWED');
      }
    }
  });
});

describe('ADR-023: production-api BFF proxy integration with real loopback mock upstream server', () => {
  let upstreamServer: http.Server;
  let upstreamBaseUrl: string;
  let capturedRequests: CapturedUpstreamRequest[] = [];
  let upstreamHandler: (
    req: CapturedUpstreamRequest,
    res: http.ServerResponse
  ) => void | Promise<void>;

  beforeAll(async () => {
    upstreamServer = http.createServer((req, res) => {
      const chunks: Buffer[] = [];
      req.on('data', (chunk: Buffer) => chunks.push(chunk));
      req.on('end', () => {
        const captured: CapturedUpstreamRequest = {
          method: req.method ?? 'GET',
          url: req.url ?? '/',
          headers: req.headers,
          body: Buffer.concat(chunks),
        };
        capturedRequests.push(captured);
        void Promise.resolve(upstreamHandler(captured, res)).catch(() => {
          res.statusCode = 500;
          res.end('mock upstream error');
        });
      });
    });

    await new Promise<void>((resolve) => {
      upstreamServer.listen(0, '127.0.0.1', () => resolve());
    });
    const addr = upstreamServer.address() as AddressInfo;
    upstreamBaseUrl = `http://127.0.0.1:${addr.port}`;
  });

  afterAll(async () => {
    await new Promise<void>((resolve, reject) => {
      upstreamServer.close((err) => (err ? reject(err) : resolve()));
    });
  });

  beforeEach(() => {
    capturedRequests = [];
    upstreamHandler = (_req, res) => {
      res.statusCode = 200;
      res.setHeader('content-type', 'application/json');
      res.end(JSON.stringify({ code: 200, data: { ok: true } }));
    };
  });

  function makeTestConfig(
    enterpriseOverrides?: Partial<NonNullable<ProductionApiConfig['enterprise']>> | null
  ): ProductionApiConfig {
    return {
      nodeEnv: 'test',
      host: '127.0.0.1',
      port: 3002,
      databaseUrl: 'postgresql://test:test@127.0.0.1:5432/swhi_production_test',
      platformApiInternalUrl: 'http://127.0.0.1:3001',
      serviceId: 'production.management',
      serviceSecret: SERVICE_SECRET,
      appId: 'production.management',
      audienceOrigin: AUDIENCE_ORIGIN,
      providerToken: PROVIDER_TOKEN,
      sessionCookieName: 'swhi_production_session',
      trustedOrigins: [AUDIENCE_ORIGIN],
      statusRevalidateMs: 15_000,
      enterprise:
        enterpriseOverrides === null
          ? null
          : {
              pmBaseUrl: upstreamBaseUrl,
              systemBaseUrl: upstreamBaseUrl,
              resourceBaseUrl: upstreamBaseUrl,
              appId: 'swhi-pc',
              clientId: 'client-pc-01',
              requestTimeoutMs: 5_000,
              streamTimeoutMs: 10_000,
              maxUploadBytes: 256 * 1024,
              tokenCacheTtlMs: 15_000,
              tokenCacheMaxEntries: 100,
              ...enterpriseOverrides,
            },
    };
  }

  function makeControllablePlatformClient() {
    let sessionStatus: 'active' | 'locked' | 'inactive' = 'active';
    let currentToken = 'enterprise-upstream-token-v1';

    const getBusinessSessionUpstreamToken = vi.fn(
      async (): Promise<UpstreamTokenResult> => ({
        ok: true,
        accessToken: currentToken,
        expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
        enterpriseRealm: ENTERPRISE_REALM,
      })
    );

    const client: PlatformAuthClient = {
      redeemLaunchTicket: vi.fn(async (ticket) =>
        ticket === LAUNCH_TICKET
          ? {
              verified: true as const,
              user: {
                id: '11111111-1111-4111-8111-111111111111',
                login: 'enterprise.user01',
                displayName: '测试工程师',
                roles: ['employee'],
              },
              appId: 'production.management',
              audienceOrigin: AUDIENCE_ORIGIN,
              grantedCapabilities: ['window:title', 'session:summary'],
              businessSessionId: BUSINESS_SESSION_ID,
              sessionExpiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            }
          : null
      ),
      checkBusinessSessionStatus: vi.fn(async () =>
        sessionStatus === 'inactive'
          ? { status: 'inactive' as const }
          : { status: sessionStatus, expiresAt: new Date(Date.now() + 3_600_000).toISOString() }
      ),
      getBusinessSessionUpstreamToken,
    };

    return {
      client,
      setStatus(next: 'active' | 'locked' | 'inactive') {
        sessionStatus = next;
      },
      setToken(next: string) {
        currentToken = next;
      },
      getBusinessSessionUpstreamToken,
    };
  }

  async function redeemSession(app: Awaited<ReturnType<typeof buildApp>>) {
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/redeem-ticket',
      headers: { origin: AUDIENCE_ORIGIN },
      payload: { ticket: LAUNCH_TICKET },
    });
    expect(res.statusCode).toBe(200);
    return {
      cookiePair: String(res.headers['set-cookie']).split(';')[0]!,
      csrfToken: String(res.json().csrfToken),
    };
  }

  it('forwards allowlisted pm/system/resource routes, sanitizes headers, blocks forbidden routes & 302 redirects', async () => {
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    const app = await buildApp({
      pool,
      config: makeTestConfig(),
      platformClient: platform.client,
      logger: false,
    });

    try {
      const { cookiePair, csrfToken } = await redeemSession(app);

      // 1. Valid POST /api/v1/ext/pm/project/v1/page -> upstream /sw-pm/project/v1/page + header sanitization
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json; charset=utf-8');
        res.setHeader('set-cookie', 'UPSTREAM_JSESSIONID=leaked; Path=/');
        res.setHeader('www-authenticate', 'Bearer realm="internal"');
        res.end(
          '{"code":200,"msg":"ok","rows":[{"projectId":1901234567890123456,"parentId":-1901234567890123456,"safeCount":9007199254740991,"overMax":9007199254740992,"remark":"code \\"1901234567890123456\\""}]}'
        );
      };

      const pmRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ext/pm/project/v1/page?pageNum=1&pageSize=20',
        headers: {
          origin: AUDIENCE_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
          authorization: 'Bearer ATTACKER_FORGED_TOKEN',
          'content-type': 'application/json',
        },
        payload: JSON.stringify({ keyword: '水库' }),
      });

      expect(pmRes.statusCode).toBe(200);
      expect(pmRes.headers['cache-control']).toBe('no-store');
      expect(pmRes.headers['set-cookie']).toBeUndefined();
      expect(pmRes.headers['www-authenticate']).toBeUndefined();

      // Verify lossless int64 preservation in response
      const pmBody = pmRes.json();
      expect(pmBody.rows[0]).toEqual({
        projectId: '1901234567890123456',
        parentId: '-1901234567890123456',
        safeCount: 9007199254740991,
        overMax: '9007199254740992',
        remark: 'code "1901234567890123456"',
      });

      // Verify upstream received sanitized headers and exact path/query/body
      expect(capturedRequests).toHaveLength(1);
      const sent = capturedRequests[0]!;
      expect(sent.method).toBe('POST');
      expect(sent.url).toBe('/sw-pm/project/v1/page?pageNum=1&pageSize=20');
      expect(sent.headers.authorization).toBe('Bearer enterprise-upstream-token-v1');
      expect(sent.headers.appid).toBe('swhi-pc');
      expect(sent.headers.clientid).toBe('client-pc-01');
      expect(sent.headers.cookie).toBeUndefined();
      expect(sent.headers['x-csrf-token']).toBeUndefined();
      expect(sent.body.toString('utf8')).toBe('{"keyword":"水库"}');

      // 2. Valid GET /api/v1/ext/system/dict/type -> upstream /system/dict/type (reuses cached token)
      const dictRes = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type?dictType=pm_status',
        headers: { cookie: cookiePair },
      });
      expect(dictRes.statusCode).toBe(200);
      expect(capturedRequests[1]?.url).toBe('/system/dict/type?dictType=pm_status');
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(1);

      // 3. Forbidden routes NEVER reach upstream (403 UPSTREAM_ROUTE_NOT_ALLOWED)
      const countBeforeBlocked = capturedRequests.length;
      const blockedCalls: Array<{
        method: 'GET' | 'POST';
        url: string;
        expectedStatus: number;
      }> = [
        { method: 'POST', url: '/api/v1/ext/system/user', expectedStatus: 403 },
        { method: 'GET', url: '/api/v1/ext/system/role/list', expectedStatus: 403 },
        { method: 'POST', url: '/api/v1/ext/auth/login', expectedStatus: 403 },
        { method: 'POST', url: '/api/v1/ext/resource/sms/send', expectedStatus: 403 },
        { method: 'GET', url: '/api/v1/ext/resource/oss/config', expectedStatus: 403 },
        { method: 'GET', url: '/api/v1/ext/pm/%252e%252e/auth/login', expectedStatus: 400 },
        { method: 'GET', url: '/api/v1/ext/pm/foo%5cbar', expectedStatus: 400 },
      ];

      for (const tc of blockedCalls) {
        const res = await app.inject({
          method: tc.method,
          url: tc.url,
          headers: {
            cookie: cookiePair,
            ...(tc.method === 'POST'
              ? { origin: AUDIENCE_ORIGIN, 'x-csrf-token': csrfToken }
              : {}),
          },
        });
        expect(res.statusCode, `Failed for ${tc.method} ${tc.url}`).toBe(tc.expectedStatus);
        expect(ApiErrorEnvelopeSchema.safeParse(res.json()).success).toBe(true);
      }
      expect(capturedRequests.length).toBe(countBeforeBlocked);

      // 4. Raw HTTP unnormalized traversal & backslash attacks over loopback socket -> 400 INVALID_UPSTREAM_PATH
      await app.listen({ host: '127.0.0.1', port: 0 });
      const bffPort = (app.server.address() as AddressInfo).port;
      for (const rawBadPath of [
        '/api/v1/ext/pm/../auth/login',
        '/api/v1/ext/pm/%2e%2e/auth/login',
        '/api/v1/ext/pm/%252e%252e/auth/login',
        '/api/v1/ext/pm/foo\\bar',
      ]) {
        const rawStatus = await new Promise<number>((resolve, reject) => {
          const req = http.request(
            {
              host: '127.0.0.1',
              port: bffPort,
              method: 'GET',
              path: rawBadPath,
              headers: { cookie: cookiePair },
            },
            (res) => {
              res.resume();
              resolve(res.statusCode ?? 0);
            }
          );
          req.on('error', reject);
          req.end();
        });
        expect(rawStatus, `Expected raw HTTP 400 for ${rawBadPath}`).toBe(400);
      }
      expect(capturedRequests.length).toBe(countBeforeBlocked);

      // 5. Upstream 302 redirect MUST NOT be followed -> 502 UPSTREAM_REDIRECT_BLOCKED
      upstreamHandler = (_req, res) => {
        res.statusCode = 302;
        res.setHeader('location', 'http://169.254.169.254/latest/meta-data/');
        res.end();
      };
      const redirectRes = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(redirectRes.statusCode).toBe(502);
      expect(redirectRes.json().error.code).toBe('UPSTREAM_REDIRECT_BLOCKED');
      expect(redirectRes.json().error.upstreamCode).toBe(302);
    } finally {
      await app.close();
    }
  });

  it('enforces Cookie/Origin/CSRF and immediately rejects & evicts cached token on lock-screen and logout', async () => {
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    const app = await buildApp({
      pool,
      config: makeTestConfig(),
      platformClient: platform.client,
      logger: false,
    });

    try {
      const { cookiePair, csrfToken } = await redeemSession(app);

      // Missing cookie -> 401
      const noCookie = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
      });
      expect(noCookie.statusCode).toBe(401);

      // Mutating request missing CSRF -> 403 INVALID_CSRF
      const noCsrf = await app.inject({
        method: 'POST',
        url: '/api/v1/ext/pm/project/v1/page',
        headers: { origin: AUDIENCE_ORIGIN, cookie: cookiePair },
        payload: {},
      });
      expect(noCsrf.statusCode).toBe(403);
      expect(noCsrf.json().error.code).toBe('INVALID_CSRF');

      // Mutating request wrong Origin -> 403 FORBIDDEN_ORIGIN
      const badOrigin = await app.inject({
        method: 'POST',
        url: '/api/v1/ext/pm/project/v1/page',
        headers: {
          origin: 'https://evil.example.com',
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
        },
        payload: {},
      });
      expect(badOrigin.statusCode).toBe(403);
      expect(badOrigin.json().error.code).toBe('FORBIDDEN_ORIGIN');

      // Prime token cache with valid request
      const firstOk = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(firstOk.statusCode).toBe(200);
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(1);

      // Lock platform session -> IMMEDIATE 423 SESSION_LOCKED + token cache evicted
      platform.setStatus('locked');
      const whileLocked = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(whileLocked.statusCode).toBe(423);
      expect(whileLocked.json().error.code).toBe('SESSION_LOCKED');

      // Unlock with rotated upstream token -> cache miss proves eviction occurred on lock
      platform.setStatus('active');
      platform.setToken('enterprise-upstream-token-after-unlock');
      const afterUnlock = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(afterUnlock.statusCode).toBe(200);
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(2);
      expect(capturedRequests[capturedRequests.length - 1]?.headers.authorization).toBe(
        'Bearer enterprise-upstream-token-after-unlock'
      );

      // Logout -> revokes session & evicts cache
      const logoutRes = await app.inject({
        method: 'POST',
        url: '/api/v1/auth/logout',
        headers: { origin: AUDIENCE_ORIGIN, cookie: cookiePair, 'x-csrf-token': csrfToken },
      });
      expect(logoutRes.statusCode).toBe(200);

      const afterLogout = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(afterLogout.statusCode).toBe(401);
    } finally {
      await app.close();
    }
  });

  it('translates RuoYi HTTP 200 non-200 business codes (401 with cache eviction, 403, 500) into standard SWHI error envelopes', async () => {
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    const app = await buildApp({
      pool,
      config: makeTestConfig(),
      platformClient: platform.client,
      logger: false,
    });

    try {
      const { cookiePair } = await redeemSession(app);

      // Prime cache
      const ok = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(ok.statusCode).toBe(200);
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(1);

      // 1. RuoYi HTTP 200 + { code: 401 } -> HTTP 401 UPSTREAM_UNAUTHORIZED + evicts token cache
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 401, msg: '认证失败，无法访问系统资源' }));
      };
      const r401 = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(r401.statusCode).toBe(401);
      expect(r401.json().error).toMatchObject({
        code: 'UPSTREAM_UNAUTHORIZED',
        upstreamCode: 401,
        message: '认证失败，无法访问系统资源',
      });

      // Next request MUST re-fetch token from platform-api (proving cache was evicted on RuoYi 401)
      platform.setToken('enterprise-upstream-token-refreshed');
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 200, data: { recovered: true } }));
      };
      const recovered = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(recovered.statusCode).toBe(200);
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(2);
      expect(capturedRequests[capturedRequests.length - 1]?.headers.authorization).toBe(
        'Bearer enterprise-upstream-token-refreshed'
      );

      // 2. RuoYi HTTP 200 + { code: 403 } -> HTTP 403 UPSTREAM_FORBIDDEN
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 403, msg: '没有操作权限' }));
      };
      const r403 = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(r403.statusCode).toBe(403);
      expect(r403.json().error).toMatchObject({
        code: 'UPSTREAM_FORBIDDEN',
        upstreamCode: 403,
        message: '没有操作权限',
      });

      // 3. RuoYi HTTP 200 + { code: 500, msg } -> HTTP 502 UPSTREAM_BUSINESS_ERROR with upstreamCode & msg
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 500, msg: '项目编号重复，无法保存' }));
      };
      const r500 = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(r500.statusCode).toBe(502);
      expect(r500.json().error).toMatchObject({
        code: 'UPSTREAM_BUSINESS_ERROR',
        upstreamCode: 500,
        message: '项目编号重复，无法保存',
      });

      // 4. Upstream HTTP 401 (non-JSON) -> HTTP 401 UPSTREAM_UNAUTHORIZED + evicts token cache
      upstreamHandler = (_req, res) => {
        res.statusCode = 401;
        res.setHeader('content-type', 'text/plain');
        res.end('Unauthorized');
      };
      const http401 = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(http401.statusCode).toBe(401);
      expect(http401.json().error.code).toBe('UPSTREAM_UNAUTHORIZED');
      expect(http401.json().error.upstreamCode).toBe(401);

      // Next request must call platform-api again due to eviction
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 200, data: [] }));
      };
      const afterHttp401 = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(afterHttp401.statusCode).toBe(200);
      expect(platform.getBusinessSessionUpstreamToken).toHaveBeenCalledTimes(3);
    } finally {
      await app.close();
    }
  });

  it('maps upstream timeout (504) and network errors (502) cleanly without leaking upstream bearer tokens into responses or logs', async () => {
    const secretToken = 'DO_NOT_LEAK_THIS_ENTERPRISE_BEARER_TOKEN_999';
    const logs: string[] = [];
    const logStream = new Writable({
      write(chunk, _encoding, callback) {
        logs.push(chunk.toString('utf8'));
        callback();
      },
    });
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    platform.setToken(secretToken);

    const app = await buildApp({
      pool,
      config: makeTestConfig({ requestTimeoutMs: 120 }),
      platformClient: platform.client,
      logger: { level: 'debug', stream: logStream },
    });

    try {
      const { cookiePair } = await redeemSession(app);

      // Upstream hangs past requestTimeoutMs -> 504 UPSTREAM_TIMEOUT
      upstreamHandler = (_req, res) => {
        setTimeout(() => {
          if (!res.writableEnded) {
            res.statusCode = 200;
            res.end('{}');
          }
        }, 400);
      };
      const timedOut = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/system/dict/type',
        headers: { cookie: cookiePair },
      });
      expect(timedOut.statusCode).toBe(504);
      expect(timedOut.json().error.code).toBe('UPSTREAM_TIMEOUT');
      expect(timedOut.body).not.toContain(secretToken);

      // Upstream RuoYi business error -> 502 UPSTREAM_BUSINESS_ERROR with structured diagnostic warn log (zero secrets)
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end(JSON.stringify({ code: 500, msg: '上游项目管理服务内部异常' }));
      };
      const bizErr = await app.inject({
        method: 'GET',
        url: '/api/v1/ext/pm/engineering/v1/details/1',
        headers: { cookie: cookiePair },
      });
      expect(bizErr.statusCode).toBe(502);
      expect(bizErr.json().error.code).toBe('UPSTREAM_BUSINESS_ERROR');
      expect(bizErr.json().error.upstreamCode).toBe(500);

      const combinedLogs = logs.join('\n');
      expect(combinedLogs).toContain('Enterprise upstream proxy request failed');
      expect(combinedLogs).toContain('/sw-pm/engineering/v1/details/1');
      expect(combinedLogs).toContain('UPSTREAM_BUSINESS_ERROR');
      expect(combinedLogs).toContain('上游项目管理服务内部异常');
      expect(combinedLogs).not.toContain(secretToken);
      expect(combinedLogs).not.toContain(SERVICE_SECRET);
    } finally {
      await app.close();
    }
  });

  it('streams multipart/form-data uploads and binary downloads byte-for-byte without JSON parsing binary payloads', async () => {
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    const app = await buildApp({
      pool,
      config: makeTestConfig({ maxUploadBytes: 64 * 1024 }),
      platformClient: platform.client,
      logger: false,
    });

    await app.listen({ host: '127.0.0.1', port: 0 });
    const appAddr = app.server.address() as AddressInfo;
    const bffBaseUrl = `http://127.0.0.1:${appAddr.port}`;

    try {
      // Redeem session via real HTTP
      const redeemRes = await fetch(`${bffBaseUrl}/api/v1/auth/redeem-ticket`, {
        method: 'POST',
        headers: {
          origin: AUDIENCE_ORIGIN,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ ticket: LAUNCH_TICKET }),
      });
      expect(redeemRes.status).toBe(200);
      const cookiePair = redeemRes.headers.get('set-cookie')!.split(';')[0]!;
      const { csrfToken } = (await redeemRes.json()) as { csrfToken: string };

      // 1. Streaming multipart/form-data upload -> byte-for-byte match + lossless 19-digit ossId JSON reply
      const boundary = '----SWHITestBoundary7MA4YWxkTrZu0gW';
      const fileBinary = randomBytes(16 * 1024);
      const multipartBody = Buffer.concat([
        Buffer.from(
          `--${boundary}\r\n` +
            `Content-Disposition: form-data; name="file"; filename="hydro-report.bin"\r\n` +
            `Content-Type: application/octet-stream\r\n\r\n`
        ),
        fileBinary,
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);

      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/json');
        res.end('{"code":200,"msg":"上传成功","data":{"ossId":1901234567890123999,"fileName":"hydro-report.bin"}}');
      };

      const uploadRes = await fetch(`${bffBaseUrl}/api/v1/ext/resource/oss/upload`, {
        method: 'POST',
        headers: {
          origin: AUDIENCE_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        body: multipartBody,
      });

      expect(uploadRes.status).toBe(200);
      const uploadJson = (await uploadRes.json()) as { data: { ossId: string; fileName: string } };
      expect(uploadJson.data.ossId).toBe('1901234567890123999');
      expect(uploadJson.data.fileName).toBe('hydro-report.bin');

      const uploadedToUpstream = capturedRequests[capturedRequests.length - 1]!;
      expect(uploadedToUpstream.url).toBe('/resource/oss/upload');
      expect(uploadedToUpstream.headers['content-type']).toBe(
        `multipart/form-data; boundary=${boundary}`
      );
      expect(uploadedToUpstream.body.equals(multipartBody)).toBe(true);

      // 2. Oversized multipart upload exceeds configured maxUploadBytes -> 413 PAYLOAD_TOO_LARGE
      const oversizedBody = Buffer.concat([
        Buffer.from(`--${boundary}\r\nContent-Disposition: form-data; name="file"; filename="big.bin"\r\n\r\n`),
        Buffer.alloc(80 * 1024, 0x41),
        Buffer.from(`\r\n--${boundary}--\r\n`),
      ]);
      const tooBigRes = await fetch(`${bffBaseUrl}/api/v1/ext/resource/oss/upload`, {
        method: 'POST',
        headers: {
          origin: AUDIENCE_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
          'content-type': `multipart/form-data; boundary=${boundary}`,
        },
        body: oversizedBody,
      });
      expect(tooBigRes.status).toBe(413);
      const tooBigJson = (await tooBigRes.json()) as { error: { code: string } };
      expect(tooBigJson.error.code).toBe('PAYLOAD_TOO_LARGE');

      // 3. Binary file streaming download -> exact byte-for-byte payload, stripped Set-Cookie, zero JSON parsing
      const binaryPayload = Buffer.concat([
        Buffer.from([0x00, 0xff, 0xfe, 0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
        randomBytes(24 * 1024),
      ]);
      upstreamHandler = (_req, res) => {
        res.statusCode = 200;
        res.setHeader('content-type', 'application/octet-stream');
        res.setHeader('content-disposition', 'attachment; filename="drawing.dwg"');
        res.setHeader('content-length', String(binaryPayload.length));
        res.setHeader('set-cookie', 'UPSTREAM_DL_COOKIE=secret');
        res.setHeader('www-authenticate', 'Basic realm="secret"');
        res.end(binaryPayload);
      };

      const downloadRes = await fetch(
        `${bffBaseUrl}/api/v1/ext/resource/oss/download/1901234567890123999`,
        {
          method: 'GET',
          headers: { cookie: cookiePair },
        }
      );
      expect(downloadRes.status).toBe(200);
      expect(downloadRes.headers.get('content-type')).toBe('application/octet-stream');
      expect(downloadRes.headers.get('content-disposition')).toBe(
        'attachment; filename="drawing.dwg"'
      );
      expect(downloadRes.headers.get('set-cookie')).toBeNull();
      expect(downloadRes.headers.get('www-authenticate')).toBeNull();
      expect(downloadRes.headers.get('cache-control')).toBe('no-store');
      const downloadedBytes = Buffer.from(await downloadRes.arrayBuffer());
      expect(downloadedBytes.equals(binaryPayload)).toBe(true);
    } finally {
      await app.close();
    }
  });

  it('returns 503 UPSTREAM_NOT_CONFIGURED when enterprise upstream is unconfigured while keeping all native routes unaffected', async () => {
    const pool = makeFakePool();
    const platform = makeControllablePlatformClient();
    const app = await buildApp({
      pool,
      config: makeTestConfig(null),
      platformClient: platform.client,
      logger: false,
    });

    try {
      const { cookiePair, csrfToken } = await redeemSession(app);

      // Enterprise proxy returns 503 UPSTREAM_NOT_CONFIGURED
      const extRes = await app.inject({
        method: 'POST',
        url: '/api/v1/ext/pm/project/v1/page',
        headers: {
          origin: AUDIENCE_ORIGIN,
          cookie: cookiePair,
          'x-csrf-token': csrfToken,
        },
        payload: { pageNum: 1 },
      });
      expect(extRes.statusCode).toBe(503);
      expect(ApiErrorEnvelopeSchema.parse(extRes.json()).error.code).toBe(
        'UPSTREAM_NOT_CONFIGURED'
      );

      // Native Production Management routes continue to work cleanly
      const nativeProjects = await app.inject({
        method: 'GET',
        url: '/api/v1/projects',
        headers: { cookie: cookiePair },
      });
      expect(nativeProjects.statusCode).toBe(200);
      expect(nativeProjects.json().items).toEqual([]);

      // OpenAPI remains strictly clean (0 /api/v1/ext/* paths exposed)
      await app.ready();
      const doc = app.swagger() as { paths?: Record<string, unknown> };
      const paths = Object.keys(doc.paths ?? {});
      expect(paths.some((p) => p.includes('/api/v1/ext'))).toBe(false);
    } finally {
      await app.close();
    }
  });

  it('exercises createPlatformAuthClient.getBusinessSessionUpstreamToken over loopback HTTP with service headers and error propagation', async () => {
    let mode: 'ok' | 'forbidden' | 'locked' | 'local' = 'ok';
    const seenHeaders: http.IncomingHttpHeaders[] = [];

    const mockPlatform = http.createServer((req, res) => {
      seenHeaders.push(req.headers);
      res.setHeader('content-type', 'application/json');
      if (mode === 'ok') {
        res.statusCode = 200;
        res.end(
          JSON.stringify({
            accessToken: 'real-bridge-token-123',
            expiresAt: new Date(Date.now() + 3_600_000).toISOString(),
            enterpriseRealm: ENTERPRISE_REALM,
          })
        );
        return;
      }
      if (mode === 'forbidden') {
        res.statusCode = 403;
        res.end(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_TOKEN_NOT_ALLOWED',
              message: 'Not authorized',
              requestId: 'req-1',
            },
          })
        );
        return;
      }
      if (mode === 'locked') {
        res.statusCode = 423;
        res.end(
          JSON.stringify({
            error: {
              code: 'SESSION_LOCKED',
              message: 'Session locked',
              requestId: 'req-2',
            },
          })
        );
        return;
      }
      res.statusCode = 409;
      res.end(
        JSON.stringify({
          error: {
            code: 'ENTERPRISE_AUTH_NOT_ENABLED',
            message: 'Local auth mode',
            requestId: 'req-3',
          },
        })
      );
    });

    await new Promise<void>((resolve) => mockPlatform.listen(0, '127.0.0.1', () => resolve()));
    const platformPort = (mockPlatform.address() as AddressInfo).port;

    try {
      const client = createPlatformAuthClient({
        ...makeTestConfig(),
        platformApiInternalUrl: `http://127.0.0.1:${platformPort}`,
      });

      const okRes = await client.getBusinessSessionUpstreamToken!(BUSINESS_SESSION_ID);
      expect(okRes.ok).toBe(true);
      if (okRes.ok) {
        expect(okRes.accessToken).toBe('real-bridge-token-123');
        expect(okRes.enterpriseRealm).toBe(ENTERPRISE_REALM);
      }
      expect(seenHeaders[0]?.['x-swhi-service-id']).toBe('production.management');
      expect(seenHeaders[0]?.['x-swhi-service-secret']).toBe(SERVICE_SECRET);

      mode = 'forbidden';
      const forbiddenRes = await client.getBusinessSessionUpstreamToken!(BUSINESS_SESSION_ID);
      expect(forbiddenRes).toEqual({
        ok: false,
        statusCode: 403,
        code: 'UPSTREAM_TOKEN_NOT_ALLOWED',
        message: 'Not authorized',
      });

      mode = 'locked';
      const lockedRes = await client.getBusinessSessionUpstreamToken!(BUSINESS_SESSION_ID);
      expect(lockedRes).toEqual({
        ok: false,
        statusCode: 423,
        code: 'SESSION_LOCKED',
        message: 'Session locked',
      });

      mode = 'local';
      const localRes = await client.getBusinessSessionUpstreamToken!(BUSINESS_SESSION_ID);
      expect(localRes).toEqual({
        ok: false,
        statusCode: 409,
        code: 'ENTERPRISE_AUTH_NOT_ENABLED',
        message: 'Local auth mode',
      });
    } finally {
      await new Promise<void>((resolve, reject) =>
        mockPlatform.close((err) => (err ? reject(err) : resolve()))
      );
    }
  });
});
