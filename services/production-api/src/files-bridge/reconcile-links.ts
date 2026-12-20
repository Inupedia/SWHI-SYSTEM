import type { FileRef } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { FileApiInternalConfig } from '../config/env.js';
import { callFileApiJson } from './oss-sync.js';

interface ReconcileRow {
  id: string;
  business_type?: string;
  business_id?: string;
  project_id?: string | null;
  resource_id: string;
  version_id: string | null;
  revision_mode: 'latest' | 'pinned';
  purpose: 'reference' | 'submission';
  file_link_id: string | null;
  commit_status?: 'pending' | 'committed' | 'failed' | 'deleting';
  hold_id?: string | null;
  created_by_user_id?: string;
}

export interface ReconcileAttachmentLinksResult {
  scanned: number;
  committed: number;
  deleted: number;
  stillFailing: number;
}

async function safeCallFileApi<T>(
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

export async function reconcilePendingAttachmentLinks(params: {
  pool: Pool;
  fileApi: FileApiInternalConfig;
  actorLogin?: string;
  maxRetries?: number;
  pendingGraceSeconds?: number;
  limit?: number;
}): Promise<ReconcileAttachmentLinksResult> {
  const {
    pool,
    fileApi,
    actorLogin = 'system.reconciler',
    maxRetries = 10,
    pendingGraceSeconds = 30,
    limit = 50,
  } = params;
  // Claim only stale pending rows (older than pendingGraceSeconds to avoid racing in-flight HTTP commits)
  // and failed/deleting rows whose exponential backoff window has elapsed, using SKIP LOCKED for multi-worker safety.
  const { rows } = await pool.query<ReconcileRow>(
    `WITH claimed AS (
       SELECT id
       FROM pm_business_attachments
       WHERE retry_count < $1
         AND (
           (commit_status = 'pending' AND updated_at < now() - ($3 * interval '1 second'))
           OR (
             commit_status IN ('failed', 'deleting')
             AND updated_at < now() - (LEAST(300, POWER(2, retry_count) * 5) * interval '1 second')
           )
         )
       ORDER BY updated_at ASC
       LIMIT $2
       FOR UPDATE SKIP LOCKED
     )
     UPDATE pm_business_attachments a
     SET updated_at = now()
     FROM claimed
     WHERE a.id = claimed.id
     RETURNING a.id, a.business_type, a.business_id, a.project_id, a.resource_id, a.version_id,
               a.revision_mode, a.purpose, a.file_link_id, a.commit_status, a.hold_id, a.created_by_user_id`,
    [maxRetries, limit, pendingGraceSeconds]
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
      const delRes = await safeCallFileApi(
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
          [row.id, `${delRes.code}: ${delRes.message}`.slice(0, 500)]
        );
        stillFailing += 1;
      }
      continue;
    }

    const ref: FileRef =
      row.revision_mode === 'pinned' && row.version_id
        ? { v: 1, resourceId: row.resource_id, revision: { mode: 'pinned', versionId: row.version_id } }
        : { v: 1, resourceId: row.resource_id, revision: { mode: 'latest' } };

    const linkRes = await safeCallFileApi<{ link: { id: string } }>(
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
        [row.id, `${errCode}: ${errMsg}`.slice(0, 500)]
      );
      stillFailing += 1;
    }
  }

  return { scanned: rows.length, committed, deleted, stillFailing };
}

export function startAttachmentReconcileWorker(params: {
  pool: Pool;
  fileApi: FileApiInternalConfig;
  intervalMs?: number;
  onError?: (err: unknown) => void;
}): { stop: () => void } {
  const { pool, fileApi, intervalMs = 60_000, onError } = params;
  let running = false;
  const timer = setInterval(() => {
    if (running) return;
    running = true;
    void reconcilePendingAttachmentLinks({ pool, fileApi })
      .catch((err) => {
        onError?.(err);
      })
      .finally(() => {
        running = false;
      });
  }, intervalMs).unref();

  return {
    stop() {
      clearInterval(timer);
    },
  };
}
