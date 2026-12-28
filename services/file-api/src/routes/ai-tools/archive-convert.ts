import { randomUUID } from 'node:crypto';
import type {
  AiClientAction,
  AiToolExecutionResult,
  AiToolFileListItem,
  FileAccessTier,
  FileSensitivityLevel,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { authorize } from '../../auth/authorize.js';
import { strictestAccessTier } from '../../auth/constraints.js';
import type { FileActor } from '../../auth/scope.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import type { StoredObjectResult } from '../../storage/adapter.js';
import { setCurrentUploadFileName } from '../../storage/actor-context.js';
import { openZipDirectory, openZipFileEntry } from '../../storage/archive-reader.js';
import { createArchiveStream, listArchiveEntries } from '../../storage/archive-writer.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../../storage/mime.js';
import { getUploadDestination, publishManagedUpload } from '../../storage/publish-upload.js';
import { assertStorageQuotaAvailable } from '../../storage/quota.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { availableSiblingName, lockFileLocation, withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import { publishFileEvents } from '../files/shared.js';
import { buildSyntheticSession } from '../internal-bridge-helpers.js';
import { buildLatestFileRef } from './declarations.js';
import { findActivePlanItemNodeId, recordPlanItemReceipt } from './plan-item-receipts.js';

export async function buildCreatedFilesResult(
  pool: Pool,
  nodeIds: readonly string[],
  summaryPrefix: string
): Promise<AiToolExecutionResult> {
  const res = await pool.query<{
    id: string;
    name: string;
    kind: 'file' | 'folder';
    extension: string | null;
    size_bytes: string | number;
    updated_at: Date | string;
    virtual_path: string;
    location_id: string;
    location_name: string;
  }>(
    `SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
            n.location_id, l.name AS location_name
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE n.id = ANY($1::uuid[])`,
    [nodeIds]
  );

  const items: AiToolFileListItem[] = res.rows.map((r) => ({
    nodeId: r.id,
    name: r.name,
    kind: r.kind,
    ...(r.extension ? { extension: r.extension } : {}),
    sizeBytes: Math.max(0, Number(r.size_bytes ?? 0) || 0),
    updatedAt: r.updated_at instanceof Date ? r.updated_at.toISOString() : String(r.updated_at),
    virtualPath: r.virtual_path,
    locationId: r.location_id,
    locationName: r.location_name,
    fileRef: buildLatestFileRef(r.id),
  }));

  const clientActions: AiClientAction[] =
    items.length === 1 && items[0]?.fileRef
      ? [
          {
            type: 'files.preview',
            fileRef: items[0].fileRef,
            title: `预览 ${items[0].name}`,
          },
          {
            type: 'files.reveal',
            fileRef: items[0].fileRef,
            title: `在目录中定位 ${items[0].name}`,
          },
        ]
      : [];

  return {
    ok: true,
    summary:
      items.length === 1 && items[0]
        ? `${summaryPrefix}：「${items[0].name}」`
        : summaryPrefix,
    output: {
      renderer: 'file-list',
      title: '已生成文件',
      totalCount: items.length,
      items,
    },
    clientActions,
  };
}

export async function commitZipArchive(params: {
  pool: Pool;
  config: FileApiConfig;
  adapters: FileRouteAdapters;
  eventBus: FileEventBus | undefined;
  fileActor: FileActor;
  sourceNodeIds: string[];
  destination: { locationId: string; parentId: string | null };
  outputName: string;
  requestId: string;
  planId?: string | null;
}): Promise<AiToolExecutionResult> {
  const { pool, config, adapters, eventBus, fileActor, sourceNodeIds, destination, requestId } = params;
  const cleanOutName = sanitizeNodeName(params.outputName) || '打包归档.zip';
  const existingZipNodeId = await findActivePlanItemNodeId(pool, params.planId ?? null, 'zip:archive');
  if (existingZipNodeId) {
    const reused = await buildCreatedFilesResult(pool, [existingZipNodeId], `已成功打包生成「${cleanOutName}」`);
    return { ...reused, executionStatus: 'succeeded' };
  }
  const syntheticSession = buildSyntheticSession(fileActor);
  const uploadId = randomUUID();
  const outboxRows: Array<OutboxRecordRow | null> = [];
  const fallbackEvents: NodeChangedEvent[] = [];

  try {
    const preDest = await withFileTransaction(pool, (db) =>
      getUploadDestination(db, syntheticSession, destination)
    );
    if (!preDest || preDest.category === 'chat') {
      return { ok: false, summary: '目标输出目录无写入权限', clientActions: [] };
    }
    const SENSITIVITY_RANK: Record<FileSensitivityLevel, number> = {
      public: 0,
      internal: 1,
      controlled: 2,
    };
    let mergedSensitivity: FileSensitivityLevel = 'public';
    let mergedNoExternal = false;
    let mergedMaxTier: FileAccessTier = 'full';
    for (const srcId of sourceNodeIds) {
      const dec = await authorize(pool, fileActor, 'download', { resourceId: srcId });
      if (!dec.allowed || !dec.node || dec.watermark) {
        return { ok: false, summary: '包含无权打包或受控水印限制的文件', clientActions: [] };
      }
      if (SENSITIVITY_RANK[dec.policy.sensitivityLevel] > SENSITIVITY_RANK[mergedSensitivity]) {
        mergedSensitivity = dec.policy.sensitivityLevel;
      }
      if (dec.policy.noExternalShare) mergedNoExternal = true;
      mergedMaxTier = strictestAccessTier(mergedMaxTier, dec.policy.maxAccessTier);
    }

    await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [uploadId]);
    const entries = await listArchiveEntries(pool, syntheticSession.user, sourceNodeIds);
    const zipStream = createArchiveStream(pool, syntheticSession.user, adapters, entries, true);
    setCurrentUploadFileName(cleanOutName);
    const stored = await stageUpload(pool, adapters.managed, zipStream, config.maxUploadBytes, uploadId);

    const nodeId = await withFileTransaction(pool, async (db) => {
      await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [uploadId]);
      const publishedId = await publishManagedUpload(
        db,
        syntheticSession,
        uploadId,
        {
          ...destination,
          name: cleanOutName,
          mime: 'application/zip',
          conflict: 'keepBoth',
          quota: config,
          inheritedPolicy: {
            sensitivityLevel: mergedSensitivity,
            noExternalShare: mergedNoExternal,
            maxAccessTier: mergedMaxTier,
          },
        },
        stored,
        requestId,
        outboxRows
      );
      await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [uploadId]);
      if (publishedId) {
        await recordPlanItemReceipt(db, {
          planId: params.planId ?? null,
          itemKey: 'zip:archive',
          toolId: 'files.workspace.convert',
          actorUserId: fileActor.id,
          createdNodeId: publishedId,
          resultMeta: { sourceCount: sourceNodeIds.length },
        });
        await db.query(
          `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1,$2,'files.archive.zip','file',$3,'success',$4,$5)`,
          [fileActor.id, fileActor.login, publishedId, requestId, JSON.stringify({ sourceCount: sourceNodeIds.length })]
        );
      }
      return publishedId;
    });
    if (!nodeId) return { ok: false, executionStatus: 'failed', summary: '打包文件发布失败', clientActions: [] };
    publishFileEvents(eventBus, outboxRows, fallbackEvents);
    const created = await buildCreatedFilesResult(pool, [nodeId], `已成功打包生成「${cleanOutName}」`);
    return { ...created, executionStatus: 'succeeded' };
  } finally {
    await cleanPendingUpload(pool, adapters.managed, uploadId).catch(() => {});
  }
}

