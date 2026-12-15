import { createHash, randomBytes, timingSafeEqual } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { ProductionApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';

export interface AuthenticatedBusinessSession {
  id: string;
  platformBusinessSessionId: string;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
  };
  grantedCapabilities: string[];
  expiresAt: string;
  csrfToken: string;
}

export function generateOpaqueToken(bytes = 32): string {
  return randomBytes(bytes).toString('base64url');
}

export function sha256Hex(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

export function timingSafeEqualString(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return timingSafeEqual(bufA, bufB);
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>,
  upstreamCode?: number
): void {
  void reply.code(statusCode).send({
    error: {
      code,
      message,
      requestId,
      ...(fieldErrors && Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
      ...(upstreamCode !== undefined ? { upstreamCode } : {}),
    },
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin || !config.trustedOrigins.includes(origin)) {
    sendError(reply, 403, 'FORBIDDEN_ORIGIN', 'Untrusted request origin', request.id);
    return false;
  }
  return true;
}

export function productionCsrfToken(sessionToken: string): string {
  return sha256Hex(`swhi-production-csrf:${sessionToken}`);
}

export function verifyProductionCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  const provided = request.headers['x-csrf-token'];
  if (typeof provided === 'string' && timingSafeEqualString(provided, expected)) return true;
  sendError(reply, 403, 'INVALID_CSRF', 'Production Management business session CSRF token required', request.id);
  return false;
}

const SAFE_HTTP_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);

export async function requireBusinessSession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient,
  options?: {
    forceVerify?: boolean;
    onSessionInvalidated?: (platformBusinessSessionId: string) => void;
  }
): Promise<AuthenticatedBusinessSession | null> {
  const isMutating = !SAFE_HTTP_METHODS.has(request.method.toUpperCase());
  if (isMutating && !verifyTrustedOrigin(request, reply, config)) {
    return null;
  }

  const rawToken = request.cookies[config.sessionCookieName];
  if (!rawToken || rawToken.length < 32) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Production Management business session required', request.id);
    return null;
  }

  const tokenHash = sha256Hex(rawToken);
  const res = await pool.query<{
    id: string;
    platform_business_session_id: string;
    user_id: string;
    user_login: string;
    user_display_name: string;
    user_roles: string[];
    granted_capabilities: string[];
    expires_at: Date;
    last_verified_at: Date;
  }>(
    `SELECT id, platform_business_session_id, user_id, user_login, user_display_name,
            user_roles, granted_capabilities, expires_at, last_verified_at
     FROM pm_business_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [tokenHash]
  );

  const row = res.rows[0];
  if (!row) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Invalid or expired Production Management business session', request.id);
    return null;
  }

  const csrfToken = productionCsrfToken(rawToken);
  if (isMutating && !verifyProductionCsrf(request, reply, csrfToken)) {
    return null;
  }

  // Revalidate bound platform session status periodically or immediately when forceVerify is requested
  const ageMs = Date.now() - row.last_verified_at.getTime();
  if (options?.forceVerify || ageMs >= config.statusRevalidateMs) {
    const status = await platformClient.checkBusinessSessionStatus(
      row.platform_business_session_id
    );
    if (status.status === 'locked') {
      options?.onSessionInvalidated?.(row.platform_business_session_id);
      sendError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
      return null;
    }
    if (status.status !== 'active') {
      options?.onSessionInvalidated?.(row.platform_business_session_id);
      await pool.query(`UPDATE pm_business_sessions SET revoked_at = now() WHERE id = $1`, [
        row.id,
      ]);
      sendError(reply, 401, 'SESSION_REVOKED', 'Platform session is no longer active', request.id);
      return null;
    }
    await pool.query(`UPDATE pm_business_sessions SET last_verified_at = now() WHERE id = $1`, [
      row.id,
    ]);
  }

  return {
    id: row.id,
    platformBusinessSessionId: row.platform_business_session_id,
    user: {
      id: row.user_id,
      login: row.user_login,
      displayName: row.user_display_name,
      roles: Array.isArray(row.user_roles) ? row.user_roles : [],
    },
    grantedCapabilities: Array.isArray(row.granted_capabilities) ? row.granted_capabilities : [],
    expiresAt: row.expires_at.toISOString(),
    csrfToken,
  };
}
