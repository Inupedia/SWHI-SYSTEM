import {
  buildFileAttachmentKey,
  type EnterpriseFileSyncStatus,
  type FileAttachmentItem,
  type FileRef,
  type ProjectFileCategory,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { AuthenticatedBusinessSession } from '../auth/session.js';
import type { FileApiInternalConfig, ProductionApiConfig } from '../config/env.js';
import { parseJsonWithSafeInt64 } from '../ext/json-int64.js';
import { buildForwardRequestHeaders } from '../ext/ruoyi-adapter.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';

export interface EnterpriseBindingRow {
  id: string;
  resource_id: string;
  version_id: string;
  enterprise_oss_id: string;
  file_name: string;
  file_size: string;
  sync_status: EnterpriseFileSyncStatus;
  last_error: string | null;
}

export async function acquireUpstreamTokenForSession(
  session: AuthenticatedBusinessSession,
  platformClient: PlatformAuthClient,
  tokenCache: UpstreamTokenCache
): Promise<string | null> {
  const cached = tokenCache.get(session.platformBusinessSessionId);
  if (cached) return cached.accessToken;
  if (!platformClient.getBusinessSessionUpstreamToken) return null;
  const res = await platformClient.getBusinessSessionUpstreamToken(
    session.platformBusinessSessionId
  );
  if (!res.ok) return null;
  tokenCache.set(session.platformBusinessSessionId, {
    accessToken: res.accessToken,
    expiresAt: res.expiresAt,
    enterpriseRealm: res.enterpriseRealm,
  });
  return res.accessToken;
}

export async function callFileApiJson<T>(
  fileApi: FileApiInternalConfig,
  path: string,
  init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown }
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; code: string; message: string }> {
  const response = await fetch(`${fileApi.internalUrl}${path}`, {
    method: init.method,
    headers: {
      Authorization: `Bearer ${fileApi.providerToken}`,
      Accept: 'application/json',
      ...(init.body !== undefined ? { 'Content-Type': 'application/json' } : {}),
    },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
  });
  const text = await response.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = null;
  }
  if (!response.ok) {
    const errObj =
      parsed && typeof parsed === 'object' && 'error' in parsed && parsed.error && typeof parsed.error === 'object'
        ? (parsed.error as Record<string, unknown>)
        : null;
    return {
      ok: false,
      status: response.status,
      code: typeof errObj?.code === 'string' ? errObj.code : 'FILE_SERVICE_ERROR',
      message:
        typeof errObj?.message === 'string'
          ? errObj.message
          : `File service returned HTTP ${response.status}`,
    };
  }
  return { ok: true, status: response.status, data: parsed as T };
}

/**
 * Ensures a file version in `swhi_files` is bound to an Enterprise RuoYi `ossId` (or deterministic
 * `local_only` binding when no upstream gateway is configured), preventing duplicate uploads.
 */
