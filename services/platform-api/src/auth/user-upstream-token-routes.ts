import {
  AppManifestSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  UserUpstreamTokenRequestSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { ApiErrorEnvelopeSchema } from '../schemas.js';
import { decryptUpstreamToken } from './crypto.js';
import { authenticateService, type ServiceIdentity } from './service-credentials.js';

function requireService(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): ServiceIdentity | null {
  if (config.serviceCredentials.size === 0) {
    sendApiError(reply, 503, 'INTERNAL_AUTH_DISABLED', 'No internal service credentials configured', request.id);
    return null;
  }
  const identity = authenticateService(request, config.serviceCredentials);
  if (!identity) {
    sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
  }
  return identity;
}

function validServiceAudience(manifest: unknown, service: ServiceIdentity): boolean {
  const parsed = AppManifestSchema.safeParse(manifest);
  if (!parsed.success) return false;
  if (parsed.data.id !== service.appId || parsed.data.trustMode !== 'trusted_internal') return false;
  try {
    return new URL(parsed.data.entry).origin === service.audienceOrigin;
  } catch {
    return false;
  }
}

/**
 * Resolves the decrypted enterprise upstream token for an active, unlocked user platform session
 * on behalf of an allowlisted internal service (e.g. `files.workspace` handling an internal
 * `production-api` bridge upload/download before the user has launched the Files iframe).
 */
export function registerUserUpstreamTokenRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/users/upstream-token',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Retrieve decrypted enterprise upstream token for an active unlocked user session',
        operationId: 'getInternalUserUpstreamToken',
        body: UserUpstreamTokenRequestSchema,
        response: {
          200: BusinessSessionUpstreamTokenResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          409: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireService(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      reply.header('Cache-Control', 'no-store');
      const service = authenticateService(request, config.serviceCredentials);
      if (!service) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
      }
      if (service.allowEnterpriseUpstreamToken !== true) {
        await recordAuditEvent(pool, {
          actorId: null,
          action: 'auth.user.upstream_token',
          targetType: 'app',
          targetId: service.appId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'service_not_authorized', serviceId: service.id },
        });
        return sendApiError(
          reply,
          403,
          'UPSTREAM_TOKEN_NOT_ALLOWED',
          'Service credential is not authorized to retrieve enterprise upstream tokens',
          request.id
        );
      }
      if (!config.enterprise) {
        return sendApiError(
          reply,
          409,
          'ENTERPRISE_AUTH_NOT_ENABLED',
          'Enterprise authentication is not enabled on this platform instance',
          request.id
        );
      }

      const result = await pool.query<{
        session_id: string;
        user_id: string;
        locked_at: Date | null;
        expires_at: Date;
        upstream_token_enc: string | null;
        auth_realm: string;
        manifest: unknown;
      }>(
        `SELECT s.id AS session_id,
                s.user_id,
                s.locked_at,
                s.expires_at,
                s.upstream_token_enc,
                u.auth_realm,
                a.manifest
         FROM sessions s
         JOIN session_families f ON f.id = s.family_id AND f.revoked_at IS NULL
         JOIN users u ON u.id = s.user_id AND u.status = 'active'
         JOIN apps a ON a.id = $2 AND a.enabled = true
         JOIN app_grants g ON g.user_id = u.id AND g.app_id = a.id
         WHERE s.user_id = $1 AND s.revoked_at IS NULL AND s.expires_at > now()
         ORDER BY (s.locked_at IS NULL) DESC, (s.upstream_token_enc IS NOT NULL) DESC, s.created_at DESC
         LIMIT 1`,
        [request.body.userId, service.appId]
      );

      const row = result.rows[0];
      if (!row || !validServiceAudience(row.manifest, service)) {
        return sendApiError(reply, 401, 'SESSION_INACTIVE', 'User has no active authorized platform session', request.id);
      }
      if (row.auth_realm !== config.enterprise.realm) {
        await recordAuditEvent(pool, {
          actorId: row.user_id,
          action: 'auth.user.upstream_token',
          targetType: 'app',
          targetId: service.appId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'realm_mismatch', serviceId: service.id },
        });
        return sendApiError(reply, 403, 'ENTERPRISE_REALM_MISMATCH', 'User realm does not match enterprise realm', request.id);
      }
      if (row.locked_at) {
        return sendApiError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
      }
      const rawCiphertext = typeof row.upstream_token_enc === 'string' ? row.upstream_token_enc.trim() : '';
      if (!rawCiphertext) {
        if (row.upstream_token_enc !== null) {
          await pool.query(
            `UPDATE sessions SET upstream_token_enc = NULL WHERE id = $1 AND upstream_token_enc IS NOT NULL`,
            [row.session_id]
          );
        }
        return sendApiError(reply, 401, 'UPSTREAM_SESSION_EXPIRED', 'Enterprise upstream token is missing or expired', request.id);
      }
      const accessToken = decryptUpstreamToken(config.csrfSecret, rawCiphertext);
      if (!accessToken) {
        await pool.query(
          `UPDATE sessions SET upstream_token_enc = NULL WHERE id = $1 AND upstream_token_enc IS NOT NULL`,
          [row.session_id]
        );
        await recordAuditEvent(pool, {
          actorId: row.user_id,
          action: 'auth.user.upstream_token',
          targetType: 'session',
          targetId: row.session_id,
          outcome: 'failure',
          requestId: request.id,
          metadata: { reason: 'corrupted_ciphertext', serviceId: service.id },
        });
        return sendApiError(reply, 401, 'UPSTREAM_SESSION_EXPIRED', 'Enterprise upstream token could not be decrypted', request.id);
      }

      return reply.code(200).send({
        accessToken,
        expiresAt: row.expires_at.toISOString(),
        enterpriseRealm: config.enterprise.realm,
      });
    }
  );
}
