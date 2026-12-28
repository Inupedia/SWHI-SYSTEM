import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { AiToolExecutionResult } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { authorize } from '../../auth/authorize.js';
import type { FileActor } from '../../auth/scope.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus } from '../../events/node-events.js';
import type { OutboxRecordRow } from '../../events/outbox.js';
import { enterStorageActorContext, setCurrentUploadFileName } from '../../storage/actor-context.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../../storage/mime.js';
import { publishManagedUpload } from '../../storage/publish-upload.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import { watermarkDxfBuffer, watermarkPdfBuffer } from '../../storage/watermark.js';
import { readStreamToBuffer } from '../../storage/watermarked-delivery.js';
import { publishFileEvents } from '../files/shared.js';
import { buildSyntheticSession } from '../internal-bridge-helpers.js';
import { convert as convertViaSidecar } from '../previews.js';
import {
  buildCreatedFilesResult,
  commitUnzipExtract,
  commitZipArchive,
} from './archive-convert.js';
import {
  isNodeVisibleToSharedAudience,
  isNodeWithinFolderSubtree,
  loadPeerFileActors,
} from './audience-scope.js';
import {
  extractValidPlanId,
  findActivePlanItemNodeId,
  recordPlanItemReceipt,
} from './plan-item-receipts.js';
import {
  parseCsvToMatrix,
  parseJsonArrayToMatrix,
  serializeMatrixToCsv,
  serializeMatrixToJson,
  serializeMatrixToMarkdown,
  worksheetJsonToMatrix,
  type WorksheetJsonShape,
} from './tabular-convert.js';

export type ConvertTargetFormat = 'pdf' | 'dxf' | 'csv' | 'json' | 'md' | 'zip' | 'unzip';

export interface PlannedConvertSourceSnapshot {
  nodeId: string;
  expectedName: string;
  expectedParentId: string | null;
  expectedVersion: number;
}

export interface ConvertCommitPayload {
  targetFormat: ConvertTargetFormat;
  sourceNodeIds: string[];
  sourceSnapshots?: PlannedConvertSourceSnapshot[];
  destinationLocationId: string;
  destinationFolderId: string | null;
  outputName: string;
  lockedLocationId?: string;
  lockedRootFolderId?: string;
  isSharedAudience?: boolean;
  audienceMemberUserIds?: string[];
  _planId?: string;
}

const SHEET_EXTS = new Set(['xls', 'xlsx', 'ods']);
const MAX_SIDECAR_BYTES = 32 * 1024 * 1024;

function stripExt(name: string): string {
  const dotIdx = name.lastIndexOf('.');
  return dotIdx > 0 ? name.slice(0, dotIdx) : name;
}

