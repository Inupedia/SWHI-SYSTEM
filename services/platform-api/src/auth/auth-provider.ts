import type { Pool } from 'pg';
import {
  parseUserAvatarSpec,
  type UserRole,
  type UserStatus,
  type UserSummary,
} from '@swhi/system-contracts';
import { verifyDummyPassword, verifyPassword } from './crypto.js';

export interface AuthVerificationResult {
  authenticated: boolean;
  reason?: 'invalid_credentials' | 'account_disabled';
  user?: UserSummary;
  expiresAt?: number;
  /** Optional short-lived upstream token encrypted server-side on the session; never exposed to clients. */
  upstreamToken?: string;
}

export type SessionAuthRefreshResult =
  | { status: 'synced'; user: UserSummary }
  | { status: 'skipped' }
  | {
      status: 'revoked';
      reason: 'upstream_unauthorized' | 'upstream_token_missing' | 'upstream_token_corrupt';
    }
  | { status: 'unavailable' };

export interface AuthProvider {
  readonly id: string;
  verifyCredentials(login: string, password: string): Promise<AuthVerificationResult>;
  verifyUserPassword(userId: string, password: string): Promise<boolean>;
  reauthenticateUser?(
    userId: string,
    password: string
  ): Promise<{ valid: boolean; user?: UserSummary; upstreamToken?: string }>;
  refreshSessionAuthorization?(
    sessionId: string,
    userId: string,
    options?: { force?: boolean }
  ): Promise<SessionAuthRefreshResult>;
}

export class LocalAuthProvider implements AuthProvider {
  readonly id = 'local-argon2id';
  private readonly pool: Pool;

  constructor(pool: Pool) {
    this.pool = pool;
  }

  async verifyCredentials(login: string, password: string): Promise<AuthVerificationResult> {
    const normalized = login.trim().toLowerCase();
    const res = await this.pool.query<{
      id: string;
      login: string;
      display_name: string;
      password_hash: string;
      status: UserStatus;
      avatar_config?: unknown;
      avatar_revision?: number | null;
      roles: UserRole[] | null;
    }>(
      `SELECT u.id, u.login, u.display_name, u.password_hash, u.status, u.avatar_config, u.avatar_revision,
              COALESCE(array_agg(ur.role_name) FILTER (WHERE ur.role_name IS NOT NULL), '{}') AS roles
       FROM users u
       LEFT JOIN user_roles ur ON ur.user_id = u.id
       WHERE u.login = $1 AND u.auth_realm = 'local'
       GROUP BY u.id`,
      [normalized]
    );

    const row = res.rows[0];
    if (!row) {
      await verifyDummyPassword(password);
      return { authenticated: false, reason: 'invalid_credentials' };
    }

    const valid = await verifyPassword(row.password_hash, password);
    if (!valid) {
      return { authenticated: false, reason: 'invalid_credentials' };
    }

    if (row.status !== 'active') {
      return { authenticated: false, reason: 'account_disabled' };
    }

    const avatar = parseUserAvatarSpec(row.avatar_config);
    const avatarRevision =
      typeof row.avatar_revision === 'number' && Number.isFinite(row.avatar_revision)
        ? row.avatar_revision
        : undefined;

    return {
      authenticated: true,
      user: {
        id: row.id,
        login: row.login,
        displayName: row.display_name,
        status: row.status,
        roles: row.roles ?? [],
        ...(avatar
          ? { avatar, ...(avatarRevision !== undefined ? { avatarRevision } : {}) }
          : avatarRevision && avatarRevision > 0
            ? { avatar: null, avatarRevision }
            : {}),
      },
    };
  }

  async verifyUserPassword(userId: string, password: string): Promise<boolean> {
    const res = await this.pool.query<{ password_hash: string; status: UserStatus }>(
      `SELECT password_hash, status FROM users WHERE id = $1 AND auth_realm = 'local'`,
      [userId]
    );
    const row = res.rows[0];
    if (!row || row.status !== 'active') {
      await verifyDummyPassword(password);
      return false;
    }
    return verifyPassword(row.password_hash, password);
  }
}
