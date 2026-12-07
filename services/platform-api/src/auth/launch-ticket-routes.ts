import crypto from 'node:crypto';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  AppCapabilitySchema,
  AppIdSchema,
  AppManifestSchema,
  CreateLaunchTicketResponseSchema,
  RedeemLaunchTicketRequestSchema,
  RedeemLaunchTicketResponseSchema,
  type AppCapability,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';
import { requireUnlockedSession } from '../middleware/session.js';
import { generateOpaqueToken, sha256Hex } from './crypto.js';

const LAUNCH_TICKET_TTL_MS = 30_000;

function verifyServiceSecret(provided: string | undefined, expected: string): boolean {
  if (!provided) return false;
  const a = Buffer.from(provided, 'utf8');
  const b = Buffer.from(expected, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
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
      enabled: boolean;
      allowed_capabilities: string[];
    }>(
      `SELECT a.manifest, a.enabled, g.allowed_capabilities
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
    if (!config.internalServiceSecret) {
      return sendApiError(
        reply,
        503,
        'INTERNAL_AUTH_DISABLED',
        'Internal ticket redemption requires INTERNAL_SERVICE_SECRET',
        request.id
      );
    }

    const secretHeader = request.headers['x-swhi-service-secret'];
    const provided = Array.isArray(secretHeader) ? secretHeader[0] : secretHeader;
    if (!verifyServiceSecret(provided, config.internalServiceSecret)) {
      return sendApiError(reply, 401, 'UNAUTHORIZED_SERVICE', 'Invalid internal service credential', request.id);
    }

    const parsed = RedeemLaunchTicketRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return sendApiError(reply, 400, 'VALIDATION_ERROR', 'Invalid ticket redeem payload', request.id);
    }

    const ticketHash = sha256Hex(parsed.data.ticket);

    // Atomic single-use consumption + active unlocked parent session + live grant verification
    const redeemed = await pool.query<{
      user_id: string;
      login: string;
      display_name: string;
      user_status: string;
      session_expires_at: Date;
      manifest: unknown;
      allowed_capabilities: string[];
    }>(
      `UPDATE app_launch_tickets t
       SET consumed_at = now()
       FROM sessions s, users u, apps a, app_grants g
       WHERE t.ticket_hash = $1
         AND t.app_id = $2
         AND t.audience_origin = $3
         AND t.consumed_at IS NULL
         AND t.expires_at > now()
         AND s.id = t.session_id
         AND s.revoked_at IS NULL
         AND s.locked_at IS NULL
         AND s.expires_at > now()
         AND u.id = t.user_id
         AND u.status = 'active'
         AND a.id = t.app_id
         AND a.enabled = true
         AND g.user_id = t.user_id
         AND g.app_id = t.app_id
       RETURNING u.id AS user_id, u.login, u.display_name, u.status AS user_status,
                 s.expires_at AS session_expires_at, a.manifest, g.allowed_capabilities`,
      [ticketHash, parsed.data.appId, parsed.data.audienceOrigin]
    );

    const row = redeemed.rows[0];
    if (!row) {
      await recordAuditEvent(pool, {
        actorId: null,
        action: 'auth.launch_ticket.redeem',
        targetType: 'app',
        targetId: parsed.data.appId,
        outcome: 'denied',
        requestId: request.id,
        metadata: { audienceOrigin: parsed.data.audienceOrigin },
      });
      return sendApiError(
        reply,
        401,
        'INVALID_OR_CONSUMED_TICKET',
        'Launch ticket is invalid, expired, already consumed, or parent session/grant is no longer active',
        request.id
      );
    }

    const rolesRes = await pool.query<{ role_name: string }>(
      `SELECT role_name FROM user_roles WHERE user_id = $1 ORDER BY role_name ASC`,
      [row.user_id]
    );

    const parsedManifest = AppManifestSchema.safeParse(row.manifest);
    const declared = parsedManifest.success ? parsedManifest.data.capabilities : [];
    const grantedSet = new Set(
      row.allowed_capabilities.filter((c): c is AppCapability => AppCapabilitySchema.safeParse(c).success)
    );
    const effectiveCapabilities = declared.filter((c) => grantedSet.has(c));

    await recordAuditEvent(pool, {
      actorId: row.user_id,
      action: 'auth.launch_ticket.redeem',
      targetType: 'app',
      targetId: parsed.data.appId,
      outcome: 'success',
      requestId: request.id,
      metadata: { audienceOrigin: parsed.data.audienceOrigin },
    });

    return reply.code(200).send(
      RedeemLaunchTicketResponseSchema.parse({
        verified: true,
        user: {
          id: row.user_id,
          login: row.login,
          displayName: row.display_name,
          roles: rolesRes.rows.map((r) => r.role_name),
        },
        appId: parsed.data.appId,
        audienceOrigin: parsed.data.audienceOrigin,
        grantedCapabilities: effectiveCapabilities,
        sessionExpiresAt: new Date(row.session_expires_at).toISOString(),
      })
    );
  });
}
