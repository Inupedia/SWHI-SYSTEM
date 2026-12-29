import {
  INTERNAL_ACTOR_ASSERTION_HEADER,
  INTERNAL_BUSINESS_SESSION_HEADER,
  verifyInternalActorAssertion,
} from '@swhi/service-kit';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Verifies user-side cryptographic or session-binding proof on internal AI tool broker routes
 * so an internal caller token alone cannot impersonate arbitrary inactive/locked users.
 */
export async function verifyInternalBrokerActorProof(params: {
  pool: Pool;
  config: PlatformApiConfig;
  request: FastifyRequest;
  reply: FastifyReply;
  actorUserId: string;
}): Promise<boolean> {
  const { pool, config, request, reply, actorUserId } = params;
  const rawAssertion = request.headers[INTERNAL_ACTOR_ASSERTION_HEADER];
  const rawBizSession = request.headers[INTERNAL_BUSINESS_SESSION_HEADER];

  const actorAssertion =
    typeof rawAssertion === 'string' && rawAssertion.trim() ? rawAssertion.trim() : null;
  const businessSessionId =
    typeof rawBizSession === 'string' && rawBizSession.trim() ? rawBizSession.trim() : null;

  if (actorAssertion) {
    const checked = verifyInternalActorAssertion(config.csrfSecret, actorAssertion, actorUserId);
    if (!checked.ok) {
      sendApiError(reply, 401, checked.code, checked.message, request.id);
      return false;
    }
    const sessRes = await pool.query<{ id: string; locked_at: Date | string | null }>(
      `SELECT s.id, s.locked_at
       FROM sessions s
       JOIN session_families f ON f.id = s.family_id AND f.user_id = s.user_id
       WHERE s.id = $1::uuid
         AND s.user_id = $2::uuid
         AND f.revoked_at IS NULL
         AND s.revoked_at IS NULL
         AND s.expires_at > now()
       LIMIT 1`,
      [checked.payload.sessionId, actorUserId]
    );
    const sess = sessRes.rows[0];
    if (!sess) {
      sendApiError(
        reply,
        401,
        'ACTOR_SESSION_INACTIVE',
        'Platform session backing actor assertion is no longer active',
        request.id
      );
      return false;
    }
    if (sess.locked_at) {
      sendApiError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
      return false;
    }
    return true;
  }

  if (businessSessionId) {
    if (!UUID_RE.test(businessSessionId)) {
      sendApiError(
        reply,
        401,
        'INVALID_ACTOR_ASSERTION',
        'Malformed business session proof header',
        request.id
      );
      return false;
    }
    const bindRes = await pool.query<{ id: string; locked_at: Date | string | null }>(
      `SELECT b.id, s.locked_at
       FROM business_session_bindings b
       JOIN session_families f ON f.id = b.family_id AND f.user_id = b.user_id
       JOIN sessions s ON s.family_id = f.id AND s.user_id = f.user_id
       WHERE b.id = $1::uuid
         AND b.user_id = $2::uuid
         AND f.revoked_at IS NULL
         AND s.revoked_at IS NULL
         AND s.expires_at > now()
       LIMIT 1`,
      [businessSessionId, actorUserId]
    );
    const binding = bindRes.rows[0];
    if (!binding) {
      sendApiError(
        reply,
        401,
        'ACTOR_SESSION_INACTIVE',
        'Business session proof does not match an active platform session for actorUserId',
        request.id
      );
      return false;
    }
    if (binding.locked_at) {
      sendApiError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
      return false;
    }
    return true;
  }

  if (config.requireInternalActorProof) {
    sendApiError(
      reply,
      401,
      'MISSING_ACTOR_ASSERTION',
      'Internal AI tool broker requires a verified actor assertion or active business session proof',
      request.id
    );
    return false;
  }
  return true;
}
