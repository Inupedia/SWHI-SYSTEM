import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { AppManifestSchema } from '@swhi/system-contracts';

export interface RegisterFactoryAppInput {
  connectionString: string;
  factoryOrigin: string;
  grantLogins: string[];
}

export interface RegisterFactoryAppResult {
  appId: string;
  revision: number;
  granted: number;
}

/**
 * Registers the first-party App Factory workspace and grants it to the
 * authorized employees. Idempotent: re-running only grants newly active users
 * and bumps the revision when the manifest actually changes.
 */
export async function registerFactoryApp(
  input: RegisterFactoryAppInput
): Promise<RegisterFactoryAppResult> {
  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    id: 'factory.workspace',
    version: '0.1.0',
    name: '应用工厂',
    description: '用自然语言创建、试用并安装系统原生应用',
    aliases: ['App Factory', 'AppFactory'],
    icon: 'icon:tools',
    accentColor: '#2f6feb',
    category: 'engineering',
    trustMode: 'trusted_internal',
    entry: `${input.factoryOrigin}/`,
    allowedOrigins: [input.factoryOrigin],
    defaultRoute: '/',
    window: {
      defaultMode: 'normal',
      defaultWidth: 1120,
      defaultHeight: 760,
      minWidth: 720,
      minHeight: 560,
      singleton: true,
      resizable: true,
      maximizable: true,
    },
    sandbox: { allowSameOrigin: true, allowForms: true },
    appearance: { support: 'full' },
    capabilities: ['session:summary', 'theme:read', 'window:title'],
    widgets: [],
    sdkVersion: { min: 1, max: 1 },
  });

  const client = new Client({ connectionString: input.connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query<{ manifest: unknown; revision: number }>(
      'SELECT manifest, revision FROM apps WHERE id = $1 FOR UPDATE',
      [manifest.id]
    );
    let revision: number;
    const current = existing.rows[0];
    if (!current) {
      const inserted = await client.query<{ revision: number }>(
        `INSERT INTO apps (id, manifest, enabled, revision) VALUES ($1, $2::jsonb, true, 1)
         RETURNING revision`,
        [manifest.id, JSON.stringify(manifest)]
      );
      revision = inserted.rows[0]!.revision;
    } else if (JSON.stringify(current.manifest) !== JSON.stringify(manifest)) {
      const updated = await client.query<{ revision: number }>(
        `UPDATE apps SET manifest = $2::jsonb, enabled = true,
           revision = revision + 1, updated_at = now()
         WHERE id = $1 RETURNING revision`,
        [manifest.id, JSON.stringify(manifest)]
      );
      revision = updated.rows[0]!.revision;
    } else {
      revision = current.revision;
      await client.query('UPDATE apps SET enabled = true, updated_at = now() WHERE id = $1', [
        manifest.id,
      ]);
    }

    const users = input.grantLogins.length > 0
      ? await client.query<{ id: string; login: string }>(
          `SELECT id, login FROM users WHERE status = 'active' AND login = ANY($1::text[])`,
          [input.grantLogins]
        )
      : await client.query<{ id: string; login: string }>(
          `SELECT DISTINCT u.id, u.login
           FROM users u
           JOIN user_roles r ON r.user_id = u.id
           WHERE u.status = 'active' AND r.role_name IN ('employee', 'platform_admin')`
        );
    for (const user of users.rows) {
      await client.query(
        `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
         VALUES ($1, $2, $3::text[])
         ON CONFLICT (user_id, app_id)
         DO UPDATE SET allowed_capabilities = EXCLUDED.allowed_capabilities, updated_at = now()`,
        [user.id, manifest.id, manifest.capabilities]
      );
    }
    await client.query(
      `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES (NULL, 'catalog.factory.workspace.register', 'app', $1, 'success', 'cli',
         $2::jsonb)`,
      [manifest.id, JSON.stringify({ revision, grants: users.rowCount, origin: input.factoryOrigin })]
    );
    await client.query('COMMIT');
    return { appId: manifest.id, revision, granted: users.rowCount ?? 0 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

const isMain = Boolean(
  process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)
);
if (isMain) {
  const connectionString =
    process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_URL || '';
  const factoryOrigin = process.env.FACTORY_PUBLIC_ORIGIN || '';
  const grantLogins = (process.env.FACTORY_APP_GRANT_LOGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!connectionString || !factoryOrigin) {
    console.error(
      'Usage: set DATABASE_URL and FACTORY_PUBLIC_ORIGIN (optional FACTORY_APP_GRANT_LOGINS=a,b).'
    );
    process.exit(1);
  }
  registerFactoryApp({ connectionString, factoryOrigin, grantLogins })
    .then((result) => {
      console.log(
        `[register:app-factory] ${result.appId} revision=${result.revision} grants=${result.granted}`
      );
    })
    .catch((error) => {
      console.error(
        '[register:app-factory] Failed:',
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    });
}
