import type {
  AttachmentCommitStatus,
  CommitBusinessFileLinksInput,
  CommitBusinessFileLinksResult,
  FileAttachmentItem,
  FileRef,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { AuthenticatedBusinessSession } from '../auth/session.js';
import type { FileApiInternalConfig, ProductionApiConfig } from '../config/env.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';
import { callFileApiJson, ensureEnterpriseOssBinding } from './oss-sync.js';

interface BusinessAttachmentRow {
  id: string;
  business_type?: string;
  business_id?: string;
  project_id?: string | null;
  resource_id: string;
  version_id: string | null;
  revision_mode: 'latest' | 'pinned';
  purpose: 'reference' | 'submission';
  file_link_id: string | null;
  enterprise_oss_id: string | null;
  commit_status?: AttachmentCommitStatus;
  idempotency_key?: string | null;
  hold_id?: string | null;
  created_by_user_id?: string;
}

export interface AttachmentLinkFailure {
  resourceId: string;
  versionId: string | null;
  purpose: 'reference' | 'submission';
  operation: 'create_link' | 'delete_link';
  code: string;
  message: string;
  status: number;
}

export class AttachmentLinkCommitError extends Error {
  readonly statusCode = 502;
  readonly code = 'ATTACHMENT_LINK_COMMIT_FAILED';

  constructor(
    message: string,
    readonly details: {
      failedLinks: AttachmentLinkFailure[];
      failedDeletes: AttachmentLinkFailure[];
      committedCount: number;
    }
  ) {
    super(message);
    this.name = 'AttachmentLinkCommitError';
  }
}

async function safeCallFileApiJson<T>(
  fileApi: FileApiInternalConfig,
  path: string,
  init: { method: 'GET' | 'POST' | 'DELETE'; body?: unknown }
): Promise<{ ok: true; status: number; data: T } | { ok: false; status: number; code: string; message: string }> {
  try {
    return await callFileApiJson<T>(fileApi, path, init);
  } catch (err) {
    return {
      ok: false,
      status: 502,
      code: 'FILE_API_UNREACHABLE',
      message: err instanceof Error ? err.message : 'Unable to reach file-api',
    };
  }
}

function formatErrorMessage(code: string, message: string): string {
  return `${code}: ${message}`.slice(0, 500);
}

export async function commitBusinessAttachmentLinks(params: {
  pool: Pool;
  config: ProductionApiConfig;
  fileApi: FileApiInternalConfig;
  session: AuthenticatedBusinessSession;
  platformClient: PlatformAuthClient;
  tokenCache: UpstreamTokenCache;
  body: CommitBusinessFileLinksInput;
  requestId: string;
}): Promise<CommitBusinessFileLinksResult> {
  const { pool, config, fileApi, session, platformClient, tokenCache, body, requestId } = params;
  const idempotencyKey = body.idempotencyKey ?? null;

  if (body.projectId && body.projectName) {
    await safeCallFileApiJson(fileApi, '/api/v1/internal/project-spaces/ensure', {
      method: 'POST',
      body: {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        actorRoles: session.user.roles,
        projectId: body.projectId,
        projectName: body.projectName,
        projectCode: body.projectCode,
      },
    });
  }

  const existingRowsRes = await pool.query<BusinessAttachmentRow>(
    `SELECT id, resource_id, version_id, revision_mode, purpose, file_link_id,
            enterprise_oss_id, commit_status, idempotency_key, hold_id
     FROM pm_business_attachments
     WHERE business_type = $1 AND business_id = $2`,
    [body.businessType, body.businessId]
  );
  const existingByKey = new Map(
    existingRowsRes.rows.map((r) => [
      `${r.resource_id}:${r.revision_mode}:${r.version_id ?? 'latest'}`,
      r,
    ])
  );

  const retainedKeys = new Set<string>();
  const finalOssIds: string[] = [];
  const failedLinks: AttachmentLinkFailure[] = [];
  const failedDeletes: AttachmentLinkFailure[] = [];

  const resolvedBatch =
    body.attachments.length > 0
      ? await safeCallFileApiJson<{ items: FileAttachmentItem[] }>(
          fileApi,
          '/api/v1/internal/references/resolve-batch',
          {
            method: 'POST',
            body: {
              actorUserId: session.user.id,
              actorLogin: session.user.login,
              actorRoles: session.user.roles,
              refs: body.attachments.map((a) => a.ref),
            },
          }
        )
      : { ok: true as const, status: 200, data: { items: [] as FileAttachmentItem[] } };

  const outputItems: FileAttachmentItem[] = [];
  for (let i = 0; i < body.attachments.length; i += 1) {
    const entry = body.attachments[i]!;
    const purpose = entry.purpose ?? body.purpose;
    const verId = entry.ref.revision.mode === 'pinned' ? entry.ref.revision.versionId : null;
    const dedupKey = `${entry.ref.resourceId}:${entry.ref.revision.mode}:${verId ?? 'latest'}`;
    retainedKeys.add(dedupKey);

    const existing = existingByKey.get(dedupKey);
    const resolvedMeta = resolvedBatch.ok ? resolvedBatch.data.items[i] : undefined;

    // 1) Persist/update row in `pending` state before confirming with file-api,
    //    unless an identical committed link already exists for this idempotency key.
    let rowId = existing?.id ?? null;
    const alreadyCommittedIdempotently =
      Boolean(
        existing &&
          existing.commit_status === 'committed' &&
          existing.file_link_id &&
          idempotencyKey &&
          existing.idempotency_key === idempotencyKey
      );

    if (!existing) {
      const inserted = await pool.query<{ id: string }>(
        `INSERT INTO pm_business_attachments
           (business_type, business_id, project_id, resource_id, version_id, revision_mode,
            purpose, file_link_id, enterprise_oss_id, created_by_user_id,
            commit_status, idempotency_key, hold_id, updated_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'pending', $11, $12, now())
         RETURNING id`,
        [
          body.businessType,
          body.businessId,
          body.projectId ?? null,
          entry.ref.resourceId,
          verId,
          entry.ref.revision.mode,
          purpose,
          null,
          null,
          session.user.id,
          idempotencyKey,
          entry.holdId ?? null,
        ]
      );
      rowId = inserted.rows[0]?.id ?? null;
    } else if (!alreadyCommittedIdempotently) {
      await pool.query(
        `UPDATE pm_business_attachments
         SET commit_status = 'pending',
             purpose = $2,
             idempotency_key = COALESCE($3, idempotency_key),
             hold_id = COALESCE($4, hold_id),
             updated_at = now()
         WHERE id = $1`,
        [existing.id, purpose, idempotencyKey, entry.holdId ?? null]
      );
    }

    // 2) Confirm remote file link creation with file-api
    let confirmedLinkId = alreadyCommittedIdempotently ? existing!.file_link_id : null;
    if (!confirmedLinkId) {
      const linkRes = await safeCallFileApiJson<{ link: { id: string } }>(
        fileApi,
        '/api/v1/internal/links',
        {
          method: 'POST',
          body: {
            actorUserId: session.user.id,
            actorLogin: session.user.login,
            ref: entry.ref,
            targetType: body.businessType,
            targetId: body.businessId,
            ...(body.projectId ? { projectId: body.projectId } : {}),
            purpose,
            ...(entry.holdId ? { holdId: entry.holdId } : {}),
          },
        }
      );

      if (!linkRes.ok || !linkRes.data?.link?.id) {
        const errCode = linkRes.ok ? 'INVALID_LINK_RESPONSE' : linkRes.code;
        const errMsg = linkRes.ok ? 'file-api returned empty link id' : linkRes.message;
        const errStatus = linkRes.ok ? 502 : linkRes.status;
        if (rowId) {
          await pool.query(
            `UPDATE pm_business_attachments
             SET commit_status = 'failed',
                 last_error = $2,
                 retry_count = retry_count + 1,
                 updated_at = now()
             WHERE id = $1`,
            [rowId, formatErrorMessage(errCode, errMsg)]
          );
        }
        failedLinks.push({
          resourceId: entry.ref.resourceId,
          versionId: verId,
          purpose,
          operation: 'create_link',
          code: errCode,
          message: errMsg,
          status: errStatus,
        });
        continue;
      }
      confirmedLinkId = linkRes.data.link.id;
    }

    // 3) Optionally bind Enterprise OSS ID and finalize row as `committed`
    const serverVerifiedOssId =
      resolvedMeta?.status === 'available' ? resolvedMeta.ossId : undefined;
    let ossId = serverVerifiedOssId ?? existing?.enterprise_oss_id ?? undefined;
    let syncStatus = resolvedMeta?.syncStatus;
    const targetVerId = verId ?? resolvedMeta?.versionId ?? null;
    if (body.syncEnterpriseOss && targetVerId) {
      const bound = await ensureEnterpriseOssBinding({
        pool,
        config,
        fileApi,
        session,
        platformClient,
        tokenCache,
        resourceId: entry.ref.resourceId,
        versionId: targetVerId,
        fileName: resolvedMeta?.name || `attachment-${entry.ref.resourceId.slice(0, 8)}`,
        sizeBytes: resolvedMeta?.sizeBytes,
        knownOssId: serverVerifiedOssId,
        requestId,
      });
      ossId = bound.ossId;
      syncStatus = bound.syncStatus;
    }
    if (ossId && !finalOssIds.includes(ossId)) {
      finalOssIds.push(ossId);
    }

    if (rowId) {
      await pool.query(
        `UPDATE pm_business_attachments
         SET commit_status = 'committed',
             file_link_id = $2,
             enterprise_oss_id = COALESCE($3, enterprise_oss_id),
             last_error = NULL,
             committed_at = COALESCE(committed_at, now()),
             updated_at = now()
         WHERE id = $1`,
        [rowId, confirmedLinkId, ossId ?? null]
      );
    }

    if (resolvedMeta) {
      outputItems.push({
        ...resolvedMeta,
        ...(ossId ? { ossId } : {}),
        ...(syncStatus ? { syncStatus } : {}),
      });
    }
  }

  // Guard replacement safety: if ANY new link failed to commit, DO NOT delete or tear down
  // previously committed attachments/deliverables — fail fast while preserving existing links intact.
  if (failedLinks.length > 0) {
    throw new AttachmentLinkCommitError(
      `文件关联提交失败（${failedLinks.length} 项创建失败），已保留原有生效附件未做删除`,
      {
        failedLinks,
        failedDeletes,
        committedCount: outputItems.length,
      }
    );
  }

  // 4) Remove unretained links: mark `deleting` first and delete locally ONLY after remote confirmation (or 404)
  for (const [key, oldRow] of existingByKey.entries()) {
    if (retainedKeys.has(key)) continue;
    if (oldRow.file_link_id) {
      await pool.query(
        `UPDATE pm_business_attachments
         SET commit_status = 'deleting', updated_at = now()
         WHERE id = $1`,
        [oldRow.id]
      );
      const delQs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.login,
      });
      const delRes = await safeCallFileApiJson(
        fileApi,
        `/api/v1/internal/links/${encodeURIComponent(oldRow.file_link_id)}?${delQs.toString()}`,
        { method: 'DELETE' }
      );
      if (!delRes.ok && delRes.status !== 404) {
        await pool.query(
          `UPDATE pm_business_attachments
           SET commit_status = 'deleting',
               last_error = $2,
               retry_count = retry_count + 1,
               updated_at = now()
           WHERE id = $1`,
          [oldRow.id, formatErrorMessage(delRes.code, delRes.message)]
        );
        failedDeletes.push({
          resourceId: oldRow.resource_id,
          versionId: oldRow.version_id,
          purpose: oldRow.purpose,
          operation: 'delete_link',
          code: delRes.code,
          message: delRes.message,
          status: delRes.status,
        });
        continue;
      }
    }
    await pool.query(`DELETE FROM pm_business_attachments WHERE id = $1`, [oldRow.id]);
  }

  if (failedLinks.length > 0 || failedDeletes.length > 0) {
    throw new AttachmentLinkCommitError(
      `文件关联提交未完全成功：创建失败 ${failedLinks.length} 项，删除失败 ${failedDeletes.length} 项`,
      {
        failedLinks,
        failedDeletes,
        committedCount: outputItems.length,
      }
    );
  }

  return {
    businessType: body.businessType,
    businessId: body.businessId,
    items: outputItems,
    ossIds: finalOssIds,
    commitStatus: 'committed',
  };
}

