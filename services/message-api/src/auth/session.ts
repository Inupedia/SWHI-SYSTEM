import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';

export interface MessageSession {
  id: string;
  userId: string;
  login: string;
  displayName: string;
  roles: string[];
  csrfToken: string;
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

export async function requireMessageSession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: MessageApiConfig,
  isMutation: boolean
): Promise<MessageSession | null> {
  const rawToken = request.cookies?.[config.sessionCookieName];
  if (!rawToken || rawToken.length < 20) {
    sendError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
    return null;
  }

  if (isMutation) {
    const origin = request.headers.origin;
    if (!origin || !config.trustedOrigins.includes(origin)) {
      sendError(reply, 403, 'ORIGIN_FORBIDDEN', 'Untrusted request origin', request.id);
      return null;
    }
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
    user_id: string;
    user_login: string;
    user_display_name: string;
    user_roles: string[];
  }>(
    `SELECT id, user_id, user_login, user_display_name, user_roles
     FROM msg_business_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [tokenHash]
  );
  const row = rows[0];
  if (!row) {
    sendError(reply, 401, 'UNAUTHENTICATED', 'Session expired or invalid', request.id);
    return null;
  }

  return {
    id: row.id,
    userId: row.user_id,
    login: row.user_login,
    displayName: row.user_display_name,
    roles: Array.isArray(row.user_roles) ? row.user_roles : [],
    csrfToken: messageCsrfToken(rawToken),
  };
}
