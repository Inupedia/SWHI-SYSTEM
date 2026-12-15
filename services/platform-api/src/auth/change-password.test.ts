import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { registerPlatformApiErrorHandler } from '../app.js';
import { loadConfig } from '../config/env.js';
import { SlidingWindowRateLimiter } from '../middleware/security.js';
import { deriveCsrfToken, type ActiveSessionRecord } from '../middleware/session.js';
import type { AuthProvider } from './auth-provider.js';
import { hashPassword, verifyPassword } from './crypto.js';
import { registerAuthRoutes } from './routes.js';

const ORIGIN = 'http://127.0.0.1:5173';

describe('POST /api/v1/auth/change-password', () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
    TRUSTED_ORIGINS: ORIGIN,
  });

  let storedPasswordHash = '';
  const auditRows: Array<{ action: string; outcome: string }> = [];
  let activeSession: ActiveSessionRecord | null = null;

  const stubPool = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('UPDATE users SET password_hash')) {
        storedPasswordHash = String(params?.[0] ?? '');
        return { rows: [], rowCount: 1 };
      }
      if (sql.includes('INSERT INTO audit_events')) {
        auditRows.push({
          action: String(params?.[1] ?? ''),
          outcome: String(params?.[4] ?? ''),
        });
        return { rows: [], rowCount: 1 };
      }
      return { rows: [], rowCount: 0 };
    },
  } as unknown as Pool;

  const authProvider: AuthProvider = {
    verifyCredentials: async () => ({ authenticated: false, reason: 'not_used' }),
    verifyUserPassword: async (_userId, password) => verifyPassword(storedPasswordHash, password),
  };

  const app = Fastify({ logger: false });

  beforeAll(async () => {
    storedPasswordHash = await hashPassword('InitialPass#123');
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest('activeSession', null);
    app.addHook('onRequest', async (req) => {
      req.activeSession = activeSession;
    });
    registerPlatformApiErrorHandler(app);
    registerAuthRoutes(app, {
      pool: stubPool,
      config,
      authProvider,
      authRateLimiter: new SlidingWindowRateLimiter(20, 60_000),
    });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  const makeSession = (locked = false): ActiveSessionRecord => ({
    sessionId: 'sess-1',
    familyId: 'fam-1',
    userId: 'user-1',
    csrfHash: 'csrf-hash-1',
    expiresAt: new Date(Date.now() + 3_600_000),
    lockedAt: locked ? new Date() : null,
    user: {
      id: 'user-1',
      login: 'alice',
      displayName: 'Alice',
      status: 'active',
      roles: ['user'],
    },
  });

  it('rejects unauthenticated and locked sessions', async () => {
    activeSession = null;
    const unauth = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'NewPassword#456' },
    });
    expect(unauth.statusCode).toBe(401);

    activeSession = makeSession(true);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const locked = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'NewPassword#456' },
    });
    expect(locked.statusCode).toBe(423);
  });

  it('enforces trusted Origin and session-bound CSRF token', async () => {
    activeSession = makeSession(false);
    const noCsrf = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'NewPassword#456' },
    });
    expect(noCsrf.statusCode).toBe(403);

    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const badOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: 'https://evil.example.com', 'x-csrf-token': csrf },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'NewPassword#456' },
    });
    expect(badOrigin.statusCode).toBe(403);
  });

  it('validates password constraints and rejects wrong current password', async () => {
    activeSession = makeSession(false);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);

    const tooShort = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'short' },
    });
    expect(tooShort.statusCode).toBe(400);
    const tooShortEnv = ApiErrorEnvelopeSchema.parse(tooShort.json());
    expect(tooShortEnv.error.code).toBe('VALIDATION_ERROR');
    expect(tooShortEnv.error.fieldErrors?.newPassword?.length).toBeGreaterThan(0);

    const identical = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'InitialPass#123' },
    });
    expect(identical.statusCode).toBe(400);
    const identicalEnv = ApiErrorEnvelopeSchema.parse(identical.json());
    expect(identicalEnv.error.code).toBe('VALIDATION_ERROR');
    expect(identicalEnv.error.fieldErrors?.newPassword?.length).toBeGreaterThan(0);

    const wrongCurrent = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { currentPassword: 'WrongPassword#000', newPassword: 'NewPassword#456' },
    });
    expect(wrongCurrent.statusCode).toBe(401);
  });

  it('returns 403 EXTERNAL_PASSWORD for enterprise users even when password fields are omitted', async () => {
    activeSession = {
      ...makeSession(false),
      user: {
        ...makeSession(false).user,
        enterpriseLogin: 'ent.alice',
      },
    };
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const res = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: {},
    });
    expect(res.statusCode).toBe(403);
    const env = ApiErrorEnvelopeSchema.parse(res.json());
    expect(env.error.code).toBe('EXTERNAL_PASSWORD');
  });

  it('verifies current password, stores new Argon2id hash, and audits success', async () => {
    activeSession = makeSession(false);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const prevHash = storedPasswordHash;

    const ok = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/change-password',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { currentPassword: 'InitialPass#123', newPassword: 'UpdatedPass#789' },
    });
    expect(ok.statusCode).toBe(200);
    expect(ok.json()).toEqual({ ok: true });
    expect(storedPasswordHash).not.toBe(prevHash);
    expect(storedPasswordHash.startsWith('$argon2id$')).toBe(true);
    expect(await verifyPassword(storedPasswordHash, 'UpdatedPass#789')).toBe(true);
    expect(auditRows.some((row) => row.action === 'auth.change_password' && row.outcome === 'success')).toBe(true);
  });
});