export async function ensureEnterpriseOssBinding(params: {
  pool: Pool;
  config: ProductionApiConfig;
  fileApi: FileApiInternalConfig;
  session: AuthenticatedBusinessSession;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  resourceId: string;
  versionId: string;
  fileName: string;
  sizeBytes?: number;
  knownOssId?: string;
  requestId: string;
}): Promise<{ ossId: string; syncStatus: EnterpriseFileSyncStatus }> {
  const { pool, config, fileApi, session, platformClient, tokenCache, resourceId, versionId } = params;
  const cleanKnownOssId = params.knownOssId?.trim() ?? '';
  if (
    cleanKnownOssId &&
    !cleanKnownOssId.startsWith('local-') &&
    !cleanKnownOssId.startsWith('pending-')
  ) {
    await pool.query(
      `INSERT INTO pm_enterprise_file_bindings
         (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, last_error, created_by_user_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'synced', NULL, $6, now())
       ON CONFLICT (resource_id, version_id)
       DO UPDATE SET enterprise_oss_id = EXCLUDED.enterprise_oss_id,
                     sync_status = 'synced',
                     last_error = NULL,
                     updated_at = now()`,
      [resourceId, versionId, cleanKnownOssId, params.fileName, params.sizeBytes ?? 0, session.user.id]
    );
    return { ossId: cleanKnownOssId, syncStatus: 'synced' };
  }
  const existing = await pool.query<EnterpriseBindingRow>(
    `SELECT * FROM pm_enterprise_file_bindings WHERE resource_id = $1 AND version_id = $2`,
    [resourceId, versionId]
  );
  const current = existing.rows[0];
  const resourceBaseUrl = config.enterprise?.resourceBaseUrl;

  if (current) {
    if (current.sync_status === 'synced' || (!resourceBaseUrl && current.sync_status === 'local_only')) {
      return { ossId: current.enterprise_oss_id, syncStatus: current.sync_status };
    }
  }

  if (!resourceBaseUrl || !config.enterprise) {
    const localOssId = current?.enterprise_oss_id || `local-${versionId.replace(/-/g, '').slice(0, 16)}`;
    await pool.query(
      `INSERT INTO pm_enterprise_file_bindings
         (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, created_by_user_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'local_only', $6, now())
       ON CONFLICT (resource_id, version_id)
       DO UPDATE SET enterprise_oss_id = EXCLUDED.enterprise_oss_id,
                     sync_status = 'local_only',
                     updated_at = now()`,
      [resourceId, versionId, localOssId, params.fileName, params.sizeBytes ?? 0, session.user.id]
    );
    return { ossId: localOssId, syncStatus: 'local_only' };
  }

  const accessToken = await acquireUpstreamTokenForSession(session, platformClient, tokenCache);
  if (!accessToken) {
    const fallbackOssId = current?.enterprise_oss_id || `pending-${versionId.replace(/-/g, '').slice(0, 16)}`;
    await pool.query(
      `INSERT INTO pm_enterprise_file_bindings
         (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, last_error, created_by_user_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'pending', 'UPSTREAM_TOKEN_UNAVAILABLE', $6, now())
       ON CONFLICT (resource_id, version_id)
       DO UPDATE SET sync_status = 'pending', last_error = 'UPSTREAM_TOKEN_UNAVAILABLE', updated_at = now()`,
      [resourceId, versionId, fallbackOssId, params.fileName, params.sizeBytes ?? 0, session.user.id]
    );
    return { ossId: fallbackOssId, syncStatus: 'pending' };
  }

  const contentQs = new URLSearchParams({
    actorUserId: session.user.id,
    actorLogin: session.user.login,
    versionId,
  });
  const fileRes = await fetch(
    `${fileApi.internalUrl}/api/v1/internal/files/${encodeURIComponent(resourceId)}/content?${contentQs.toString()}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${fileApi.providerToken}`,
        'x-swhi-actor-roles': JSON.stringify(session.user.roles),
      },
    }
  );
  if (!fileRes.ok) {
    throw new Error(`Unable to read file version ${versionId} from file-api for OSS sync`);
  }
  const bytes = await fileRes.arrayBuffer();
  const mime = fileRes.headers.get('content-type') || 'application/octet-stream';
  const form = new FormData();
  form.set('file', new Blob([bytes], { type: mime }), params.fileName);

  const forwardHeaders = buildForwardRequestHeaders({
    incomingHeaders: {},
    accessToken,
    requestId: params.requestId,
    enterprise: config.enterprise,
    hasBody: true,
    includeContentLength: false,
    allowRangeHeader: false,
  });
  delete forwardHeaders['content-type'];

  const upstreamRes = await fetch(`${resourceBaseUrl.replace(/\/+$/, '')}/resource/oss/upload`, {
    method: 'POST',
    headers: forwardHeaders,
    body: form,
    redirect: 'manual',
  });
  const rawText = await upstreamRes.text();
  const parsed = rawText.trim() ? (parseJsonWithSafeInt64(rawText) as Record<string, unknown>) : null;
  const dataObj =
    parsed && typeof parsed.data === 'object' && parsed.data !== null
      ? (parsed.data as Record<string, unknown>)
      : null;
  const ossId = dataObj?.ossId != null ? String(dataObj.ossId).trim() : '';

  if (!upstreamRes.ok || !ossId) {
    const errMsg = typeof parsed?.msg === 'string' ? parsed.msg : `HTTP ${upstreamRes.status}`;
    const failedId = current?.enterprise_oss_id || `failed-${versionId.replace(/-/g, '').slice(0, 16)}`;
    await pool.query(
      `INSERT INTO pm_enterprise_file_bindings
         (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, last_error, created_by_user_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'failed', $6, $7, now())
       ON CONFLICT (resource_id, version_id)
       DO UPDATE SET sync_status = 'failed', last_error = EXCLUDED.last_error, updated_at = now()`,
      [resourceId, versionId, failedId, params.fileName, bytes.byteLength, errMsg.slice(0, 240), session.user.id]
    );
    return { ossId: failedId, syncStatus: 'failed' };
  }

  await pool.query(
    `INSERT INTO pm_enterprise_file_bindings
       (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, last_error, created_by_user_id, updated_at)
     VALUES ($1, $2, $3, $4, $5, 'synced', NULL, $6, now())
     ON CONFLICT (resource_id, version_id)
     DO UPDATE SET enterprise_oss_id = EXCLUDED.enterprise_oss_id,
                   file_name = EXCLUDED.file_name,
                   file_size = EXCLUDED.file_size,
                   sync_status = 'synced',
                   last_error = NULL,
                   updated_at = now()`,
    [resourceId, versionId, ossId, params.fileName, bytes.byteLength, session.user.id]
  );

  return { ossId, syncStatus: 'synced' };
}

