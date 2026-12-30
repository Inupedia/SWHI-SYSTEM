import type { ManagedStorageBackendKind, NodeStoragePolicy } from '@swhi/system-contracts';
import { StorageError, type ManagedStorageAdapter } from './adapter.js';
import {
  getActiveStorageBackend,
  getStorageBackendById,
  getStorageBackendByIdentity,
  type DbQueryable,
  type StorageBackendRecord,
  type StorageBackendState,
} from './blobs.js';
import {
  assertStorageQuotaAvailable,
  formatQuotaBytes,
  type CheckStorageQuotaInput,
  type QuotaQueryable,
  type StorageQuotaLimits,
} from './quota.js';
import type { FileRouteAdapters } from './registry.js';
import { subtreeSql } from './tree.js';
import { WG_OSS_KEY_PREFIX } from './wg-oss-adapter.js';

export interface ResolvedWriteBackend {
  backend: StorageBackendRecord | null;
  adapter: ManagedStorageAdapter;
}

function adapterFromBackend(
  adapters: FileRouteAdapters,
  backend: StorageBackendRecord | null
): ManagedStorageAdapter {
  if (backend && adapters.dynamicManaged) {
    const specific = adapters.dynamicManaged.getAdapterForBackendRecord(backend);
    if (specific) return specific;
  }
  return adapters.managed;
}

/**
 * Resolves only the target `StorageBackendRecord` for a destination without requiring adapters.
 */
export async function resolveDestinationStorageBackendRecord(
  db: DbQueryable,
  params: {
    locationId?: string | null;
    parentId?: string | null;
    explicitBackendId?: string | null;
    storageKeyHint?: string | null;
  }
): Promise<StorageBackendRecord | null> {
  if (params.storageKeyHint?.startsWith(WG_OSS_KEY_PREFIX)) {
    return getStorageBackendByIdentity(db, 'wg_oss:default').catch(() => null);
  }

  if (params.explicitBackendId) {
    const explicit = await getStorageBackendById(db, params.explicitBackendId).catch(() => null);
    if (explicit) return explicit;
  }

  if (params.parentId && params.locationId) {
    const nodeRouteRes = await db
      .query<{ backend_id: string | null }>(
        `WITH RECURSIVE anc AS (
           SELECT id, parent_id, storage_backend_id, 0 AS depth
           FROM fs_nodes
           WHERE id = $1::uuid AND location_id = $2
           UNION ALL
           SELECT p.id, p.parent_id, p.storage_backend_id, anc.depth + 1
           FROM fs_nodes p
           JOIN anc ON p.id = anc.parent_id
         )
         SELECT storage_backend_id AS backend_id
         FROM anc
         WHERE storage_backend_id IS NOT NULL
         ORDER BY depth ASC
         LIMIT 1`,
        [params.parentId, params.locationId]
      )
      .catch(() => ({ rows: [] as Array<{ backend_id: string | null }> }));
    const nodeBackendId = nodeRouteRes.rows[0]?.backend_id;
    if (nodeBackendId) {
      const routed = await getStorageBackendById(db, nodeBackendId).catch(() => null);
      if (routed && routed.state === 'active') return routed;
    }
  }

  if (params.locationId) {
    const locRouteRes = await db
      .query<{ storage_backend_id: string | null }>(
        `SELECT storage_backend_id FROM fs_locations WHERE id = $1 LIMIT 1`,
        [params.locationId]
      )
      .catch(() => ({ rows: [] as Array<{ storage_backend_id: string | null }> }));
    const locBackendId = locRouteRes.rows[0]?.storage_backend_id;
    if (locBackendId) {
      const routed = await getStorageBackendById(db, locBackendId).catch(() => null);
      if (routed && routed.state === 'active') return routed;
    }
  }

  return getActiveStorageBackend(db).catch(() => null);
}

/**
 * Resolves the physical storage backend & adapter for a write/upload operation:
 *   1. Explicit `backendId` (e.g. persisted on `fs_resumable_uploads.storage_backend_id`)
 *   2. Nearest ancestor folder `fs_nodes.storage_backend_id` (e.g. `项目空间 / 数据中台 -> swhi-datahub`)
 *   3. Space-level `fs_locations.storage_backend_id` (e.g. `space.personal -> swhi-workspace`, `space.project -> swhi-core`)
 *   4. Global default active `fs_storage_backends` (`is_default = true`)
 */
