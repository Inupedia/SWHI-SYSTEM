import type { Pool } from 'pg';
import {
  AppCapabilitySchema,
  AppManifestSchema,
  parseUserAvatarSpec,
  type AppCapability,
  type RedeemLaunchTicketResponse,
} from '@swhi/system-contracts';
import { recordAuditEvent } from '../audit/audit-service.js';
import { RedeemLaunchTicketResponseSchema } from '../schemas.js';
import type { ServiceIdentity } from './service-credentials.js';

export function currentAudienceManifest(manifest: unknown, service: ServiceIdentity) {
  const parsed = AppManifestSchema.safeParse(manifest);
  if (
    !parsed.success ||
    parsed.data.id !== service.appId ||
    parsed.data.trustMode !== 'trusted_internal' ||
    new URL(parsed.data.entry).origin !== service.audienceOrigin
  ) {
    return null;
  }
  return parsed.data;
}

export async function redeemLaunchTicket(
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
      auth_realm: string;
      external_login?: string | null;
      dept_id?: string | null;
      dept_name?: string | null;
      enterprise_roles?: string[] | null;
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
       RETURNING u.id AS user_id, u.login, u.auth_realm, u.external_login, u.dept_id,
                 (SELECT d.name FROM directory_departments d WHERE d.auth_realm = u.auth_realm AND d.dept_id = u.dept_id LIMIT 1) AS dept_name,
                 u.enterprise_roles, u.display_name, u.avatar_config, u.avatar_revision, s.family_id,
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
    const granted = new Set(
      row.allowed_capabilities.filter(
        (capability): capability is AppCapability => AppCapabilitySchema.safeParse(capability).success
      )
    );
    const avatar = parseUserAvatarSpec(row.avatar_config);
    const avatarRevision =
      typeof row.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
        ? row.avatar_revision
        : undefined;
    const rawPerms = Array.isArray(row.granted_permissions) ? row.granted_permissions : [];
    const effectiveGrantedPermissions =
      row.auth_realm === 'local' && rawPerms.length === 0 ? undefined : rawPerms;
    const isEnterpriseRealm = row.auth_realm !== 'local';
    const response = RedeemLaunchTicketResponseSchema.parse({
      verified: true,
      user: {
        id: row.user_id,
        login: row.login,
        ...(row.external_login?.trim() ? { enterpriseLogin: row.external_login.trim() } : {}),
        displayName: row.display_name,
        roles: roles.rows.map((role) => role.role_name),
        ...(isEnterpriseRealm
          ? { enterpriseRoles: Array.isArray(row.enterprise_roles) ? row.enterprise_roles : [] }
          : Array.isArray(row.enterprise_roles) && row.enterprise_roles.length > 0
            ? { enterpriseRoles: row.enterprise_roles }
            : {}),
        ...(row.dept_id
          ? { deptId: row.dept_id, deptName: row.dept_name ?? null }
          : isEnterpriseRealm
            ? { deptId: null, deptName: null }
            : {}),
        ...(avatar
          ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
          : avatarRevision && avatarRevision > 0
            ? { avatar: null, avatarRevision }
            : {}),
      },
      appId: service.appId,
      audienceOrigin: service.audienceOrigin,
      grantedCapabilities: manifest.capabilities.filter((capability) => granted.has(capability)),
      ...(effectiveGrantedPermissions !== undefined
        ? { grantedPermissions: effectiveGrantedPermissions }
        : {}),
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
