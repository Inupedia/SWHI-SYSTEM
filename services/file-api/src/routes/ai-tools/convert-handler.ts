import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolMutationChangeItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { authorize } from '../../auth/authorize.js';
import type { FileApiConfig } from '../../config/env.js';
import type { FileEventBus } from '../../events/node-events.js';
import { extractExtension, sanitizeNodeName } from '../../storage/mime.js';
import { getUploadDestination } from '../../storage/publish-upload.js';
import type { FileRouteAdapters } from '../../storage/registry.js';
import { withFileTransaction } from '../../storage/tree.js';
import { buildSyntheticSession, requireInternalActor } from '../internal-bridge-helpers.js';
import {
  checkUnifiedFileToolNodeScope,
  isNodeWithinFolderSubtree,
  missingProjectSpaceSummary,
  resolveConvertSourceNodeIds,
  resolveFilesAudienceConstraint,
} from './audience-scope.js';
import {
  commitConvertPlan,
  type ConvertCommitPayload,
  type ConvertTargetFormat,
  type PlannedConvertSourceSnapshot,
} from './convert-commit.js';
import { extractFilesContextHints } from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const OFFICE_TO_PDF_EXTS = new Set(['doc', 'docx', 'odt', 'ppt', 'pptx', 'odp', 'xls', 'xlsx', 'ods']);
const SHEET_EXTS = new Set(['xls', 'xlsx', 'ods']);
const MAX_SIDECAR_BYTES = 32 * 1024 * 1024;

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

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  if (audience.isShared && !audience.projectId) {
    return {
      ok: false,
      summary: '普通多人会话不支持文件格式转换或打包写入，请前往项目协同群、智能体 1v1 私聊或 AI 工作台操作',
      clientActions: [],
    };
  }
  if (audience.missingProjectSpace) {
    return {
      ok: false,
      summary: missingProjectSpaceSummary(audience.projectId),
      clientActions: [],
    };
  }

  const targetFormat = ctx.input.targetFormat as ConvertTargetFormat;
  const resolvedSource = await resolveConvertSourceNodeIds(pool, fileActor, ctx, audience);
  if (!resolvedSource.ok) {
    return { ok: false, summary: resolvedSource.error, clientActions: [] };
  }
  const sourceNodeIds = resolvedSource.nodeIds;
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
    version: number;
    watermark: boolean;
  }> = [];

  for (const id of sourceNodeIds) {
    const scopeCheck = await checkUnifiedFileToolNodeScope({
      db: pool,
      fileActor,
      nodeId: id,
      requiredAccess: 'download',
      audience,
    });
    if (!scopeCheck.ok) {
      return { ok: false, summary: scopeCheck.message, clientActions: [] };
    }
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
      version: Number(decision.node.version ?? 1) || 1,
      watermark: decision.watermark,
    });
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const firstSrc = sourceNodes[0]!;
  let destLocationId = audience.lockedLocationId
    ? audience.lockedLocationId
    : (typeof ctx.input.destinationLocationId === 'string' && ctx.input.destinationLocationId.trim()) ||
      hints.locationId ||
      firstSrc.locationId;

  if (
    audience.lockedLocationId &&
    typeof ctx.input.destinationLocationId === 'string' &&
    ctx.input.destinationLocationId.trim() &&
    ctx.input.destinationLocationId.trim() !== audience.lockedLocationId
  ) {
    return {
      ok: false,
      summary: '项目群聊仅允许将转换结果输出至当前项目文件空间，禁止跨空间输出',
      clientActions: [],
    };
  }
  if (audience.excludePersonal && destLocationId === 'space.personal') {
    return {
      ok: false,
      summary: '多人会话禁止将转换结果输出至个人私有空间',
      clientActions: [],
    };
  }

  let destFolderId =
    typeof ctx.input.destinationFolderId === 'string' && UUID_RE.test(ctx.input.destinationFolderId)
      ? ctx.input.destinationFolderId
      : destLocationId === firstSrc.locationId && firstSrc.parentId
        ? firstSrc.parentId
        : audience.lockedRootFolderId ?? hints.folderId;

  if (
    audience.lockedLocationId &&
    audience.lockedRootFolderId &&
    (!destFolderId ||
      !(await isNodeWithinFolderSubtree(
        pool,
        destFolderId,
        audience.lockedLocationId,
        audience.lockedRootFolderId
      )))
  ) {
    return {
      ok: false,
      summary: '转换输出目录不属于当前项目文件目录范围，已拒绝跨项目输出',
      clientActions: [],
    };
  }

  const syntheticSession = buildSyntheticSession(fileActor);
  let destOk = await withFileTransaction(pool, (db) =>
    getUploadDestination(db, syntheticSession, { locationId: destLocationId, parentId: destFolderId })
  );
  if (!destOk || destOk.category === 'chat') {
    if (audience.isShared) {
      return {
        ok: false,
        summary: '您在当前项目输出目录没有写入权限，已停止转换（多人会话不会自动回退至个人空间）',
        clientActions: [],
      };
    }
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

  const sourceSnapshots: PlannedConvertSourceSnapshot[] = sourceNodes.map((n) => ({
    nodeId: n.id,
    expectedName: n.name,
    expectedParentId: n.parentId,
    expectedVersion: n.version,
  }));

  const commitPayload: ConvertCommitPayload = {
    targetFormat,
    sourceNodeIds: sourceNodes.map((n) => n.id),
    sourceSnapshots,
    destinationLocationId: destLocationId,
    destinationFolderId: destFolderId,
    outputName: plannedOutputName,
    ...(audience.lockedLocationId && audience.lockedRootFolderId
      ? {
          lockedLocationId: audience.lockedLocationId,
          lockedRootFolderId: audience.lockedRootFolderId,
        }
      : {}),
    ...(audience.isShared
      ? {
          isSharedAudience: true,
          audienceMemberUserIds: [...audience.audienceMemberUserIds],
        }
      : {}),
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
