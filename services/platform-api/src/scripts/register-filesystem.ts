import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from 'pg';
import { AppManifestSchema } from '@swhi/system-contracts';

export interface RegisterFilesystemAppInput {
  connectionString: string;
  filesystemOrigin: string;
  grantLogins: string[];
  /** Also grant `resource:pick` to these app IDs for Intent Session callers (e.g. example.sdk-test). */
  callerAppIds?: string[];
}

export interface RegisterFilesystemAppResult {
  appId: string;
  revision: number;
  granted: number;
  callersUpdated: number;
}

/**
 * Registers first-party `filesystem.workspace` and grants it to employees/admins.
 * Idempotent. Optionally grants `resource:pick` onto existing caller app grants.
 */
export async function registerFilesystemApp(
  input: RegisterFilesystemAppInput
): Promise<RegisterFilesystemAppResult> {
  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    id: 'filesystem.workspace',
    version: '0.1.0',
    name: '文件系统',
    description: '企业与本地双源文件浏览、暂存架与跨应用选文件',
    aliases: ['File System', 'Files V2'],
    icon: 'icon:folder',
    accentColor: '#0f766e',
    category: 'productivity',
    trustMode: 'trusted_internal',
    entry: `${input.filesystemOrigin}/`,
    allowedOrigins: [input.filesystemOrigin],
    defaultRoute: '/',
    window: {
      defaultMode: 'normal',
      defaultWidth: 1180,
      defaultHeight: 780,
      minWidth: 720,
      minHeight: 520,
      singleton: false,
      resizable: true,
      maximizable: true,
    },
    sandbox: {
      allowSameOrigin: true,
      allowForms: true,
      allowFileActions: true,
    },
    appearance: { support: 'full' },
    capabilities: [
      'session:summary',
      'theme:read',
      'window:title',
      'window:control',
      'navigation:receive',
    ],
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

    const users =
      input.grantLogins.length > 0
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

    let callersUpdated = 0;
    const callerAppIds = input.callerAppIds ?? ['example.sdk-test'];
    for (const callerAppId of callerAppIds) {
      const grants = await client.query<{
        user_id: string;
        allowed_capabilities: string[];
      }>(`SELECT user_id, allowed_capabilities FROM app_grants WHERE app_id = $1`, [callerAppId]);
      for (const row of grants.rows) {
        const next = Array.from(new Set([...(row.allowed_capabilities ?? []), 'resource:pick']));
        if (next.length === (row.allowed_capabilities?.length ?? 0)) continue;
        await client.query(
          `UPDATE app_grants SET allowed_capabilities = $3::text[], updated_at = now()
           WHERE user_id = $1 AND app_id = $2`,
          [row.user_id, callerAppId, next]
        );
        callersUpdated += 1;
      }
      const callerApp = await client.query<{ manifest: { capabilities?: string[] } }>(
        `SELECT manifest FROM apps WHERE id = $1`,
        [callerAppId]
      );
      const callerManifest = callerApp.rows[0]?.manifest;
      if (callerManifest && Array.isArray(callerManifest.capabilities)) {
        const caps = Array.from(new Set([...callerManifest.capabilities, 'resource:pick']));
        if (caps.length !== callerManifest.capabilities.length) {
          await client.query(
            `UPDATE apps SET manifest = jsonb_set(manifest, '{capabilities}', $2::jsonb),
               revision = revision + 1, updated_at = now()
             WHERE id = $1`,
            [callerAppId, JSON.stringify(caps)]
          );
        }
      }
    }

    await client.query(
      `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES (NULL, 'catalog.filesystem.workspace.register', 'app', $1, 'success', 'cli',
         $2::jsonb)`,
      [
        manifest.id,
        JSON.stringify({
          revision,
          grants: users.rowCount,
          origin: input.filesystemOrigin,
          callersUpdated,
        }),
      ]
    );
    await client.query('COMMIT');
    return {
      appId: manifest.id,
      revision,
      granted: users.rowCount ?? 0,
      callersUpdated,
    };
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
  const connectionString = process.env.DATABASE_URL || process.env.DATABASE_MIGRATION_URL || '';
  const filesystemOrigin =
    process.env.FILESYSTEM_PUBLIC_ORIGIN || process.env.FILE_SYSTEM_PUBLIC_ORIGIN || '';
  const grantLogins = (process.env.FILESYSTEM_APP_GRANT_LOGINS ?? '')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  const callerAppIds = (process.env.FILESYSTEM_CALLER_APP_IDS ?? 'example.sdk-test')
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
  if (!connectionString || !filesystemOrigin) {
    console.error(
      'Usage: set DATABASE_URL and FILESYSTEM_PUBLIC_ORIGIN (optional FILESYSTEM_APP_GRANT_LOGINS / FILESYSTEM_CALLER_APP_IDS).'
    );
    process.exit(1);
  }
  registerFilesystemApp({
    connectionString,
    filesystemOrigin,
    grantLogins,
    callerAppIds,
  })
    .then((result) => {
      console.log(
        `[register:filesystem] ${result.appId} revision=${result.revision} grants=${result.granted} callers=${result.callersUpdated}`
      );
    })
    .catch((error) => {
      console.error(
        '[register:filesystem] Failed:',
        error instanceof Error ? error.message : error
      );
      process.exit(1);
    });
}
