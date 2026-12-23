import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { MessageApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';
import {
  generateOpaqueToken,
  messageCsrfToken,
  requireMessageSession,
  sendError,
  sha256Hex,
  verifyTrustedOrigin,
} from './session.js';

const RedeemTicketBodySchema = z.object({
  ticket: z.string().trim().min(16).max(512),
});

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/auth/redeem-ticket',
    {
      schema: { body: RedeemTicketBodySchema },
      preValidation: async (request, reply) => {
        if (!verifyTrustedOrigin(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const redeemed = await platformClient.redeemLaunchTicket(request.body.ticket);
      if (!redeemed) {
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
        `INSERT INTO msg_business_sessions (
           id, token_hash, platform_business_session_id,
           user_id, user_login, user_display_name, user_roles,
           expires_at, last_verified_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, now())`,
        [
          sessionId,
          tokenHash,
          redeemed.businessSessionId,
          redeemed.user.id,
          redeemed.user.login,
          redeemed.user.displayName,
          JSON.stringify(redeemed.user.roles),
          expiresAt,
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
        csrfToken: messageCsrfToken(rawToken, config),
        expiresAt: expiresAt.toISOString(),
      });
    }
  );

  typedApp.get('/api/v1/auth/me', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false, platformClient, {
      forceVerify: true,
    });
    if (!session) return;

    return reply.code(200).send({
      authenticated: true,
      user: {
        id: session.userId,
        login: session.login,
        displayName: session.displayName,
        roles: session.roles,
      },
      csrfToken: session.csrfToken,
      expiresAt: session.expiresAt,
    });
  });

  typedApp.post('/api/v1/auth/logout', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
    if (!session) return;

    await pool.query(`UPDATE msg_business_sessions SET revoked_at = now() WHERE id = $1`, [
      session.id,
    ]);
    reply.clearCookie(config.sessionCookieName, { path: '/' });
    return reply.code(200).send({ ok: true });
  });
}
