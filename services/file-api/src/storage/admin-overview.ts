import type {
  ManagedStorageBackendConfig,
  ManagedStorageBackendKind,
  StorageAdminOverview,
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
  const [locRes, nodeStatsRes, retentionRes, extraCountsRes, remoteLocations] = await Promise.all([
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

  const locations: StorageLocationAdminStatus[] = await Promise.all(
    locRes.rows.map(async (loc) => {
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
  );

  const retMap = new Map(retentionRes.rows.map((r) => [r.retention_state, Number(r.total ?? 0)]));
  const extra = extraCountsRes.rows[0];

  const backendConfig: ManagedStorageBackendConfig = adapters.dynamicManaged
    ? adapters.dynamicManaged.getBackendConfigSnapshot()
    : {
        activeBackend: (adapters.managed.backendKind ?? config.managedBackend ?? 'posix') as ManagedStorageBackendKind,
        wgOssConfigured: Boolean(config.enterprise),
        wgOssEndpointHost: config.enterprise ? new URL(config.enterprise.resourceBaseUrl).host : null,
        s3Configured: Boolean(config.s3),
        s3Endpoint: config.s3?.endpoint ?? null,
        s3Bucket: config.s3?.bucket ?? null,
        s3Region: config.s3?.region ?? null,
        s3AccessKeyId: config.s3?.accessKeyId ?? null,
        s3HasSecretAccessKey: Boolean(config.s3?.secretAccessKey),
        s3ForcePathStyle: config.s3?.forcePathStyle ?? true,
      };

  let s3EndpointHost: string | null = null;
  if (backendConfig.s3Endpoint) {
    try {
      s3EndpointHost = new URL(backendConfig.s3Endpoint).host;
    } catch {
      s3EndpointHost = null;
    }
  }

  return {
    serviceAvailable: true,
    managedBackend: backendConfig.activeBackend,
    wgOssEndpointHost: backendConfig.wgOssEndpointHost,
    s3EndpointHost,
    s3Bucket: backendConfig.activeBackend === 's3' ? backendConfig.s3Bucket : null,
    backendConfig,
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
    locations,
    checkedAt: new Date().toISOString(),
    errorMessage: null,
  };
}