/**
 * Resolves metadata for legacy RuoYi `ossId`s that do not yet have a `pm_enterprise_file_bindings` row.
 */
export async function resolveUnboundLegacyOssItems(params: {
  config: ProductionApiConfig;
  session: AuthenticatedBusinessSession;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  ossIds: readonly string[];
  requestId: string;
}): Promise<FileAttachmentItem[]> {
  if (params.ossIds.length === 0) return [];
  const resourceBaseUrl = params.config.enterprise?.resourceBaseUrl;
  const metaByOssId = new Map<string, { name: string; sizeBytes?: number; createdByName?: string; updatedAt?: string }>();

  if (resourceBaseUrl && params.config.enterprise) {
    const accessToken = await acquireUpstreamTokenForSession(
      params.session,
      params.platformClient,
      params.tokenCache
    );
    if (accessToken) {
      const forwardHeaders = buildForwardRequestHeaders({
        incomingHeaders: {},
        accessToken,
        requestId: params.requestId,
        enterprise: params.config.enterprise,
        hasBody: false,
        includeContentLength: false,
        allowRangeHeader: false,
      });
      const url = `${resourceBaseUrl.replace(/\/+$/, '')}/resource/oss/listByIds?ossIds=${encodeURIComponent(params.ossIds.join(','))}`;
      const res = await fetch(url, { method: 'GET', headers: forwardHeaders, redirect: 'manual' }).catch(() => null);
      if (res?.ok) {
        const text = await res.text().catch(() => '');
        try {
          const parsed = text.trim() ? (parseJsonWithSafeInt64(text) as Record<string, unknown>) : null;
          const rows = Array.isArray(parsed?.data) ? (parsed.data as Array<Record<string, unknown>>) : [];
          for (const vo of rows) {
            const id = vo.ossId != null ? String(vo.ossId).trim() : '';
            if (!id) continue;
            const rawSize = Number(vo.fileSize);
            metaByOssId.set(id, {
              name: String(vo.originalName || vo.fileName || `企业附件 ${id}`),
              ...(Number.isFinite(rawSize) && rawSize >= 0 ? { sizeBytes: rawSize } : {}),
              ...(typeof vo.createByName === 'string' ? { createdByName: vo.createByName } : {}),
              ...(typeof vo.createTime === 'string' ? { updatedAt: vo.createTime } : {}),
            });
          }
        } catch {
          // Fallback to bare ossId label below
        }
      }
    }
  }

  return params.ossIds.map((ossId) => {
    const meta = metaByOssId.get(ossId);
    return {
      key: buildFileAttachmentKey({ ossId }),
      ossId,
      name: meta?.name || `企业附件 ${ossId}`,
      ...(meta?.sizeBytes !== undefined ? { sizeBytes: meta.sizeBytes } : {}),
      ...(meta?.createdByName ? { createdByName: meta.createdByName } : {}),
      ...(meta?.updatedAt ? { updatedAt: meta.updatedAt } : {}),
      status: 'legacy_oss',
      downloadUrl: `/api/v1/ext/resource/oss/download/${encodeURIComponent(ossId)}`,
      actions: ['download'],
    };
  });
}

/**
 * Imports a legacy Enterprise RuoYi `ossId` into SWHI Files (`ProjectFileSpace`) server-to-server
 * and binds `(resourceId, versionId) <-> ossId` so the file gains Quick Look, versioning, and Reveal.
 */
