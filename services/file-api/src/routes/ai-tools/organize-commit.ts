import { randomUUID } from 'node:crypto';
import type { AiToolExecutionResult } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import {
  checkNodeAccess,
  personalOwnerMatchSql,
  resolveLocationPermission,
  type ScopedFileNode,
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
import type { requireInternalActor } from '../internal-bridge-helpers.js';
import {
  isNodeVisibleToSharedAudience,
  isNodeWithinFolderSubtree,
  loadPeerFileActors,
} from './audience-scope.js';
import {
  extractValidPlanId,
  findPlanBatchReceipt,
  recordPlanItemReceipt,
} from './plan-item-receipts.js';

export interface PlannedOrganizeOperation {
  nodeId: string;
  expectedParentId?: string | null;
  sourceName: string;
  expectedVersion?: number;
  targetSubfolder?: string;
  nextName: string;
}

export interface OrganizeCommitPayload {
  locationId: string;
  folderId: string | null;
  strategy: string;
  operations: PlannedOrganizeOperation[];
  lockedLocationId?: string;
  lockedRootFolderId?: string;
  isSharedAudience?: boolean;
  audienceMemberUserIds?: string[];
  _planId?: string;
}

export async function commitOrganizePlan(
  pool: Pool,
  eventBus: FileEventBus | undefined,
  fileActor: NonNullable<Awaited<ReturnType<typeof requireInternalActor>>>,
  payload: OrganizeCommitPayload,
  requestId: string
): Promise<AiToolExecutionResult> {
  const operations = Array.isArray(payload?.operations) ? payload.operations : [];
  if (!payload?.locationId || operations.length === 0) {
    return { ok: false, executionStatus: 'failed', summary: '整理方案载荷为空或已失效', clientActions: [] };
  }

  if (payload.isSharedAudience && payload.locationId === 'space.personal') {
    return { ok: false, executionStatus: 'failed', summary: '多人会话禁止对个人私有空间执行整理落盘', clientActions: [] };
  }
  if (payload.lockedLocationId && payload.locationId !== payload.lockedLocationId) {
    return { ok: false, executionStatus: 'failed', summary: '整理方案目标空间与当前项目锁定空间不一致，已拒绝执行', clientActions: [] };
  }

  const planId = extractValidPlanId(payload._planId);
  const existingBatch = await findPlanBatchReceipt(pool, planId, 'organize:batch');
  if (existingBatch) {
    const priorSummary =
      typeof existingBatch.resultMeta.summary === 'string' && existingBatch.resultMeta.summary
        ? existingBatch.resultMeta.summary
        : `整理完成：已处理 ${operations.length} 个文件（幂等核实成功）`;
    return {
      ok: true,
      executionStatus: 'succeeded',
      summary: priorSummary,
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

  const outboxRows: Array<OutboxRecordRow | null> = [];
  const fallbackEvents: NodeChangedEvent[] = [];

  const outcome = await withFileTransaction(pool, async (db) => {
    await lockFileLocation(db, payload.locationId);
    const { location, permission } = await resolveLocationPermission(db, fileActor, payload.locationId);
    if (!location || location.readOnly || location.category === 'chat') {
      return { ok: false as const, message: '目标空间不可写' };
    }
    if (payload.isSharedAudience && location.category === 'personal') {
      return { ok: false as const, message: '多人会话禁止写入个人私有空间' };
    }

    const parentId = payload.folderId ?? null;
    if (
      payload.lockedLocationId &&
      payload.lockedRootFolderId &&
      (!parentId ||
        !(await isNodeWithinFolderSubtree(
          db,
          parentId,
          payload.lockedLocationId,
          payload.lockedRootFolderId
        )))
    ) {
      return { ok: false as const, message: '整理目标目录已脱离当前项目文件目录范围，请重新生成方案' };
    }

    const otherMemberActors = payload.isSharedAudience
      ? await loadPeerFileActors(db, payload.audienceMemberUserIds ?? [], fileActor.id)
      : [];
    const sharedConstraint = {
      isShared: Boolean(payload.isSharedAudience),
      otherMemberActors,
    };

    let baseVirtualPath = '';
    if (parentId) {
      const pAccess = await checkNodeAccess(db, fileActor, parentId, 'upload');
      if (!pAccess.allowed || !pAccess.node || pAccess.node.kind !== 'folder') {
        return { ok: false as const, message: '目标目录写入权限已变更' };
      }
      if (!(await isNodeVisibleToSharedAudience(db, parentId, sharedConstraint))) {
        return { ok: false as const, message: '目标目录不再对会话全体成员共享可见，已中止执行' };
      }
      baseVirtualPath = pAccess.node.virtual_path;
    } else if (permission !== 'write' && permission !== 'admin') {
      return { ok: false as const, message: '空间根目录写入权限不足' };
    }

    // Phase 1 preflight inside locked transaction: verify zero drift across ALL planned files
    // (parent directory, filename, version, edit permission, edit locks, and shared project scope)
    // before mutating a single row.
    const verifiedNodes = new Map<string, ScopedFileNode>();
    for (const op of operations) {
      const access = await checkNodeAccess(db, fileActor, op.nodeId, 'edit');
      if (
        !access.allowed ||
        !access.node ||
        access.node.kind !== 'file' ||
        access.node.status !== 'active' ||
        access.node.location_id !== location.id
      ) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」已被删除、移出该空间或编辑权限已变更，请重新生成整理预览方案`,
        };
      }
      const expectedParent = op.expectedParentId !== undefined ? op.expectedParentId : parentId;
      if ((access.node.parent_id ?? null) !== (expectedParent ?? null)) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」所在目录自预览后已发生移动，请重新生成最新整理方案`,
        };
      }
      if (access.node.name !== op.sourceName) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」已更名为「${access.node.name}」，方案已过期，请重新生成预览`,
        };
      }
      if (
        op.expectedVersion !== undefined &&
        Number(access.node.version ?? 1) !== Number(op.expectedVersion)
      ) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」已更新至新版本（V${access.node.version}），为避免覆盖最新协同状态，请重新生成预览方案`,
        };
      }
      if (
        payload.lockedLocationId &&
        payload.lockedRootFolderId &&
        !(await isNodeWithinFolderSubtree(
          db,
          op.nodeId,
          payload.lockedLocationId,
          payload.lockedRootFolderId
        ))
      ) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」不在当前项目文件目录范围内，已拒绝执行`,
        };
      }
      if (!(await isNodeVisibleToSharedAudience(db, op.nodeId, sharedConstraint))) {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」不在会话全员共享可见范围内，已中止执行`,
        };
      }
      try {
        await assertEditLockAllowsMutation(db, {
          nodeId: op.nodeId,
          actor: fileActor,
          currentEtag: access.node.etag,
        });
      } catch {
        return {
          ok: false as const,
          message: `文件「${op.sourceName}」当前存在他人独占编辑锁，请待解锁后重新发起整理`,
        };
      }
      verifiedNodes.set(op.nodeId, access.node);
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
      const node = verifiedNodes.get(op.nodeId)!;
      let destParentId = parentId;
      let destParentPath = baseVirtualPath;
      if (op.targetSubfolder) {
        const sub = await ensureSubfolder(op.targetSubfolder);
        destParentId = sub.id;
        destParentPath = sub.virtualPath;
      }

      const desiredName = sanitizeNodeName(op.nextName || node.name) || node.name;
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

    const receiptSummary = `整理完成：已在「${location.name}」处理 ${movedCount} 个文件${subfolderCache.size ? `（涉及 ${subfolderCache.size} 个分类目录）` : ''}`;
    await recordPlanItemReceipt(db, {
      planId,
      itemKey: 'organize:batch',
      toolId: 'files.workspace.organize',
      actorUserId: fileActor.id,
      resultMeta: { movedCount, foldersCount: subfolderCache.size, summary: receiptSummary },
    });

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

    return { ok: true as const, movedCount, foldersCount: subfolderCache.size, locationName: location.name };
  });

  if (!outcome.ok) {
    return {
      ok: false,
      executionStatus: 'failed',
      summary: outcome.message ?? '目录整理执行失败',
      clientActions: [],
    };
  }

  publishFileEvents(eventBus, outboxRows, fallbackEvents);

  const summary = `整理完成：已在「${outcome.locationName}」处理 ${outcome.movedCount} 个文件${outcome.foldersCount ? `（涉及 ${outcome.foldersCount} 个分类目录）` : ''}`;
  return {
    ok: true,
    executionStatus: 'succeeded',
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
