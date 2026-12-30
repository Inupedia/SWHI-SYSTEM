import type { Pool, PoolClient } from 'pg';
import {
  AppManifestSchema,
  parseUserAvatarSpec,
  type UserRole,
  type UserStatus,
  type UserSummary,
} from '@swhi/system-contracts';
import type {
  AuthProvider,
  AuthVerificationResult,
  SessionAuthRefreshResult,
} from './auth-provider.js';
import { decryptUpstreamToken, sha256Hex } from './crypto.js';
import {
  authenticateEnterprise,
  fetchEnterpriseAuthorization,
  IdentityUnavailable,
  type EnterpriseAppGrant,
  type EnterpriseConfig,
} from './enterprise-client.js';

const LIVE_SYNC_COOLDOWN_MS = 5_000;

async function selectUserSummary(client: PoolClient, userId: string): Promise<UserSummary> {
  const {
    rows: [row],
  } = await client.query<{
    id: string;
    login: string;
    enterpriseLogin?: string | null;
    displayName: string;
    status: UserStatus;
    roles: UserRole[];
    system_permissions?: string[] | null;
    avatar_config?: unknown;
    avatar_revision?: number | null;
  }>(
    `SELECT u.id, u.login, u.external_login AS "enterpriseLogin", u.display_name AS "displayName",
            u.status, u.system_permissions, u.avatar_config, u.avatar_revision,
            array_agg(r.role_name ORDER BY r.role_name) AS roles
     FROM users u JOIN user_roles r ON r.user_id = u.id WHERE u.id = $1 GROUP BY u.id`,
    [userId]
  );
  const avatar = parseUserAvatarSpec(row?.avatar_config);
  const avatarRevision =
    typeof row?.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
      ? row.avatar_revision
      : undefined;
  return {
    id: row!.id,
    login: row!.login,
    ...(row!.enterpriseLogin ? { enterpriseLogin: row!.enterpriseLogin } : {}),
    displayName: row!.displayName,
    status: row!.status,
    roles: row!.roles ?? [],
    ...(Array.isArray(row?.system_permissions)
      ? { systemPermissions: row!.system_permissions }
      : {}),
    ...(avatar
      ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
      : avatarRevision && avatarRevision > 0
        ? { avatar: null, avatarRevision }
        : {}),
  };
}

