import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  LoginRequestSchema,
  SessionInfoSchema,
  UnlockRequestSchema,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { AuthProvider } from './auth-provider.js';
import { encryptUpstreamToken, generateOpaqueToken, hashPassword, sha256Hex } from './crypto.js';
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

export interface AuthRoutesDeps {
  pool: Pool;
  config: PlatformApiConfig;
  authProvider: AuthProvider;
  authRateLimiter: SlidingWindowRateLimiter;
}

export function registerAuthRoutes(app: FastifyInstance, deps: AuthRoutesDeps): void {
  const { pool, config, authProvider, authRateLimiter } = deps;

  app.post('/api/v1/auth/login', async (request, reply) => {
    if (!requireMutationProtection(request, reply, config, null)) return;

    const parsed = LoginRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', '请输入有效的账号和密码', request.id);
    }

    const normalizedLogin = parsed.data.login.toLowerCase();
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

    const result = await authProvider.verifyCredentials(parsed.data.login, parsed.data.password);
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

    return reply.code(200).send(
      SessionInfoSchema.parse({
        status: 'authenticated',
        user: result.user,
        expiresAt: expiresAt.toISOString(),
        lockedAt: null,
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      })
    );
  });

  app.get('/api/v1/auth/session', async (request, reply) => {
    const session = request.activeSession;
    if (!session) {
      return reply.code(200).send(
        SessionInfoSchema.parse({
          status: 'unauthenticated',
          user: null,
          expiresAt: null,
          lockedAt: null,
          csrfToken: null,
          serverTime: new Date().toISOString(),
          timezone: config.businessTimezone,
        })
      );
    }

    let user = session.user;
    if (!session.lockedAt && authProvider.refreshSessionAuthorization) {
      const refreshed = await authProvider.refreshSessionAuthorization(session.sessionId, session.userId);
      if (refreshed) user = refreshed;
    }

    const csrfToken = deriveCsrfToken(config.csrfSecret, session.sessionId, session.csrfHash);
    return reply.code(200).send(
      SessionInfoSchema.parse({
        status: session.lockedAt ? 'locked' : 'authenticated',
        user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: session.lockedAt ? session.lockedAt.toISOString() : null,
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      })
    );
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    const session = request.activeSession;
    if (!requireMutationProtection(request, reply, config, session)) return;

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
  });

  app.post('/api/v1/auth/lock', async (request, reply) => {
    const session = request.activeSession;
    if (!session) {
      return sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
    }
    if (!requireMutationProtection(request, reply, config, session)) return;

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
    return reply.code(200).send(
      SessionInfoSchema.parse({
        status: 'locked',
        user: session.user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: lockedAt.toISOString(),
        csrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      })
    );
  });

  app.post('/api/v1/auth/unlock', async (request, reply) => {
    const session = request.activeSession;
    if (!session) {
      return sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
    }
    if (!requireMutationProtection(request, reply, config, session)) return;

    const parsed = UnlockRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', '请输入密码以解锁', request.id);
    }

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
      ? await authProvider.reauthenticateUser(session.userId, parsed.data.password)
      : { valid: await authProvider.verifyUserPassword(session.userId, parsed.data.password) };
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

    return reply.code(200).send(
      SessionInfoSchema.parse({
        status: 'authenticated',
        user: reauth.user ?? session.user,
        expiresAt: session.expiresAt.toISOString(),
        lockedAt: null,
        csrfToken: nextCsrfToken,
        serverTime: new Date().toISOString(),
        timezone: config.businessTimezone,
      })
    );
  });

  app.post('/api/v1/auth/change-password', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    if (config.enterprise || session.user.enterpriseLogin) {
      return sendApiError(reply, 403, 'EXTERNAL_PASSWORD', '请在企业账号系统中修改密码', request.id);
    }

    const body = (request.body ?? {}) as Record<string, unknown>;
    const currentPassword = typeof body.currentPassword === 'string' ? body.currentPassword : '';
    const newPassword = typeof body.newPassword === 'string' ? body.newPassword : '';
    if (!currentPassword || !newPassword) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', '请填写当前密码和新密码', request.id);
    }
    if (newPassword.length < 8 || newPassword.length > 128) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', '新密码长度需在 8 至 128 位之间', request.id);
    }
    if (newPassword === currentPassword) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', '新密码不能与当前密码相同', request.id);
    }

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
  });
}

async function revokeSessionFamily(pool: Pool, familyId: string): Promise<void> {
  await pool.query(`UPDATE session_families SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`, [
    familyId,
  ]);
  await pool.query(`UPDATE sessions SET upstream_token_enc = NULL WHERE family_id = $1 AND upstream_token_enc IS NOT NULL`, [
    familyId,
  ]);
}
