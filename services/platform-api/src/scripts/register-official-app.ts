import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';
import { Client } from 'pg';

const __filename = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(__filename), '../../../..');

interface CatalogEntry {
  key: string;
  appId: string | null;
  dir: string;
  localPort: number;
  remotePortEnv: string;
  defaultRemotePort: number;
  module: string;
}

export interface SyncOfficialAppOptions {
  appId: string;
  publicOrigin?: string;
  connectionString?: string;
  dryRun: boolean;
  forceEnable?: boolean;
  grantLogins?: string[];
  mode: 'sync' | 'doctor';
}

export interface UpsertFirstPartyAppInput {
  connectionString: string;
  manifest: AppManifest;
  originForAudit: string;
  auditAction: string;
  grantQuery: {
    sql: string;
    params?: unknown[];
  };
}

export interface UpsertFirstPartyAppResult {
  appId: string;
  revision: number;
  granted: number;
}

export async function upsertFirstPartyAppWithGrants(
  input: UpsertFirstPartyAppInput
): Promise<UpsertFirstPartyAppResult> {
  const client = new Client({ connectionString: input.connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query<{ manifest: unknown; revision: number }>(
      'SELECT manifest, revision FROM apps WHERE id = $1 FOR UPDATE',
      [input.manifest.id]
    );
    let revision: number;
    const current = existing.rows[0];
    if (!current) {
      const inserted = await client.query<{ revision: number }>(
        `INSERT INTO apps (id, manifest, enabled, revision) VALUES ($1, $2::jsonb, true, 1)
         RETURNING revision`,
        [input.manifest.id, JSON.stringify(input.manifest)]
      );
      revision = inserted.rows[0]!.revision;
    } else if (JSON.stringify(current.manifest) !== JSON.stringify(input.manifest)) {
      const updated = await client.query<{ revision: number }>(
        `UPDATE apps SET manifest = $2::jsonb, enabled = true,
           revision = revision + 1, updated_at = now()
         WHERE id = $1 RETURNING revision`,
        [input.manifest.id, JSON.stringify(input.manifest)]
      );
      revision = updated.rows[0]!.revision;
    } else {
      revision = current.revision;
      await client.query('UPDATE apps SET enabled = true, updated_at = now() WHERE id = $1', [
        input.manifest.id,
      ]);
    }

    const users = await client.query<{ id: string; login: string }>(
      input.grantQuery.sql,
      input.grantQuery.params
    );
    for (const user of users.rows) {
      await client.query(
        `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
         VALUES ($1, $2, $3::text[])
         ON CONFLICT (user_id, app_id)
         DO UPDATE SET allowed_capabilities = EXCLUDED.allowed_capabilities, updated_at = now()`,
        [user.id, input.manifest.id, input.manifest.capabilities]
      );
    }

    await client.query(
      `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES (NULL, $1, 'app', $2, 'success', 'cli', $3::jsonb)`,
      [
        input.auditAction,
        input.manifest.id,
        JSON.stringify({ revision, grants: users.rowCount, origin: input.originForAudit }),
      ]
    );
    await client.query('COMMIT');
    return { appId: input.manifest.id, revision, granted: users.rowCount ?? 0 };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end();
  }
}

function loadCatalogEntry(appId: string): CatalogEntry {
  const catalogPath = path.join(REPO_ROOT, 'infra/apps.catalog.json');
  const raw = JSON.parse(fs.readFileSync(catalogPath, 'utf8')) as { apps: CatalogEntry[] };
  const entry = raw.apps.find((a) => a.appId === appId || a.key === appId);
  if (!entry || !entry.appId) {
    throw new Error(`Official app "${appId}" not found in infra/apps.catalog.json`);
  }
  return entry;
}

export function buildOfficialAppManifest(appId: string, publicOrigin?: string): AppManifest {
  const catalog = loadCatalogEntry(appId);
  const templatePath = path.join(REPO_ROOT, catalog.dir, 'app.manifest.json');
  if (!fs.existsSync(templatePath)) {
    throw new Error(`Missing manifest template: ${path.relative(REPO_ROOT, templatePath)}`);
  }
  const raw = JSON.parse(fs.readFileSync(templatePath, 'utf8')) as Record<string, unknown>;
  const isProd = process.env.NODE_ENV === 'production';
  if (isProd && !publicOrigin) {
    throw new Error(
      `Public origin is required for ${catalog.appId} in production (pass --origin or set MESSAGE_PUBLIC_ORIGIN); localhost fallback is forbidden.`
    );
  }
  const resolvedOrigin = publicOrigin
    ? new URL(publicOrigin).origin
    : `http://127.0.0.1:${catalog.localPort}`;
  if (isProd && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(resolvedOrigin)) {
    throw new Error(`Refusing to register localhost origin (${resolvedOrigin}) for ${catalog.appId} in production.`);
  }

  const assembled = {
    ...raw,
    id: catalog.appId,
    entry: `${resolvedOrigin}/`,
    allowedOrigins: [resolvedOrigin],
  };

  const parsed = AppManifestSchema.safeParse(assembled);
  if (!parsed.success) {
    const issues = parsed.error.issues
      .map((i) => `${i.path.join('.') || '_root'}: ${i.message}`)
      .join('; ');
    throw new Error(`Invalid manifest for ${catalog.appId}: ${issues}`);
  }
  return parsed.data;
}

export async function runOfficialAppTool(options: SyncOfficialAppOptions): Promise<void> {
  const manifest = buildOfficialAppManifest(options.appId, options.publicOrigin);
  const catalog = loadCatalogEntry(options.appId);

  if (options.mode === 'doctor') {
    const entryOrigin = new URL(manifest.entry).origin;
    const allowedEnv = (process.env.ALLOWED_APP_ORIGINS ?? '')
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const isLocalhostOrigin = /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?$/i.test(entryOrigin);

    let gatewayHealth: Record<string, unknown> = { status: 'skipped' };
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 3_000);
      try {
        const res = await fetch(`${entryOrigin}/health/ready`, { signal: controller.signal });
        const bodyText = await res.text();
        gatewayHealth = {
          url: `${entryOrigin}/health/ready`,
          httpStatus: res.status,
          ok: res.ok,
          body: bodyText.slice(0, 200),
        };
      } finally {
        clearTimeout(timer);
      }
    } catch (err) {
      gatewayHealth = {
        url: `${entryOrigin}/health/ready`,
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      };
    }

    const summary: Record<string, unknown> = {
      appId: manifest.id,
      catalog: {
        key: catalog.key,
        dir: catalog.dir,
        localPort: catalog.localPort,
        defaultRemotePort: catalog.defaultRemotePort,
        module: catalog.module,
      },
      manifest: {
        name: manifest.name,
        version: manifest.version,
        icon: manifest.icon,
        entry: manifest.entry,
        allowedOrigins: manifest.allowedOrigins,
        capabilities: manifest.capabilities,
      },
      originCheck: {
        entryOrigin,
        isLocalhostOrigin,
        inAllowedAppOrigins: allowedEnv.length === 0 ? 'not_set' : allowedEnv.includes(entryOrigin),
      },
      gatewayHealth,
      db: 'skipped (DATABASE_URL not set)',
    };

    if (options.connectionString) {
      const client = new Client({ connectionString: options.connectionString });
      await client.connect();
      try {
        const res = await client.query<{
          enabled: boolean;
          revision: number;
          manifest_equal: boolean;
          grant_count: string;
        }>(
          `SELECT a.enabled, a.revision, (a.manifest = $2::jsonb) AS manifest_equal,
                  (SELECT count(*) FROM app_grants g WHERE g.app_id = a.id)::text AS grant_count
           FROM apps a WHERE a.id = $1`,
          [manifest.id, JSON.stringify(manifest)]
        );
        const row = res.rows[0];
        summary.db = row
          ? {
              registered: true,
              enabled: row.enabled,
              revision: row.revision,
              manifestDrift: !row.manifest_equal,
              grantCount: Number(row.grant_count),
            }
          : { registered: false };
      } finally {
        await client.end();
      }
    }

    console.log(JSON.stringify(summary, null, 2));
    return;
  }

  if (options.dryRun || !options.connectionString) {
    console.log(
      JSON.stringify(
        {
          mode: 'dry-run',
          appId: manifest.id,
          entry: manifest.entry,
          allowedOrigins: manifest.allowedOrigins,
          capabilities: manifest.capabilities,
          grantLogins: options.grantLogins ?? [],
        },
        null,
        2
      )
    );
    return;
  }

  const client = new Client({ connectionString: options.connectionString });
  await client.connect();
  try {
    await client.query('BEGIN');
    const existing = await client.query<{
      enabled: boolean;
      revision: number;
      manifest_equal: boolean;
    }>(
      `SELECT enabled, revision, (manifest = $2::jsonb) AS manifest_equal
       FROM apps WHERE id = $1 FOR UPDATE`,
      [manifest.id, JSON.stringify(manifest)]
    );
    const current = existing.rows[0];
    let revision: number;
    let enabled: boolean;
    let action: string;

    if (!current) {
      const inserted = await client.query<{ revision: number }>(
        `INSERT INTO apps (id, manifest, enabled, revision)
         VALUES ($1, $2::jsonb, true, 1)
         RETURNING revision`,
        [manifest.id, JSON.stringify(manifest)]
      );
      revision = inserted.rows[0]!.revision;
      enabled = true;
      action = 'inserted';
    } else {
      const changed = !current.manifest_equal;
      enabled = options.forceEnable ? true : current.enabled;
      if (changed) {
        const updated = await client.query<{ revision: number }>(
          `UPDATE apps
           SET manifest = $2::jsonb, enabled = $3, revision = revision + 1, updated_at = now()
           WHERE id = $1
           RETURNING revision`,
          [manifest.id, JSON.stringify(manifest), enabled]
        );
        revision = updated.rows[0]!.revision;
        action = 'updated';
        await client.query(
          `UPDATE app_grants SET allowed_capabilities = $2::text[], updated_at = now() WHERE app_id = $1`,
          [manifest.id, manifest.capabilities]
        );
      } else if (enabled !== current.enabled) {
        await client.query('UPDATE apps SET enabled = $2, updated_at = now() WHERE id = $1', [
          manifest.id,
          enabled,
        ]);
        revision = current.revision;
        action = 'enabled_changed';
      } else {
        revision = current.revision;
        action = 'unchanged';
      }
    }

    let granted = 0;
    const logins = (options.grantLogins ?? []).map((s) => s.trim().toLowerCase()).filter(Boolean);
    if (logins.length > 0) {
      const users = await client.query<{ id: string }>(
        `SELECT id FROM users WHERE status = 'active' AND login = ANY($1::text[])`,
        [logins]
      );
      for (const user of users.rows) {
        await client.query(
          `INSERT INTO app_grants (user_id, app_id, allowed_capabilities)
           VALUES ($1, $2, $3::text[])
           ON CONFLICT (user_id, app_id)
           DO UPDATE SET allowed_capabilities = EXCLUDED.allowed_capabilities, updated_at = now()`,
          [user.id, manifest.id, manifest.capabilities]
        );
        granted += 1;
      }
    }

    await client.query(
      `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
       VALUES (NULL, 'catalog.official_app.sync', 'app', $1, 'success', 'cli', $2::jsonb)`,
      [manifest.id, JSON.stringify({ action, revision, enabled, granted })]
    );
    await client.query('COMMIT');

    console.log(JSON.stringify({ appId: manifest.id, action, revision, enabled, granted }, null, 2));
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    await client.end();
  }
}

