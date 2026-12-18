import crypto from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { AppCapabilitySchema, AppManifestSchema, type AppCapability } from '@swhi/system-contracts';
import { sha256Hex, timingSafeEqualHex } from '../auth/crypto.js';
import { recordAuditEvent } from '../audit/audit-service.js';
import type { PlatformApiConfig } from '../config/env.js';
import { sendApiError } from '../middleware/security.js';

export const DIAGNOSTICS_APP_ID = 'dev.diagnostics';

const COOKIE_VERSION = 'v1';
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface DiagnosticsActiveSession {
  bindingId: string;
  familyId: string;
  sessionId: string;
  userId: string;
  expiresAt: Date;
  lockedAt: Date | null;
  authRealm: string;
  upstreamTokenEnc: string | null;
  grantedCapabilities: string[];
  grantedPermissions: string[];
  user: {
    id: string;
    login: string;
    enterpriseLogin?: string;
    displayName: string;
    roles: string[];
    isPlatformAdmin: boolean;
  };
}

export function getDiagnosticsCookieName(config: PlatformApiConfig): string {
  return (
    config.diagnosticsSessionCookieName ??
    (config.cookieSecure ? '__Host-swhi_diag_session' : 'swhi_diagnostics_session')
  );
}

export function isDiagnosticsEnabled(config: PlatformApiConfig): boolean {
  return config.diagnosticsEnabled === true && Boolean(config.diagnosticsOrigin);
}

export function requireDiagnosticsEnabled(
  request: FastifyRequest,
  reply: FastifyReply,
  config: PlatformApiConfig
): boolean {
  if (!isDiagnosticsEnabled(config)) {
    sendApiError(reply, 404, 'NOT_FOUND', 'Route not found', request.id);
    return false;
  }
  return true;
}

export function verifyDiagnosticsOrigin(
  request: FastifyRequest,
  config: PlatformApiConfig
): boolean {
  const origin = request.headers.origin;
  if (!origin || !config.diagnosticsOrigin) return false;
  return origin === config.diagnosticsOrigin;
}

export function signDiagnosticsCookie(csrfSecret: string, bindingId: string): string {
  const sig = crypto
    .createHmac('sha256', csrfSecret)
    .update(`swhi:diag-session:${COOKIE_VERSION}:${bindingId}`)
    .digest('base64url');
  return `${COOKIE_VERSION}.${bindingId}.${sig}`;
}

export function verifyDiagnosticsCookie(csrfSecret: string, rawCookie: string): string | null {
  const parts = rawCookie.split('.');
  if (parts.length !== 3 || parts[0] !== COOKIE_VERSION) return null;
  const bindingId = parts[1] ?? '';
  const signature = parts[2] ?? '';
  if (!UUID_RE.test(bindingId) || signature.length < 32) return null;
  const expected = crypto
    .createHmac('sha256', csrfSecret)
    .update(`swhi:diag-session:${COOKIE_VERSION}:${bindingId}`)
    .digest('base64url');
  if (!timingSafeEqualHex(signature, expected)) return null;
  return bindingId;
}

export function deriveDiagnosticsCsrfToken(csrfSecret: string, bindingId: string): string {
  return crypto
    .createHmac('sha256', csrfSecret)
    .update(`swhi:diag-csrf:${COOKIE_VERSION}:${bindingId}`)
    .digest('base64url');
}

export function verifyDiagnosticsCsrf(
  request: FastifyRequest,
  bindingId: string,
  config: PlatformApiConfig
): boolean {
  const headerVal = request.headers['x-csrf-token'];
  if (typeof headerVal !== 'string' || headerVal.length < 16) return false;
  const expected = deriveDiagnosticsCsrfToken(config.csrfSecret, bindingId);
  return timingSafeEqualHex(headerVal, expected);
}

export function setDiagnosticsSessionCookie(
  reply: FastifyReply,
  config: PlatformApiConfig,
  bindingId: string,
  expiresAt: Date
): void {
  const value = signDiagnosticsCookie(config.csrfSecret, bindingId);
  reply.setCookie(getDiagnosticsCookieName(config), value, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
    expires: expiresAt,
  });
}

export function clearDiagnosticsSessionCookie(
  reply: FastifyReply,
  config: PlatformApiConfig
): void {
  reply.clearCookie(getDiagnosticsCookieName(config), {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'lax',
    path: '/',
  });
}

function matchesDiagnosticsManifest(manifest: unknown, audienceOrigin: string) {
  const parsed = AppManifestSchema.safeParse(manifest);
  if (
    !parsed.success ||
    parsed.data.id !== DIAGNOSTICS_APP_ID ||
    parsed.data.trustMode !== 'trusted_internal'
  ) {
    return null;
  }
  try {
    if (new URL(parsed.data.entry).origin !== audienceOrigin) return null;
  } catch {
    return null;
  }
  return parsed.data;
}

/**
 * Atomically redeems a single-use ADR-011 Launch Ticket for `dev.diagnostics`
 * and creates a `business_session_bindings` row (zero extra DB tables).
 */
