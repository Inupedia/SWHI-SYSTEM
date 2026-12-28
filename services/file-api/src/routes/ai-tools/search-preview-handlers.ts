import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolFileListItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { batchEvaluateAudienceNodeAccess } from '../../auth/batch-authorize.js';
import {
  favoriteActorMatchSql,
  personalOwnerMatchSql,
} from '../../auth/scope.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import {
  checkUnifiedFileToolNodeScope,
  isNodeWithinFolderSubtree,
  missingProjectSpaceSummary,
  resolveFilesAudienceConstraint,
  resolveToolFileActor,
} from './audience-scope.js';
import {
  buildLatestFileRef,
  buildPinnedOrLatestFileRef,
  CATEGORY_EXTENSIONS,
  extractFilesContextHints,
} from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

export interface CandidateNodeRow {
  id: string;
  name: string;
  kind: 'file' | 'folder';
  extension: string | null;
  size_bytes: string | number;
  updated_at: Date | string;
  virtual_path: string;
  location_id: string;
  location_name: string;
  location_category?: string;
  parent_id: string | null;
}

export function toFileListItem(row: CandidateNodeRow): AiToolFileListItem {
  const sizeBytes = Math.max(0, Number(row.size_bytes ?? 0) || 0);
  const updatedAt =
    row.updated_at instanceof Date
      ? row.updated_at.toISOString()
      : typeof row.updated_at === 'string'
        ? row.updated_at
        : undefined;
  return {
    nodeId: row.id,
    name: row.name,
    kind: row.kind,
    ...(row.extension ? { extension: row.extension } : {}),
    sizeBytes,
    ...(updatedAt ? { updatedAt } : {}),
    virtualPath: row.virtual_path,
    locationId: row.location_id,
    locationName: row.location_name,
    ...(row.kind === 'file' ? { fileRef: buildLatestFileRef(row.id) } : {}),
  };
}

