import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import {
  canAccessSystemStorage,
  hasSystemPermission,
  parseUserAvatarSpec,
  type UserRole,
  type UserStatus,
  type UserSummary,
} from '@swhi/system-contracts';
import { sha256Hex, timingSafeEqualHex } from '../auth/crypto.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError, verifyTrustedOrigin } from './security.js';

export function deriveCsrfToken(
  csrfSecret: string,
  sessionId: string,
  csrfHash: string
): string {
  return crypto
    .createHmac('sha256', csrfSecret)
    .update(`${sessionId}:${csrfHash}`)
    .digest('base64url');
}

export interface ActiveSessionRecord {
  sessionId: string;
  familyId: string;
  userId: string;
  csrfHash: string;
  expiresAt: Date;
  lockedAt: Date | null;
  user: UserSummary;
}

declare module 'fastify' {
  interface FastifyRequest {
    activeSession: ActiveSessionRecord | null;
  }
}

export async function resolveActiveSession(
  pool: Pool,
  config: PlatformApiConfig,
  request: FastifyRequest
): Promise<ActiveSessionRecord | null> {
  const rawToken = request.cookies?.[config.sessionCookieName];
  if (!rawToken || rawToken.length < 20) return null;

  const tokenHash = sha256Hex(rawToken);
  const res = await pool.query<{
    session_id: string;
    family_id: string;
    user_id: string;
    csrf_hash: string;
    expires_at: Date;
    locked_at: Date | null;
    login: string;
    external_login: string | null;
    display_name: string;
    status: UserStatus;
    system_permissions?: string[] | null;
    avatar_config?: unknown;
    avatar_revision?: number | null;
    roles: UserRole[] | null;
  }>(
    `SELECT s.id AS session_id, s.family_id, s.user_id, s.csrf_hash, s.expires_at, s.locked_at,
            u.login, u.external_login, u.display_name, u.status, u.system_permissions,
            u.avatar_config, u.avatar_revision,
            COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
     FROM sessions s
     INNER JOIN session_families f ON f.id = s.family_id AND f.revoked_at IS NULL
     INNER JOIN users u ON u.id = s.user_id
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     WHERE s.token_hash = $1 AND u.auth_realm = $2
       AND s.revoked_at IS NULL
       AND s.expires_at > now()
     GROUP BY s.id, u.id`,
    [tokenHash, config.enterprise?.realm ?? 'local']
  );

  const row = res.rows[0];
  if (!row) return null;

  // Enforce live account active status on every request (plan.md §9.4, T05, T22)
  if (row.status !== 'active') {
    await pool.query(`UPDATE session_families SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`, [
      row.family_id,
    ]);
    return null;
  }

  const avatar = parseUserAvatarSpec(row.avatar_config);
  const avatarRevision =
    typeof row.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
      ? row.avatar_revision
      : undefined;

  return {
    sessionId: row.session_id,
    familyId: row.family_id,
    userId: row.user_id,
    csrfHash: row.csrf_hash,
    expiresAt: new Date(row.expires_at),
    lockedAt: row.locked_at ? new Date(row.locked_at) : null,
    user: {
      id: row.user_id,
      login: row.login,
      ...(row.external_login ? { enterpriseLogin: row.external_login } : {}),
      displayName: row.display_name,
      status: row.status,
      roles: row.roles ?? [],
      ...(Array.isArray(row.system_permissions)
        ? { systemPermissions: row.system_permissions }
        : {}),
      ...(avatar
        ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
        : avatarRevision && avatarRevision > 0
          ? { avatar: null, avatarRevision }
          : {}),
    },
  };
}

export function verifySessionCsrf(
  request: FastifyRequest,
  session: ActiveSessionRecord,
  config: PlatformApiConfig
): boolean {
  const headerVal = request.headers['x-csrf-token'];
  if (typeof headerVal !== 'string' || headerVal.length < 16) return false;
  const expected = deriveCsrfToken(config.csrfSecret, session.sessionId, session.csrfHash);
  return timingSafeEqualHex(headerVal, expected);
}

export function setSessionCookie(
  reply: FastifyReply,
  config: PlatformApiConfig,
  rawToken: string,
  expiresAt: Date
): void {
  reply.setCookie(config.sessionCookieName, rawToken, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearSessionCookie(reply: FastifyReply, config: PlatformApiConfig): void {
  reply.clearCookie(config.sessionCookieName, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
}

export function requireMutationProtection(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig,
  session?: ActiveSessionRecord | null
): boolean {
  if (!verifyTrustedOrigin(request, config)) {
    sendApiError(reply, 403, 'ORIGIN_FORBIDDEN', 'Untrusted request origin', request.id);
    return false;
  }
  if (session && !verifySessionCsrf(request, session, config)) {
    sendApiError(reply, 403, 'CSRF_INVALID', 'Invalid or missing CSRF token', request.id);
    return false;
  }
  return true;
}

export function requireUnlockedSession(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig,
  isMutation: boolean
): ActiveSessionRecord | null {
  const session = request.activeSession;
  if (!session) {
    sendApiError(reply, 401, 'UNAUTHENTICATED', 'Authentication required', request.id);
    return null;
  }
  if (session.lockedAt) {
    sendApiError(reply, 423, 'SESSION_LOCKED', 'Session is locked; unlock required', request.id);
    return null;
  }
  if (isMutation && !requireMutationProtection(request, reply, config, session)) {
    return null;
  }
  return session;
}

export function requireAdminSession(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig,
  isMutation: boolean
): ActiveSessionRecord | null {
  const session = requireUnlockedSession(request, reply, config, isMutation);
  if (!session) return null;
  if (!session.user.roles.includes('platform_admin')) {
    sendApiError(reply, 403, 'FORBIDDEN', 'Platform administrator role required', request.id);
    return null;
  }
  return session;
}

export function requireStorageViewSession(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): ActiveSessionRecord | null {
  const session = requireUnlockedSession(request, reply, config, false);
  if (!session) return null;
  if (!canAccessSystemStorage(session.user)) {
    sendApiError(reply, 403, 'FORBIDDEN', 'Storage management permission required', request.id);
    return null;
  }
  return session;
}

export function requireSystemPermission(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig,
  isMutation: boolean,
  requiredPermission: string
): ActiveSessionRecord | null {
  const session = requireUnlockedSession(request, reply, config, isMutation);
  if (!session) return null;
  if (!hasSystemPermission(session.user, requiredPermission)) {
    sendApiError(
      reply,
      403,
      'FORBIDDEN',
      `Missing required system permission: ${requiredPermission}`,
      request.id
    );
    return null;
  }
  return session;
}
