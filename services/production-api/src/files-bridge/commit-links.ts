import type {
  CommitBusinessFileLinksInput,
  CommitBusinessFileLinksResult,
  FileAttachmentItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { AuthenticatedBusinessSession } from '../auth/session.js';
import type { FileApiInternalConfig, ProductionApiConfig } from '../config/env.js';
import type { UpstreamTokenCache } from '../ext/token-cache.js';
import { callFileApiJson, ensureEnterpriseOssBinding } from './oss-sync.js';

interface BusinessAttachmentRow {
  id: string;
  resource_id: string;
  version_id: string | null;
  revision_mode: 'latest' | 'pinned';
  purpose: 'reference' | 'submission';
  file_link_id: string | null;
  enterprise_oss_id: string | null;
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

  if (body.projectId && body.projectName) {
    await callFileApiJson(fileApi, '/api/v1/internal/project-spaces/ensure', {
      method: 'POST',
      body: {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        actorRoles: session.user.roles,
        projectId: body.projectId,
        projectName: body.projectName,
        projectCode: body.projectCode,
      },
    }).catch(() => {});
  }

  const existingRowsRes = await pool.query<BusinessAttachmentRow>(
    `SELECT id, resource_id, version_id, revision_mode, purpose, file_link_id, enterprise_oss_id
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
  const resolvedBatch =
    body.attachments.length > 0
      ? await callFileApiJson<{ items: FileAttachmentItem[] }>(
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

    const resolvedMeta = resolvedBatch.ok ? resolvedBatch.data.items[i] : undefined;
    const linkRes = await callFileApiJson<{ link: { id: string } }>(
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
    const linkId = linkRes.ok
      ? linkRes.data.link.id
      : existingByKey.get(dedupKey)?.file_link_id ?? null;

    const serverVerifiedOssId =
      resolvedMeta?.status === 'available' ? resolvedMeta.ossId : undefined;
    let ossId = serverVerifiedOssId ?? existingByKey.get(dedupKey)?.enterprise_oss_id ?? undefined;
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

    if (!existingByKey.has(dedupKey)) {
      await pool.query(
        `INSERT INTO pm_business_attachments
           (business_type, business_id, project_id, resource_id, version_id, revision_mode, purpose, file_link_id, enterprise_oss_id, created_by_user_id)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
        [
          body.businessType,
          body.businessId,
          body.projectId ?? null,
          entry.ref.resourceId,
          verId,
          entry.ref.revision.mode,
          purpose,
          linkId,
          ossId ?? null,
          session.user.id,
        ]
      );
    } else {
      await pool.query(
        `UPDATE pm_business_attachments
         SET file_link_id = COALESCE($2, file_link_id),
             enterprise_oss_id = COALESCE($3, enterprise_oss_id)
         WHERE id = $1`,
        [existingByKey.get(dedupKey)!.id, linkId, ossId ?? null]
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

  for (const [key, oldRow] of existingByKey.entries()) {
    if (retainedKeys.has(key)) continue;
    if (oldRow.file_link_id) {
      const delQs = new URLSearchParams({
        actorUserId: session.user.id,
        actorLogin: session.user.login,
      });
      await callFileApiJson(
        fileApi,
        `/api/v1/internal/links/${encodeURIComponent(oldRow.file_link_id)}?${delQs.toString()}`,
        { method: 'DELETE' }
      ).catch(() => {});
    }
    await pool.query(`DELETE FROM pm_business_attachments WHERE id = $1`, [oldRow.id]);
  }

  return {
    businessType: body.businessType,
    businessId: body.businessId,
    items: outputItems,
    ossIds: finalOssIds,
  };
}
