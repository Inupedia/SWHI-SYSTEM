import { describe, expect, it, vi } from 'vitest';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  buildRedactedLoggerOption,
  buildValidationFieldErrors,
  deriveCsrfToken,
  generateOpaqueToken,
  isTrustedSingleHopProxy,
  requireBusinessSession,
  resolveCsrfSecret,
  sha256Hex,
  timingSafeEqualString,
  verifyTrustedOrigin,
} from './index.js';

function createMockReply() {
  let statusCode = 200;
  let payload: unknown;
  const clearedCookies: string[] = [];
  const reply = {
    code(status: number) {
      statusCode = status;
      return reply;
    },
    send(body: unknown) {
      payload = body;
      return reply;
    },
    clearCookie(name: string) {
      clearedCookies.push(name);
      return reply;
    },
  } as unknown as FastifyReply;
  return {
    reply,
    getStatus: () => statusCode,
    getPayload: () => payload,
    getClearedCookies: () => clearedCookies,
  };
}

describe('@swhi/service-kit', () => {
  it('derives secret-bound CSRF tokens and fails closed in production without explicit secret', () => {
    expect(() =>
      resolveCsrfSecret({
        explicitSecret: undefined,
        fallbackMaterial: 'some-dev-secret-value-0123456789',
        domain: 'swhi-message-csrf-v1',
        isProduction: true,
      })
    ).toThrow(/SESSION_CSRF_SECRET/);

    const devKeyA = resolveCsrfSecret({
      explicitSecret: undefined,
      fallbackMaterial: 'service-secret-A-0123456789abcdef',
      domain: 'swhi-message-csrf-v1',
      isProduction: false,
    });
    const devKeyB = resolveCsrfSecret({
      explicitSecret: undefined,
      fallbackMaterial: 'service-secret-B-0123456789abcdef',
      domain: 'swhi-message-csrf-v1',
      isProduction: false,
    });
    expect(devKeyA).not.toBe(devKeyB);
    expect(devKeyA.length).toBeGreaterThanOrEqual(32);

    const token = generateOpaqueToken(32);
    const csrfA = deriveCsrfToken(token, devKeyA, 'message');
    const csrfB = deriveCsrfToken(token, devKeyB, 'message');
    const csrfDomainDiff = deriveCsrfToken(token, devKeyA, 'files');
    expect(csrfA).not.toBe(csrfB);
    expect(csrfA).not.toBe(csrfDomainDiff);
    expect(timingSafeEqualString(csrfA, csrfA)).toBe(true);
    expect(timingSafeEqualString(csrfA, csrfB)).toBe(false);
  });

  it('rejects untrusted origins on mutating requests', () => {
    const mock = createMockReply();
    const req = {
      id: 'req-1',
      method: 'POST',
      headers: { origin: 'https://evil.example' },
    } as unknown as FastifyRequest;

    const ok = verifyTrustedOrigin(req, mock.reply, ['http://127.0.0.1:5179']);
    expect(ok).toBe(false);
    expect(mock.getStatus()).toBe(403);
  });

  it('validates cookie, Origin, CSRF, and platform status (active, locked, inactive) in requireBusinessSession', async () => {
    const rawToken = generateOpaqueToken(32);
    const csrfSecret = 'a'.repeat(40);
    const csrfToken = deriveCsrfToken(rawToken, csrfSecret, 'swhi-test-csrf');
    const dbRow = {
      id: 'sess-1',
      platform_business_session_id: 'pbs-1',
      user_id: 'user-1',
      user_login: 'alice',
      user_display_name: 'Alice',
      user_roles: ['engineer'],
      granted_capabilities: ['files:read'],
      expires_at: new Date(Date.now() + 60_000),
      last_verified_at: new Date(0),
    };

    const query = vi.fn().mockImplementation(async (sql: string, params?: unknown[]) => {
      if (sql.includes('SELECT') && params?.[0] === sha256Hex(rawToken)) {
        return { rows: [dbRow], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });

    const baseOpts = {
      tableName: 'pm_business_sessions' as const,
      hasGrantedCapabilities: true,
      hasLastVerifiedAt: true,
      cookieName: 'swhi_test_session',
      csrfDomain: 'swhi-test-csrf',
      csrfSecret,
      trustedOrigins: ['http://127.0.0.1:5177'],
      statusRevalidateMs: 5_000,
      clearCookieOnRevoke: true,
    };

    // 1. Valid mutation passes
    const okReply = createMockReply();
    const okReq = {
      id: 'req-ok',
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:5177',
        'x-csrf-token': csrfToken,
      },
      cookies: { swhi_test_session: rawToken },
    } as unknown as FastifyRequest;
    const session = await requireBusinessSession(
      okReq,
      okReply.reply,
      { query },
      {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn().mockResolvedValue({ status: 'active' }),
      },
      baseOpts
    );
    expect(session?.user.login).toBe('alice');
    expect(session?.csrfToken).toBe(csrfToken);

    // 2. Bad CSRF rejected with 403
    const badCsrfReply = createMockReply();
    const badCsrfReq = {
      id: 'req-csrf',
      method: 'POST',
      headers: {
        origin: 'http://127.0.0.1:5177',
        'x-csrf-token': 'wrong-token',
      },
      cookies: { swhi_test_session: rawToken },
    } as unknown as FastifyRequest;
    const deniedCsrf = await requireBusinessSession(
      badCsrfReq,
      badCsrfReply.reply,
      { query },
      {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn().mockResolvedValue({ status: 'active' }),
      },
      baseOpts
    );
    expect(deniedCsrf).toBeNull();
    expect(badCsrfReply.getStatus()).toBe(403);

    // 3. Locked platform session rejected with 423
    const lockedReply = createMockReply();
    const getReq = {
      id: 'req-locked',
      method: 'GET',
      headers: {},
      cookies: { swhi_test_session: rawToken },
    } as unknown as FastifyRequest;
    const locked = await requireBusinessSession(
      getReq,
      lockedReply.reply,
      { query },
      {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn().mockResolvedValue({ status: 'locked' }),
      },
      baseOpts
    );
    expect(locked).toBeNull();
    expect(lockedReply.getStatus()).toBe(423);

    // 4. Inactive platform session revokes local row, clears cookie, returns 401
    const revokedReply = createMockReply();
    const revoked = await requireBusinessSession(
      getReq,
      revokedReply.reply,
      { query },
      {
        redeemLaunchTicket: vi.fn(),
        checkBusinessSessionStatus: vi.fn().mockResolvedValue({ status: 'inactive' }),
      },
      baseOpts
    );
    expect(revoked).toBeNull();
    expect(revokedReply.getStatus()).toBe(401);
    expect(revokedReply.getClearedCookies()).toEqual(['swhi_test_session']);
  });

  it('provides shared single-hop private proxy trust, validation field error mapping, and redacted logger defaults', () => {
    expect(isTrustedSingleHopProxy('127.0.0.1', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('::ffff:172.20.0.5', 0)).toBe(true);
    expect(isTrustedSingleHopProxy('172.32.0.5', 0)).toBe(false);
    expect(isTrustedSingleHopProxy('10.0.0.1', 1)).toBe(false);

    expect(
      buildValidationFieldErrors(
        [
          { instancePath: '/user/name', message: ' Required ' },
          { instancePath: '', message: '' },
        ],
        'body'
      )
    ).toEqual({
      'user.name': ['Required'],
      body: ['Invalid value'],
    });

    expect(buildRedactedLoggerOption(false, { defaultEnabled: true })).toBe(false);
    const loggerCfg = buildRedactedLoggerOption(undefined, {
      defaultEnabled: true,
      level: 'info',
      extraRedactPaths: ['upstreamToken'],
    });
    expect(typeof loggerCfg === 'object' && loggerCfg !== null && 'redact' in loggerCfg).toBe(true);
    if (typeof loggerCfg === 'object' && loggerCfg !== null && 'redact' in loggerCfg) {
      expect(loggerCfg.redact).toContain('req.headers.cookie');
      expect(loggerCfg.redact).toContain('upstreamToken');
    }
  });
});