export async function commitUnzipExtract(params: {
  pool: Pool;
  config: FileApiConfig;
  adapters: FileRouteAdapters;
  eventBus: FileEventBus | undefined;
  fileActor: FileActor;
  zipNodeId: string | undefined;
  destination: { locationId: string; parentId: string | null };
  outputName: string;
  signal: AbortSignal;
  planId?: string | null;
}): Promise<AiToolExecutionResult> {
  const { pool, config, adapters, eventBus, fileActor, zipNodeId, destination, signal } = params;
  if (!zipNodeId) return { ok: false, executionStatus: 'failed', summary: '缺少待解压的 ZIP 文件', clientActions: [] };
  const existingRootId = await findActivePlanItemNodeId(pool, params.planId ?? null, 'unzip:extract');
  if (existingRootId) {
    const reusedFolder = sanitizeNodeName(params.outputName || '解压文件') || '解压文件';
    return {
      ok: true,
      executionStatus: 'succeeded',
      summary: `已解压至文件夹「${reusedFolder}」（幂等核实已完成）`,
      clientActions: [
        {
          type: 'files.open_directory',
          locationId: destination.locationId,
          folderId: existingRootId,
          title: `打开 ${reusedFolder}`,
        },
      ],
    };
  }
  const syntheticSession = buildSyntheticSession(fileActor);
  const decision = await authorize(pool, fileActor, 'download', { resourceId: zipNodeId });
  if (!decision.allowed || !decision.node || !decision.node.storage_key || decision.watermark) {
    return { ok: false, summary: '无权读取或解压该 ZIP 文件', clientActions: [] };
  }
  const readable = await resolveReadableTarget({
    db: pool,
    adapters,
    locationAdapterKind: decision.node.location_adapter_kind,
    locationId: decision.node.location_id,
    storageKey: decision.node.storage_key,
    nodeId: decision.node.id,
    versionId: decision.version?.id ?? null,
  });
  const stat = await readable.adapter.stat(readable.storageKey);
  if (!stat.exists) return { ok: false, summary: '源 ZIP 文件在存储介质上不存在', clientActions: [] };
  if (stat.sizeBytes > config.maxUploadBytes) {
    return { ok: false, summary: 'ZIP 归档体积超出单次解压处理上限', clientActions: [] };
  }

  const staged = new Map<string, StoredObjectResult>();
  let leaseIds: string[] = [];
  const outboxRows: Array<OutboxRecordRow | null> = [];
  try {
    const { zip, entries } = await openZipDirectory(
      {
        adapter: readable.adapter,
        key: readable.storageKey,
        fingerprint: decision.node.external_fingerprint ?? undefined,
        identity: decision.node.external_identity,
      },
      stat.sizeBytes,
      config.maxUploadBytes,
      signal
    );
    try {
      const totalUncompressedBytes = entries.reduce(
        (sum, e) => sum + (e.file?.uncompressedSize ?? 0),
        0
      );
      const preQuotaOk = await withFileTransaction(pool, async (db) => {
        const target = await getUploadDestination(db, syntheticSession, destination);
        if (!target || target.category === 'chat') return false;
        await assertStorageQuotaAvailable(db, config, {
          locationId: destination.locationId,
          locationCategory: target.category,
          ownerUserId: fileActor.id,
          incomingBytes: totalUncompressedBytes,
        });
        return true;
      });
      if (!preQuotaOk) {
        return { ok: false, summary: '目标输出目录无写入权限', clientActions: [] };
      }

      leaseIds = entries.flatMap((e) => (e.file ? [e.id] : []));
      if (leaseIds.length > 0) {
        await pool.query('INSERT INTO fs_pending_uploads (id) SELECT unnest($1::uuid[])', [leaseIds]);
      }
      for (const entry of entries) {
        if (!entry.file) continue;
        const src = await openZipFileEntry(zip, entry.file, signal);
        setCurrentUploadFileName(entry.name);
        staged.set(
          entry.id,
          await stageUpload(pool, adapters.managed, src, entry.file.uncompressedSize, entry.id)
        );
      }
    } finally {
      zip.close();
    }

    const rootId = randomUUID();
    const desiredFolder = sanitizeNodeName(params.outputName || '解压文件') || '解压文件';
    const rootFolderName = await withFileTransaction(pool, async (db) => {
      await lockFileLocation(db, destination.locationId);
      const target = await getUploadDestination(db, syntheticSession, destination);
      if (!target || target.category === 'chat') return null;
      const publishedBytes = [...staged.values()].reduce((s, item) => s + item.sizeBytes, 0);
      await assertStorageQuotaAvailable(db, config, {
        locationId: destination.locationId,
        locationCategory: target.category,
        ownerUserId: fileActor.id,
        incomingBytes: publishedBytes,
      });
      const finalRootName = await availableSiblingName(
        db,
        {
          ...destination,
          owner:
            target.category === 'personal' ? { userId: fileActor.id, login: fileActor.login } : null,
        },
        desiredFolder,
        false
      );
      const rootPath = `${target.parentPath}/${finalRootName}`;
      const records = [
        { id: rootId, name: finalRootName, parent_id: destination.parentId, virtual_path: rootPath, kind: 'folder' },
        ...entries.map((entry) => {
          const file = staged.get(entry.id);
          return {
            id: entry.id,
            name: entry.name,
            parent_id: entry.parent?.id ?? rootId,
            virtual_path: `${rootPath}/${entry.path}`,
            kind: file ? 'file' : 'folder',
            mime_type: file ? inferMimeType(entry.name) : undefined,
            extension: file ? extractExtension(entry.name) : undefined,
            storage_key: file?.storageKey,
            size_bytes: file?.sizeBytes,
            sha256: file?.sha256,
            etag: file?.etag,
          };
        }),
      ];
      await db.query(
        `INSERT INTO fs_nodes (id, location_id, parent_id, kind, name, virtual_path, storage_key,
           mime_type, extension, size_bytes, sha256, etag, owner_login, owner_user_id,
           sensitivity_level, no_external_share, max_access_tier)
         SELECT id, $2, parent_id, kind, name, virtual_path, storage_key, coalesce(mime_type, 'inode/directory'),
                coalesce(extension, ''), coalesce(size_bytes, 0), sha256, etag, $3, $4::uuid,
                $5, $6::boolean, $7
         FROM jsonb_to_recordset($1::jsonb) AS r(id uuid, parent_id uuid, kind text, name text, virtual_path text,
               storage_key text, mime_type text, extension text, size_bytes bigint, sha256 text, etag text)`,
        [
          JSON.stringify(records),
          destination.locationId,
          fileActor.login,
          fileActor.id,
          decision.policy.sensitivityLevel,
          decision.policy.noExternalShare,
          decision.policy.maxAccessTier,
        ]
      );
      if (leaseIds.length > 0) {
        await db.query('DELETE FROM fs_pending_uploads WHERE id = ANY($1::uuid[])', [leaseIds]);
      }
      await recordPlanItemReceipt(db, {
        planId: params.planId ?? null,
        itemKey: 'unzip:extract',
        toolId: 'files.workspace.convert',
        actorUserId: fileActor.id,
        createdNodeId: rootId,
        resultMeta: { archiveId: zipNodeId, entries: entries.length, folderName: finalRootName },
      });
      await db.query(
        `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1,$2,'files.archive.extract','folder',$3,'success',$4,$5)`,
        [fileActor.id, fileActor.login, rootId, randomUUID(), JSON.stringify({ archiveId: zipNodeId, entries: entries.length })]
      );
      outboxRows.push(
        await enqueueOutboxEvent(db, {
          eventType: 'node.changed',
          locationId: destination.locationId,
          parentId: destination.parentId,
          nodeId: rootId,
          action: 'folder.create',
          actorUserId: fileActor.id,
          visibility: {
            locationCategory: target.category,
            ownerUserId: fileActor.id,
            ownerLogin: fileActor.login,
          },
          payload: { virtualPath: rootPath },
        })
      );
      return finalRootName;
    });
    if (!rootFolderName) return { ok: false, summary: '解压写入目标目录失败', clientActions: [] };
    publishFileEvents(eventBus, outboxRows, []);
    return {
      ok: true,
      executionStatus: 'succeeded',
      summary: `已解压至文件夹「${rootFolderName}」（共 ${entries.length} 项）`,
      clientActions: [
        {
          type: 'files.open_directory',
          locationId: destination.locationId,
          folderId: rootId,
          title: `打开 ${rootFolderName}`,
        },
      ],
    };
  } finally {
    for (const id of leaseIds) {
      await cleanPendingUpload(pool, adapters.managed, id).catch(() => {});
    }
  }
}
