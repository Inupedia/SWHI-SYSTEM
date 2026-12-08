import type { Pool } from 'pg';
import {
  buildCredentialAad,
  decryptNasSecret,
  deriveNasEncryptionKey,
  encryptNasSecret,
} from './crypto.js';
import type { RemoteCredentials } from './types.js';

export type CredentialPersistence = 'persistent' | 'session';

export interface StoredCredentialSummary {
  username: string;
  domain: string;
  persistence: CredentialPersistence;
  status: 'connected' | 'auth_failed';
}

export interface ResolvedUserCredential extends StoredCredentialSummary {
  credentials: RemoteCredentials;
}

interface SessionCredentialEntry {
  userId: string;
  locationId: string;
  username: string;
  domain: string;
  password: string;
  status: 'connected' | 'auth_failed';
  expiresAt: number;
}

const SESSION_CRED_TTL_MS = 8 * 60 * 60 * 1000;

export class RemoteCredentialsStore {
  private readonly encryptionKey: Buffer;
  private readonly sessionStore = new Map<string, SessionCredentialEntry>();

  constructor(private readonly pool: Pool, masterSecret: string) {
    this.encryptionKey = deriveNasEncryptionKey(masterSecret);
  }

  private sessionKey(sessionId: string, locationId: string): string {
    return `${sessionId}:${locationId}`;
  }

  private pruneExpired(): void {
    const now = Date.now();
    for (const [key, entry] of this.sessionStore) {
      if (entry.expiresAt <= now) this.sessionStore.delete(key);
    }
  }

  async save(
    user: { id: string; login: string },
    sessionId: string,
    locationId: string,
    credentials: RemoteCredentials,
    persistence: CredentialPersistence
  ): Promise<void> {
    this.pruneExpired();
    const domain = (credentials.domain ?? '').trim();
    const username = credentials.username.trim();
    const sKey = this.sessionKey(sessionId, locationId);

    if (persistence === 'session') {
      // Remove any persisted row so the user's explicit session-only choice is respected
      await this.pool.query(
        'DELETE FROM fs_user_nas_credentials WHERE user_id = $1 AND location_id = $2',
        [user.id, locationId]
      );
      this.sessionStore.set(sKey, {
        userId: user.id,
        locationId,
        username,
        domain,
        password: credentials.password,
        status: 'connected',
        expiresAt: Date.now() + SESSION_CRED_TTL_MS,
      });
      return;
    }

    // Persistent: encrypt with AES-256-GCM bound to userId + locationId + username
    this.sessionStore.delete(sKey);
    const aad = buildCredentialAad(user.id, locationId, username);
    const encrypted = encryptNasSecret(credentials.password, this.encryptionKey, aad);
    await this.pool.query(
      `INSERT INTO fs_user_nas_credentials (
         user_id, user_login, location_id, username, domain,
         secret_ciphertext, secret_iv, secret_tag, key_version, status, last_verified_at, updated_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, 'connected', now(), now())
       ON CONFLICT (user_id, location_id) DO UPDATE SET
         user_login = EXCLUDED.user_login,
         username = EXCLUDED.username,
         domain = EXCLUDED.domain,
         secret_ciphertext = EXCLUDED.secret_ciphertext,
         secret_iv = EXCLUDED.secret_iv,
         secret_tag = EXCLUDED.secret_tag,
         key_version = EXCLUDED.key_version,
         status = 'connected',
         last_verified_at = now(),
         updated_at = now()`,
      [
        user.id,
        user.login,
        locationId,
        username,
        domain,
        encrypted.ciphertext,
        encrypted.iv,
        encrypted.tag,
        encrypted.keyVersion,
      ]
    );
  }

  async resolve(
    userId: string,
    sessionId: string,
    locationId: string
  ): Promise<ResolvedUserCredential | null> {
    this.pruneExpired();
    const sKey = this.sessionKey(sessionId, locationId);
    const inSession = this.sessionStore.get(sKey);
    if (inSession && inSession.userId === userId) {
      return {
        username: inSession.username,
        domain: inSession.domain,
        persistence: 'session',
        status: inSession.status,
        credentials: {
          username: inSession.username,
          password: inSession.password,
          domain: inSession.domain,
        },
      };
    }

    const { rows } = await this.pool.query<{
      username: string;
      domain: string;
      secret_ciphertext: string;
      secret_iv: string;
      secret_tag: string;
      key_version: number;
      status: 'connected' | 'auth_failed';
    }>(
      `SELECT username, domain, secret_ciphertext, secret_iv, secret_tag, key_version, status
       FROM fs_user_nas_credentials
       WHERE user_id = $1 AND location_id = $2`,
      [userId, locationId]
    );
    const row = rows[0];
    if (!row) return null;

    try {
      const aad = buildCredentialAad(userId, locationId, row.username);
      const password = decryptNasSecret(
        {
          ciphertext: row.secret_ciphertext,
          iv: row.secret_iv,
          tag: row.secret_tag,
          keyVersion: row.key_version,
        },
        this.encryptionKey,
        aad
      );
      return {
        username: row.username,
        domain: row.domain,
        persistence: 'persistent',
        status: row.status,
        credentials: { username: row.username, password, domain: row.domain },
      };
    } catch {
      await this.markStatus(userId, sessionId, locationId, 'auth_failed');
      return null;
    }
  }

  async summary(
    userId: string,
    sessionId: string,
    locationId: string
  ): Promise<StoredCredentialSummary | null> {
    this.pruneExpired();
    const inSession = this.sessionStore.get(this.sessionKey(sessionId, locationId));
    if (inSession && inSession.userId === userId) {
      return {
        username: inSession.username,
        domain: inSession.domain,
        persistence: 'session',
        status: inSession.status,
      };
    }
    const { rows } = await this.pool.query<{
      username: string;
      domain: string;
      status: 'connected' | 'auth_failed';
    }>(
      `SELECT username, domain, status FROM fs_user_nas_credentials
       WHERE user_id = $1 AND location_id = $2`,
      [userId, locationId]
    );
    const row = rows[0];
    if (!row) return null;
    return {
      username: row.username,
      domain: row.domain,
      persistence: 'persistent',
      status: row.status,
    };
  }

  async markStatus(
    userId: string,
    sessionId: string,
    locationId: string,
    status: 'connected' | 'auth_failed'
  ): Promise<void> {
    const inSession = this.sessionStore.get(this.sessionKey(sessionId, locationId));
    if (inSession && inSession.userId === userId) {
      inSession.status = status;
      return;
    }
    await this.pool.query(
      `UPDATE fs_user_nas_credentials
       SET status = $3, updated_at = now(), last_verified_at = CASE WHEN $3 = 'connected' THEN now() ELSE last_verified_at END
       WHERE user_id = $1 AND location_id = $2`,
      [userId, locationId, status]
    );
  }

  async remove(userId: string, sessionId: string, locationId: string): Promise<void> {
    this.sessionStore.delete(this.sessionKey(sessionId, locationId));
    await this.pool.query(
      'DELETE FROM fs_user_nas_credentials WHERE user_id = $1 AND location_id = $2',
      [userId, locationId]
    );
  }

  clearSession(sessionId: string): void {
    const prefix = `${sessionId}:`;
    for (const key of this.sessionStore.keys()) {
      if (key.startsWith(prefix)) this.sessionStore.delete(key);
    }
  }
}
