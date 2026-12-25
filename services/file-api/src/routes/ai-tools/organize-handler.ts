import { randomUUID } from 'node:crypto';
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
import type { FileEventBus, NodeChangedEvent } from '../../events/node-events.js';
import { enqueueOutboxEvent, type OutboxRecordRow } from '../../events/outbox.js';
import { assertEditLockAllowsMutation } from '../../storage/edit-locks.js';
import { extractExtension, sanitizeNodeName } from '../../storage/mime.js';
import {
  availableSiblingName,
  lockFileLocation,
  withFileTransaction,
} from '../../storage/tree.js';
import { publishFileEvents } from '../files/shared.js';
import { requireInternalActor } from '../internal-bridge-helpers.js';
import {
  CATEGORY_FOLDER_NAMES,
  classifyFileCategory,
  extractFilesContextHints,
} from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

interface PlannedOrganizeOperation {
  nodeId: string;
  sourceName: string;
  targetSubfolder?: string;
  nextName: string;
}

interface OrganizeCommitPayload {
  locationId: string;
  folderId: string | null;
  strategy: string;
  operations: PlannedOrganizeOperation[];
}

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
    return commitOrganizePlan(pool, eventBus, fileActor, ctx.input as unknown as OrganizeCommitPayload, ctx.requestId);
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const strategy = typeof ctx.input.strategy === 'string' ? ctx.input.strategy : 'by_category';
  const folderId =
    typeof ctx.input.folderId === 'string' && UUID_RE.test(ctx.input.folderId)
      ? ctx.input.folderId
      : hints.folderId;
  let locationId =
    typeof ctx.input.locationId === 'string' && ctx.input.locationId.trim()
      ? ctx.input.locationId.trim()
      : hints.locationId;

  if (folderId && !locationId) {
    const parentLookup = await pool.query<{ location_id: string }>(
      `SELECT location_id FROM fs_nodes WHERE id = $1::uuid AND status = 'active'`,
      [folderId]
    );
    locationId = parentLookup.rows[0]?.location_id ?? null;
  }
  if (!locationId) {
    locationId = 'space.personal';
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
    folderLabel = `${location.name} / ${parentAccess.node.name}`;
  } else if (permission !== 'write' && permission !== 'admin') {
    return { ok: false, summary: `您在空间「${location.name}」根目录没有整理写入权限`, clientActions: [] };
  }

  const onlySelected = ctx.input.onlySelected === true && hints.selectedIds.length > 0;
  const candidateRes = await pool.query<{
    id: string;
    name: string;
    extension: string | null;
    updated_at: Date | string;
    etag: string | null;
  }>(
    `SELECT n.id, n.name, n.extension, n.updated_at, n.etag
     FROM fs_nodes n
     WHERE n.location_id = $1
       AND n.parent_id IS NOT DISTINCT FROM $2::uuid
       AND n.kind = 'file'
       AND n.status = 'active'
       AND ($3::boolean = false OR ${personalOwnerMatchSql('n', '$4', '$5')})
     ORDER BY n.name ASC
     LIMIT 120`,
    [location.id, folderId, location.category === 'personal', fileActor.id, fileActor.login]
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
        sourceName: row.name,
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
      sourceName: row.name,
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

async function commitOrganizePlan(
  pool: Pool,
  eventBus: FileEventBus | undefined,
  fileActor: NonNullable<Awaited<ReturnType<typeof requireInternalActor>>>,
  payload: OrganizeCommitPayload,
  requestId: string
): Promise<AiToolExecutionResult> {
  const operations = Array.isArray(payload?.operations) ? payload.operations : [];
  if (!payload?.locationId || operations.length === 0) {
    return { ok: false, summary: '整理方案载荷为空或已失效', clientActions: [] };
  }

  const outboxRows: Array<OutboxRecordRow | null> = [];
  const fallbackEvents: NodeChangedEvent[] = [];

  const outcome = await withFileTransaction(pool, async (db) => {
    await lockFileLocation(db, payload.locationId);
    const { location, permission } = await resolveLocationPermission(db, fileActor, payload.locationId);
    if (!location || location.readOnly || location.category === 'chat') {
      return { ok: false, message: '目标空间不可写' };
    }

    let baseVirtualPath = '';
    const parentId = payload.folderId ?? null;
    if (parentId) {
      const pAccess = await checkNodeAccess(db, fileActor, parentId, 'upload');
      if (!pAccess.allowed || !pAccess.node || pAccess.node.kind !== 'folder') {
        return { ok: false, message: '目标目录写入权限已变更' };
      }
      baseVirtualPath = pAccess.node.virtual_path;
    } else if (permission !== 'write' && permission !== 'admin') {
      return { ok: false, message: '空间根目录写入权限不足' };
    }

    const subfolderCache = new Map<string, { id: string; virtualPath: string }>();

    const ensureSubfolder = async (rawName: string): Promise<{ id: string; virtualPath: string }> => {
      const cleanName = sanitizeNodeName(rawName) || '归档整理';
      const cached = subfolderCache.get(cleanName);
      if (cached) return cached;

      const existing = await db.query<{ id: string; virtual_path: string }>(
        `SELECT n.id, n.virtual_path
         FROM fs_nodes n
         WHERE n.location_id = $1
           AND n.parent_id IS NOT DISTINCT FROM $2::uuid
           AND n.name = $3
           AND n.kind = 'folder'
           AND n.status = 'active'
           AND ($4::boolean = false OR ${personalOwnerMatchSql('n', '$5', '$6')})
         LIMIT 1`,
        [location.id, parentId, cleanName, location.category === 'personal', fileActor.id, fileActor.login]
      );
      if (existing.rows[0]) {
        const entry = { id: existing.rows[0].id, virtualPath: existing.rows[0].virtual_path };
        subfolderCache.set(cleanName, entry);
        return entry;
      }

      const subId = randomUUID();
      const virtualPath = baseVirtualPath ? `${baseVirtualPath}/${cleanName}` : `/${cleanName}`;
      await db.query(
        `INSERT INTO fs_nodes (
           id, location_id, parent_id, kind, name, virtual_path,
           mime_type, extension, size_bytes, owner_login, owner_user_id, status
         ) VALUES ($1, $2, $3, 'folder', $4, $5, 'inode/directory', '', 0, $6, $7, 'active')`,
        [subId, location.id, parentId, cleanName, virtualPath, fileActor.login, fileActor.id]
      );
      outboxRows.push(
        await enqueueOutboxEvent(db, {
          eventType: 'node.changed',
          locationId: location.id,
          parentId,
          nodeId: subId,
          action: 'folder.create',
          actorUserId: fileActor.id,
          visibility: {
            locationCategory: location.category,
            ownerUserId: fileActor.id,
            ownerLogin: fileActor.login,
          },
          payload: { virtualPath },
        })
      );
      const entry = { id: subId, virtualPath };
      subfolderCache.set(cleanName, entry);
      return entry;
    };

    let movedCount = 0;
    const ownerScope =
      location.category === 'personal' ? { userId: fileActor.id, login: fileActor.login } : null;

    for (const op of operations) {
      const access = await checkNodeAccess(db, fileActor, op.nodeId, 'edit');
      if (
        !access.allowed ||
        !access.node ||
        access.node.kind !== 'file' ||
        access.node.status !== 'active' ||
        access.node.location_id !== location.id
      ) {
        continue;
      }

      try {
        await assertEditLockAllowsMutation(db, {
          nodeId: op.nodeId,
          actor: fileActor,
          currentEtag: access.node.etag,
        });
      } catch {
        continue;
      }

      let destParentId = parentId;
      let destParentPath = baseVirtualPath;
      if (op.targetSubfolder) {
        const sub = await ensureSubfolder(op.targetSubfolder);
        destParentId = sub.id;
        destParentPath = sub.virtualPath;
      }

      const desiredName = sanitizeNodeName(op.nextName || access.node.name) || access.node.name;
      const finalName = await availableSiblingName(
        db,
        { locationId: location.id, parentId: destParentId, owner: ownerScope },
        desiredName,
        true
      );
      const nextVirtualPath = destParentPath ? `${destParentPath}/${finalName}` : `/${finalName}`;
      const nextExt = extractExtension(finalName);

      await db.query(
        `UPDATE fs_nodes
         SET parent_id = $2,
             name = $3,
             extension = $4,
             virtual_path = $5,
             updated_at = now()
         WHERE id = $1`,
        [op.nodeId, destParentId, finalName, nextExt, nextVirtualPath]
      );

      outboxRows.push(
        await enqueueOutboxEvent(db, {
          eventType: 'node.changed',
          locationId: location.id,
          parentId: destParentId,
          nodeId: op.nodeId,
          action: op.targetSubfolder ? 'node.move' : 'node.rename',
          actorUserId: fileActor.id,
          visibility: {
            locationCategory: location.category,
            ownerUserId: fileActor.id,
            ownerLogin: fileActor.login,
          },
          payload: { virtualPath: nextVirtualPath },
        })
      );
      fallbackEvents.push({
        type: 'node.changed',
        locationId: location.id,
        parentId: destParentId,
        nodeId: op.nodeId,
        action: op.targetSubfolder ? 'node.move' : 'node.rename',
        at: new Date().toISOString(),
        visibility: {
          locationCategory: location.category,
          ownerUserId: fileActor.id,
          ownerLogin: fileActor.login,
        },
      });
      movedCount += 1;
    }

    await db.query(
      `INSERT INTO fs_audit_events (actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata)
       VALUES ($1, $2, 'files.ai.organize', 'folder', $3, 'success', $4, $5::jsonb)`,
      [
        fileActor.id,
        fileActor.login,
        parentId ?? location.id,
        requestId,
        JSON.stringify({ strategy: payload.strategy, movedCount, foldersCreated: subfolderCache.size }),
      ]
    );

    return { ok: true, movedCount, foldersCount: subfolderCache.size, locationName: location.name };
  });

  if (!outcome.ok) {
    return { ok: false, summary: outcome.message ?? '目录整理执行失败', clientActions: [] };
  }

  publishFileEvents(eventBus, outboxRows, fallbackEvents);

  const summary = `整理完成：已在「${outcome.locationName}」处理 ${outcome.movedCount} 个文件${outcome.foldersCount ? `（涉及 ${outcome.foldersCount} 个分类目录）` : ''}`;
  return {
    ok: true,
    summary,
    clientActions: [
      {
        type: 'files.open_directory',
        locationId: payload.locationId,
        folderId: payload.folderId,
        title: '在文件管理器中查看整理结果',
      },
    ],
  };
}
