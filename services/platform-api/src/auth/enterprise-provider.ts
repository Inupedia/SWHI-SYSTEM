import type { Pool, PoolClient } from 'pg';
import { AppManifestSchema, type UserSummary } from '@swhi/system-contracts';
import type { AuthProvider, AuthVerificationResult } from './auth-provider.js';
import { sha256Hex } from './crypto.js';
import {
  authenticateEnterprise,
  type EnterpriseAppGrant,
  type EnterpriseConfig,
} from './enterprise-client.js';

async function syncEnterpriseAuthorization(
  client: PoolClient,
  userId: string,
  authz: { isPlatformAdmin: boolean; appGrants: EnterpriseAppGrant[] }
): Promise<void> {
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
    private readonly config: EnterpriseConfig
  ) {}

  async verifyCredentials(login: string, password: string): Promise<AuthVerificationResult> {
    const identity = await authenticateEnterprise(this.config, login, password);
    if (!identity) return { authenticated: false, reason: 'invalid_credentials' };

    // S01 and Files still use users.login for membership. Never inherit a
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
      await syncEnterpriseAuthorization(client, account.id, identity);
      const {
        rows: [user],
      } = await client.query<UserSummary>(
        `SELECT u.id, u.login, u.external_login AS "enterpriseLogin", u.display_name AS "displayName",
                u.status, array_agg(r.role_name ORDER BY r.role_name) AS roles
         FROM users u JOIN user_roles r ON r.user_id = u.id WHERE u.id = $1 GROUP BY u.id`,
        [account.id]
      );
      await client.query('COMMIT');
      return { authenticated: true, user, expiresAt: identity.expiresAt };
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
  }

  async verifyUserPassword(userId: string, password: string): Promise<boolean> {
    const {
      rows: [account],
    } = await this.pool.query<{ external_login: string; external_subject: string }>(
      `SELECT external_login, external_subject FROM users
       WHERE id = $1 AND auth_realm = $2 AND status = 'active'`,
      [userId, this.config.realm]
    );
    if (!account) return false;
    const identity = await authenticateEnterprise(this.config, account.external_login, password);
    if (identity?.subject !== account.external_subject) return false;

    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      await syncEnterpriseAuthorization(client, userId, identity);
      await client.query('COMMIT');
    } catch (err) {
      await client.query('ROLLBACK');
      throw err;
    } finally {
      client.release();
    }
    return true;
  }
}