export async function resolveDestinationStorageBackend(
  db: DbQueryable,
  adapters: FileRouteAdapters,
  params: {
    locationId?: string | null;
    parentId?: string | null;
    explicitBackendId?: string | null;
    storageKeyHint?: string | null;
  }
): Promise<ResolvedWriteBackend> {
  const backend = await resolveDestinationStorageBackendRecord(db, params);
  return { backend, adapter: adapterFromBackend(adapters, backend) };
}

/**
 * Enforces both space-level quotas (including per-location `fs_locations.quota_bytes` overrides)
 * and folder-subtree quotas (`fs_nodes.quota_bytes` on the target folder or any ancestor folder,
 * such as `项目空间 / 数据中台`).
 */
export async function assertDestinationStorageQuotas(
  db: DbQueryable,
  limits: StorageQuotaLimits | undefined,
  input: CheckStorageQuotaInput & {
    parentId?: string | null;
    skipLocationQuota?: boolean;
    excludeSubtreeRootId?: string | null;
  }
): Promise<void> {
  if (!Number.isFinite(input.incomingBytes) || input.incomingBytes <= 0) return;

  if (!input.skipLocationQuota) {
    const locOverrideRes = await db
      .query<{ quota_bytes: string | number | null; name: string }>(
        `SELECT quota_bytes, name FROM fs_locations WHERE id = $1 LIMIT 1`,
        [input.locationId]
      )
      .catch(() => ({ rows: [] as Array<{ quota_bytes: string | number | null; name: string }> }));

    const locQuotaRaw = locOverrideRes.rows[0]?.quota_bytes;
    const locQuota = locQuotaRaw != null ? Number(locQuotaRaw) : null;
    const effectiveLimits: StorageQuotaLimits | undefined =
      locQuota && locQuota > 0
        ? input.locationCategory === 'personal'
          ? { ...limits, personalQuotaBytes: locQuota }
          : { ...limits, spaceQuotaBytes: locQuota }
        : limits;

    await assertStorageQuotaAvailable(db as unknown as QuotaQueryable, effectiveLimits, input);
  }

  if (!input.parentId) return;

  const ancQuotaRes = await db
    .query<{ id: string; name: string; quota_bytes: string }>(
      `WITH RECURSIVE anc AS (
         SELECT id, parent_id, name, quota_bytes, 0 AS depth
         FROM fs_nodes
         WHERE id = $1::uuid AND location_id = $2
         UNION ALL
         SELECT p.id, p.parent_id, p.name, p.quota_bytes, anc.depth + 1
         FROM fs_nodes p
         JOIN anc ON p.id = anc.parent_id
       )
       SELECT id, name, quota_bytes::text AS quota_bytes
       FROM anc
       WHERE quota_bytes IS NOT NULL
       ORDER BY depth ASC`,
      [input.parentId, input.locationId]
    )
    .catch(() => ({ rows: [] as Array<{ id: string; name: string; quota_bytes: string }> }));

  for (const bound of ancQuotaRes.rows) {
    const quotaLimit = Number(bound.quota_bytes);
    if (!Number.isFinite(quotaLimit) || quotaLimit <= 0) continue;

    const usedRes = await db.query<{ used_bytes: string }>(
      `${subtreeSql}
       SELECT COALESCE(SUM(n.size_bytes), 0)::text AS used_bytes
       FROM subtree s
       JOIN fs_nodes n ON n.id = s.id
       WHERE n.kind = 'file'
         AND n.status IN ('active', 'trashed')
         AND ($2::uuid IS NULL OR n.id <> $2::uuid)
         AND (
           $3::uuid IS NULL
           OR n.id NOT IN (
             WITH RECURSIVE excluded AS (
               SELECT $3::uuid AS id
               UNION ALL
               SELECT child.id FROM fs_nodes child JOIN excluded ON child.parent_id = excluded.id
             )
             SELECT id FROM excluded
           )
         )`,
      [bound.id, input.replaceNodeId ?? null, input.excludeSubtreeRootId ?? null]
    );
    const usedBytes = Number(usedRes.rows[0]?.used_bytes ?? 0);
    if (usedBytes + input.incomingBytes > quotaLimit) {
      throw new StorageError(
        'QUOTA_EXCEEDED',
        `受控目录「${bound.name}」配额不足（已用 ${formatQuotaBytes(usedBytes)} / 上限 ${formatQuotaBytes(quotaLimit)}），请清理目录内历史文件或联系管理员扩容`,
        413
      );
    }
  }
}

