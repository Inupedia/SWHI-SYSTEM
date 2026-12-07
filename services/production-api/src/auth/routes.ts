import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { ProductionApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';
import {
  generateOpaqueToken,
  requireBusinessSession,
  sendError,
  sha256Hex,
  verifyTrustedOrigin,
} from './session.js';

const RedeemBodySchema = z.object({
  ticket: z.string().min(32).max(128),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient
): void {
  // Exchange one-time SWHI Launch Assertion Ticket for an HttpOnly S01 business session cookie (ADR-011)
  app.post('/api/v1/auth/redeem-ticket', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;

    const parsed = RedeemBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid launch ticket', request.id);
    }

    const redeemed = await platformClient.redeemLaunchTicket(parsed.data.ticket);
    if (!redeemed) {
      await pool.query(
        `INSERT INTO s01_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id)
         VALUES (NULL, 's01.auth.redeem_ticket', 'session', 'ticket', 'denied', $1)`,
        [request.id]
      );
      return sendError(
        reply,
        401,
        'INVALID_LAUNCH_TICKET',
        'Launch ticket is invalid, expired, or already redeemed',
        request.id
      );
    }

    const sessionId = randomUUID();
    const rawToken = generateOpaqueToken(32);
    const tokenHash = sha256Hex(rawToken);
    const expiresAt = new Date(redeemed.sessionExpiresAt);

    await pool.query(
      `INSERT INTO s01_business_sessions (
         id, token_hash, platform_business_session_id,
         user_id, user_login, user_display_name, user_roles,
         granted_capabilities, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9)`,
      [
        sessionId,
        tokenHash,
        redeemed.businessSessionId,
        redeemed.user.id,
        redeemed.user.login,
        redeemed.user.displayName,
        JSON.stringify(redeemed.user.roles),
        JSON.stringify(redeemed.grantedCapabilities),
        expiresAt,
      ]
    );

    await pool.query(
      `INSERT INTO s01_platform_users (platform_user_id, user_login, user_roles, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (platform_user_id)
       DO UPDATE SET user_login = EXCLUDED.user_login,
                     user_roles = EXCLUDED.user_roles,
                     updated_at = now()`,
      [redeemed.user.id, redeemed.user.login, JSON.stringify(redeemed.user.roles)]
    );

    await pool.query(
      `INSERT INTO s01_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1, 's01.auth.redeem_ticket', 'session', $2, 'success', $3, $4::jsonb)`,
      [
        redeemed.user.id,
        sessionId,
        request.id,
        JSON.stringify({ platformBusinessSessionId: redeemed.businessSessionId }),
      ]
    );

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
    });
  });

  app.get('/api/v1/auth/me', async (request, reply) => {
    const rawToken = request.cookies[config.sessionCookieName];
    if (!rawToken || rawToken.length < 32) {
      return reply.code(200).send({ authenticated: false, user: null });
    }
    const q = (request.query ?? {}) as { forceVerify?: string };
    const forceVerify = q.forceVerify === '1' || q.forceVerify === 'true';
    const session = await requireBusinessSession(request, reply, pool, config, platformClient, {
      forceVerify,
    });
    if (!session) return;
    return reply.send({
      authenticated: true,
      user: session.user,
      businessSessionId: session.platformBusinessSessionId,
      grantedCapabilities: session.grantedCapabilities,
      sessionExpiresAt: session.expiresAt,
    });
  });

  app.post('/api/v1/auth/logout', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const rawToken = request.cookies[config.sessionCookieName];
    if (rawToken && rawToken.length >= 32) {
      await pool.query(
        `UPDATE s01_business_sessions SET revoked_at = now() WHERE token_hash = $1`,
        [sha256Hex(rawToken)]
      );
    }
    reply.clearCookie(config.sessionCookieName, { path: '/' });
    return reply.send({ ok: true });
  });
}