async function syncEnterpriseAuthorization(
  client: PoolClient,
  userId: string,
  authz: {
    isPlatformAdmin: boolean;
    systemPermissions: string[];
    appGrants: EnterpriseAppGrant[];
    enterpriseRoles?: string[];
    deptId?: string | null;
    deptName?: string | null;
  },
  realm?: string
): Promise<void> {
  const cleanDeptId = authz.deptId?.trim() || null;
  const cleanDeptName = (authz.deptName?.trim() || cleanDeptId || '').slice(0, 160);
  if (realm && cleanDeptId && cleanDeptName) {
    await client.query(
      `INSERT INTO directory_departments (auth_realm, dept_id, name)
       VALUES ($1, $2, $3)
       ON CONFLICT (auth_realm, dept_id) DO UPDATE SET name = EXCLUDED.name`,
      [realm, cleanDeptId, cleanDeptName]
    );
  }
  await client.query(
    `UPDATE users
     SET system_permissions = $2::text[],
         enterprise_roles = $3::text[],
         dept_id = CASE WHEN $5::boolean THEN $4::text ELSE COALESCE($4::text, dept_id) END
     WHERE id = $1`,
    [
      userId,
      authz.systemPermissions,
      authz.enterpriseRoles ?? [],
      cleanDeptId,
      Boolean(realm),
    ]
  );
  await client.query(
    `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'employee') ON CONFLICT DO NOTHING`,
    [userId]
  );
  if (authz.isPlatformAdmin) {
    await client.query(
      `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'platform_admin') ON CONFLICT DO NOTHING`,
      [userId]
    );
  } else {
    await client.query(
      `DELETE FROM user_roles WHERE user_id = $1 AND role_name = 'platform_admin'`,
      [userId]
    );
  }

  // Only grant apps that are explicitly registered & enabled in SWHI's local `apps` allowlist.
  const requestedIds = authz.appGrants.map((grant) => grant.appId);
  const permsByApp = new Map(authz.appGrants.map((grant) => [grant.appId, grant.permissions]));
  const grantedIds: string[] = [];

  if (requestedIds.length > 0) {
    const appsRes = await client.query<{ id: string; manifest: unknown }>(
      `SELECT id, manifest FROM apps WHERE enabled = true AND id = ANY($1::text[])`,
      [requestedIds]
    );
    for (const row of appsRes.rows) {
      const parsed = AppManifestSchema.safeParse(row.manifest);
      if (!parsed.success) continue;
      grantedIds.push(row.id);
      await client.query(
        `INSERT INTO app_grants (user_id, app_id, allowed_capabilities, granted_permissions)
         VALUES ($1, $2, $3::text[], $4::text[])
         ON CONFLICT (user_id, app_id) DO UPDATE
         SET allowed_capabilities = EXCLUDED.allowed_capabilities,
             granted_permissions = EXCLUDED.granted_permissions,
             updated_at = now()`,
        [userId, row.id, parsed.data.capabilities, permsByApp.get(row.id) ?? []]
      );
    }
  }

  if (grantedIds.length > 0) {
    await client.query(
      `DELETE FROM app_grants WHERE user_id = $1 AND NOT (app_id = ANY($2::text[]))`,
      [userId, grantedIds]
    );
  } else {
    await client.query(`DELETE FROM app_grants WHERE user_id = $1`, [userId]);
  }
}

export class EnterpriseAuthProvider implements AuthProvider {
  readonly id = 'enterprise';

  constructor(
    private readonly pool: Pool,
    private readonly config: EnterpriseConfig,
    private readonly tokenEncryptionSecret: string
  ) {}