export async function redeemDiagnosticsLaunchTicket(
  pool: Pool,
  config: PlatformApiConfig,
  rawTicket: string,
  requestId: string
): Promise<DiagnosticsActiveSession | null> {
  const audienceOrigin = config.diagnosticsOrigin;
  if (!audienceOrigin) return null;
  const ticketHash = sha256Hex(rawTicket);
  const realm = config.enterprise?.realm ?? 'local';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const redeemed = await client.query<{
      user_id: string;
      login: string;
      external_login: string | null;
      display_name: string;
      auth_realm: string;
      session_id: string;
      family_id: string;
      expires_at: Date;
      upstream_token_enc: string | null;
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
       RETURNING u.id AS user_id, u.login, u.external_login, u.display_name, u.auth_realm,
                 s.id AS session_id, s.family_id, s.expires_at, s.upstream_token_enc,
                 a.manifest, g.allowed_capabilities, g.granted_permissions`,
      [ticketHash, DIAGNOSTICS_APP_ID, audienceOrigin, realm]
    );

    const row = redeemed.rows[0];
    const manifest = row ? matchesDiagnosticsManifest(row.manifest, audienceOrigin) : null;
    if (!row || !manifest) {
      await client.query('ROLLBACK');
      return null;
    }

    const rolesRes = await client.query<{ role_name: string }>(
      `SELECT role_name FROM user_roles WHERE user_id = $1 ORDER BY role_name ASC`,
      [row.user_id]
    );
    const roles = rolesRes.rows.map((r) => r.role_name);

    const bindingRes = await client.query<{ id: string }>(
      `INSERT INTO business_session_bindings (family_id, user_id, app_id, audience_origin)
       VALUES ($1, $2, $3, $4) RETURNING id`,
      [row.family_id, row.user_id, DIAGNOSTICS_APP_ID, audienceOrigin]
    );
    const bindingId = bindingRes.rows[0]!.id;

    const grantedCapsSet = new Set(
      (row.allowed_capabilities ?? []).filter(
        (cap): cap is AppCapability => AppCapabilitySchema.safeParse(cap).success
      )
    );
    const grantedCapabilities = manifest.capabilities.filter((cap) => grantedCapsSet.has(cap));
    const grantedPermissions = Array.isArray(row.granted_permissions)
      ? row.granted_permissions
      : [];

    await recordAuditEvent(client, {
      actorId: row.user_id,
      action: 'diagnostics.auth.redeem_ticket',
      targetType: 'app',
      targetId: DIAGNOSTICS_APP_ID,
      outcome: 'success',
      requestId,
      metadata: { audienceOrigin },
    });

    await client.query('COMMIT');
    return {
      bindingId,
      familyId: row.family_id,
      sessionId: row.session_id,
      userId: row.user_id,
      expiresAt: new Date(row.expires_at),
      lockedAt: null,
      authRealm: row.auth_realm,
      upstreamTokenEnc: row.upstream_token_enc,
      grantedCapabilities,
      grantedPermissions,
      user: {
        id: row.user_id,
        login: row.login,
        ...(row.external_login ? { enterpriseLogin: row.external_login } : {}),
        displayName: row.display_name,
        roles,
        isPlatformAdmin: roles.includes('platform_admin'),
      },
    };
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

/**
 * Resolves the live diagnostics session against PostgreSQL so session revocation,
 * lock-screen, account disablement, or grant removal take effect immediately.
 */
export async function resolveDiagnosticsSession(
  pool: Pool,
  config: PlatformApiConfig,
  request: FastifyRequest
): Promise<DiagnosticsActiveSession | null> {
  if (!isDiagnosticsEnabled(config) || !config.diagnosticsOrigin) return null;
  const rawCookie = request.cookies?.[getDiagnosticsCookieName(config)];
  if (!rawCookie) return null;

  const bindingId = verifyDiagnosticsCookie(config.csrfSecret, rawCookie);
  if (!bindingId) return null;

  const realm = config.enterprise?.realm ?? 'local';
  const res = await pool.query<{
    binding_id: string;
    family_id: string;
    session_id: string;
    user_id: string;
    locked_at: Date | null;
    expires_at: Date;
    upstream_token_enc: string | null;
    login: string;
    external_login: string | null;
    display_name: string;
    auth_realm: string;
    manifest: unknown;
    allowed_capabilities: string[];
    granted_permissions: string[];
    roles: string[] | null;
  }>(
    `SELECT b.id AS binding_id, b.family_id, s.id AS session_id, s.user_id,
            s.locked_at, s.expires_at, s.upstream_token_enc,
            u.login, u.external_login, u.display_name, u.auth_realm,
            a.manifest, g.allowed_capabilities, g.granted_permissions,
            COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
     FROM business_session_bindings b
     INNER JOIN session_families f ON f.id = b.family_id AND f.revoked_at IS NULL
     INNER JOIN sessions s ON s.family_id = f.id AND s.revoked_at IS NULL AND s.expires_at > now()
     INNER JOIN users u ON u.id = f.user_id AND u.status = 'active' AND u.auth_realm = $4
     INNER JOIN apps a ON a.id = b.app_id AND a.enabled = true
     INNER JOIN app_grants g ON g.user_id = f.user_id AND g.app_id = a.id
     LEFT JOIN user_roles ur ON ur.user_id = u.id
     WHERE b.id = $1 AND b.app_id = $2 AND b.audience_origin = $3
     GROUP BY b.id, s.id, u.id, a.id, g.user_id, g.app_id
     ORDER BY s.created_at DESC
     LIMIT 1`,
    [bindingId, DIAGNOSTICS_APP_ID, config.diagnosticsOrigin, realm]
  );

  const row = res.rows[0];
  if (!row) return null;
  const manifest = matchesDiagnosticsManifest(row.manifest, config.diagnosticsOrigin);
  if (!manifest) return null;

  const roles = Array.isArray(row.roles) ? row.roles : [];
  const grantedCapsSet = new Set(
    (row.allowed_capabilities ?? []).filter(
      (cap): cap is AppCapability => AppCapabilitySchema.safeParse(cap).success
    )
  );

  return {
    bindingId: row.binding_id,
    familyId: row.family_id,
    sessionId: row.session_id,
    userId: row.user_id,
    expiresAt: new Date(row.expires_at),
    lockedAt: row.locked_at ? new Date(row.locked_at) : null,
    authRealm: row.auth_realm,
    upstreamTokenEnc: row.upstream_token_enc,
    grantedCapabilities: manifest.capabilities.filter((cap) => grantedCapsSet.has(cap)),
    grantedPermissions: Array.isArray(row.granted_permissions) ? row.granted_permissions : [],
    user: {
      id: row.user_id,
      login: row.login,
      ...(row.external_login ? { enterpriseLogin: row.external_login } : {}),
      displayName: row.display_name,
      roles,
      isPlatformAdmin: roles.includes('platform_admin'),
    },
  };
}

export async function requireUnlockedDiagnosticsSession(
  pool: Pool,
  config: PlatformApiConfig,
  request: FastifyRequest,
  reply: FastifyReply,
  isMutation: boolean
): Promise<DiagnosticsActiveSession | null> {
  if (!requireDiagnosticsEnabled(request, reply, config)) return null;

  if (isMutation && !verifyDiagnosticsOrigin(request, config)) {
    sendApiError(reply, 403, 'ORIGIN_FORBIDDEN', 'Untrusted diagnostics request origin', request.id);
    return null;
  }

  const session = await resolveDiagnosticsSession(pool, config, request);
  if (!session) {
    sendApiError(reply, 401, 'UNAUTHENTICATED', 'Diagnostics authentication required', request.id);
    return null;
  }
  if (session.lockedAt) {
    sendApiError(reply, 423, 'SESSION_LOCKED', 'Desktop session is locked; unlock required', request.id);
    return null;
  }
  if (isMutation && !verifyDiagnosticsCsrf(request, session.bindingId, config)) {
    sendApiError(reply, 403, 'CSRF_INVALID', 'Invalid or missing diagnostics CSRF token', request.id);
    return null;
  }
  return session;
}

export async function ensureProductionProbeBinding(
  pool: Pool,
  config: PlatformApiConfig,
  session: DiagnosticsActiveSession
): Promise<
  | { ok: true; businessSessionId: string }
  | { ok: false; code: string; message: string }
> {
  const pmService = [...config.serviceCredentials.values()].find(
    (credential) => credential.appId === 'production.management'
  );
  if (!pmService) {
    return {
      ok: false,
      code: 'PRODUCTION_SERVICE_NOT_CONFIGURED',
      message: '平台未配置 production.management 内部服务凭据',
    };
  }

  const grantRes = await pool.query<{ app_id: string }>(
    `SELECT g.app_id
     FROM app_grants g
     INNER JOIN apps a ON a.id = g.app_id AND a.enabled = true
     WHERE g.user_id = $1 AND g.app_id = 'production.management'
     LIMIT 1`,
    [session.userId]
  );
  if (!grantRes.rows[0]) {
    return {
      ok: false,
      code: 'NO_PRODUCTION_GRANT',
      message: '当前账号未被授予 production.management 应用权限，无法代理业务探针',
    };
  }

  const existing = await pool.query<{ id: string }>(
    `SELECT id
     FROM business_session_bindings
     WHERE family_id = $1 AND user_id = $2 AND app_id = 'production.management' AND audience_origin = $3
     ORDER BY created_at DESC
     LIMIT 1`,
    [session.familyId, session.userId, pmService.audienceOrigin]
  );
  if (existing.rows[0]) {
    return { ok: true, businessSessionId: existing.rows[0].id };
  }

  const created = await pool.query<{ id: string }>(
    `INSERT INTO business_session_bindings (family_id, user_id, app_id, audience_origin)
     VALUES ($1, $2, 'production.management', $3)
     RETURNING id`,
    [session.familyId, session.userId, pmService.audienceOrigin]
  );
  return { ok: true, businessSessionId: created.rows[0]!.id };
}