export async function getNodeStoragePolicySummary(
  db: DbQueryable,
  nodeId: string
): Promise<NodeStoragePolicy | null> {
  const res = await db
    .query<{
      location_id: string;
      kind: 'file' | 'folder';
      explicit_backend_id: string | null;
      explicit_quota_bytes: string | null;
      inherited_backend_id: string | null;
      inherited_quota_bytes: string | null;
      loc_backend_id: string | null;
      loc_quota_bytes: string | null;
      default_backend_id: string | null;
    }>(
      `WITH RECURSIVE anc AS (
         SELECT id, parent_id, location_id, kind, storage_backend_id, quota_bytes, 0 AS depth
         FROM fs_nodes
         WHERE id = $1::uuid
         UNION ALL
         SELECT p.id, p.parent_id, p.location_id, p.kind, p.storage_backend_id, p.quota_bytes, anc.depth + 1
         FROM fs_nodes p
         JOIN anc ON p.id = anc.parent_id
       ),
       root_target AS (SELECT * FROM anc WHERE depth = 0 LIMIT 1)
       SELECT
         t.location_id,
         t.kind,
         t.storage_backend_id AS explicit_backend_id,
         t.quota_bytes::text AS explicit_quota_bytes,
         (SELECT storage_backend_id FROM anc WHERE storage_backend_id IS NOT NULL ORDER BY depth ASC LIMIT 1) AS inherited_backend_id,
         (SELECT quota_bytes::text FROM anc WHERE quota_bytes IS NOT NULL ORDER BY depth ASC LIMIT 1) AS inherited_quota_bytes,
         l.storage_backend_id AS loc_backend_id,
         l.quota_bytes::text AS loc_quota_bytes,
         (SELECT id FROM fs_storage_backends WHERE state = 'active' ORDER BY is_default DESC, updated_at DESC LIMIT 1) AS default_backend_id
       FROM root_target t
       JOIN fs_locations l ON l.id = t.location_id`,
      [nodeId]
    )
    .catch(() => ({ rows: [] }));

  const row = res.rows[0];
  if (!row) return null;

  const effectiveBackendId =
    row.inherited_backend_id ?? row.loc_backend_id ?? row.default_backend_id ?? null;

  let effectiveBackendLabel: string | null = null;
  let effectiveBucket: string | null = null;
  if (effectiveBackendId) {
    const sbRes = await db
      .query<{
        label: string;
        kind: ManagedStorageBackendKind;
        config_ref: Record<string, unknown> | null;
        state: StorageBackendState;
      }>(`SELECT label, kind, config_ref, state FROM fs_storage_backends WHERE id = $1::uuid`, [
        effectiveBackendId,
      ])
      .catch(() => ({ rows: [] }));
    const sb = sbRes.rows[0];
    if (sb) {
      effectiveBackendLabel = sb.label;
      const bucket = sb.config_ref?.bucket;
      effectiveBucket = typeof bucket === 'string' && bucket.trim() ? bucket.trim() : null;
    }
  }

  let subtreeUsedBytes: number | undefined;
  if (row.kind === 'folder') {
    const usedRes = await db
      .query<{ used_bytes: string }>(
        `${subtreeSql}
         SELECT COALESCE(SUM(n.size_bytes), 0)::text AS used_bytes
         FROM subtree s
         JOIN fs_nodes n ON n.id = s.id
         WHERE n.kind = 'file' AND n.status IN ('active', 'trashed')`,
        [nodeId]
      )
      .catch(() => ({ rows: [] }));
    subtreeUsedBytes = Number(usedRes.rows[0]?.used_bytes ?? 0);
  }

  const rawExplicitQuota = row.explicit_quota_bytes != null ? Number(row.explicit_quota_bytes) : null;
  const rawEffectiveQuota =
    row.inherited_quota_bytes != null
      ? Number(row.inherited_quota_bytes)
      : row.loc_quota_bytes != null
        ? Number(row.loc_quota_bytes)
        : null;

  return {
    explicitBackendId: row.explicit_backend_id,
    explicitQuotaBytes: rawExplicitQuota && rawExplicitQuota > 0 ? rawExplicitQuota : null,
    effectiveBackendId,
    effectiveBackendLabel,
    effectiveBucket,
    effectiveQuotaBytes: rawEffectiveQuota && rawEffectiveQuota > 0 ? rawEffectiveQuota : null,
    ...(subtreeUsedBytes !== undefined ? { subtreeUsedBytes } : {}),
  };
}
