import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { ProductionApiConfig } from '../config/env.js';
import {
  ApiErrorEnvelopeSchema,
  AuthMeQuerySchema,
  AuthMeResponseSchema,
  AuthSessionAuthenticatedResponseSchema,
  LogoutResponseSchema,
  RedeemTicketBodySchema,
} from '../schemas.js';
import type { PlatformAuthClient } from './platform-client.js';
import {
  generateOpaqueToken,
  productionCsrfToken,
  requireBusinessSession,
  sendError,
  sha256Hex,
  verifyProductionCsrf,
  verifyTrustedOrigin,
} from './session.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  hooks?: {
    onSessionInvalidated?: (platformBusinessSessionId: string) => void;
    onLogout?: (sessionTokenHash: string, platformBusinessSessionId?: string) => void;
  }
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Exchange one-time SWHI Launch Assertion Ticket for an HttpOnly Production Management business session cookie (ADR-011)
  typedApp.post(
    '/api/v1/auth/redeem-ticket',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Redeem a one-time SWHI Launch Assertion Ticket for a Production Management business session cookie',
        operationId: 'redeemLaunchTicket',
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
          `INSERT INTO pm_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id)
           VALUES (NULL, 'production.auth.redeem_ticket', 'session', 'ticket', 'denied', $1)`,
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
        `INSERT INTO pm_business_sessions (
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
        `INSERT INTO pm_platform_users (platform_user_id, user_login, user_roles, updated_at)
         VALUES ($1, $2, $3::jsonb, now())
         ON CONFLICT (platform_user_id)
         DO UPDATE SET user_login = EXCLUDED.user_login,
                       user_roles = EXCLUDED.user_roles,
                       updated_at = now()`,
        [redeemed.user.id, redeemed.user.login, JSON.stringify(redeemed.user.roles)]
      );

      await pool.query(
        `INSERT INTO pm_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1, 'production.auth.redeem_ticket', 'session', $2, 'success', $3, $4::jsonb)`,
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
        csrfToken: productionCsrfToken(rawToken, config),
      });
    }
  );

  typedApp.get(
    '/api/v1/auth/me',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Get current Production Management business session status and CSRF token',
        operationId: 'getAuthMe',
        security: [{ sessionCookie: [] }],
        querystring: AuthMeQuerySchema,
        response: {
          200: AuthMeResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const rawToken = request.cookies[config.sessionCookieName];
      if (!rawToken || rawToken.length < 32) {
        return reply.code(200).send({ authenticated: false, user: null });
      }
      const forceVerify =
        request.query.forceVerify === '1' || request.query.forceVerify === 'true';
      const session = await requireBusinessSession(request, reply, pool, config, platformClient, {
        forceVerify,
        onSessionInvalidated: hooks?.onSessionInvalidated,
      });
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
        summary: 'Revoke the current Production Management business session and clear the session cookie',
        operationId: 'logoutAuthSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: LogoutResponseSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      if (!verifyTrustedOrigin(request, reply, config)) return;
      const rawToken = request.cookies[config.sessionCookieName];
      if (rawToken && rawToken.length >= 32) {
        if (!verifyProductionCsrf(request, reply, productionCsrfToken(rawToken, config))) return;
        const tokenHash = sha256Hex(rawToken);
        const revoked = await pool.query<{ platform_business_session_id?: string }>(
          `UPDATE pm_business_sessions SET revoked_at = now() WHERE token_hash = $1 RETURNING platform_business_session_id`,
          [tokenHash]
        );
        hooks?.onLogout?.(tokenHash, revoked.rows[0]?.platform_business_session_id);
      }
      reply.clearCookie(config.sessionCookieName, { path: '/' });
      return reply.code(200).send({ ok: true });
    }
  );
}
