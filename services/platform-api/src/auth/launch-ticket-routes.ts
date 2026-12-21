import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import {
  AppCapabilitySchema,
  AppManifestSchema,
  parseUserAvatarSpec,
  type AppCapability,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import {
  ApiErrorEnvelopeSchema,
  AppIdParamsSchema,
  BusinessSessionStatusRequestSchema,
  BusinessSessionStatusResponseSchema,
  BusinessSessionUpstreamTokenRequestSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  CreateLaunchTicketResponseSchema,
  RedeemLaunchTicketRequestSchema,
  RedeemLaunchTicketResponseSchema,
} from '../schemas.js';
import { decryptUpstreamToken, generateOpaqueToken, sha256Hex } from './crypto.js';
import { authenticateService, type ServiceIdentity } from './service-credentials.js';

const LAUNCH_TICKET_TTL_MS = 30_000;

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

function currentAudienceManifest(manifest: unknown, service: ServiceIdentity) {
  const parsed = AppManifestSchema.safeParse(manifest);
  if (!parsed.success || parsed.data.id !== service.appId ||
      parsed.data.trustMode !== 'trusted_internal' ||
      new URL(parsed.data.entry).origin !== service.audienceOrigin) return null;
  return parsed.data;
}

/**
 * P0-02: Server-to-server single-use Launch Assertion Ticket routes (ADR-011).
 * Enables business app backends (e.g. Production Management) to establish their own trusted HttpOnly session
 * without trusting frontend SDK user summaries and without exposing Platform Session tokens.
 */
export function registerLaunchTicketRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // Mint a short-lived (30s), single-use opaque launch assertion ticket for an authorized trusted_internal app
  typedApp.post(
    '/api/v1/apps/:appId/launch-ticket',
    {
      schema: {
        tags: ['Auth'],
        summary: 'Mint a single-use launch assertion ticket for a granted trusted_internal application',
        operationId: 'createAppLaunchTicket',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: AppIdParamsSchema,
        response: {
          201: CreateLaunchTicketResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireUnlockedSession(request, reply, config, true)) return reply;
      },
    },
    async (request, reply) => {
      const session = request.activeSession!;
      const { appId } = request.params;

      const grantRes = await pool.query<{
        manifest: unknown;
      }>(
        `SELECT a.manifest
         FROM app_grants g
         INNER JOIN apps a ON a.id = g.app_id
         WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true`,
        [session.userId, appId]
      );

      const row = grantRes.rows[0];
      if (!row) {
        return sendApiError(reply, 403, 'APP_UNAUTHORIZED', '应用未授权或已停用', request.id);
      }

      const parsedManifest = AppManifestSchema.safeParse(row.manifest);
      if (!parsedManifest.success || parsedManifest.data.trustMode !== 'trusted_internal') {
        return sendApiError(
          reply,
          400,
          'UNSUPPORTED_TRUST_MODE',
          'Launch tickets are only issued for trusted_internal applications',
          request.id
        );
      }

      const audienceOrigin = new URL(parsedManifest.data.entry).origin;
      const isPlatformHostedDiagnostics =
        appId === 'dev.diagnostics' &&
        config.diagnosticsEnabled === true &&
        config.diagnosticsOrigin === audienceOrigin;
      if (
        !isPlatformHostedDiagnostics &&
        ![...config.serviceCredentials.values()].some(
          (credential) => credential.appId === appId && credential.audienceOrigin === audienceOrigin
        )
      ) {
        return sendApiError(reply, 503, 'INTERNAL_AUTH_DISABLED', 'No credential configured for this app origin', request.id);
      }
      const rawTicket = generateOpaqueToken(32);
      const ticketHash = sha256Hex(rawTicket);
      const expiresAt = new Date(Date.now() + LAUNCH_TICKET_TTL_MS);

      await pool.query(
        `INSERT INTO app_launch_tickets (ticket_hash, user_id, session_id, app_id, audience_origin, expires_at)
         VALUES ($1, $2, $3, $4, $5, $6)`,
        [ticketHash, session.userId, session.sessionId, appId, audienceOrigin, expiresAt]
      );

      await recordAuditEvent(pool, {
        actorId: session.userId,
        action: 'auth.launch_ticket.issue',
        targetType: 'app',
        targetId: appId,
        outcome: 'success',
        requestId: request.id,
        metadata: { audienceOrigin },
      });

      return reply.code(201).send({
        ticket: rawTicket,
        appId,
        audienceOrigin,
        expiresAt: expiresAt.toISOString(),
      });
    }
  );

  // Server-to-server atomic single-use redemption endpoint for business app backends (e.g. Production Management BFF)
  typedApp.post(
    '/api/v1/internal/launch-tickets/redeem',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Redeem a single-use launch assertion ticket server-to-server',
        operationId: 'redeemInternalLaunchTicket',
        body: RedeemLaunchTicketRequestSchema,
        response: {
          200: RedeemLaunchTicketResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireService(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const service = authenticateService(request, config.serviceCredentials);
      if (!service) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
      }

      const matchesIdentity = request.body.appId === service.appId &&
        request.body.audienceOrigin === service.audienceOrigin;
      const redeemed = matchesIdentity
        ? await redeemLaunchTicket(pool, service, sha256Hex(request.body.ticket), request.id, config.enterprise?.realm ?? 'local')
        : null;
      if (!redeemed) {
        await recordAuditEvent(pool, {
          actorId: null,
          action: 'auth.launch_ticket.redeem',
          targetType: 'app',
          targetId: service.appId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { audienceOrigin: service.audienceOrigin },
        });
        return sendApiError(
          reply,
          401,
          'INVALID_OR_CONSUMED_TICKET',
          'Launch ticket is invalid, expired, already consumed, or parent session/grant is no longer active',
          request.id
        );
      }

      return reply.code(200).send(redeemed);
    }
  );

  typedApp.post(
    '/api/v1/internal/business-sessions/status',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Check platform session status bound to a business session',
        operationId: 'getInternalBusinessSessionStatus',
        body: BusinessSessionStatusRequestSchema,
        response: {
          200: BusinessSessionStatusResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          503: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireService(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const service = authenticateService(request, config.serviceCredentials);
      if (!service) {
        return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
      }

      const result = await pool.query<{ locked_at: Date | null; expires_at: Date; manifest: unknown }>(
        `SELECT s.locked_at, s.expires_at, a.manifest
         FROM business_session_bindings b
         JOIN session_families f ON f.id = b.family_id AND f.revoked_at IS NULL
         JOIN sessions s ON s.family_id = f.id AND s.revoked_at IS NULL AND s.expires_at > now()
         JOIN users u ON u.id = f.user_id AND u.status = 'active'
         JOIN apps a ON a.id = b.app_id AND a.enabled = true
         JOIN app_grants g ON g.user_id = f.user_id AND g.app_id = a.id
         WHERE b.id = $1 AND b.app_id = $2 AND b.audience_origin = $3 AND u.auth_realm = $4`,
        [request.body.businessSessionId, service.appId, service.audienceOrigin, config.enterprise?.realm ?? 'local']
      );
      const row = result.rows[0];
      return reply.code(200).send(
        row && currentAudienceManifest(row.manifest, service)
          ? { status: row.locked_at ? 'locked' : 'active', expiresAt: row.expires_at.toISOString() }
          : { status: 'inactive' }
      );
    }
  );

  // ADR-023: Server-to-server controlled enterprise upstream token bridge.
  // Upstream bearer tokens are NEVER sent to browsers; only explicitly allowlisted
  // business backends may retrieve the decrypted token for an active, unlocked session.
  typedApp.post(
    '/api/v1/internal/business-sessions/upstream-token',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'Retrieve decrypted enterprise upstream token for an active unlocked business session',
        operationId: 'getInternalBusinessSessionUpstreamToken',
        body: BusinessSessionUpstreamTokenRequestSchema,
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
          action: 'auth.business_session.upstream_token',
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
         FROM business_session_bindings b
         JOIN session_families f ON f.id = b.family_id AND f.revoked_at IS NULL
         JOIN sessions s ON s.family_id = f.id AND s.revoked_at IS NULL AND s.expires_at > now()
         JOIN users u ON u.id = f.user_id AND u.status = 'active'
         JOIN apps a ON a.id = b.app_id AND a.enabled = true
         JOIN app_grants g ON g.user_id = f.user_id AND g.app_id = a.id
         WHERE b.id = $1 AND b.app_id = $2 AND b.audience_origin = $3
         ORDER BY s.created_at DESC
         LIMIT 1`,
        [request.body.businessSessionId, service.appId, service.audienceOrigin]
      );

      const row = result.rows[0];
      if (!row || !currentAudienceManifest(row.manifest, service)) {
        return sendApiError(
          reply,
          401,
          'SESSION_INACTIVE',
          'Platform session or app grant is no longer active',
          request.id
        );
      }

      if (row.auth_realm !== config.enterprise.realm) {
        await recordAuditEvent(pool, {
          actorId: row.user_id,
          action: 'auth.business_session.upstream_token',
          targetType: 'app',
          targetId: service.appId,
          outcome: 'denied',
          requestId: request.id,
          metadata: { reason: 'realm_mismatch', serviceId: service.id },
        });
        return sendApiError(
          reply,
          403,
          'ENTERPRISE_REALM_MISMATCH',
          'Session authentication realm does not match current enterprise realm',
          request.id
        );
      }

      if (row.locked_at) {
        return sendApiError(
          reply,
          423,
          'SESSION_LOCKED',
          'Platform session is locked',
          request.id
        );
      }

      const rawCiphertext = typeof row.upstream_token_enc === 'string' ? row.upstream_token_enc.trim() : '';
      if (!rawCiphertext) {
        if (row.upstream_token_enc !== null) {
          await pool.query(
            `UPDATE sessions SET upstream_token_enc = NULL WHERE id = $1 AND upstream_token_enc IS NOT NULL`,
            [row.session_id]
          );
        }
        return sendApiError(
          reply,
          401,
          'UPSTREAM_SESSION_EXPIRED',
          'Enterprise upstream token is missing or expired',
          request.id
        );
      }

      const accessToken = decryptUpstreamToken(config.csrfSecret, rawCiphertext);
      if (!accessToken) {
        await pool.query(
          `UPDATE sessions SET upstream_token_enc = NULL WHERE id = $1 AND upstream_token_enc IS NOT NULL`,
          [row.session_id]
        );
        await recordAuditEvent(pool, {
          actorId: row.user_id,
          action: 'auth.business_session.upstream_token',
          targetType: 'session',
          targetId: row.session_id,
          outcome: 'failure',
          requestId: request.id,
          metadata: { reason: 'corrupted_ciphertext', serviceId: service.id },
        });
        return sendApiError(
          reply,
          401,
          'UPSTREAM_SESSION_EXPIRED',
          'Enterprise upstream token could not be decrypted and has been cleared',
          request.id
        );
      }

      return reply.code(200).send({
        accessToken,
        expiresAt: row.expires_at.toISOString(),
        enterpriseRealm: config.enterprise.realm,
      });
    }
  );
}

async function redeemLaunchTicket(
  pool: Pool,
  service: ServiceIdentity,
  ticketHash: string,
  requestId: string,
  realm: string
): Promise<RedeemLaunchTicketResponse | null> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const redeemed = await client.query<{
      user_id: string;
      login: string;
      display_name: string;
      avatar_config?: unknown;
      avatar_revision?: number | null;
      family_id: string;
      expires_at: Date;
      manifest: unknown;
      allowed_capabilities: string[];
      granted_permissions: string[];
    }>(
      `UPDATE app_launch_tickets t SET consumed_at = now()
       FROM sessions s, session_families f, users u, apps a, app_grants g
       WHERE t.ticket_hash = $1 AND t.app_id = $2 AND t.audience_origin = $3
         AND t.consumed_at IS NULL AND t.expires_at > now()
         AND s.id = t.session_id AND s.user_id = t.user_id
         AND s.revoked_at IS NULL AND s.locked_at IS NULL AND s.expires_at > now()
         AND f.id = s.family_id AND f.revoked_at IS NULL
         AND u.id = t.user_id AND u.status = 'active' AND u.auth_realm = $4
         AND a.id = t.app_id AND a.enabled = true
         AND g.user_id = t.user_id AND g.app_id = t.app_id
       RETURNING u.id AS user_id, u.login, u.display_name, u.avatar_config, u.avatar_revision, s.family_id,
                 s.expires_at, a.manifest, g.allowed_capabilities, g.granted_permissions`,
      [ticketHash, service.appId, service.audienceOrigin, realm]
    );
    const row = redeemed.rows[0];
    const manifest = row && currentAudienceManifest(row.manifest, service);
    if (!row || !manifest) {
      await client.query('ROLLBACK');
      return null;
    }
    const roles = await client.query<{ role_name: string }>(
      `SELECT role_name FROM user_roles WHERE user_id = $1 ORDER BY role_name ASC`,
      [row.user_id]
    );
    const binding = await client.query<{ id: string }>(
      `INSERT INTO business_session_bindings (family_id, user_id, app_id, audience_origin)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [row.family_id, row.user_id, service.appId, service.audienceOrigin]
    );
    const granted = new Set(row.allowed_capabilities.filter(
      (capability): capability is AppCapability => AppCapabilitySchema.safeParse(capability).success
    ));
    const avatar = parseUserAvatarSpec(row.avatar_config);
    const avatarRevision =
      typeof row.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
        ? row.avatar_revision
        : undefined;
    const response = RedeemLaunchTicketResponseSchema.parse({
      verified: true,
      user: {
        id: row.user_id,
        login: row.login,
        displayName: row.display_name,
        roles: roles.rows.map((role) => role.role_name),
        ...(avatar
          ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
          : avatarRevision && avatarRevision > 0
            ? { avatar: null, avatarRevision }
            : {}),
      },
      appId: service.appId,
      audienceOrigin: service.audienceOrigin,
      grantedCapabilities: manifest.capabilities.filter((capability) => granted.has(capability)),
      grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : [],
      businessSessionId: binding.rows[0]!.id,
      sessionExpiresAt: row.expires_at.toISOString(),
    });
    await recordAuditEvent(client, {
      actorId: row.user_id,
      action: 'auth.launch_ticket.redeem',
      targetType: 'app',
      targetId: service.appId,
      outcome: 'success',
      requestId,
      metadata: { audienceOrigin: service.audienceOrigin },
    });
    await client.query('COMMIT');
    return response;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
