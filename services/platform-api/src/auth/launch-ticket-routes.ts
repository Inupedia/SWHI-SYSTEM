import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  AppCapabilitySchema,
  AppIdSchema,
  AppManifestSchema,
  BusinessSessionStatusRequestSchema,
  BusinessSessionStatusResponseSchema,
  CreateLaunchTicketResponseSchema,
  RedeemLaunchTicketRequestSchema,
  RedeemLaunchTicketResponseSchema,
  type AppCapability,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';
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
 * Enables business app backends (e.g. S01) to establish their own trusted HttpOnly session
 * without trusting frontend SDK user summaries and without exposing Platform Session tokens.
 */
export function registerLaunchTicketRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: PlatformApiConfig
): void {
  // Mint a short-lived (30s), single-use opaque launch assertion ticket for an authorized trusted_internal app
  app.post('/api/v1/apps/:appId/launch-ticket', async (request, reply) => {
    const session = requireUnlockedSession(request, reply, config, true);
    if (!session) return;

    const appIdParam = (request.params as { appId?: string }).appId ?? '';
    const validAppId = AppIdSchema.safeParse(appIdParam);
    if (!validAppId.success) {
      return sendApiError(reply, 400, 'INVALID_APP_ID', 'Invalid appId parameter', request.id);
    }

    const grantRes = await pool.query<{
      manifest: unknown;
    }>(
      `SELECT a.manifest
       FROM app_grants g
       INNER JOIN apps a ON a.id = g.app_id
       WHERE g.user_id = $1 AND g.app_id = $2 AND a.enabled = true`,
      [session.userId, validAppId.data]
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
    if (![...config.serviceCredentials.values()].some(
      (credential) => credential.appId === validAppId.data && credential.audienceOrigin === audienceOrigin
    )) {
      return sendApiError(reply, 503, 'INTERNAL_AUTH_DISABLED', 'No credential configured for this app origin', request.id);
    }
    const rawTicket = generateOpaqueToken(32);
    const ticketHash = sha256Hex(rawTicket);
    const expiresAt = new Date(Date.now() + LAUNCH_TICKET_TTL_MS);

    await pool.query(
      `INSERT INTO app_launch_tickets (ticket_hash, user_id, session_id, app_id, audience_origin, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [ticketHash, session.userId, session.sessionId, validAppId.data, audienceOrigin, expiresAt]
    );

    await recordAuditEvent(pool, {
      actorId: session.userId,
      action: 'auth.launch_ticket.issue',
      targetType: 'app',
      targetId: validAppId.data,
      outcome: 'success',
      requestId: request.id,
      metadata: { audienceOrigin },
    });

    return reply.code(201).send(
      CreateLaunchTicketResponseSchema.parse({
        ticket: rawTicket,
        appId: validAppId.data,
        audienceOrigin,
        expiresAt: expiresAt.toISOString(),
      })
    );
  });

  // Server-to-server atomic single-use redemption endpoint for business app backends (e.g. S01 BFF)
  app.post('/api/v1/internal/launch-tickets/redeem', async (request, reply) => {
    const service = requireService(request, reply, config);
    if (!service) return;

    const parsed = RedeemLaunchTicketRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid ticket redeem payload', request.id);
    }

    const matchesIdentity = parsed.data.appId === service.appId &&
      parsed.data.audienceOrigin === service.audienceOrigin;
    const redeemed = matchesIdentity
      ? await redeemLaunchTicket(pool, service, sha256Hex(parsed.data.ticket), request.id, config.enterprise?.realm ?? 'local')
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
  });

  app.post('/api/v1/internal/business-sessions/status', async (request, reply) => {
    const service = requireService(request, reply, config);
    if (!service) return;
    const parsed = BusinessSessionStatusRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid business session identifier', request.id);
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
      [parsed.data.businessSessionId, service.appId, service.audienceOrigin, config.enterprise?.realm ?? 'local']
    );
    const row = result.rows[0];
    return reply.send(BusinessSessionStatusResponseSchema.parse(
      row && currentAudienceManifest(row.manifest, service)
        ? { status: row.locked_at ? 'locked' : 'active', expiresAt: row.expires_at.toISOString() }
        : { status: 'inactive' }
    ));
  });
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
       RETURNING u.id AS user_id, u.login, u.display_name, s.family_id,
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
    const response = RedeemLaunchTicketResponseSchema.parse({
      verified: true,
      user: {
        id: row.user_id,
        login: row.login,
        displayName: row.display_name,
        roles: roles.rows.map((role) => role.role_name),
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
