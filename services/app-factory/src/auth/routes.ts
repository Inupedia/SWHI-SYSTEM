import { randomUUID } from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';
import {
  factoryCsrfToken,
  requireFactorySession as requireSession,
  sendError,
  verifyTrustedOrigin,
} from './session.js';
import { recordFactoryAudit } from '../audit/audit.js';
import {
  ApiErrorEnvelopeSchema,
  ExchangeTicketRequestSchema,
  OkResponseSchema,
  SessionResponseSchema,
} from '../schemas.js';

export function registerAuthRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: AppFactoryConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/app-factory/auth/exchange',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Exchange a one-time SWHI Launch Assertion Ticket for a Factory business session cookie',
        operationId: 'exchangeFactoryLaunchTicket',
        security: [],
        body: ExchangeTicketRequestSchema,
        response: {
          200: SessionResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!config.enabled) {
          sendError(reply, 503, 'FACTORY_DISABLED', 'App Factory is not enabled', request.id);
          return reply;
        }
        if (!verifyTrustedOrigin(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const redeemed = await platformClient.redeemLaunchTicket(request.body.ticket);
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
        return sendError(
          reply,
          401,
          'INVALID_LAUNCH_TICKET',
          'Launch ticket is invalid or expired',
          request.id
        );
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
        enabled: true,
      });
    }
  );

  typedApp.get(
    '/api/v1/app-factory/session',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Get current App Factory business session status and CSRF token',
        operationId: 'getFactorySession',
        security: [{ sessionCookie: [] }],
        response: {
          200: SessionResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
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
      return reply.code(200).send({
        authenticated: true,
        user: session.user,
        businessSessionId: session.platformBusinessSessionId,
        grantedCapabilities: session.grantedCapabilities,
        sessionExpiresAt: session.expiresAt,
        csrfToken: session.csrfToken,
        enabled: true,
      });
    }
  );

  typedApp.post(
    '/api/v1/app-factory/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Revoke the current App Factory business session and clear the session cookie',
        operationId: 'logoutFactorySession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: OkResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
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
      return reply.code(200).send({ ok: true });
    }
  );
}