  async verifyCredentials(login: string, password: string): Promise<AuthVerificationResult> {
    const identity = await authenticateEnterprise(this.config, login, password);
    if (!identity) return { authenticated: false, reason: 'invalid_credentials' };

    // Production Management and Files still use users.login for membership. Never inherit a
    // same-named local user's roles, memberships, files or existing app grants.
    const alias = 'enterprise.' + sha256Hex(this.config.realm + ':' + identity.subject).slice(0, 32);
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const {
        rows: [account],
      } = await client.query<{ id: string }>(
        `INSERT INTO users (login, display_name, auth_realm, external_subject, external_login)
         VALUES ($1, $2, $3, $4, $5)
         ON CONFLICT (auth_realm, external_subject) DO UPDATE
         SET display_name = EXCLUDED.display_name, external_login = EXCLUDED.external_login,
             updated_at = now()
         WHERE users.status = 'active'
         RETURNING id`,
        [alias, identity.displayName, this.config.realm, identity.subject, identity.login]
      );
      if (!account) {
        await client.query('ROLLBACK');
        return { authenticated: false, reason: 'account_disabled' };
      }
      await syncEnterpriseAuthorization(client, account.id, identity, this.config.realm);
      const user = await selectUserSummary(client, account.id);
      await client.query('COMMIT');
      return {
        authenticated: true,
        user,
        expiresAt: identity.expiresAt,
        upstreamToken: identity.upstreamToken,
      };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async reauthenticateUser(
    userId: string,
    password: string
  ): Promise<{ valid: boolean; user?: UserSummary; upstreamToken?: string }> {
    const {
      rows: [account],
    } = await this.pool.query<{ external_login: string; external_subject: string }>(
      `SELECT external_login, external_subject FROM users
       WHERE id = $1 AND auth_realm = $2 AND status = 'active'`,
      [userId, this.config.realm]
    );
    if (!account) return { valid: false };
    const identity = await authenticateEnterprise(this.config, account.external_login, password);
    if (identity?.subject !== account.external_subject) return { valid: false };

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE users SET display_name = $1, external_login = $2, updated_at = now() WHERE id = $3`,
        [identity.displayName, identity.login, userId]
      );
      await syncEnterpriseAuthorization(client, userId, identity, this.config.realm);
      const user = await selectUserSummary(client, userId);
      await client.query('COMMIT');
      return { valid: true, user, upstreamToken: identity.upstreamToken };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async verifyUserPassword(userId: string, password: string): Promise<boolean> {
    const res = await this.reauthenticateUser(userId, password);
    return res.valid;
  }

  async refreshSessionAuthorization(
    sessionId: string,
    userId: string,
    options?: { force?: boolean }
  ): Promise<SessionAuthRefreshResult> {
    const res = await this.pool.query<{
      family_id: string;
      upstream_token_enc: string | null;
      upstream_synced_at: Date | null;
      external_subject: string | null;
    }>(
      `SELECT s.family_id, s.upstream_token_enc, s.upstream_synced_at, u.external_subject
       FROM sessions s
       INNER JOIN users u ON u.id = s.user_id
       WHERE s.id = $1 AND s.user_id = $2 AND u.auth_realm = $3
         AND s.revoked_at IS NULL AND s.locked_at IS NULL AND s.expires_at > now()`,
      [sessionId, userId, this.config.realm]
    );
    const row = res.rows[0];
    if (!row) return { status: 'skipped' };

    if (!row.upstream_token_enc || !row.external_subject) {
      await revokeEnterpriseSessionFamily(this.pool, row.family_id);
      return { status: 'revoked', reason: 'upstream_token_missing' };
    }

    if (
      !options?.force &&
      row.upstream_synced_at &&
      Date.now() - new Date(row.upstream_synced_at).getTime() < LIVE_SYNC_COOLDOWN_MS
    ) {
      return { status: 'skipped' };
    }

    const accessToken = decryptUpstreamToken(this.tokenEncryptionSecret, row.upstream_token_enc);
    if (!accessToken) {
      await revokeEnterpriseSessionFamily(this.pool, row.family_id);
      return { status: 'revoked', reason: 'upstream_token_corrupt' };
    }

    let snapshot;
    try {
      snapshot = await fetchEnterpriseAuthorization(this.config, accessToken, {
        subject: row.external_subject,
      });
    } catch (err) {
      if (err instanceof IdentityUnavailable) return { status: 'unavailable' };
      throw err;
    }

    if (!snapshot) {
      // Upstream invalidated/kicked the token (e.g., role demotion, menu change, or account disable).
      // Revoke the SWHI session family immediately so stale admin/app grants can never persist.
      await revokeEnterpriseSessionFamily(this.pool, row.family_id);
      return { status: 'revoked', reason: 'upstream_unauthorized' };
    }

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE users SET display_name = $1, external_login = $2, updated_at = now() WHERE id = $3`,
        [snapshot.displayName, snapshot.login, userId]
      );
      await syncEnterpriseAuthorization(client, userId, snapshot, this.config.realm);
      await client.query(`UPDATE sessions SET upstream_synced_at = now() WHERE id = $1`, [sessionId]);
      const user = await selectUserSummary(client, userId);
      await client.query('COMMIT');
      return { status: 'synced', user };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }
}

async function revokeEnterpriseSessionFamily(pool: Pool, familyId: string): Promise<void> {
  await pool.query(
    `UPDATE session_families SET revoked_at = now() WHERE id = $1 AND revoked_at IS NULL`,
    [familyId]
  );
  await pool.query(
    `UPDATE sessions SET upstream_token_enc = NULL WHERE family_id = $1 AND upstream_token_enc IS NOT NULL`,
    [familyId]
  );
}
