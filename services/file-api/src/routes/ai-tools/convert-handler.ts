import { randomUUID } from 'node:crypto';
import { Readable } from 'node:stream';
import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolMutationChangeItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { authorize } from '../../auth/authorize.js';
import { checkNodeAccess, type FileActor } from '../../auth/scope.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus } from '../../events/node-events.js';
import type { OutboxRecordRow } from '../../events/outbox.js';
import { enterStorageActorContext, setCurrentUploadFileName } from '../../storage/actor-context.js';
import { extractExtension, inferMimeType, sanitizeNodeName } from '../../storage/mime.js';
import { getUploadDestination, publishManagedUpload } from '../../storage/publish-upload.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { resolveReadableTarget } from '../../storage/resolve-readable.js';
import { withFileTransaction } from '../../storage/tree.js';
import { cleanPendingUpload, stageUpload } from '../../storage/uploads.js';
import { watermarkDxfBuffer, watermarkPdfBuffer } from '../../storage/watermark.js';
import { readStreamToBuffer } from '../../storage/watermarked-delivery.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import { publishFileEvents } from '../files/shared.js';
import { buildSyntheticSession, requireInternalActor } from '../internal-bridge-helpers.js';
import { convert as convertViaSidecar } from '../previews.js';
import {
  buildCreatedFilesResult,
  commitUnzipExtract,
  commitZipArchive,
} from './archive-convert.js';
import { extractFilesContextHints } from './declarations.js';
import {
  parseCsvToMatrix,
  parseJsonArrayToMatrix,
  serializeMatrixToCsv,
  serializeMatrixToJson,
  serializeMatrixToMarkdown,
  worksheetJsonToMatrix,
  type WorksheetJsonShape,
} from './tabular-convert.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFICE_TO_PDF_EXTS = new Set(['doc', 'docx', 'odt', 'ppt', 'pptx', 'odp', 'xls', 'xlsx', 'ods']);
const SHEET_EXTS = new Set(['xls', 'xlsx', 'ods']);
const MAX_SIDECAR_BYTES = 32 * 1024 * 1024;

type ConvertTargetFormat = 'pdf' | 'dxf' | 'csv' | 'json' | 'md' | 'zip' | 'unzip';

interface ConvertCommitPayload {
  targetFormat: ConvertTargetFormat;
  sourceNodeIds: string[];
  destinationLocationId: string;
  destinationFolderId: string | null;
  outputName: string;
}

function stripExt(name: string): string {
  const dotIdx = name.lastIndexOf('.');
  return dotIdx > 0 ? name.slice(0, dotIdx) : name;
}

function checkFormatCompatibility(sourceExt: string, targetFormat: ConvertTargetFormat): string | null {
  if (targetFormat === 'zip') return null;
  if (targetFormat === 'unzip') {
    return sourceExt === 'zip' ? null : `仅支持对 .zip 压缩包执行解压（当前为 .${sourceExt || '未知'}）`;
  }
  if (targetFormat === 'pdf') {
    return OFFICE_TO_PDF_EXTS.has(sourceExt)
      ? null
      : `格式 .${sourceExt || '未知'} 暂不支持转 PDF（支持 Word / Excel / PPT / ODF 文档）`;
  }
  if (targetFormat === 'dxf') {
    return sourceExt === 'dwg' ? null : `仅支持将 AutoCAD .dwg 图纸转换为 .dxf（当前为 .${sourceExt || '未知'}）`;
  }
  if (targetFormat === 'csv' || targetFormat === 'json' || targetFormat === 'md') {
    const allowed = new Set(['xls', 'xlsx', 'ods', 'csv', 'json']);
    if (!allowed.has(sourceExt)) {
      return `格式 .${sourceExt || '未知'} 不支持表格转换（支持 .xlsx / .xls / .ods / .csv / .json）`;
    }
    if (sourceExt === targetFormat) {
      return `源文件已经是 .${targetFormat} 格式`;
    }
    return null;
  }
  return `不支持的目标格式 ${String(targetFormat)}`;
}

async function resolveSourceNodeIds(
  pool: Pool,
  fileActor: FileActor,
  ctx: BackendAiToolExecutionContext
): Promise<string[]> {
  const rawIds = Array.isArray(ctx.input.nodeIds)
    ? ctx.input.nodeIds.filter((x): x is string => typeof x === 'string' && UUID_RE.test(x))
    : [];
  if (rawIds.length > 0) return rawIds;

  const hints = extractFilesContextHints(ctx.activeContext);
  if (!ctx.input.query && hints.selectedIds.length > 0) {
    return hints.selectedIds;
  }

  const query = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  if (!query) return [];

  const esc = query.replace(/[\\%_]/g, (ch) => `\\${ch}`);
  const found = await pool.query<{ id: string }>(
    `SELECT n.id
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
       AND NOT fs_hidden_by_parent(n.parent_id)
       AND ${clearanceSqlPredicate('n', '$1')}
       AND n.name ILIKE $2 ESCAPE '\\'
     ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
     LIMIT 15`,
    [fileActor.id, `%${esc}%`, query]
  );
  for (const row of found.rows) {
    const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
    if (access.allowed) return [row.id];
  }
  return [];
}

