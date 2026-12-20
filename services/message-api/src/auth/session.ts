import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';

export interface MessageSession {
  id: string;
  platformBusinessSessionId: string;
  userId: string;
  login: string;
  displayName: string;
  roles: string[];
  csrfToken: string;
  expiresAt: string;
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value).digest('hex');
}

export function messageCsrfToken(rawSessionToken: string): string {
  return crypto
    .createHmac('sha256', 'swhi-message-csrf-v1')
    .update(rawSessionToken)
    .digest('base64url');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string
): FastifyReply {
  return reply.code(statusCode).send({
    error: { code, message, requestId },
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: MessageApiConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin || !config.trustedOrigins.includes(origin)) {
    sendError(reply, 403, 'ORIGIN_FORBIDDEN', 'Untrusted request origin', request.id);
    return false;
  }
  return true;
}

export async function requireMessageSession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: MessageApiConfig,
  isMutation: boolean,
  platformClient?: PlatformAuthClient
): Promise<MessageSession | null> {
  const rawToken = request.cookies?.[config.sessionCookieName];
  if (!rawToken || rawToken.length < 20) {
    sendError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
    return null;
  }

  if (isMutation) {
    if (!verifyTrustedOrigin(request, reply, config)) return null;
    const headerCsrf = request.headers['x-csrf-token'];
    const expectedCsrf = messageCsrfToken(rawToken);
    if (typeof headerCsrf !== 'string' || !timingSafeEqualString(headerCsrf, expectedCsrf)) {
      sendError(reply, 403, 'CSRF_INVALID', 'Invalid or missing CSRF token', request.id);
      return null;
    }
  }

  const tokenHash = sha256Hex(rawToken);
  const { rows } = await pool.query<{
    id: string;
    platform_business_session_id: string;
    user_id: string;
    user_login: string;
    user_display_name: string;
    user_roles: string[];
    expires_at: Date;
    last_verified_at?: Date | null;
  }>(
    `SELECT id, platform_business_session_id, user_id, user_login, user_display_name,
            user_roles, expires_at, last_verified_at
     FROM msg_business_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) {
    sendError(reply, 401, 'UNAUTHENTICATED', 'Session expired or invalid', request.id);
    return null;
  }

  if (platformClient && row.platform_business_session_id) {
    const lastVerifiedMs = row.last_verified_at ? new Date(row.last_verified_at).getTime() : 0;
    const stale = Date.now() - lastVerifiedMs > config.statusRevalidateMs;
    if (stale) {
      try {
        const status = await platformClient.checkBusinessSessionStatus(
          row.platform_business_session_id
        );
        if (status.status === 'inactive') {
          await pool.query(
            `UPDATE msg_business_sessions SET revoked_at = now() WHERE id = $1`,
            [row.id]
          );
          reply.clearCookie(config.sessionCookieName, { path: '/' });
          sendError(reply, 401, 'UNAUTHENTICATED', 'Platform session revoked', request.id);
          return null;
        }
        if (status.status === 'locked') {
          sendError(reply, 423, 'SESSION_LOCKED', 'Session is locked; unlock required', request.id);
          return null;
        }
        await pool.query(
          `UPDATE msg_business_sessions SET last_verified_at = now() WHERE id = $1`,
          [row.id]
        );
      } catch {
        // Fail closed when platform revalidation fails on mutation; allow read only if recently valid
        if (isMutation) {
          sendError(
            reply,
            503,
            'PLATFORM_UNAVAILABLE',
            'Unable to verify platform session status',
            request.id
          );
          return null;
        }
      }
    }
  }

  return {
    id: row.id,
    platformBusinessSessionId: row.platform_business_session_id,
    userId: row.user_id,
    login: row.user_login,
    displayName: row.user_display_name,
    roles: Array.isArray(row.user_roles) ? row.user_roles : [],
    csrfToken: messageCsrfToken(rawToken),
    expiresAt:
      row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : new Date(row.expires_at).toISOString(),
  };
}
