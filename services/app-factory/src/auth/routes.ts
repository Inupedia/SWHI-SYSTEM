import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';
import { factoryCsrfToken, sendError, verifyTrustedOrigin } from './session.js';
import { ExchangeTicketRequestSchema } from '@swhi/app-factory-contracts';
import { recordFactoryAudit } from '../audit/audit.js';
import { requireFactorySession as requireSession } from './session.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppFactoryConfig,
  platformClient: PlatformAuthClient
): void {
  app.post('/api/v1/app-factory/auth/exchange', async (request, reply) => {
    if (!config.enabled) {
      return sendError(reply, 503, 'FACTORY_DISABLED', 'App Factory is not enabled', request.id);
    }
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const parsed = ExchangeTicketRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid launch ticket payload', request.id);
    }

    const redeemed = await platformClient.redeemLaunchTicket(parsed.data.ticket);
    if (!redeemed) {
      await recordFactoryAudit(pool, {
        actorUserId: null,
        actorLogin: null,
        action: 'factory.auth.exchange',
        targetType: 'session',
        targetId: 'ticket',
        outcome: 'denied',
        requestId: request.id,
      });
      return sendError(reply, 401, 'INVALID_LAUNCH_TICKET', 'Launch ticket is invalid or expired', request.id);
    }

    const sessionId = randomUUID();
    const rawToken = generateOpaqueToken(32);
    const expiresAt = new Date(redeemed.sessionExpiresAt);

    await pool.query(
      `INSERT INTO factory_sessions (
         id, token_hash, platform_business_session_id,
         user_id, user_login, user_display_name, user_roles,
         granted_capabilities, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
      [
        sessionId,
        sha256Hex(rawToken),
        redeemed.businessSessionId,
        redeemed.user.id,
        redeemed.user.login,
        redeemed.user.displayName,
        JSON.stringify(redeemed.user.roles),
        JSON.stringify(redeemed.grantedCapabilities),
        expiresAt,
      ]
    );

    await recordFactoryAudit(pool, {
      actorUserId: redeemed.user.id,
      actorLogin: redeemed.user.login,
      action: 'factory.auth.exchange',
      targetType: 'session',
      targetId: sessionId,
      outcome: 'success',
      requestId: request.id,
      metadata: { platformBusinessSessionId: redeemed.businessSessionId },
    });

    const isHttps = config.audienceOrigin.startsWith('https://');
    reply.setCookie(config.sessionCookieName, rawToken, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isHttps,
      path: '/',
      expires: expiresAt,
    });

    return reply.code(200).send({
      authenticated: true,
      user: redeemed.user,
      businessSessionId: redeemed.businessSessionId,
      grantedCapabilities: redeemed.grantedCapabilities,
      sessionExpiresAt: redeemed.sessionExpiresAt,
      csrfToken: factoryCsrfToken(rawToken, config.csrfSecret),
    });
  });

  app.get('/api/v1/app-factory/session', async (request, reply) => {
    if (!config.enabled) {
      return reply.code(200).send({
        authenticated: false,
        user: null,
        businessSessionId: null,
        grantedCapabilities: [],
        sessionExpiresAt: null,
        enabled: false,
      });
    }
    const rawToken = request.cookies[config.sessionCookieName];
    if (!rawToken || rawToken.length < 32) {
      return reply.code(200).send({
        authenticated: false,
        user: null,
        businessSessionId: null,
        grantedCapabilities: [],
        sessionExpiresAt: null,
        enabled: true,
      });
    }
    const session = await requireSession(request, reply, pool, config, platformClient);
    if (!session) return;
    return reply.send({
      authenticated: true,
      user: session.user,
      businessSessionId: session.platformBusinessSessionId,
      grantedCapabilities: session.grantedCapabilities,
      sessionExpiresAt: session.expiresAt,
      csrfToken: session.csrfToken,
      enabled: true,
    });
  });

  app.post('/api/v1/app-factory/auth/logout', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const rawToken = request.cookies[config.sessionCookieName];
    if (rawToken && rawToken.length >= 32) {
      const session = await requireSession(request, reply, pool, config, platformClient);
      if (!session) return;
      await pool.query(
        `UPDATE factory_sessions SET revoked_at = now() WHERE token_hash = $1`,
        [sha256Hex(rawToken)]
      );
    }
    reply.clearCookie(config.sessionCookieName, { path: '/' });
    return reply.send({ ok: true });
  });
}
