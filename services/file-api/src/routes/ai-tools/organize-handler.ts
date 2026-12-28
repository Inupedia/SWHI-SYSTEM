import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolMutationChangeItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  checkNodeAccess,
  personalOwnerMatchSql,
  resolveLocationPermission,
} from '../../auth/scope.js';
import type { FileEventBus } from '../../events/node-events.js';
import { extractExtension, sanitizeNodeName } from '../../storage/mime.js';
import { requireInternalActor } from '../internal-bridge-helpers.js';
import {
  isNodeVisibleToSharedAudience,
  isNodeWithinFolderSubtree,
  missingProjectSpaceSummary,
  resolveFilesAudienceConstraint,
} from './audience-scope.js';
import {
  CATEGORY_FOLDER_NAMES,
  classifyFileCategory,
  extractFilesContextHints,
} from './declarations.js';
import {
  commitOrganizePlan,
  type OrganizeCommitPayload,
  type PlannedOrganizeOperation,
} from './organize-commit.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleFilesOrganizeTool(
  pool: Pool,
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
    return commitOrganizePlan(
      pool,
      eventBus,
      fileActor,
      ctx.input as unknown as OrganizeCommitPayload,
      ctx.requestId
    );
  }

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  if (audience.isShared && !audience.projectId) {
    return {
      ok: false,
      summary: '普通多人会话不支持批量整理文件目录，请前往项目协同群、智能体 1v1 私聊或 AI 工作台操作',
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

  const hints = extractFilesContextHints(ctx.activeContext);
  const requestedOnlySelected = ctx.input.onlySelected === true;
  if (requestedOnlySelected) {
    if (hints.selectedIds.length === 0) {
      return {
        ok: false,
        summary: '当前未检测到已勾选的文件，已中止整理方案生成（不会扩大到整个目录）。请先在文件管理器勾选目标文件，或明确指定整理整个目录',
        clientActions: [],
      };
    }
    if (hints.selectionTruncated) {
      return {
        ok: false,
        summary: '当前勾选文件超过单次安全整理上限（200 项），为避免遗漏已中止，请分批勾选后重试',
        clientActions: [],
      };
    }
  }

  const strategy = typeof ctx.input.strategy === 'string' ? ctx.input.strategy : 'by_category';
  const explicitOrHintFolderId =
    typeof ctx.input.folderId === 'string' && UUID_RE.test(ctx.input.folderId)
      ? ctx.input.folderId
      : hints.folderId;
  const folderId = audience.lockedRootFolderId
    ? (explicitOrHintFolderId ?? audience.lockedRootFolderId)
    : explicitOrHintFolderId;

  let locationId = audience.lockedLocationId
    ? audience.lockedLocationId
    : typeof ctx.input.locationId === 'string' && ctx.input.locationId.trim()
      ? ctx.input.locationId.trim()
      : hints.locationId;

  if (
    audience.lockedLocationId &&
    typeof ctx.input.locationId === 'string' &&
    ctx.input.locationId.trim() &&
    ctx.input.locationId.trim() !== audience.lockedLocationId
  ) {
    return {
      ok: false,
      summary: '项目群聊仅允许整理当前项目关联文件空间，禁止跨空间整理',
      clientActions: [],
    };
  }

  if (folderId && !locationId) {
    const parentLookup = await pool.query<{ location_id: string }>(
      `SELECT location_id FROM fs_nodes WHERE id = $1::uuid AND status = 'active'`,
      [folderId]
    );
    locationId = parentLookup.rows[0]?.location_id ?? null;
  }
  if (!locationId) {
    if (audience.isShared) {
      return {
        ok: false,
        summary: '项目群聊整理文件请明确指定项目目录，避免误触个人空间',
        clientActions: [],
      };
    }
    locationId = 'space.personal';
  }
  if (audience.excludePersonal && locationId === 'space.personal') {
    return {
      ok: false,
      summary: '群聊会话已屏蔽个人私有空间（space.personal）整理操作，请前往 1v1 私聊或 AI 工作台执行',
      clientActions: [],
    };
  }

  if (
    audience.lockedLocationId &&
    audience.lockedRootFolderId &&
    (!folderId ||
      !(await isNodeWithinFolderSubtree(
        pool,
        folderId,
        audience.lockedLocationId,
        audience.lockedRootFolderId
      )))
  ) {
    return {
      ok: false,
      summary: '目标整理目录不属于当前项目文件目录范围，已拒绝跨项目整理',
      clientActions: [],
    };
  }

  const { location, permission } = await resolveLocationPermission(pool, fileActor, locationId);
  if (!location) {
    return { ok: false, summary: `未找到目标文件空间 ${locationId}`, clientActions: [] };
  }
  if (location.readOnly || location.category === 'chat') {
    return { ok: false, summary: `空间「${location.name}」为只读或群文件空间，不支持目录整理`, clientActions: [] };
  }

  let folderLabel = location.name;
  if (folderId) {
    const parentAccess = await checkNodeAccess(pool, fileActor, folderId, 'upload');
    if (
      !parentAccess.allowed ||
      !parentAccess.node ||
      parentAccess.node.kind !== 'folder' ||
      parentAccess.node.location_id !== location.id
    ) {
      return { ok: false, summary: '您在目标目录没有新建文件夹与整理写入权限', clientActions: [] };
    }
    if (!(await isNodeVisibleToSharedAudience(pool, folderId, audience))) {
      return {
        ok: false,
        summary: '目标整理目录不在当前会话全体成员共享可见范围内，已拒绝操作',
        clientActions: [],
      };
    }
    folderLabel = `${location.name} / ${parentAccess.node.name}`;
  } else if (permission !== 'write' && permission !== 'admin') {
    return { ok: false, summary: `您在空间「${location.name}」根目录没有整理写入权限`, clientActions: [] };
  }

  const onlySelected = requestedOnlySelected;
  const candidateRes = await pool.query<{
    id: string;
    parent_id: string | null;
    name: string;
    extension: string | null;
    version: number;
    updated_at: Date | string;
    etag: string | null;
  }>(
    onlySelected
      ? `SELECT n.id, n.parent_id, n.name, n.extension, n.version, n.updated_at, n.etag
         FROM fs_nodes n
         WHERE n.location_id = $1
           AND n.parent_id IS NOT DISTINCT FROM $2::uuid
           AND n.id = ANY($6::uuid[])
           AND n.kind = 'file'
           AND n.status = 'active'
           AND ($3::boolean = false OR ${personalOwnerMatchSql('n', '$4', '$5')})
         ORDER BY n.name ASC
         LIMIT 200`
      : `SELECT n.id, n.parent_id, n.name, n.extension, n.version, n.updated_at, n.etag
         FROM fs_nodes n
         WHERE n.location_id = $1
           AND n.parent_id IS NOT DISTINCT FROM $2::uuid
           AND n.kind = 'file'
           AND n.status = 'active'
           AND ($3::boolean = false OR ${personalOwnerMatchSql('n', '$4', '$5')})
         ORDER BY n.name ASC
         LIMIT 200`,
    onlySelected
      ? [location.id, folderId, location.category === 'personal', fileActor.id, fileActor.login, hints.selectedIds]
      : [location.id, folderId, location.category === 'personal', fileActor.id, fileActor.login]
  );

  const selectedFilter = onlySelected ? new Set(hints.selectedIds) : null;
  const operations: PlannedOrganizeOperation[] = [];
  const changes: AiToolMutationChangeItem[] = [];

  const targetFolderName =
    typeof ctx.input.targetFolderName === 'string' && ctx.input.targetFolderName.trim()
      ? sanitizeNodeName(ctx.input.targetFolderName.trim())
      : '归档整理';
  const renamePrefix =
    typeof ctx.input.renamePrefix === 'string' ? ctx.input.renamePrefix.trim() : '';
  const replaceFrom =
    typeof ctx.input.replaceFrom === 'string' ? ctx.input.replaceFrom : '';
  const replaceTo =
    typeof ctx.input.replaceTo === 'string' ? ctx.input.replaceTo : '';

  for (const row of candidateRes.rows) {
    if (selectedFilter && !selectedFilter.has(row.id)) continue;
    const editAccess = await checkNodeAccess(pool, fileActor, row.id, 'edit');
    if (!editAccess.allowed) continue;
    if (!(await isNodeVisibleToSharedAudience(pool, row.id, audience))) continue;

    if (strategy === 'batch_rename') {
      let stemNext = row.name;
      if (replaceFrom) {
        stemNext = stemNext.split(replaceFrom).join(replaceTo);
      }
      if (renamePrefix && !stemNext.startsWith(renamePrefix)) {
        stemNext = `${renamePrefix}${stemNext}`;
      }
      const cleanNext = sanitizeNodeName(stemNext);
      if (!cleanNext || cleanNext === row.name) continue;
      operations.push({
        nodeId: row.id,
        expectedParentId: row.parent_id,
        sourceName: row.name,
        expectedVersion: Number(row.version ?? 1) || 1,
        nextName: cleanNext,
      });
      if (changes.length < 35) {
        changes.push({
          action: '重命名',
          sourceLabel: row.name,
          targetLabel: cleanNext,
        });
      }
      continue;
    }

    let subFolder = '';
    if (strategy === 'by_category') {
      subFolder = CATEGORY_FOLDER_NAMES[classifyFileCategory(row.extension)];
    } else if (strategy === 'by_month') {
      const dt = new Date(row.updated_at);
      const ym = Number.isFinite(dt.getTime())
        ? `${dt.getUTCFullYear()}-${String(dt.getUTCMonth() + 1).padStart(2, '0')}`
        : '未分期';
      subFolder = ym;
    } else if (strategy === 'by_extension') {
      const ext = (row.extension || extractExtension(row.name) || '无扩展名').toUpperCase();
      subFolder = `${ext}-文件`;
    } else {
      subFolder = targetFolderName || '归档整理';
    }

    const cleanSub = sanitizeNodeName(subFolder);
    if (!cleanSub) continue;

    operations.push({
      nodeId: row.id,
      expectedParentId: row.parent_id,
      sourceName: row.name,
      expectedVersion: Number(row.version ?? 1) || 1,
      targetSubfolder: cleanSub,
      nextName: row.name,
    });
    if (changes.length < 35) {
      changes.push({
        action: '归类移动',
        sourceLabel: row.name,
        targetLabel: `${cleanSub}/${row.name}`,
      });
    }
  }

  if (operations.length === 0) {
    return {
      ok: true,
      summary: `「${folderLabel}」下当前没有需要整理的散落文件（或已全部归入子文件夹）`,
      clientActions: [],
    };
  }

  const uniqueFolders = new Set(operations.map((o) => o.targetSubfolder).filter(Boolean));
  const title =
    strategy === 'batch_rename'
      ? `批量重命名预览 · ${folderLabel}`
      : `目录智能整理预览 · ${folderLabel}`;
  const summary =
    strategy === 'batch_rename'
      ? `将在「${folderLabel}」批量规范重命名 ${operations.length} 个文件`
      : `将在「${folderLabel}」按规则归入 ${uniqueFolders.size} 个分类子目录，共移动 ${operations.length} 个文件`;

  const commitPayload: OrganizeCommitPayload = {
    locationId: location.id,
    folderId,
    strategy,
    operations,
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
      title,
      summary,
      appId: 'files.workspace',
      toolId: 'files.workspace.organize',
      confirmLabel: '确认整理',
      riskTone: 'warning',
      totalAffected: operations.length,
      changes,
      commitPayload: commitPayload as unknown as Record<string, unknown>,
    },
    clientActions: [],
  };
}
