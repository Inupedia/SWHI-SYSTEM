import { randomUUID } from 'node:crypto';
import type { AiToolExecutionResult } from '@swhi/system-contracts';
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
import type { requireInternalActor } from '../internal-bridge-helpers.js';

export interface PlannedOrganizeOperation {
  nodeId: string;
  sourceName: string;
  targetSubfolder?: string;
  nextName: string;
}

export interface OrganizeCommitPayload {
  locationId: string;
  folderId: string | null;
  strategy: string;
  operations: PlannedOrganizeOperation[];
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