export interface ReconcileAttachmentLinksResult {
  scanned: number;
  committed: number;
  deleted: number;
  stillFailing: number;
}

/**
 * Reconciles `pending`, `failed`, and `deleting` attachment link rows against file-api.
 * Safe to invoke periodically or from an operational reconciliation job.
 */
export async function reconcilePendingAttachmentLinks(params: {
  pool: Pool;
  fileApi: FileApiInternalConfig;
  actorLogin?: string;
  maxRetries?: number;
  limit?: number;
}): Promise<ReconcileAttachmentLinksResult> {
  const { pool, fileApi, actorLogin = 'system.reconciler', maxRetries = 10, limit = 50 } = params;
  const { rows } = await pool.query<BusinessAttachmentRow>(
    `SELECT id, business_type, business_id, project_id, resource_id, version_id,
            revision_mode, purpose, file_link_id, commit_status, hold_id, created_by_user_id
     FROM pm_business_attachments
     WHERE commit_status IN ('pending', 'failed', 'deleting')
       AND retry_count < $1
     ORDER BY updated_at ASC
     LIMIT $2`,
    [maxRetries, limit]
  );

  let committed = 0;
  let deleted = 0;
  let stillFailing = 0;

  for (const row of rows) {
    const actorUserId = row.created_by_user_id ?? '00000000-0000-0000-0000-000000000000';
    if (row.commit_status === 'deleting') {
      if (!row.file_link_id) {
        await pool.query(`DELETE FROM pm_business_attachments WHERE id = $1`, [row.id]);
        deleted += 1;
        continue;
      }
      const delQs = new URLSearchParams({ actorUserId, actorLogin });
      const delRes = await safeCallFileApiJson(
        fileApi,
        `/api/v1/internal/links/${encodeURIComponent(row.file_link_id)}?${delQs.toString()}`,
        { method: 'DELETE' }
      );
      if (delRes.ok || delRes.status === 404) {
        await pool.query(`DELETE FROM pm_business_attachments WHERE id = $1`, [row.id]);
        deleted += 1;
      } else {
        await pool.query(
          `UPDATE pm_business_attachments
           SET last_error = $2, retry_count = retry_count + 1, updated_at = now()
           WHERE id = $1`,
          [row.id, formatErrorMessage(delRes.code, delRes.message)]
        );
        stillFailing += 1;
      }
      continue;
    }

    const ref: FileRef =
      row.revision_mode === 'pinned' && row.version_id
        ? { v: 1, resourceId: row.resource_id, revision: { mode: 'pinned', versionId: row.version_id } }
        : { v: 1, resourceId: row.resource_id, revision: { mode: 'latest' } };

    const linkRes = await safeCallFileApiJson<{ link: { id: string } }>(
      fileApi,
      '/api/v1/internal/links',
      {
        method: 'POST',
        body: {
          actorUserId,
          actorLogin,
          ref,
          targetType: row.business_type ?? 'pm.attachment',
          targetId: row.business_id ?? row.id,
          ...(row.project_id ? { projectId: row.project_id } : {}),
          purpose: row.purpose,
          ...(row.hold_id ? { holdId: row.hold_id } : {}),
        },
      }
    );

    if (linkRes.ok && linkRes.data?.link?.id) {
      await pool.query(
        `UPDATE pm_business_attachments
         SET commit_status = 'committed',
             file_link_id = $2,
             last_error = NULL,
             committed_at = now(),
             updated_at = now()
         WHERE id = $1`,
        [row.id, linkRes.data.link.id]
      );
      committed += 1;
    } else {
      const errCode = linkRes.ok ? 'INVALID_LINK_RESPONSE' : linkRes.code;
      const errMsg = linkRes.ok ? 'file-api returned empty link id' : linkRes.message;
      await pool.query(
        `UPDATE pm_business_attachments
         SET commit_status = 'failed',
             last_error = $2,
             retry_count = retry_count + 1,
             updated_at = now()
         WHERE id = $1`,
        [row.id, formatErrorMessage(errCode, errMsg)]
      );
      stillFailing += 1;
    }
  }

  return { scanned: rows.length, committed, deleted, stillFailing };
}
