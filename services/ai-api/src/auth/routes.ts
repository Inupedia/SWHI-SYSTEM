import { randomUUID } from 'node:crypto';
import type { BasePlatformAuthClient, QueryableDb } from '@swhi/service-kit';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AiApiConfig } from '../config/env.js';
import {
  aiCsrfToken,
  generateOpaqueToken,
  isAiAdmin,
  requireAiSession,
  sendAiError,
  sha256Hex,
  verifyAiOrigin,
} from './session.js';

const ExchangeBodySchema = z.object({
  ticket: z.string().trim().min(16).max(512),
});

export const AiSessionResponseSchema = z.object({
  authenticated: z.literal(true),
  user: z.object({
    id: z.string(),
    login: z.string(),
    displayName: z.string(),
    roles: z.array(z.string()),
  }),
  isAdmin: z.boolean(),
  csrfToken: z.string(),
  expiresAt: z.string(),
});

export function registerAiAuthRoutes(
  app: FastifyInstance,
  db: QueryableDb,
  config: AiApiConfig,
  platformClient: BasePlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/ai/auth/exchange',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Exchange a single-use launch ticket for an isolated AI business session',
        operationId: 'exchangeAiLaunchTicket',
        security: [],
        body: ExchangeBodySchema,
        response: {
          200: AiSessionResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!verifyAiOrigin(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const redeemed = await platformClient.redeemLaunchTicket(request.body.ticket);
      if (!redeemed) {
        return sendAiError(
          reply,
          401,
          'INVALID_LAUNCH_TICKET',
          '一次性启动票据无效、已过期或已被核销',
          request.id
        );
      }

      const sessionId = randomUUID();
      const rawToken = generateOpaqueToken(32);
      const tokenHash = sha256Hex(rawToken);
      const expiresAt = new Date(redeemed.sessionExpiresAt);

      await db.query(
        `INSERT INTO ai_business_sessions (
           id, token_hash, platform_business_session_id,
           user_id, user_login, user_display_name, user_roles,
           granted_capabilities, expires_at, last_verified_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8::jsonb, $9, now())`,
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

      const isHttps = config.audienceOrigin.startsWith('https://');
      reply.setCookie(config.sessionCookieName, rawToken, {
        httpOnly: true,
        sameSite: 'lax',
        secure: isHttps,
        path: '/',
        expires: expiresAt,
      });

      const isAdminUser =
        redeemed.user.roles.includes('admin') || redeemed.user.roles.includes('platform_admin');

      return reply.code(200).send({
        authenticated: true,
        user: redeemed.user,
        isAdmin: isAdminUser,
        csrfToken: aiCsrfToken(rawToken, config),
        expiresAt: expiresAt.toISOString(),
      });
    }
  );

  typedApp.get(
    '/api/v1/ai/session',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Inspect current AI business session and obtain CSRF token',
        operationId: 'getAiSession',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiSessionResponseSchema,
          401: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireAiSession(request, reply, db, config, platformClient, {
        forceVerify: true,
      });
      if (!session) return;

      return reply.code(200).send({
        authenticated: true,
        user: session.user,
        isAdmin: isAiAdmin(session),
        csrfToken: session.csrfToken,
        expiresAt: session.expiresAt,
      });
    }
  );

  typedApp.post(
    '/api/v1/ai/auth/logout',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Revoke current AI business session',
        operationId: 'logoutAiSession',
        security: [{ sessionCookie: [], csrfToken: [] }],
        response: {
          200: z.object({ ok: z.literal(true) }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireAiSession(request, reply, db, config, platformClient);
      if (!session) return;
      await db.query(`UPDATE ai_business_sessions SET revoked_at = now() WHERE id = $1`, [
        session.id,
      ]);
      reply.clearCookie(config.sessionCookieName, { path: '/' });
      return reply.code(200).send({ ok: true });
    }
  );
}