export async function handleFilesSearchTool(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  if (audience.missingProjectSpace) {
    return {
      ok: false,
      summary: missingProjectSpaceSummary(audience.projectId),
      clientActions: [],
    };
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  const category = typeof ctx.input.category === 'string' ? ctx.input.category : 'all';
  const extension =
    typeof ctx.input.extension === 'string'
      ? ctx.input.extension.trim().toLowerCase().replace(/^\./, '')
      : '';
  const useCurrentFolder = ctx.input.useCurrentFolder === true;
  const requestedLocationId =
    typeof ctx.input.locationId === 'string' && ctx.input.locationId.trim()
      ? ctx.input.locationId.trim()
      : useCurrentFolder && hints.locationId
        ? hints.locationId
        : null;

  if (audience.excludePersonal && requestedLocationId === 'space.personal') {
    return {
      ok: false,
      summary: '多人会话与群聊已默认屏蔽个人私有空间（space.personal），请前往智能体 1v1 私聊或 AI 工作台检索个人文件',
      clientActions: [],
    };
  }

  const explicitFolderId =
    typeof ctx.input.folderId === 'string' && UUID_RE.test(ctx.input.folderId)
      ? ctx.input.folderId
      : useCurrentFolder && hints.folderId
        ? hints.folderId
        : null;
  if (
    audience.lockedLocationId &&
    audience.lockedRootFolderId &&
    explicitFolderId &&
    !(await isNodeWithinFolderSubtree(
      pool,
      explicitFolderId,
      audience.lockedLocationId,
      audience.lockedRootFolderId
    ))
  ) {
    return {
      ok: false,
      summary: '所选目录不属于当前项目文件目录范围，已拒绝跨项目检索',
      clientActions: [],
    };
  }

  const folderId =
    audience.lockedRootFolderId
      ? (explicitFolderId ?? audience.lockedRootFolderId)
      : explicitFolderId;
  const locationId =
    audience.lockedLocationId ?? (!folderId ? requestedLocationId : null);

  const minSizeBytes =
    typeof ctx.input.minSizeMb === 'number' && ctx.input.minSizeMb > 0
      ? Math.round(ctx.input.minSizeMb * 1024 * 1024)
      : 0;
  const updatedWithinDays =
    typeof ctx.input.updatedWithinDays === 'number' && ctx.input.updatedWithinDays > 0
      ? ctx.input.updatedWithinDays
      : null;
  const favoritesOnly = ctx.input.favoritesOnly === true;
  const sortBy = typeof ctx.input.sortBy === 'string' ? ctx.input.sortBy : 'updated_desc';
  const limit = typeof ctx.input.limit === 'number' ? Math.min(25, Math.max(1, ctx.input.limit)) : 12;

  const params: unknown[] = [fileActor.id, fileActor.login];
  const addParam = (val: unknown): string => {
    params.push(val);
    return `$${params.length}`;
  };

  let cteSql = '';
  const where: string[] = [
    `l.enabled = true`,
    `l.category <> 'chat'`,
    `n.status = 'active'`,
    `NOT fs_hidden_by_parent(n.parent_id)`,
    clearanceSqlPredicate('n', '$1'),
    `(l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$2')})`,
  ];

  if (audience.excludePersonal) {
    where.push(`l.category <> 'personal'`);
  }
  if (folderId) {
    const pFolder = addParam(folderId);
    cteSql = `WITH RECURSIVE scope_tree AS (
      SELECT id FROM fs_nodes WHERE id = ${pFolder}::uuid AND status = 'active'
      UNION ALL
      SELECT c.id FROM fs_nodes c INNER JOIN scope_tree s ON c.parent_id = s.id WHERE c.status = 'active'
    )`;
    where.push(`n.parent_id IN (SELECT id FROM scope_tree)`);
  } else if (locationId) {
    where.push(`n.location_id = ${addParam(locationId)}`);
  }

  if (rawQuery) {
    where.push(`n.name ILIKE ${addParam(`%${escapeLike(rawQuery)}%`)} ESCAPE '\\'`);
  }
  if (category === 'folder') {
    where.push(`n.kind = 'folder'`);
  } else if (category !== 'all' && category in CATEGORY_EXTENSIONS) {
    const exts = CATEGORY_EXTENSIONS[category as keyof typeof CATEGORY_EXTENSIONS];
    where.push(`n.kind = 'file' AND lower(n.extension) = ANY(${addParam([...exts])}::text[])`);
  }
  if (extension) {
    where.push(`n.kind = 'file' AND lower(n.extension) = ${addParam(extension)}`);
  }
  if (minSizeBytes > 0) {
    where.push(`n.size_bytes >= ${addParam(minSizeBytes)}`);
  }
  if (updatedWithinDays !== null) {
    where.push(`n.updated_at >= now() - (${addParam(updatedWithinDays)}::int * interval '1 day')`);
  }
  if (favoritesOnly) {
    where.push(
      `EXISTS (SELECT 1 FROM fs_favorites fav WHERE fav.node_id = n.id AND ${favoriteActorMatchSql('fav', '$1', '$2')})`
    );
  }

  const orderSql =
    sortBy === 'size_desc'
      ? `n.size_bytes DESC, n.updated_at DESC`
      : sortBy === 'name_asc'
        ? `n.name ASC`
        : `n.updated_at DESC`;

  const candidateCap = Math.min(250, limit * 8);
  const res = await pool.query<CandidateNodeRow>(
    `${cteSql}
     SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
            n.location_id, l.name AS location_name, l.category AS location_category, n.parent_id
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE ${where.join(' AND ')}
     ORDER BY ${orderSql}
     LIMIT ${addParam(candidateCap)}`,
    params
  );

  const batchDecisions = await batchEvaluateAudienceNodeAccess({
    db: pool,
    nodeIds: res.rows.map((r) => r.id),
    primaryActor: fileActor,
    peerActors: audience.isShared ? audience.otherMemberActors : [],
    requiredAccess: 'read',
  });

  const authorizedItems: AiToolFileListItem[] = [];
  let omittedPrivateCount = 0;

  for (const row of res.rows) {
    if (audience.isShared && row.location_category === 'personal') {
      omittedPrivateCount += 1;
      continue;
    }
    const decision = batchDecisions.get(row.id);
    if (!decision?.actorAllowed) continue;
    if (audience.isShared && !decision.sharedAllowed) {
      omittedPrivateCount += 1;
      continue;
    }
    authorizedItems.push(toFileListItem(row));
    if (authorizedItems.length >= limit) break;
  }

  const title = rawQuery ? `搜索「${rawQuery}」结果` : '文件筛选结果';
  const omittedNote =
    omittedPrivateCount > 0
      ? `（另有 ${omittedPrivateCount} 项非全员共享文件未在多人会话展示，请转智能体 1v1 私聊查看）`
      : '';
  const summary =
    authorizedItems.length > 0
      ? `共找到 ${authorizedItems.length} 项共享可见文件/目录${omittedNote}`
      : omittedPrivateCount > 0
        ? `存在 ${omittedPrivateCount} 项仅您个人或部分成员可见的匹配文件，为保护权限边界未在公屏展示，请前往智能体 1v1 私聊或 AI 工作台查询`
        : `未在当前可用空间中找到匹配${rawQuery ? `「${rawQuery}」的` : ''}文件`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'file-list',
      title,
      summary,
      totalCount: authorizedItems.length,
      items: authorizedItems,
      ...(omittedPrivateCount > 0 ? { omittedPrivateCount } : {}),
    },
    clientActions: [],
  };
}