export async function importEnterpriseOssIntoFiles(params: {
  pool: Pool;
  config: ProductionApiConfig;
  fileApi: FileApiInternalConfig;
  session: AuthenticatedBusinessSession;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  ossId: string;
  projectId?: string;
  projectName?: string;
  projectCode?: string;
  category?: ProjectFileCategory;
  requestId: string;
}): Promise<FileAttachmentItem> {
  const existing = await params.pool.query<EnterpriseBindingRow>(
    `SELECT * FROM pm_enterprise_file_bindings WHERE enterprise_oss_id = $1 ORDER BY updated_at DESC LIMIT 1`,
    [params.ossId]
  );
  if (existing.rows[0]) {
    const row = existing.rows[0];
    const ref: FileRef = {
      v: 1,
      resourceId: row.resource_id,
      revision: { mode: 'pinned', versionId: row.version_id },
    };
    const resolved = await callFileApiJson<{ items: FileAttachmentItem[] }>(
      params.fileApi,
      '/api/v1/internal/references/resolve-batch',
      {
        method: 'POST',
        body: {
          actorUserId: params.session.user.id,
          actorLogin: params.session.user.login,
          actorRoles: params.session.user.roles,
          refs: [ref],
        },
      }
    );
    if (resolved.ok && resolved.data.items[0]) {
      return {
        ...resolved.data.items[0],
        ossId: params.ossId,
        syncStatus: row.sync_status,
      };
    }
  }

  const resourceBaseUrl = params.config.enterprise?.resourceBaseUrl;
  if (!resourceBaseUrl || !params.config.enterprise) {
    throw new Error('Enterprise resource upstream is not configured for OSS import');
  }
  const accessToken = await acquireUpstreamTokenForSession(
    params.session,
    params.platformClient,
    params.tokenCache
  );
  if (!accessToken) {
    throw new Error('Enterprise upstream session token is unavailable');
  }

  const [metaItem] = await resolveUnboundLegacyOssItems({
    config: params.config,
    session: params.session,
    platformClient: params.platformClient,
    tokenCache: params.tokenCache,
    ossIds: [params.ossId],
    requestId: params.requestId,
  });
  const fileName = metaItem?.name || `oss-${params.ossId}.bin`;

  const forwardHeaders = buildForwardRequestHeaders({
    incomingHeaders: {},
    accessToken,
    requestId: params.requestId,
    enterprise: params.config.enterprise,
    hasBody: false,
    includeContentLength: false,
    allowRangeHeader: false,
  });
  const dlRes = await fetch(
    `${resourceBaseUrl.replace(/\/+$/, '')}/resource/oss/download/${encodeURIComponent(params.ossId)}`,
    { method: 'GET', headers: forwardHeaders, redirect: 'manual' }
  );
  if (!dlRes.ok) {
    throw new Error(`Failed to download legacy OSS attachment ${params.ossId} (HTTP ${dlRes.status})`);
  }
  const bytes = await dlRes.arrayBuffer();
  const mime = dlRes.headers.get('content-type') || 'application/octet-stream';
  const form = new FormData();
  form.set('file', new Blob([bytes], { type: mime }), fileName);

  const qs = new URLSearchParams({
    actorUserId: params.session.user.id,
    actorLogin: params.session.user.login,
    fileName,
    ...(params.projectId ? { projectId: params.projectId } : {}),
    ...(params.projectName ? { projectName: params.projectName } : {}),
    ...(params.projectCode ? { projectCode: params.projectCode } : {}),
    ...(params.category ? { category: params.category } : {}),
  });

  const upRes = await fetch(`${params.fileApi.internalUrl}/api/v1/internal/files/upload?${qs.toString()}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${params.fileApi.providerToken}` },
    body: form,
  });
  if (!upRes.ok) {
    throw new Error(`Failed to store imported OSS attachment in Files (HTTP ${upRes.status})`);
  }
  const uploaded = (await upRes.json()) as { item: FileAttachmentItem };
  const item = uploaded.item;
  if (item.ref && item.versionId) {
    await params.pool.query(
      `INSERT INTO pm_enterprise_file_bindings
         (resource_id, version_id, enterprise_oss_id, file_name, file_size, sync_status, created_by_user_id, updated_at)
       VALUES ($1, $2, $3, $4, $5, 'synced', $6, now())
       ON CONFLICT (resource_id, version_id)
       DO UPDATE SET enterprise_oss_id = EXCLUDED.enterprise_oss_id, sync_status = 'synced', updated_at = now()`,
      [item.ref.resourceId, item.versionId, params.ossId, item.name, bytes.byteLength, params.session.user.id]
    );
  }
  return {
    ...item,
    ossId: params.ossId,
    syncStatus: 'synced',
  };
}