function parseCliArgs(argv: string[]): SyncOfficialAppOptions {
  let appId = 'system.message';
  let explicitOrigin: string | undefined;
  let dryRun = true;
  let forceEnable = false;
  let mode: 'sync' | 'doctor' = 'sync';
  const grantLogins: string[] = [];

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i]!;
    if (arg === '--doctor') mode = 'doctor';
    else if (arg === '--apply') dryRun = false;
    else if (arg === '--dry-run') dryRun = true;
    else if (arg === '--enable') forceEnable = true;
    else if (arg === '--app' && argv[i + 1]) appId = argv[++i]!;
    else if (arg === '--origin' && argv[i + 1]) explicitOrigin = argv[++i]!;
    else if (arg === '--grant-login' && argv[i + 1]) grantLogins.push(argv[++i]!);
  }

  const envOrigin =
    appId === 'ai.workspace' || appId === 'ai'
      ? process.env.AI_PUBLIC_ORIGIN
      : process.env.MESSAGE_PUBLIC_ORIGIN;
  const publicOrigin = explicitOrigin || envOrigin || undefined;

  return {
    appId,
    publicOrigin,
    connectionString: process.env.DATABASE_URL,
    dryRun,
    forceEnable,
    grantLogins,
    mode,
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;
if (isMain) {
  runOfficialAppTool(parseCliArgs(process.argv.slice(2))).catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  });
}