export async function handleFilesConvertTool(
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus: FileEventBus | undefined,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await requireInternalActor(pool, {
    userId: ctx.actor.userId,
    userLogin: ctx.actor.login,
    userDisplayName: ctx.actor.displayName,
    userRoles: ctx.actor.roles,
  });
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件操作身份', clientActions: [] };
  }

  if (ctx.phase === 'commit') {
    return commitConvertPlan(
      pool,
      config,
      adapters,
      eventBus,
      fileActor,
      ctx.input as unknown as ConvertCommitPayload,
      ctx.requestId,
      ctx.signal
    );
  }

  const targetFormat = ctx.input.targetFormat as ConvertTargetFormat;
  const sourceNodeIds = await resolveSourceNodeIds(pool, fileActor, ctx);
  if (sourceNodeIds.length === 0) {
    return {
      ok: false,
      summary: '未指定要转换或打包的源文件，请在文件管理器中选中文件或直接说明文件名',
      clientActions: [],
    };
  }
  if (targetFormat !== 'zip' && sourceNodeIds.length > 10) {
    return { ok: false, summary: '单次批量格式转换最多支持 10 个文件', clientActions: [] };
  }

  const sourceNodes: Array<{
    id: string;
    name: string;
    kind: string;
    ext: string;
    sizeBytes: number;
    locationId: string;
    parentId: string | null;
    watermark: boolean;
  }> = [];

  for (const id of sourceNodeIds) {
    const decision = await authorize(pool, fileActor, 'download', { resourceId: id });
    if (!decision.allowed || !decision.node) {
      return {
        ok: false,
        summary: '源文件不存在，或您没有下载/导出该文件的权限（仅预览权限禁止转换导出）',
        clientActions: [],
      };
    }
    const ext = (decision.node.extension || extractExtension(decision.node.name)).toLowerCase();
    if (targetFormat !== 'zip' && decision.node.kind !== 'file') {
      return { ok: false, summary: `「${decision.node.name}」是文件夹，仅支持打包为 ZIP`, clientActions: [] };
    }
    const compatErr = checkFormatCompatibility(ext, targetFormat);
    if (compatErr) {
      return { ok: false, summary: `「${decision.node.name}」：${compatErr}`, clientActions: [] };
    }
    const sizeBytes = Math.max(0, Number(decision.node.size_bytes ?? 0) || 0);
    if (targetFormat !== 'zip' && targetFormat !== 'unzip' && sizeBytes > MAX_SIDECAR_BYTES) {
      return { ok: false, summary: `「${decision.node.name}」超过 32 MB 沙箱单文件转换上限`, clientActions: [] };
    }
    if (decision.watermark) {
      return {
        ok: false,
        summary: `受控水印文件「${decision.node.name}」仅允许在线带水印预览或原格式受控下载，禁止另存转换、打包或解压`,
        clientActions: [],
      };
    }
    if (
      (targetFormat === 'pdf' || targetFormat === 'dxf' || SHEET_EXTS.has(ext)) &&
      !config.officePreviewSocket
    ) {
      return { ok: false, summary: '无网文档转换沙箱（files-preview）当前未连接', clientActions: [] };
    }
    sourceNodes.push({
      id: decision.node.id,
      name: decision.node.name,
      kind: decision.node.kind,
      ext,
      sizeBytes,
      locationId: decision.node.location_id,
      parentId: decision.node.parent_id,
      watermark: decision.watermark,
    });
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const firstSrc = sourceNodes[0]!;
  let destLocationId =
    (typeof ctx.input.destinationLocationId === 'string' && ctx.input.destinationLocationId.trim()) ||
    hints.locationId ||
    firstSrc.locationId;
  let destFolderId =
    typeof ctx.input.destinationFolderId === 'string' && UUID_RE.test(ctx.input.destinationFolderId)
      ? ctx.input.destinationFolderId
      : destLocationId === firstSrc.locationId
        ? firstSrc.parentId
        : hints.folderId;

  const syntheticSession = buildSyntheticSession(fileActor);
  let destOk = await withFileTransaction(pool, (db) =>
    getUploadDestination(db, syntheticSession, { locationId: destLocationId, parentId: destFolderId })
  );
  if (!destOk || destOk.category === 'chat') {
    destLocationId = 'space.personal';
    destFolderId = null;
    destOk = await withFileTransaction(pool, (db) =>
      getUploadDestination(db, syntheticSession, { locationId: destLocationId, parentId: null })
    );
  }
  if (!destOk) {
    return { ok: false, summary: '目标存储目录没有写入权限', clientActions: [] };
  }

  const rawOutputName = typeof ctx.input.outputName === 'string' ? ctx.input.outputName.trim() : '';
  let plannedOutputName = '';
  if (targetFormat === 'zip') {
    const fallbackZip = sourceNodes.length === 1 ? `${stripExt(firstSrc.name)}.zip` : '打包归档.zip';
    const base = sanitizeNodeName(rawOutputName || fallbackZip) || fallbackZip;
    plannedOutputName = base.toLowerCase().endsWith('.zip') ? base : `${base}.zip`;
  } else if (targetFormat === 'unzip') {
    plannedOutputName = sanitizeNodeName(rawOutputName || stripExt(firstSrc.name) || '解压文件') || '解压文件';
  } else if (sourceNodes.length === 1 && rawOutputName) {
    const clean = sanitizeNodeName(rawOutputName) || `${stripExt(firstSrc.name)}.${targetFormat}`;
    plannedOutputName = clean.toLowerCase().endsWith(`.${targetFormat}`)
      ? clean
      : `${stripExt(clean)}.${targetFormat}`;
  } else {
    plannedOutputName = `${stripExt(firstSrc.name)}.${targetFormat}`;
  }

  const changes: AiToolMutationChangeItem[] =
    targetFormat === 'zip'
      ? [{ action: '打包压缩', sourceLabel: sourceNodes.map((n) => n.name).join('、').slice(0, 180), targetLabel: plannedOutputName }]
      : targetFormat === 'unzip'
        ? [{ action: '解压归档', sourceLabel: firstSrc.name, targetLabel: `文件夹「${plannedOutputName}」` }]
        : sourceNodes.map((n) => ({
            action: `转为 ${targetFormat.toUpperCase()}`,
            sourceLabel: n.name,
            targetLabel: sourceNodes.length === 1 ? plannedOutputName : `${stripExt(n.name)}.${targetFormat}`,
          }));

  const actionLabel =
    targetFormat === 'zip'
      ? '打包为 ZIP'
      : targetFormat === 'unzip'
        ? '解压 ZIP 归档'
        : `转换为 ${targetFormat.toUpperCase()}`;
  const summary = `准备将 ${sourceNodes.length} 项文件${actionLabel}，输出至目标目录（如遇同名将自动保留两者）`;

  const commitPayload: ConvertCommitPayload = {
    targetFormat,
    sourceNodeIds: sourceNodes.map((n) => n.id),
    destinationLocationId: destLocationId,
    destinationFolderId: destFolderId,
    outputName: plannedOutputName,
  };

  return {
    ok: true,
    summary,
    output: {
      renderer: 'mutation-plan',
      title: `文件${actionLabel}确认`,
      summary,
      appId: 'files.workspace',
      toolId: 'files.workspace.convert',
      confirmLabel: `确认${actionLabel}`,
      riskTone: 'neutral',
      totalAffected: sourceNodes.length,
      changes,
      commitPayload: commitPayload as unknown as Record<string, unknown>,
    },
    clientActions: [],
  };
}

