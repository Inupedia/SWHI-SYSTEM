import Fastify from 'fastify';
import { serializerCompiler, validatorCompiler } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { ApiErrorEnvelopeSchema, DEFAULT_BOT_AVATAR } from '@swhi/system-contracts';
import { registerPlatformApiErrorHandler } from '../app.js';
import { registerAvatarLookupRoute } from '../auth/avatar-lookup-route.js';
import { loadConfig } from '../config/env.js';
import { deriveCsrfToken, type ActiveSessionRecord } from '../middleware/session.js';
import { registerMeProfileRoutes } from './me-routes.js';

const ORIGIN = 'http://127.0.0.1:5173';
const USER_ID = '11111111-1111-4111-8111-111111111111';

describe('PATCH /api/v1/me/avatar & POST /api/v1/auth/avatar-lookup', () => {
  const config = loadConfig({
    NODE_ENV: 'test',
    DATABASE_URL: 'postgresql://swhi_app:pw@127.0.0.1:54329/swhi_system_test',
    TRUSTED_ORIGINS: ORIGIN,
  });

  let storedAvatarConfig: unknown = null;
  let storedRevision = 0;
  const auditRows: Array<{ action: string; outcome: string }> = [];
  let activeSession: ActiveSessionRecord | null = null;

  const stubPool = {
    query: async (sql: string, params?: unknown[]) => {
      if (sql.includes('UPDATE users') && sql.includes('avatar_config')) {
        storedAvatarConfig = params?.[0] ? JSON.parse(String(params[0])) : null;
        storedRevision += 1;
        return {
          rows: [
            {
              id: USER_ID,
              login: 'alice',
              external_login: null,
              display_name: 'Alice',
              status: 'active',
              avatar_config: storedAvatarConfig,
              avatar_revision: storedRevision,
              roles: ['employee'],
            },
          ],
          rowCount: 1,
        };
      }
      if (sql.includes('SELECT avatar_config') && sql.includes('FROM users')) {
        const key = String(params?.[0] ?? '');
        if (key === 'alice' || key === 'ent-alice') {
          return { rows: [{ avatar_config: storedAvatarConfig }], rowCount: 1 };
        }
        return { rows: [], rowCount: 0 };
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

  const app = Fastify({ logger: false });

  beforeEach(() => {
    storedAvatarConfig = null;
    storedRevision = 0;
    auditRows.length = 0;
  });

  beforeAll(async () => {
    app.setValidatorCompiler(validatorCompiler);
    app.setSerializerCompiler(serializerCompiler);
    app.decorateRequest('activeSession', null);
    app.addHook('onRequest', async (req) => {
      req.activeSession = activeSession;
    });
    registerPlatformApiErrorHandler(app);
    registerMeProfileRoutes(app, stubPool, config);
    registerAvatarLookupRoute(app, { pool: stubPool, config });
    await app.ready();
  });

  afterAll(async () => {
    await app.close();
  });

  const makeSession = (locked = false): ActiveSessionRecord => ({
    sessionId: 'sess-1',
    familyId: 'fam-1',
    userId: USER_ID,
    csrfHash: 'csrf-hash-1',
    expiresAt: new Date(Date.now() + 3_600_000),
    lockedAt: locked ? new Date() : null,
    user: {
      id: USER_ID,
      login: 'alice',
      displayName: 'Alice',
      status: 'active',
      roles: ['employee'],
    },
  });

  it('rejects unauthenticated, locked, missing CSRF, and untrusted origin requests', async () => {
    activeSession = null;
    const unauth = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN },
      payload: { avatar: DEFAULT_BOT_AVATAR },
    });
    expect(unauth.statusCode).toBe(401);

    activeSession = makeSession(true);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const locked = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { avatar: DEFAULT_BOT_AVATAR },
    });
    expect(locked.statusCode).toBe(423);

    activeSession = makeSession(false);
    const noCsrf = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN },
      payload: { avatar: DEFAULT_BOT_AVATAR },
    });
    expect(noCsrf.statusCode).toBe(403);

    const badOrigin = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: 'https://evil.example', 'x-csrf-token': csrf },
      payload: { avatar: DEFAULT_BOT_AVATAR },
    });
    expect(badOrigin.statusCode).toBe(403);
  });

  it('rejects invalid Bot avatar enum values with standard ApiErrorEnvelope', async () => {
    activeSession = makeSession(false);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const res = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: {
        avatar: {
          ...DEFAULT_BOT_AVATAR,
          backHair: '<script>alert(1)</script>',
        },
      },
    });
    expect(res.statusCode).toBe(400);
    expect(ApiErrorEnvelopeSchema.safeParse(res.json()).success).toBe(true);
  });

  it('accepts Waterline portraits and rejects unknown identifiers without overwriting', async () => {
    activeSession = makeSession(false);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const save = (portrait: string) =>
      app.inject({
        method: 'PATCH',
        url: '/api/v1/me/avatar',
        headers: { origin: ORIGIN, 'x-csrf-token': csrf },
        payload: { avatar: { kind: 'waterline', version: 1, portrait } },
      });
    const saved = await save('survey');
    expect(saved.statusCode).toBe(200);
    expect(saved.json().user.avatar).toEqual({ kind: 'waterline', version: 1, portrait: 'survey' });
    expect((await save('unknown')).statusCode).toBe(400);
    expect(storedAvatarConfig).toEqual(saved.json().user.avatar);
  });

  it('persists 2.5D Bot avatar, bumps revision, records audit event, and supports resetting to monogram', async () => {
    activeSession = makeSession(false);
    const csrf = deriveCsrfToken(config.csrfSecret, activeSession.sessionId, activeSession.csrfHash);
    const customAvatar = {
      kind: 'bot' as const,
      version: 1 as const,
      backHair: 'ponytail' as const,
      frontHair: 'airyBangs' as const,
      hairColor: 'cobalt' as const,
      skinTone: 'ivory' as const,
      blush: 'soft' as const,
      eyeStyle: 'bright' as const,
      eyeColor: 'cobalt' as const,
      headwear: 'catEars' as const,
      accessory: 'whiskers' as const,
      background: 'rose' as const,
    };

    const saved = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { avatar: customAvatar },
    });
    expect(saved.statusCode).toBe(200);
    expect(saved.json()).toEqual({
      user: {
        id: USER_ID,
        login: 'alice',
        displayName: 'Alice',
        status: 'active',
        roles: ['employee'],
        avatar: customAvatar,
        avatarRevision: 1,
      },
    });
    expect(storedAvatarConfig).toEqual(customAvatar);
    expect(auditRows.at(-1)).toEqual({ action: 'user.avatar.update', outcome: 'success' });

    const reset = await app.inject({
      method: 'PATCH',
      url: '/api/v1/me/avatar',
      headers: { origin: ORIGIN, 'x-csrf-token': csrf },
      payload: { avatar: { kind: 'monogram' } },
    });
    expect(reset.statusCode).toBe(200);
    expect(reset.json().user.avatar).toBeNull();
    expect(reset.json().user.avatarRevision).toBe(2);
    expect(storedAvatarConfig).toBeNull();
  });

  it('serves rate-limited login avatar lookup without leaking displayName or account existence', async () => {
    activeSession = null;
    storedAvatarConfig = DEFAULT_BOT_AVATAR;

    const badOrigin = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/avatar-lookup',
      headers: { origin: 'https://evil.example' },
      payload: { login: 'alice' },
    });
    expect(badOrigin.statusCode).toBe(403);

    const matched = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/avatar-lookup',
      headers: { origin: ORIGIN },
      payload: { login: 'ENT-ALICE' },
    });
    expect(matched.statusCode).toBe(200);
    expect(matched.json()).toEqual({ avatar: DEFAULT_BOT_AVATAR });
    expect(Object.keys(matched.json())).toEqual(['avatar']);

    const unknown = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/avatar-lookup',
      headers: { origin: ORIGIN },
      payload: { login: 'nonexistent-user' },
    });
    expect(unknown.statusCode).toBe(200);
    expect(unknown.json()).toEqual({ avatar: null });

    storedAvatarConfig = null;
    const monogramUser = await app.inject({
      method: 'POST',
      url: '/api/v1/auth/avatar-lookup',
      headers: { origin: ORIGIN },
      payload: { login: 'alice' },
    });
    expect(monogramUser.statusCode).toBe(200);
    expect(monogramUser.json()).toEqual({ avatar: null });
  });
});
