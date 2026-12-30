import type {
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
  RegisteredStorageBackendSummary,
  RoutedSubtreeSummary,
  StorageAdminOverview,
  StorageBlobMetrics,
  StorageLocationAdminStatus,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiConfig } from '../config/env.js';
import { storageHealth } from './health.js';
import { getMountAdapter, type FileRouteAdapters } from './registry.js';
import { listAdminRemoteLocations } from './remote/location-store.js';

export async function buildStorageAdminOverview(
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters
): Promise<StorageAdminOverview> {
  const [
    locRes,
    nodeStatsRes,
    retentionRes,
    extraCountsRes,
    remoteLocations,
    backendRowsRes,
    blobMetricsRes,
    locRoutingRes,
    routedNodesRes,
  ] = await Promise.all([
    pool.query<{
      id: string;
      name: string;
      category: string;
      mode: string;
      adapter_kind: string;
      read_only: boolean;
      enabled: boolean;
    }>(
      `SELECT id, name, category, mode, adapter_kind, read_only, enabled
       FROM fs_locations
       ORDER BY sort_order ASC, id ASC`
    ),
    pool.query<{
      location_id: string;
      active_files: string;
      active_bytes: string;
      trashed_files: string;
    }>(
      `SELECT
         location_id,
         COUNT(*) FILTER (WHERE kind = 'file' AND status = 'active')::text AS active_files,
         COALESCE(SUM(size_bytes) FILTER (WHERE kind = 'file' AND status = 'active'), 0)::text AS active_bytes,
         COUNT(*) FILTER (WHERE kind = 'file' AND status = 'trashed')::text AS trashed_files
       FROM fs_nodes
       GROUP BY location_id`
    ),
    pool.query<{ retention_state: string; total: string }>(
      `SELECT retention_state, COUNT(*)::text AS total
       FROM fs_file_versions
       GROUP BY retention_state`
    ),
    pool.query<{
      project_spaces: string;
      resource_links: string;
      active_locks: string;
    }>(
      `SELECT
         (SELECT COUNT(*)::text FROM fs_project_spaces) AS project_spaces,
         (SELECT COUNT(*)::text FROM fs_resource_links) AS resource_links,
         (SELECT COUNT(*)::text FROM fs_edit_locks WHERE expires_at > now()) AS active_locks`
    ),
    listAdminRemoteLocations(pool),
    pool
      .query<{
        id: string;
        kind: ManagedStorageBackendKind;
        label: string;
        identity_key: string;
        config_ref: Record<string, unknown> | null;
        state: 'active' | 'readonly' | 'retired';
        is_default?: boolean;
        active_blobs: string;
        active_bytes: string;
        orphaned_blobs: string;
      }>(
        `SELECT
           sb.id,
           sb.kind,
           sb.label,
           sb.identity_key,
           sb.config_ref,
           sb.state,
           sb.is_default,
           COUNT(b.id) FILTER (WHERE b.state = 'active')::text AS active_blobs,
           COALESCE(SUM(b.size_bytes) FILTER (WHERE b.state = 'active'), 0)::text AS active_bytes,
           COUNT(b.id) FILTER (WHERE b.state IN ('orphaned', 'deleting'))::text AS orphaned_blobs
         FROM fs_storage_backends sb
         LEFT JOIN fs_blobs b ON b.backend_id = sb.id
         GROUP BY sb.id
         ORDER BY sb.is_default DESC, (sb.state = 'active') DESC, sb.created_at ASC`
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{
        active_blobs: string;
        active_bytes: string;
        orphaned_blobs: string;
        orphaned_bytes: string;
        unlocated_blobs: string;
        unhashed_blobs: string;
        destroyed_blobs: string;
        detached_nodes: string;
      }>(
        `SELECT
           COUNT(*) FILTER (WHERE state = 'active')::text AS active_blobs,
           COALESCE(SUM(size_bytes) FILTER (WHERE state = 'active'), 0)::text AS active_bytes,
           COUNT(*) FILTER (WHERE state IN ('orphaned', 'deleting'))::text AS orphaned_blobs,
           COALESCE(SUM(size_bytes) FILTER (WHERE state IN ('orphaned', 'deleting')), 0)::text AS orphaned_bytes,
           COUNT(*) FILTER (WHERE backend_id IS NULL AND state IN ('active', 'orphaned'))::text AS unlocated_blobs,
           COUNT(*) FILTER (WHERE sha256 IS NULL AND state IN ('active', 'orphaned'))::text AS unhashed_blobs,
           COUNT(*) FILTER (WHERE state = 'destroyed')::text AS destroyed_blobs,
           (SELECT COUNT(*)::text FROM fs_nodes WHERE status = 'detached') AS detached_nodes
         FROM fs_blobs`
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{
        id: string;
        storage_backend_id: string | null;
        quota_bytes: string | null;
      }>(`SELECT id, storage_backend_id, quota_bytes::text AS quota_bytes FROM fs_locations`)
      .catch(() => ({ rows: [] })),
    pool
      .query<{
        id: string;
        location_id: string;
        name: string;
        virtual_path: string;
        storage_backend_id: string | null;
        quota_bytes: string | null;
        active_files: string;
        used_bytes: string;
      }>(
        `SELECT
           r.id,
           r.location_id,
           r.name,
           r.virtual_path,
           r.storage_backend_id,
           r.quota_bytes::text AS quota_bytes,
           stats.active_files,
           stats.used_bytes
         FROM fs_nodes r
         CROSS JOIN LATERAL (
           WITH RECURSIVE subtree AS (
             SELECT r.id AS id
             UNION ALL
             SELECT child.id FROM fs_nodes child JOIN subtree s ON child.parent_id = s.id
           )
           SELECT
             COUNT(*) FILTER (WHERE fn.kind = 'file' AND fn.status = 'active')::text AS active_files,
             COALESCE(SUM(fn.size_bytes) FILTER (WHERE fn.kind = 'file' AND fn.status IN ('active', 'trashed')), 0)::text AS used_bytes
           FROM subtree s
           JOIN fs_nodes fn ON fn.id = s.id
         ) stats
         WHERE r.kind = 'folder'
           AND r.status = 'active'
           AND (r.storage_backend_id IS NOT NULL OR r.quota_bytes IS NOT NULL)
         ORDER BY r.location_id ASC, r.virtual_path ASC`
      )
      .catch(() => ({ rows: [] })),
  ]);

  const statsByLoc = new Map(
    nodeStatsRes.rows.map((r) => [
      r.location_id,
      {
        activeFileCount: Number(r.active_files ?? 0),
        activeBytes: Number(r.active_bytes ?? 0),
        trashedFiles: Number(r.trashed_files ?? 0),
      },
    ])
  );

  let totalActiveFiles = 0;
  let totalManagedBytes = 0;
  let trashedFiles = 0;
  for (const s of statsByLoc.values()) {
    totalActiveFiles += s.activeFileCount;
    trashedFiles += s.trashedFiles;
  }

  const [locations, activeHealth] = await Promise.all([
    Promise.all(
      locRes.rows.map(async (loc): Promise<StorageLocationAdminStatus> => {
        const targetAdapter =
          loc.adapter_kind === 'managed_posix'
            ? adapters.managed
            : getMountAdapter(adapters, loc.id);
        const health = loc.enabled
          ? await storageHealth(targetAdapter)
          : { status: 'offline' as const, backing: 'directory' as const };
        const st = statsByLoc.get(loc.id) ?? { activeFileCount: 0, activeBytes: 0, trashedFiles: 0 };
        if (loc.adapter_kind === 'managed_posix') {
          totalManagedBytes += st.activeBytes;
        }
        return {
          id: loc.id,
          name: loc.name,
          category: loc.category,
          mode: loc.mode,
          adapterKind: loc.adapter_kind,
          readOnly: loc.read_only,
          enabled: loc.enabled,
          status: health.status,
          backing: health.backing,
          ...(health.capacityBytes !== undefined ? { capacityBytes: health.capacityBytes } : {}),
          ...(health.availableBytes !== undefined ? { availableBytes: health.availableBytes } : {}),
          activeFileCount: st.activeFileCount,
          activeBytes: st.activeBytes,
        };
      })
    ),
    storageHealth(adapters.managed),
  ]);

  const retMap = new Map(retentionRes.rows.map((r) => [r.retention_state, Number(r.total ?? 0)]));
  const extra = extraCountsRes.rows[0];

  const backendConfig: ManagedStorageBackendConfig = adapters.dynamicManaged
    ? adapters.dynamicManaged.getBackendConfigSnapshot()
    : {
        activeBackend: (adapters.managed.backendKind ?? config.managedBackend ?? 'posix') as ManagedStorageBackendKind,
        activeS3Profile: 'primary',
        primaryS3Configured: Boolean(config.s3),
        primaryS3EndpointHost: config.s3 ? new URL(config.s3.endpoint).host : null,
        primaryS3Bucket: config.s3?.bucket ?? null,
        wgOssConfigured: Boolean(config.enterprise),
        wgOssEndpointHost: config.enterprise ? new URL(config.enterprise.resourceBaseUrl).host : null,
        s3Configured: false,
        s3Endpoint: null,
        s3Bucket: null,
        s3Region: null,
        s3AccessKeyId: null,
        s3HasSecretAccessKey: false,
        s3ForcePathStyle: true,
      };

  const isPrimaryS3Active =
    backendConfig.activeBackend === 's3' &&
    Boolean(backendConfig.primaryS3Configured) &&
    (backendConfig.activeS3Profile ?? 'primary') === 'primary';

  let s3EndpointHost: string | null = null;
  if (isPrimaryS3Active) {
    s3EndpointHost = backendConfig.primaryS3EndpointHost ?? null;
  } else if (backendConfig.s3Endpoint) {
    try {
      s3EndpointHost = new URL(backendConfig.s3Endpoint).host;
    } catch {
      s3EndpointHost = null;
    }
  } else if (backendConfig.primaryS3EndpointHost) {
    s3EndpointHost = backendConfig.primaryS3EndpointHost;
  }

  const activeS3Bucket =
    backendConfig.activeBackend === 's3'
      ? isPrimaryS3Active
        ? backendConfig.primaryS3Bucket ?? null
        : backendConfig.s3Bucket
      : null;

  const registeredBackends: RegisteredStorageBackendSummary[] = backendRowsRes.rows.map((row) => {
    const ref = row.config_ref ?? {};
    let endpointHost: string | null = null;
    if (typeof ref.endpoint === 'string' && ref.endpoint) {
      try {
        endpointHost = new URL(ref.endpoint).host;
      } catch {
        endpointHost = ref.endpoint;
      }
    } else if (row.kind === 'wg_oss') {
      endpointHost = backendConfig.wgOssEndpointHost;
    }
    const bucket = typeof ref.bucket === 'string' && ref.bucket ? ref.bucket : null;
    return {
      id: row.id,
      kind: row.kind,
      label: row.label,
      identityKey: row.identity_key,
      state: row.state,
      isDefault: Boolean(row.is_default),
      endpointHost,
      bucket,
      activeBlobCount: Number(row.active_blobs ?? 0),
      activeBlobBytes: Number(row.active_bytes ?? 0),
      orphanedBlobCount: Number(row.orphaned_blobs ?? 0),
    };
  });

  const backendSummaryById = new Map(registeredBackends.map((b) => [b.id, b]));
  const locRoutingById = new Map(
    locRoutingRes.rows.map((r) => [
      r.id,
      {
        storageBackendId: r.storage_backend_id,
        quotaBytes: r.quota_bytes != null ? Number(r.quota_bytes) : null,
      },
    ])
  );
  for (const loc of locations) {
    const routing = locRoutingById.get(loc.id);
    if (!routing) continue;
    const sb = routing.storageBackendId ? backendSummaryById.get(routing.storageBackendId) : null;
    loc.storageBackendId = routing.storageBackendId;
    loc.storageBackendLabel = sb?.label ?? null;
    loc.storageBucket = sb?.bucket ?? null;
    loc.quotaBytes = routing.quotaBytes && routing.quotaBytes > 0 ? routing.quotaBytes : null;
  }

  const routedSubtrees: RoutedSubtreeSummary[] = routedNodesRes.rows.map((r) => {
    const sb = r.storage_backend_id ? backendSummaryById.get(r.storage_backend_id) : null;
    const rawQuota = r.quota_bytes != null ? Number(r.quota_bytes) : null;
    return {
      nodeId: r.id,
      locationId: r.location_id,
      name: r.name,
      virtualPath: r.virtual_path,
      storageBackendId: r.storage_backend_id,
      storageBackendLabel: sb?.label ?? null,
      storageBucket: sb?.bucket ?? null,
      quotaBytes: rawQuota && rawQuota > 0 ? rawQuota : null,
      activeFileCount: Number(r.active_files ?? 0),
      usedBytes: Number(r.used_bytes ?? 0),
    };
  });

  const bmRow = blobMetricsRes.rows[0];
  const blobMetrics: StorageBlobMetrics | undefined = bmRow
    ? {
        activeBlobs: Number(bmRow.active_blobs ?? 0),
        activeBlobBytes: Number(bmRow.active_bytes ?? 0),
        orphanedBlobs: Number(bmRow.orphaned_blobs ?? 0),
        orphanedBlobBytes: Number(bmRow.orphaned_bytes ?? 0),
        unlocatedBlobs: Number(bmRow.unlocated_blobs ?? 0),
        unhashedBlobs: Number(bmRow.unhashed_blobs ?? 0),
        destroyedBlobs: Number(bmRow.destroyed_blobs ?? 0),
        detachedNodes: Number(bmRow.detached_nodes ?? 0),
      }
    : undefined;

  return {
    serviceAvailable: true,
    managedBackend: backendConfig.activeBackend,
    wgOssEndpointHost: backendConfig.wgOssEndpointHost,
    s3EndpointHost,
    s3Bucket: activeS3Bucket,
    backendConfig,
    backendRuntime: activeHealth,
    remoteLocations,
    maxUploadBytes: config.maxUploadBytes,
    totalActiveFiles,
    totalManagedBytes,
    trashedFiles,
    projectSpaceCount: Number(extra?.project_spaces ?? 0),
    retentionCounts: {
      standard: retMap.get('standard') ?? 0,
      pendingSubmission: retMap.get('pending_submission') ?? 0,
      pinnedSubmission: retMap.get('pinned_submission') ?? 0,
      archived: retMap.get('archived') ?? 0,
    },
    activeResourceLinks: Number(extra?.resource_links ?? 0),
    activeEditLocks: Number(extra?.active_locks ?? 0),
    ...(registeredBackends.length > 0 ? { registeredBackends } : {}),
    ...(routedSubtrees.length > 0 ? { routedSubtrees } : {}),
    ...(blobMetrics ? { blobMetrics } : {}),
    locations,
    checkedAt: new Date().toISOString(),
    errorMessage: null,
  };
}