async function commitConvertPlan(
  pool: Pool,
  config: FileApiConfig,
  adapters: FileRouteAdapters,
  eventBus: FileEventBus | undefined,
  fileActor: FileActor,
  payload: ConvertCommitPayload,
  requestId: string,
  signal: AbortSignal
): Promise<AiToolExecutionResult> {
  enterStorageActorContext({ userId: fileActor.id, userLogin: fileActor.login });
  const syntheticSession = buildSyntheticSession(fileActor);
  const destination = {
    locationId: payload.destinationLocationId,
    parentId: payload.destinationFolderId ?? null,
  };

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
    });
  }

  const createdIds: string[] = [];
  for (const srcId of payload.sourceNodeIds) {
    const decision = await authorize(pool, fileActor, 'download', { resourceId: srcId });
    if (!decision.allowed || !decision.node || !decision.node.storage_key || decision.watermark) continue;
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
        return { ok: false, summary: '转换沙箱未连接', clientActions: [] };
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
        return { ok: false, summary: `沙箱转换失败（状态码 ${convertedMsg.statusCode ?? 500}）`, clientActions: [] };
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
          return { ok: false, summary: '表格解析沙箱未连接', clientActions: [] };
        }
        const wsMsg = await convertViaSidecar(
          config.officePreviewSocket,
          `worksheet/${srcExt}`,
          opened.stream,
          signal
        );
        if (wsMsg.statusCode !== 200) {
          wsMsg.resume();
          return { ok: false, summary: `表格解析失败（状态码 ${wsMsg.statusCode ?? 500}）`, clientActions: [] };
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
        return publishedId;
      });
      if (newId) {
        createdIds.push(newId);
        publishFileEvents(eventBus, outboxRows, []);
      }
    } finally {
      await cleanPendingUpload(pool, adapters.managed, uploadId).catch(() => {});
    }
  }

  if (createdIds.length === 0) {
    return { ok: false, summary: '未能生成转换结果文件', clientActions: [] };
  }

  return buildCreatedFilesResult(
    pool,
    createdIds,
    `已成功转换生成 ${createdIds.length} 个 ${payload.targetFormat.toUpperCase()} 文件`
  );
}