export async function commitConvertPlan(
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus: FileEventBus | undefined,
  fileActor: FileActor,
  payload: ConvertCommitPayload,
  requestId: string,
  signal: AbortSignal
): Promise<AiToolExecutionResult> {
  if (!payload?.destinationLocationId || !Array.isArray(payload.sourceNodeIds) || payload.sourceNodeIds.length === 0) {
    return { ok: false, summary: '转换方案载荷无效或为空', clientActions: [] };
  }
  if (payload.isSharedAudience && payload.destinationLocationId === 'space.personal') {
    return { ok: false, summary: '多人会话禁止将转换结果写入个人私有空间', clientActions: [] };
  }
  if (payload.lockedLocationId && payload.destinationLocationId !== payload.lockedLocationId) {
    return { ok: false, summary: '转换输出空间与当前项目锁定空间不一致，已拒绝执行', clientActions: [] };
  }
  if (
    payload.lockedLocationId &&
    payload.lockedRootFolderId &&
    (!payload.destinationFolderId ||
      !(await isNodeWithinFolderSubtree(
        pool,
        payload.destinationFolderId,
        payload.lockedLocationId,
        payload.lockedRootFolderId
      )))
  ) {
    return { ok: false, summary: '转换输出目录不属于当前项目文件目录范围，已拒绝执行', clientActions: [] };
  }

  const otherMemberActors = payload.isSharedAudience
    ? await loadPeerFileActors(pool, payload.audienceMemberUserIds ?? [], fileActor.id)
    : [];
  const sharedConstraint = {
    isShared: Boolean(payload.isSharedAudience),
    otherMemberActors,
  };

  const snapshotById = new Map(
    (payload.sourceSnapshots ?? []).map((s) => [s.nodeId, s])
  );

  // Preflight every source file for scope, shared audience visibility, and zero drift since preview
  for (const srcId of payload.sourceNodeIds) {
    const decision = await authorize(pool, fileActor, 'download', { resourceId: srcId });
    if (!decision.allowed || !decision.node || decision.watermark) {
      return {
        ok: false,
        summary: '源文件已删除、受水印限制或下载权限已变更，请重新生成转换方案',
        clientActions: [],
      };
    }
    const snap = snapshotById.get(srcId);
    if (snap) {
      if ((decision.node.parent_id ?? null) !== (snap.expectedParentId ?? null)) {
        return {
          ok: false,
          summary: `源文件「${snap.expectedName}」所在目录自预览后已移动，请重新生成转换方案`,
          clientActions: [],
        };
      }
      if (decision.node.name !== snap.expectedName) {
        return {
          ok: false,
          summary: `源文件「${snap.expectedName}」名称已变更为「${decision.node.name}」，请重新生成转换方案`,
          clientActions: [],
        };
      }
      if (Number(decision.node.version ?? 1) !== Number(snap.expectedVersion)) {
        return {
          ok: false,
          summary: `源文件「${snap.expectedName}」已升版至 V${decision.node.version}，请重新确认转换方案`,
          clientActions: [],
        };
      }
    }
    if (
      payload.lockedLocationId &&
      payload.lockedRootFolderId &&
      !(await isNodeWithinFolderSubtree(
        pool,
        srcId,
        payload.lockedLocationId,
        payload.lockedRootFolderId
      ))
    ) {
      return {
        ok: false,
        summary: `源文件「${decision.node.name}」不属于当前项目文件目录范围，已拒绝执行`,
        clientActions: [],
      };
    }
    if (!(await isNodeVisibleToSharedAudience(pool, srcId, sharedConstraint))) {
      return {
        ok: false,
        summary: `源文件「${decision.node.name}」不再对会话全员共享可见，已中止执行`,
        clientActions: [],
      };
    }
  }

  enterStorageActorContext({ userId: fileActor.id, userLogin: fileActor.login });
  const syntheticSession = buildSyntheticSession(fileActor);
  const destination = {
    locationId: payload.destinationLocationId,
    parentId: payload.destinationFolderId ?? null,
  };

  const planId = extractValidPlanId(payload._planId);

  if (payload.targetFormat === 'zip') {
    return commitZipArchive({
      pool,
      config,
      adapters,
      eventBus,
      fileActor,
      sourceNodeIds: payload.sourceNodeIds,
      destination,
      outputName: payload.outputName,
      requestId,
      planId,
    });
  }

  if (payload.targetFormat === 'unzip') {
    return commitUnzipExtract({
      pool,
      config,
      adapters,
      eventBus,
      fileActor,
      zipNodeId: payload.sourceNodeIds[0],
      destination,
      outputName: payload.outputName,
      signal,
      planId,
    });
  }

  const createdIds: string[] = [];
  const respondFailureOrPartial = async (errSummary: string): Promise<AiToolExecutionResult> => {
    if (createdIds.length > 0) {
      const partialRes = await buildCreatedFilesResult(
        pool,
        createdIds,
        `已完成 ${createdIds.length}/${payload.sourceNodeIds.length} 个 ${payload.targetFormat.toUpperCase()} 文件转换`
      );
      return {
        ok: false,
        executionStatus: 'partially_succeeded',
        summary: `已完成 ${createdIds.length}/${payload.sourceNodeIds.length} 个文件转换，在继续处理时中止：${errSummary}（再次确认将自动跳过已生成项并仅处理剩余文件）`,
        ...(partialRes.output ? { output: partialRes.output } : {}),
        clientActions: partialRes.clientActions ?? [],
      };
    }
    return { ok: false, executionStatus: 'failed', summary: errSummary, clientActions: [] };
  };

  for (const srcId of payload.sourceNodeIds) {
    const itemKey = `convert:${payload.targetFormat}:${srcId}`;
    const existingNodeId = await findActivePlanItemNodeId(pool, planId, itemKey);
    if (existingNodeId) {
      createdIds.push(existingNodeId);
      continue;
    }

    const decision = await authorize(pool, fileActor, 'download', { resourceId: srcId });
    if (!decision.allowed || !decision.node || !decision.node.storage_key || decision.watermark) {
      return respondFailureOrPartial('转换期间源文件状态或权限发生变化，已中止');
    }
    const srcExt = (decision.node.extension || extractExtension(decision.node.name)).toLowerCase();
    const defaultName = `${stripExt(decision.node.name)}.${payload.targetFormat}`;
    const outFileName =
      (payload.sourceNodeIds.length === 1
        ? sanitizeNodeName(payload.outputName)
        : sanitizeNodeName(defaultName)) || defaultName;

    const readable = await resolveReadableTarget({
      db: pool,
      adapters,
      locationAdapterKind: decision.node.location_adapter_kind,
      locationId: decision.node.location_id,
      storageKey: decision.node.storage_key,
      nodeId: decision.node.id,
      versionId: decision.version?.id ?? null,
    });
    const opened = await readable.adapter.openReadStream(readable.storageKey);

    let outputBuffer: Buffer;
    if (payload.targetFormat === 'pdf' || payload.targetFormat === 'dxf') {
      if (!config.officePreviewSocket) {
        opened.stream.destroy();
        return respondFailureOrPartial('转换沙箱未连接');
      }
      const sidecarRoute = payload.targetFormat === 'dxf' ? 'drawing/dwg' : srcExt;
      const convertedMsg = await convertViaSidecar(
        config.officePreviewSocket,
        sidecarRoute,
        opened.stream,
        signal
      );
      if (convertedMsg.statusCode !== 200) {
        convertedMsg.resume();
        return respondFailureOrPartial(`沙箱转换失败（状态码 ${convertedMsg.statusCode ?? 500}）`);
      }
      const rawBuf = await readStreamToBuffer(convertedMsg, 80 * 1024 * 1024);
      outputBuffer =
        decision.watermark && decision.watermarkText
          ? payload.targetFormat === 'pdf'
            ? watermarkPdfBuffer(rawBuf, decision.watermarkText)
            : watermarkDxfBuffer(rawBuf, decision.watermarkText)
          : rawBuf;
    } else {
      let matrix: string[][];
      if (SHEET_EXTS.has(srcExt)) {
        if (!config.officePreviewSocket) {
          opened.stream.destroy();
          return respondFailureOrPartial('表格解析沙箱未连接');
        }
        const wsMsg = await convertViaSidecar(
          config.officePreviewSocket,
          `worksheet/${srcExt}`,
          opened.stream,
          signal
        );
        if (wsMsg.statusCode !== 200) {
          wsMsg.resume();
          return respondFailureOrPartial(`表格解析失败（状态码 ${wsMsg.statusCode ?? 500}）`);
        }
        const wsJson = JSON.parse(
          (await readStreamToBuffer(wsMsg, 16 * 1024 * 1024)).toString('utf8')
        ) as WorksheetJsonShape;
        matrix = worksheetJsonToMatrix(wsJson);
      } else {
        const text = (await readStreamToBuffer(opened.stream, MAX_SIDECAR_BYTES)).toString('utf8');
        matrix = srcExt === 'json' ? parseJsonArrayToMatrix(text) : parseCsvToMatrix(text);
      }
      const serialized =
        payload.targetFormat === 'csv'
          ? serializeMatrixToCsv(matrix)
          : payload.targetFormat === 'json'
            ? serializeMatrixToJson(matrix)
            : serializeMatrixToMarkdown(matrix);
      outputBuffer = Buffer.from(serialized, 'utf8');
    }

    const uploadId = randomUUID();
    const outboxRows: Array<OutboxRecordRow | null> = [];
    try {
      await pool.query('INSERT INTO fs_pending_uploads (id) VALUES ($1)', [uploadId]);
      setCurrentUploadFileName(outFileName);
      const stored = await stageUpload(
        pool,
        adapters.managed,
        Readable.from(outputBuffer),
        config.maxUploadBytes,
        uploadId
      );
      const newId = await withFileTransaction(pool, async (db) => {
        await db.query('SELECT 1 FROM fs_pending_uploads WHERE id = $1 FOR UPDATE', [uploadId]);
        const publishedId = await publishManagedUpload(
          db,
          syntheticSession,
          uploadId,
          {
            ...destination,
            name: outFileName,
            mime: inferMimeType(outFileName),
            conflict: 'keepBoth',
            quota: config,
            inheritedPolicy: decision.policy,
          },
          stored,
          requestId,
          outboxRows
        );
        await db.query('DELETE FROM fs_pending_uploads WHERE id = $1', [uploadId]);
        if (publishedId) {
          await recordPlanItemReceipt(db, {
            planId,
            itemKey,
            toolId: 'files.workspace.convert',
            actorUserId: fileActor.id,
            createdNodeId: publishedId,
            resultMeta: { sourceNodeId: srcId, targetFormat: payload.targetFormat },
          });
        }
        return publishedId;
      });
      if (newId) {
        createdIds.push(newId);
        publishFileEvents(eventBus, outboxRows, []);
      }
    } catch (err) {
      const msg = err instanceof Error && err.message ? err.message.slice(0, 200) : '转换落盘异常';
      return respondFailureOrPartial(msg);
    } finally {
      await cleanPendingUpload(pool, adapters.managed, uploadId).catch(() => {});
    }
  }

  if (createdIds.length === 0) {
    return { ok: false, executionStatus: 'failed', summary: '未能生成转换结果文件', clientActions: [] };
  }

  const finalRes = await buildCreatedFilesResult(
    pool,
    createdIds,
    `已成功转换生成 ${createdIds.length} 个 ${payload.targetFormat.toUpperCase()} 文件`
  );
  return {
    ...finalRes,
    executionStatus: 'succeeded',
  };
}
