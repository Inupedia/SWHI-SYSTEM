import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import {
  sendApiError,
  type SlidingWindowRateLimiter,
} from '../middleware/security.js';
import {
  clearSessionCookie,
  deriveCsrfToken,
  requireMutationProtection,
  requireUnlockedSession,
  setSessionCookie,
} from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  ChangePasswordRequestSchema,
  LoginRequestSchema,
  OkResponseSchema,
  SessionInfoSchema,
  UnlockRequestSchema,
} from '../schemas.js';
import type { AuthProvider } from './auth-provider.js';
import { encryptUpstreamToken, generateOpaqueToken, hashPassword, sha256Hex } from './crypto.js';

export interface AuthRoutesDeps {
  pool: Pool;
  config: PlatformApiConfig;
  authProvider: AuthProvider;
  authRateLimiter: SlidingWindowRateLimiter;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { pool, config, authProvider, authRateLimiter } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/auth/login',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Authenticate with local or enterprise credentials and establish a session cookie',
        operationId: 'loginAuthSession',
        security: [],
        body: LoginRequestSchema,
        response: {
          200: SessionInfoSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireMutationProtection(request, reply, config, null)) return reply;
      },
    },
    async (request, reply) => {
      const { login, password } = request.body;

      const normalizedLogin = login.toLowerCase();
      const rateKey = `login:${request.ip}:${normalizedLogin}`;
      const rate = authRateLimiter.consume(rateKey);
      if (!rate.allowed) {
        await recordAuditEvent(pool, {
          action: 'auth.login',
          targetType: 'user',
          targetId: normalizedLogin,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'rate_limited', ip: request.ip },
        });
        reply.header('Retry-After', String(rate.retryAfterSec));
        return sendApiError(
          reply,
          429,
          'RATE_LIMITED',
          '登录尝试过于频繁，请稍后再试',
          request.id
        );
      }

      const result = await authProvider.verifyCredentials(login, password);
      if (!result.authenticated || !result.user) {
        await recordAuditEvent(pool, {
          action: 'auth.login',
          targetType: 'user',
          targetId: normalizedLogin,
          outcome: 'failure',
          requestId: request.id,
          metadata: { reason: result.reason ?? 'invalid_credentials', ip: request.ip },
        });
        // Unified error message to prevent account enumeration (plan.md §9.4)
        return sendApiError(reply, 401, 'INVALID_CREDENTIALS', '账号或密码错误', request.id);
      }

      // Revoke any existing session cookie presented on login (session fixation prevention)
      if (request.activeSession) {
        await revokeSessionFamily(pool, request.activeSession.familyId);
      }

      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const csrfSeed = generateOpaqueToken(32);
      const csrfHash = sha256Hex(csrfSeed);
      const expiresAt = new Date(Math.min(Date.now() + config.sessionTtlMs, result.expiresAt ?? Infinity));
      const upstreamTokenEnc = result.upstreamToken
        ? encryptUpstreamToken(config.csrfSecret, result.upstreamToken)
        : null;
      const upstreamSyncedAt = upstreamTokenEnc ? new Date() : null;

      const inserted = await pool.query<{ id: string }>(
        `WITH family AS (
           INSERT INTO session_families (user_id) VALUES ($2) RETURNING id
         )
         INSERT INTO sessions (
           token_hash, user_id, csrf_hash, expires_at, ip_address, user_agent, family_id,
           upstream_token_enc, upstream_synced_at
         )
         SELECT $1, $2, $3, $4, $5, $6, id, $7, $8 FROM family
         RETURNING id`,
        [
          tokenHash,
          result.user.id,
          csrfHash,
          expiresAt,
          request.ip,
          String(request.headers['user-agent'] ?? '').slice(0, 200),
          upstreamTokenEnc,
          upstreamSyncedAt,
        ]
      );
      const sessionId = inserted.rows[0]!.id;
      const csrfToken = deriveCsrfToken(config.csrfSecret, sessionId, csrfHash);

      setSessionCookie(reply, config, rawToken, expiresAt);

      await recordAuditEvent(pool, {
        actorId: result.user.id,
        action: 'auth.login',
        targetType: 'session',
        targetId: sessionId,
        outcome: 'success',
        requestId: request.id,
        metadata: { ip: request.ip },
      });

      return reply.code(200).send({
        status: 'authenticated',
        user: result.user,
        expiresAt: expiresAt.toISOString(),
        lockedAt: null,
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      });
    }
  );

  typedApp.get(
    '/api/v1/auth/session',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Get current platform session status, user summary, and CSRF token',
        operationId: 'getAuthSession',
        security: [{ sessionCookie: [] }],
        response: {
          200: SessionInfoSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = request.activeSession;
      if (!session) {
        return reply.code(200).send({
          status: 'unauthenticated',
          user: null,
          expiresAt: null,
          lockedAt: null,
          csrfToken: null,
          serverTime: new Date().toISOString(),
          timezone: config.businessTimezone,
        });
      }

      let user = session.user;
      if (!session.lockedAt && authProvider.refreshSessionAuthorization) {
        const refreshed = await authProvider.refreshSessionAuthorization(session.sessionId, session.userId);
        if (refreshed.status === 'synced') {
          user = refreshed.user;
        } else if (refreshed.status === 'revoked') {
          clearSessionCookie(reply, config);
          request.log.info(
            { sessionId: session.sessionId, reason: refreshed.reason },
            'Enterprise session revoked during session refresh'
          );
          return reply.code(200).send({
            status: 'unauthenticated',
            user: null,
            expiresAt: null,
            lockedAt: null,
            csrfToken: null,
            serverTime: new Date().toISOString(),
            timezone: config.businessTimezone,
          });
        } else if (refreshed.status === 'unavailable') {
          request.log.warn(
            { sessionId: session.sessionId },
            'Enterprise authorization refresh unavailable; serving cached session'
          );
        }
      }

      const csrfToken = deriveCsrfToken(config.csrfSecret, session.sessionId, session.csrfHash);
      return reply.code(200).send({
        status: session.lockedAt ? 'locked' : 'authenticated',
        user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: session.lockedAt ? session.lockedAt.toISOString() : null,
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      });
    }
  );

  typedApp.post(
    '/api/v1/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Revoke the current session family and clear the session cookie',
        operationId: 'logoutAuthSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: OkResponseSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireMutationProtection(request, reply, config, request.activeSession)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession;
      if (session) {
        await revokeSessionFamily(pool, session.familyId);
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.logout',
          targetType: 'session',
          targetId: session.sessionId,
          outcome: 'success',
          requestId: request.id,
        });
      }

      clearSessionCookie(reply, config);
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.post(
    '/api/v1/auth/lock',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Lock the current active platform session',
        operationId: 'lockAuthSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: SessionInfoSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = request.activeSession;
        if (!session) {
          return sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
        }
        if (!requireMutationProtection(request, reply, config, session)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;

      const lockedAt = new Date();
      await pool.query(
        `UPDATE sessions SET locked_at = COALESCE(locked_at, $1) WHERE id = $2 AND revoked_at IS NULL`,
        [lockedAt, session.sessionId]
      );

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'auth.lock',
        targetType: 'session',
        targetId: session.sessionId,
        outcome: 'success',
        requestId: request.id,
      });

      const csrfToken = deriveCsrfToken(config.csrfSecret, session.sessionId, session.csrfHash);
      return reply.code(200).send({
        status: 'locked',
        user: session.user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: lockedAt.toISOString(),
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      });
    }
  );

  typedApp.post(
    '/api/v1/auth/unlock',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Re-authenticate to unlock a locked session and rotate session credentials',
        operationId: 'unlockAuthSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: UnlockRequestSchema,
        response: {
          200: SessionInfoSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = request.activeSession;
        if (!session) {
          return sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
        }
        if (!requireMutationProtection(request, reply, config, session)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { password } = request.body;

      const rateKey = `unlock:${request.ip}:${session.userId}`;
      const rate = authRateLimiter.consume(rateKey);
      if (!rate.allowed) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.unlock',
          targetType: 'session',
          targetId: session.sessionId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'rate_limited', ip: request.ip },
        });
        reply.header('Retry-After', String(rate.retryAfterSec));
        return sendApiError(reply, 429, 'RATE_LIMITED', '解锁尝试过于频繁，请稍后再试', request.id);
      }

      const reauth = authProvider.reauthenticateUser
        ? await authProvider.reauthenticateUser(session.userId, password)
        : { valid: await authProvider.verifyUserPassword(session.userId, password) };
      if (!reauth.valid) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.unlock',
          targetType: 'session',
          targetId: session.sessionId,
          outcome: 'failure',
          requestId: request.id,
        });
        return sendApiError(reply, 401, 'INVALID_CREDENTIALS', '密码验证失败', request.id);
      }

      // Rotate session token AND CSRF seed on unlock without extending absolute expires_at (plan.md §9.4, T06)
      const nextRawToken = generateOpaqueToken(32);
      const nextTokenHash = sha256Hex(nextRawToken);
      const nextCsrfHash = sha256Hex(generateOpaqueToken(32));
      const nextUpstreamTokenEnc = reauth.upstreamToken
        ? encryptUpstreamToken(config.csrfSecret, reauth.upstreamToken)
        : null;
      const nextUpstreamSyncedAt = nextUpstreamTokenEnc ? new Date() : null;

      const client = await pool.connect();
      let newSessionId: string;
      try {
        await client.query('BEGIN');
        const family = await client.query(
          `SELECT id FROM session_families WHERE id = $1 AND revoked_at IS NULL FOR UPDATE`,
          [session.familyId]
        );
        const previous = family.rowCount === 1 && (await client.query(
          `UPDATE sessions SET revoked_at = now(), upstream_token_enc = NULL
           WHERE id = $1 AND revoked_at IS NULL AND expires_at > now()`,
          [session.sessionId]
        )).rowCount === 1;
        if (!previous) {
          await client.query('ROLLBACK');
          return sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
        }
        const inserted = await client.query<{ id: string }>(
          `INSERT INTO sessions (
             token_hash, user_id, csrf_hash, expires_at, ip_address, user_agent, family_id,
             upstream_token_enc, upstream_synced_at
           )
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
           RETURNING id`,
          [
            nextTokenHash,
            session.userId,
            nextCsrfHash,
            session.expiresAt,
            request.ip,
            String(request.headers['user-agent'] ?? '').slice(0, 200),
            session.familyId,
            nextUpstreamTokenEnc,
            nextUpstreamSyncedAt,
          ]
        );
        newSessionId = inserted.rows[0]!.id;
        await recordAuditEvent(client, {
          actorId: session.userId,
          action: 'auth.unlock',
          targetType: 'session',
          targetId: newSessionId,
          outcome: 'success',
          requestId: request.id,
        });
        await client.query('COMMIT');
      } catch (err) {
        await client.query('ROLLBACK');
        throw err;
      } finally {
        client.release();
      }

      const nextCsrfToken = deriveCsrfToken(config.csrfSecret, newSessionId, nextCsrfHash);
      setSessionCookie(reply, config, nextRawToken, session.expiresAt);

      return reply.code(200).send({
        status: 'authenticated',
        user: reauth.user ?? session.user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: null,
        csrfToken: nextCsrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      });
    }
  );

  typedApp.post(
    '/api/v1/auth/change-password',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Change the current local user password',
        operationId: 'changePassword',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: ChangePasswordRequestSchema,
        response: {
          200: OkResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        const session = requireUnlockedSession(request, reply, config, true);
        if (!session) return reply;
        if (config.enterprise || session.user.enterpriseLogin) {
          return sendApiError(reply, 403, 'EXTERNAL_PASSWORD', '请在企业账号系统中修改密码', request.id);
        }
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { currentPassword, newPassword } = request.body;

      const rateKey = `change-password:${request.ip}:${session.userId}`;
      const rate = authRateLimiter.consume(rateKey);
      if (!rate.allowed) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.change_password',
          targetType: 'user',
          targetId: session.userId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'rate_limited', ip: request.ip },
        });
        reply.header('Retry-After', String(rate.retryAfterSec));
        return sendApiError(reply, 429, 'RATE_LIMITED', '修改密码尝试过于频繁，请稍后再试', request.id);
      }

      const valid = await authProvider.verifyUserPassword(session.userId, currentPassword);
      if (!valid) {
        await recordAuditEvent(pool, {
          actorId: session.userId,
          action: 'auth.change_password',
          targetType: 'user',
          targetId: session.userId,
          outcome: 'failure',
          requestId: request.id,
        });
        return sendApiError(reply, 401, 'INVALID_CREDENTIALS', '当前密码验证失败', request.id);
      }

      const nextHash = await hashPassword(newPassword);
      await pool.query(
        `UPDATE users SET password_hash = $1, updated_at = now() WHERE id = $2`,
        [nextHash, session.userId]
      );

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'auth.change_password',
        targetType: 'user',
        targetId: session.userId,
        outcome: 'success',
        requestId: request.id,
      });

      return reply.code(200).send({ ok: true });
    }
  );
}

async function revokeSessionFamily(pool: Pool, familyId: string): Promise<void> {
  await pool.query(`UPDATE session_families SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`, [
    familyId,
  ]);
  await pool.query(`UPDATE sessions SET upstream_token_enc = NULL WHERE family_id = $1 AND upstream_token_enc IS NOT NULL`, [
    familyId,
  ]);
}
