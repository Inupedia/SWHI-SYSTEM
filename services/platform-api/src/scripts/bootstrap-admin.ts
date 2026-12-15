import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { AdminCreateUserRequestSchema } from '@swhi/system-contracts';
import { hashPassword } from '../auth/crypto.js';

export interface BootstrapAdminInput {
  connectionString: string;
  login: string;
  displayName: string;
  password: string;
}

export async function bootstrapAdmin(input: BootstrapAdminInput): Promise<{ userId: string; created: boolean }> {
  const parsed = AdminCreateUserRequestSchema.parse({
    login: input.login,
    displayName: input.displayName,
    password: input.password,
    roles: ['platform_admin', 'employee'],
  });

  const client = new Client({ connectionString: input.connectionString });
  await client.connect();

  try {
    await client.query('BEGIN');
    const existing = await client.query<{ id: string; auth_realm: string }>(
      `SELECT id, auth_realm FROM users WHERE login = $1`,
      [parsed.login]
    );
    if (existing.rows[0]) {
      if (existing.rows[0].auth_realm !== 'local') throw new Error('Cannot bootstrap an external account');
      const userId = existing.rows[0].id;
      await client.query(
        `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'platform_admin'), ($1, 'employee') ON CONFLICT DO NOTHING`,
        [userId]
      );
      await client.query('COMMIT');
      return { userId, created: false };
    }

    const passwordHash = await hashPassword(parsed.password);
    const inserted = await client.query<{ id: string }>(
      `INSERT INTO users (login, display_name, password_hash, status)
       VALUES ($1, $2, $3, 'active')
       RETURNING id`,
      [parsed.login, parsed.displayName, passwordHash]
    );
    const userId = inserted.rows[0]!.id;
    await client.query(
      `INSERT INTO user_roles (user_id, role_name) VALUES ($1, 'platform_admin'), ($1, 'employee')`,
      [userId]
    );
    await client.query(
      `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1, 'cli.bootstrap_admin', 'user', $2, 'success', 'cli', $3::jsonb)`,
      [userId, userId, JSON.stringify({ login: parsed.login })]
    );
    await client.query('COMMIT');
    return { userId, created: true };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    await client.end();
  }
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const connectionString = process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_URL;
  const login = process.env.BOOTSTRAP_ADMIN_LOGIN;
  const displayName = process.env.BOOTSTRAP_ADMIN_DISPLAY_NAME || '平台管理员';
  const password = process.env.BOOTSTRAP_ADMIN_PASSWORD;

  if (!connectionString || !login || !password) {
    console.error(
      'Usage: set DATABASE_URL, BOOTSTRAP_ADMIN_LOGIN, and BOOTSTRAP_ADMIN_PASSWORD (>=12 chars). No default password is allowed.'
    );
    process.exit(1);
  }

  bootstrapAdmin({ connectionString, login, displayName, password })
    .then(({ userId, created }) => {
      console.log(
        created
          ? `[bootstrap:admin] Created platform admin "${login}" (${userId}).`
          : `[bootstrap:admin] Ensured platform_admin role for existing user "${login}" (${userId}).`
      );
    })
    .catch((err) => {
      console.error('[bootstrap:admin] Failed:', err instanceof Error ? err.message : err);
      process.exit(1);
    });
}
