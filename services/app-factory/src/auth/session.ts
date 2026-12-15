import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { PlatformAuthClient } from './platform-client.js';
import { sha256Hex, timingSafeEqualString } from './crypto.js';

export interface AuthenticatedFactorySession {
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

declare module 'fastify' {
  interface FastifyRequest {
    factorySession: AuthenticatedFactorySession | null;
  }
}

export function sendError(
  reply: FastifyReply,
  statusCode: number,
  code: string,
  message: string,
  requestId: string,
  fieldErrors?: Record<string, string[]>
): FastifyReply {
  return reply.code(statusCode).send({
    error: {
      code,
      message,
      requestId,
      ...(fieldErrors && Object.keys(fieldErrors).length > 0 ? { fieldErrors } : {}),
    },
  });
}

export function verifyTrustedOrigin(
  request: FastifyRequest,
  reply: FastifyReply,
  config: AppFactoryConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin || !config.trustedOrigins.includes(origin)) {
    sendError(reply, 403, 'FORBIDDEN_ORIGIN', 'Untrusted request origin', request.id);
    return false;
  }
  return true;
}

export function factoryCsrfToken(sessionToken: string, secret: string): string {
  return sha256Hex(`swhi-app-factory-csrf:${secret}:${sessionToken}`);
}

export function verifyFactoryCsrf(
  request: FastifyRequest,
  reply: FastifyReply,
  expected: string
): boolean {
  const provided = request.headers['x-csrf-token'];
  if (typeof provided === 'string' && timingSafeEqualString(provided, expected)) return true;
  sendError(reply, 403, 'INVALID_CSRF', 'Factory session CSRF token required', request.id);
  return false;
}

export async function requireFactorySession(
  request: FastifyRequest,
  reply: FastifyReply,
  pool: Pool,
  config: AppFactoryConfig,
  platformClient: PlatformAuthClient
): Promise<AuthenticatedFactorySession | null> {
  if (!config.enabled) {
    sendError(reply, 503, 'FACTORY_DISABLED', 'App Factory is not enabled in this environment', request.id);
    return null;
  }

  if (!['GET', 'HEAD', 'OPTIONS'].includes(request.method)) {
    if (!verifyTrustedOrigin(request, reply, config)) return null;
  }

  const rawToken = request.cookies[config.sessionCookieName];
  if (!rawToken || rawToken.length < 32) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Factory business session required', request.id);
    return null;
  }

  const { rows } = await pool.query<{
    id: string;
    platform_business_session_id: string;
    user_id: string;
    user_login: string;
    user_display_name: string;
    user_roles: unknown;
    granted_capabilities: unknown;
    expires_at: Date;
  }>(
    `SELECT id, platform_business_session_id, user_id, user_login, user_display_name,
            user_roles, granted_capabilities, expires_at
     FROM factory_sessions
     WHERE token_hash = $1 AND revoked_at IS NULL AND expires_at > now()`,
    [sha256Hex(rawToken)]
  );
  const row = rows[0];
  if (!row) {
    sendError(reply, 401, 'UNAUTHORIZED', 'Invalid or expired Factory business session', request.id);
    return null;
  }

  const csrfToken = factoryCsrfToken(rawToken, config.csrfSecret);
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(request.method) &&
    !verifyFactoryCsrf(request, reply, csrfToken)
  ) {
    return null;
  }

  const status = await platformClient
    .checkBusinessSessionStatus(row.platform_business_session_id)
    .catch(() => null);
  if (!status) {
    sendError(reply, 503, 'SESSION_STATUS_UNAVAILABLE', 'Could not verify platform session', request.id);
    return null;
  }
  if (status.status === 'locked') {
    sendError(reply, 423, 'SESSION_LOCKED', 'Platform session is locked', request.id);
    return null;
  }
  if (status.status !== 'active') {
    await pool.query('UPDATE factory_sessions SET revoked_at = now() WHERE id = $1', [row.id]);
    sendError(reply, 401, 'SESSION_REVOKED', 'Platform session is no longer active', request.id);
    return null;
  }

  return {
    id: row.id,
    platformBusinessSessionId: row.platform_business_session_id,
    user: {
      id: row.user_id,
      login: row.user_login,
      displayName: row.user_display_name,
      roles: Array.isArray(row.user_roles) ? (row.user_roles as string[]) : [],
    },
    grantedCapabilities: Array.isArray(row.granted_capabilities)
      ? (row.granted_capabilities as string[])
      : [],
    expiresAt: row.expires_at.toISOString(),
    csrfToken,
  };
}

export function isAdmin(session: AuthenticatedFactorySession): boolean {
  return session.user.roles.includes('platform_admin') || session.user.roles.includes('admin');
}
