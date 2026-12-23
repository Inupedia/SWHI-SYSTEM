import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { parseUserAvatarSpec } from '@swhi/system-contracts';
import type { PlatformApiConfig } from '../config/env.js';
import {
  sendApiError,
  SlidingWindowRateLimiter,
} from '../middleware/security.js';
import { requireMutationProtection } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  AvatarLookupRequestSchema,
  AvatarLookupResponseSchema,
} from '../schemas.js';

export interface AvatarLookupRouteDeps {
  pool: Pool;
  config: PlatformApiConfig;
}

/**
 * Unauthenticated login-screen avatar preview endpoint.
 * Protected by exact Origin check + strict per-IP rate limit (30 req/min).
 * Intentionally returns ONLY `{ avatar: customSpec | null }` — never displayName, roles,
 * or existence status — and maps non-existent, disabled, or monogram users identically to `null`.
 */
export function registerAvatarLookupRoute(
  app: FastifyInstance,
  deps: AvatarLookupRouteDeps
): void {
  const { pool, config } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const lookupRateLimiter = new SlidingWindowRateLimiter(60_000, 30);

  typedApp.post(
    '/api/v1/auth/avatar-lookup',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Look up a custom avatar spec for the login screen without exposing user identity metadata',
        operationId: 'lookupLoginAvatar',
        security: [],
        body: AvatarLookupRequestSchema,
        response: {
          200: AvatarLookupResponseSchema,
          400: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          429: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireMutationProtection(request, reply, config, null)) return reply;
      },
    },
    async (request, reply) => {
      const rate = lookupRateLimiter.consume(`avatar-lookup:${request.ip}`);
      if (!rate.allowed) {
        reply.header('Retry-After', String(rate.retryAfterSec));
        return sendApiError(
          reply,
          429,
          'RATE_LIMITED',
          '请求过于频繁，请稍后再试',
          request.id
        );
      }

      const normalized = request.body.login.trim().toLowerCase();
      const result = await pool.query<{ avatar_config: unknown }>(
        `SELECT avatar_config
         FROM users
         WHERE status = 'active'
           AND (lower(login) = $1 OR lower(external_login) = $1)
         LIMIT 1`,
        [normalized]
      );

      const raw = result.rows[0]?.avatar_config ?? null;
      const parsed = parseUserAvatarSpec(raw);
      const avatar = parsed && parsed.kind !== 'monogram' ? parsed : null;
      return reply.code(200).send({ avatar });
    }
  );
}
