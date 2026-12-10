import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import { writeJsonAtomic } from '../artifacts/store.js';

export interface GatewayRegistryEntry {
  mode: 'release' | 'preview';
  appId: string;
  version: string;
  title: string;
  /** Relative to the gateway artifact root; kept free of host filesystem prefixes. */
  relativeRoot: string;
  frameAncestors: string[];
  expiresAt?: string;
}

export interface GatewayRegistry {
  schemaVersion: 1;
  generatedAt: string;
  artifactRoot: string;
  origins: Record<string, GatewayRegistryEntry>;
}

/**
 * Rebuilds the gateway's read-only origin registry from trusted DB state.
 * Called after preview creation and every install/rollback/uninstall.
 */
export async function rebuildGatewayRegistry(
  pool: Pool,
  config: AppFactoryConfig
): Promise<GatewayRegistry> {
  const origins: Record<string, GatewayRegistryEntry> = {};

  const releases = await pool.query<{
    official_origin: string;
    app_id: string;
    version: string;
    title: string;
  }>(
    `SELECT v.official_origin, v.app_id, v.version, c.title
     FROM factory_creations c
     JOIN factory_versions v ON v.id = c.installed_version_id
     WHERE c.state = 'active' AND v.status IN ('installed', 'superseded')`
  );
  for (const row of releases.rows) {
    origins[row.official_origin] = {
      mode: 'release',
      appId: row.app_id,
      version: row.version,
      title: row.title,
      relativeRoot: `releases/${row.app_id}/${row.version}`,
      frameAncestors: [config.systemOrigin],
    };
  }

  const previews = await pool.query<{
    origin: string;
    app_id: string;
    id: string;
    version: string;
    title: string;
    expires_at: Date;
  }>(
    `SELECT p.origin, p.id, p.app_id, v.version, c.title, p.expires_at
     FROM factory_previews p
     JOIN factory_versions v ON v.id = p.version_id
     JOIN factory_creations c ON c.id = p.creation_id
     WHERE p.status = 'ready' AND p.expires_at > now() AND c.state = 'active'`
  );
  for (const row of previews.rows) {
    origins[row.origin] = {
      mode: 'preview',
      appId: row.app_id,
      version: row.version,
      title: row.title,
      relativeRoot: `previews/${row.id}`,
      frameAncestors: [config.systemOrigin],
      expiresAt: row.expires_at.toISOString(),
    };
  }

  const registry: GatewayRegistry = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    artifactRoot: config.artifactRoot,
    origins,
  };
  await writeJsonAtomic(config.gatewayRegistryPath, registry);
  return registry;
}

/** Expires timed-out previews and drops their gateway entries. */
export async function expireStalePreviews(pool: Pool, config: AppFactoryConfig): Promise<number> {
  const result = await pool.query<{ id: string }>(
    `UPDATE factory_previews SET status = 'expired', revoked_at = now()
     WHERE status = 'ready' AND expires_at <= now() RETURNING id`
  );
  if ((result.rowCount ?? 0) > 0) {
    await rebuildGatewayRegistry(pool, config);
  }
  return result.rowCount ?? 0;
}