export async function handleFilesPreviewOrOpenTool(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  if (audience.missingProjectSpace) {
    return {
      ok: false,
      summary: missingProjectSpaceSummary(audience.projectId),
      clientActions: [],
    };
  }
  const hints = extractFilesContextHints(ctx.activeContext);
  const action =
    ctx.input.action === 'reveal' || ctx.input.action === 'open_folder'
      ? ctx.input.action
      : 'preview';
  const rawNodeId =
    typeof ctx.input.nodeId === 'string' && UUID_RE.test(ctx.input.nodeId)
      ? ctx.input.nodeId
      : !ctx.input.query && hints.selectedIds.length === 1
        ? hints.selectedIds[0]!
        : null;
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';

  let targetRow: CandidateNodeRow | null = null;
  let scopeDenySummary: string | null = null;

  if (rawNodeId) {
    const scopeCheck = await checkUnifiedFileToolNodeScope({
      db: pool,
      fileActor,
      nodeId: rawNodeId,
      requiredAccess: 'read',
      audience,
    });
    if (!scopeCheck.ok) {
      if (scopeCheck.reason !== 'actor_denied') {
        scopeDenySummary = scopeCheck.message;
      }
    } else {
      const byId = await pool.query<CandidateNodeRow>(
        `SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
                n.location_id, l.name AS location_name, l.category AS location_category, n.parent_id
         FROM fs_nodes n
         INNER JOIN fs_locations l ON l.id = n.location_id
         WHERE n.id = $1::uuid AND n.status = 'active' AND NOT fs_hidden_by_parent(n.parent_id)`,
        [rawNodeId]
      );
      targetRow = byId.rows[0] ?? null;
    }
  } else if (rawQuery) {
    const hasLockedTree = Boolean(audience.lockedLocationId && audience.lockedRootFolderId);
    const candidates = await pool.query<CandidateNodeRow>(
      hasLockedTree
        ? `WITH RECURSIVE scope_tree AS (
             SELECT id FROM fs_nodes WHERE id = $6::uuid AND location_id = $7 AND status = 'active'
             UNION ALL
             SELECT c.id FROM fs_nodes c INNER JOIN scope_tree s ON c.parent_id = s.id WHERE c.status = 'active'
           )
           SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
                  n.location_id, l.name AS location_name, l.category AS location_category, n.parent_id
           FROM fs_nodes n
           INNER JOIN fs_locations l ON l.id = n.location_id
           WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
             AND n.location_id = $7
             AND (n.id = $6::uuid OR n.parent_id IN (SELECT id FROM scope_tree))
             AND ($4::boolean = false OR l.category <> 'personal')
             AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$5')})
             AND NOT fs_hidden_by_parent(n.parent_id)
             AND ${clearanceSqlPredicate('n', '$1')}
             AND n.name ILIKE $2 ESCAPE '\\'
           ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
           LIMIT 30`
        : `SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
                  n.location_id, l.name AS location_name, l.category AS location_category, n.parent_id
           FROM fs_nodes n
           INNER JOIN fs_locations l ON l.id = n.location_id
           WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
             AND ($4::boolean = false OR l.category <> 'personal')
             AND (l.category <> 'personal' OR ${personalOwnerMatchSql('n', '$1', '$5')})
             AND NOT fs_hidden_by_parent(n.parent_id)
             AND ${clearanceSqlPredicate('n', '$1')}
             AND n.name ILIKE $2 ESCAPE '\\'
           ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
           LIMIT 30`,
      hasLockedTree
        ? [
            fileActor.id,
            `%${escapeLike(rawQuery)}%`,
            rawQuery,
            audience.excludePersonal,
            fileActor.login,
            audience.lockedRootFolderId,
            audience.lockedLocationId,
          ]
        : [fileActor.id, `%${escapeLike(rawQuery)}%`, rawQuery, audience.excludePersonal, fileActor.login]
    );
    for (const row of candidates.rows) {
      if (action === 'preview' && row.kind !== 'file') continue;
      const scopeCheck = await checkUnifiedFileToolNodeScope({
        db: pool,
        fileActor,
        nodeId: row.id,
        requiredAccess: 'read',
        audience,
      });
      if (!scopeCheck.ok) {
        if (scopeCheck.reason !== 'actor_denied') {
          scopeDenySummary = scopeCheck.message;
        }
        continue;
      }
      targetRow = row;
      break;
    }
  }

  if (!targetRow) {
    return {
      ok: false,
      summary:
        scopeDenySummary ??
        (rawQuery
          ? `未找到您有权访问的文件「${rawQuery}」`
          : '请指定要预览的文件名或在文件列表中选中一个文件'),
      clientActions: [],
    };
  }

  const item = toFileListItem(targetRow);
  if (targetRow.kind === 'folder' || action === 'open_folder') {
    const folderId = targetRow.kind === 'folder' ? targetRow.id : targetRow.parent_id;
    return {
      ok: true,
      summary: `已定位目录「${targetRow.name}」`,
      output: {
        renderer: 'file-list',
        title: `打开目录 · ${targetRow.name}`,
        totalCount: 1,
        items: [item],
      },
      clientActions: [
        {
          type: 'files.open_directory',
          locationId: targetRow.location_id,
          folderId,
          title: `打开 ${targetRow.name}`,
        },
      ],
    };
  }

  const explicitVersionId =
    typeof ctx.input.versionId === 'string' && UUID_RE.test(ctx.input.versionId)
      ? ctx.input.versionId
      : hints.pinnedVersionsByNodeId[targetRow.id] ?? null;
  const fileRef = buildPinnedOrLatestFileRef(targetRow.id, explicitVersionId);
  return {
    ok: true,
    summary:
      action === 'reveal'
        ? `已在文件管理器中定位「${targetRow.name}」`
        : `已为您拉起「${targetRow.name}」文件预览`,
    output: {
      renderer: 'file-list',
      title: action === 'reveal' ? `定位文件 · ${targetRow.name}` : `文件预览 · ${targetRow.name}`,
      totalCount: 1,
      items: [item],
    },
    clientActions: [
      {
        type: action === 'reveal' ? 'files.reveal' : 'files.preview',
        fileRef,
        title: `${action === 'reveal' ? '在目录中定位' : '预览'} ${targetRow.name}`,
      },
    ],
  };
}
