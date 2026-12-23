import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  AuthMeResponseSchema,
  AuthSessionAuthenticatedResponseSchema,
  OkResponseSchema,
  RedeemTicketBodySchema,
} from '../schemas.js';
import type { PlatformAuthClient } from './platform-client.js';
import {
  fileCsrfToken,
  generateOpaqueToken,
  requireFileSession,
  sendError,
  sha256Hex,
  verifyFileCsrf,
  verifyTrustedOrigin,
} from './session.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: FileApiConfig,
  platformClient: PlatformAuthClient,
  onLogout?: (sessionId: string) => void
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/auth/redeem-ticket',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Redeem a one-time SWHI Launch Assertion Ticket for a Files business session cookie',
        operationId: 'redeemFileLaunchTicket',
        security: [],
        body: RedeemTicketBodySchema,
        response: {
          200: AuthSessionAuthenticatedResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!verifyTrustedOrigin(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const redeemed = await platformClient.redeemLaunchTicket(request.body.ticket);
      if (!redeemed) {
        await pool.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id)
           VALUES (NULL, NULL, 'files.auth.redeem_ticket', 'session', 'ticket', 'denied', $1)`,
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
        `INSERT INTO fs_business_sessions (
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
        `INSERT INTO fs_platform_users (platform_user_id, user_login, display_name, user_roles, updated_at)
         VALUES ($1, $2, NULLIF(btrim($3), ''), $4::jsonb, now())
         ON CONFLICT (platform_user_id)
         DO UPDATE SET user_login = EXCLUDED.user_login,
                       display_name = COALESCE(EXCLUDED.display_name, fs_platform_users.display_name),
                       user_roles = EXCLUDED.user_roles,
                       updated_at = now()`,
        [
          redeemed.user.id,
          redeemed.user.login,
          redeemed.user.displayName ?? '',
          JSON.stringify(redeemed.user.roles),
        ]
      );

      await pool.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, $2, 'files.auth.redeem_ticket', 'session', $3, 'success', $4, $5::jsonb)`,
        [
          redeemed.user.id,
          redeemed.user.login,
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
        csrfToken: fileCsrfToken(rawToken, config),
      });
    }
  );

  typedApp.get(
    '/api/v1/auth/me',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Get current Files business session status and CSRF token',
        operationId: 'getFileAuthMe',
        security: [{ sessionCookie: [] }],
        response: {
          200: AuthMeResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const rawToken = request.cookies[config.sessionCookieName];
      if (!rawToken || rawToken.length < 32) {
        return reply.code(200).send({ authenticated: false, user: null });
      }
      const session = await requireFileSession(request, reply, pool, config, platformClient);
      if (!session) return;
      return reply.code(200).send({
        authenticated: true,
        user: session.user,
        businessSessionId: session.platformBusinessSessionId,
        grantedCapabilities: session.grantedCapabilities,
        sessionExpiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
      });
    }
  );

  typedApp.post(
    '/api/v1/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Revoke the current Files business session and clear the session cookie',
        operationId: 'logoutFileAuthSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: OkResponseSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!verifyTrustedOrigin(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const rawToken = request.cookies[config.sessionCookieName];
      if (rawToken && rawToken.length >= 32) {
        if (!verifyFileCsrf(request, reply, fileCsrfToken(rawToken, config))) return;
        const revoked = await pool.query<{ id: string }>(
          `UPDATE fs_business_sessions SET revoked_at = now() WHERE token_hash = $1 RETURNING id`,
          [sha256Hex(rawToken)]
        );
        if (revoked.rows[0]?.id) onLogout?.(revoked.rows[0].id);
      }
      reply.clearCookie(config.sessionCookieName, { path: '/' });
      return reply.code(200).send({ ok: true });
    }
  );
}
