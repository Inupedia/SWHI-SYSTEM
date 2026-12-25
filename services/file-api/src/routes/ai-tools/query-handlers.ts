import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolFileListItem,
  AiToolStatsBreakdownItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkNodeAccess, favoriteActorMatchSql, type FileActor } from '../../auth/scope.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import { requireInternalActor } from '../internal-bridge-helpers.js';
import {
  buildLatestFileRef,
  CATEGORY_EXTENSIONS,
  CATEGORY_LABELS,
  classifyFileCategory,
  extractFilesContextHints,
  formatBytesHuman,
  type FileSemanticCategory,
} from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

interface CandidateNodeRow {
  id: string;
  name: string;
  kind: 'file' | 'folder';
  extension: string | null;
  size_bytes: string | number;
  updated_at: Date | string;
  virtual_path: string;
  location_id: string;
  location_name: string;
  parent_id: string | null;
}

function toFileListItem(row: CandidateNodeRow): AiToolFileListItem {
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

async function resolveToolFileActor(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<FileActor | null> {
  return requireInternalActor(pool, {
    userId: ctx.actor.userId,
    userLogin: ctx.actor.login,
    userDisplayName: ctx.actor.displayName,
    userRoles: ctx.actor.roles,
  });
}

export async function handleFilesSearchTool(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
  const category = typeof ctx.input.category === 'string' ? ctx.input.category : 'all';
  const extension =
    typeof ctx.input.extension === 'string'
      ? ctx.input.extension.trim().toLowerCase().replace(/^\./, '')
      : '';
  const useCurrentFolder = ctx.input.useCurrentFolder === true;
  const folderId =
    typeof ctx.input.folderId === 'string' && UUID_RE.test(ctx.input.folderId)
      ? ctx.input.folderId
      : useCurrentFolder && hints.folderId
        ? hints.folderId
        : null;
  const locationId =
    typeof ctx.input.locationId === 'string' && ctx.input.locationId.trim()
      ? ctx.input.locationId.trim()
      : useCurrentFolder && !folderId && hints.locationId
        ? hints.locationId
        : null;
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

  const params: unknown[] = [fileActor.id];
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
  ];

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
    const pUserId = addParam(fileActor.id);
    const pLogin = addParam(fileActor.login);
    where.push(
      `EXISTS (SELECT 1 FROM fs_favorites fav WHERE fav.node_id = n.id AND ${favoriteActorMatchSql('fav', pUserId, pLogin)})`
    );
  }

  const orderSql =
    sortBy === 'size_desc'
      ? `n.size_bytes DESC, n.updated_at DESC`
      : sortBy === 'name_asc'
        ? `n.name ASC`
        : `n.updated_at DESC`;

  const candidateCap = Math.min(250, limit * 6);
  const res = await pool.query<CandidateNodeRow>(
    `${cteSql}
     SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
            n.location_id, l.name AS location_name, n.parent_id
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE ${where.join(' AND ')}
     ORDER BY ${orderSql}
     LIMIT ${addParam(candidateCap)}`,
    params
  );

  const authorizedItems: AiToolFileListItem[] = [];
  for (const row of res.rows) {
    const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
    if (!access.allowed) continue;
    authorizedItems.push(toFileListItem(row));
    if (authorizedItems.length >= limit) break;
  }

  const title = rawQuery ? `搜索「${rawQuery}」结果` : '文件筛选结果';
  const summary =
    authorizedItems.length > 0
      ? `共找到 ${authorizedItems.length} 项匹配文件/目录`
      : `未在您已授权的空间中找到匹配${rawQuery ? `「${rawQuery}」的` : ''}文件`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'file-list',
      title,
      summary,
      totalCount: authorizedItems.length,
      items: authorizedItems,
    },
    clientActions: [],
  };
}

export async function handleFilesStatsTool(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const hints = extractFilesContextHints(ctx.activeContext);
  const requestedScope = typeof ctx.input.scope === 'string' ? ctx.input.scope : 'current';
  const explicitFolderId =
    typeof ctx.input.folderId === 'string' && UUID_RE.test(ctx.input.folderId)
      ? ctx.input.folderId
      : null;
  const explicitLocationId =
    typeof ctx.input.locationId === 'string' && ctx.input.locationId.trim()
      ? ctx.input.locationId.trim()
      : null;

  let folderId: string | null = null;
  let locationId: string | null = null;
  let scopeLabel = '全部已授权空间';

  if (requestedScope === 'folder' && explicitFolderId) {
    folderId = explicitFolderId;
  } else if (requestedScope === 'location' && explicitLocationId) {
    locationId = explicitLocationId;
  } else if (requestedScope === 'current') {
    if (explicitFolderId || hints.folderId) {
      folderId = explicitFolderId ?? hints.folderId;
      scopeLabel = hints.label ? `目录「${hints.label}」` : '当前目录';
    } else if (explicitLocationId || hints.locationId) {
      locationId = explicitLocationId ?? hints.locationId;
      scopeLabel = hints.label ? `空间「${hints.label}」` : `空间 ${locationId}`;
    }
  }

  if (folderId) {
    const folderAccess = await checkNodeAccess(pool, fileActor, folderId, 'read');
    if (!folderAccess.allowed || !folderAccess.node) {
      return { ok: false, summary: '目标目录不存在或当前账号无权统计', clientActions: [] };
    }
    scopeLabel = `目录「${folderAccess.node.name}」`;
  }

  const params: unknown[] = [fileActor.id];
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
  ];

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

  const res = await pool.query<CandidateNodeRow>(
    `${cteSql}
     SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
            n.location_id, l.name AS location_name, n.parent_id
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE ${where.join(' AND ')}
     ORDER BY n.size_bytes DESC
     LIMIT 1500`,
    params
  );

  let fileCount = 0;
  let folderCount = 0;
  let totalBytes = 0;
  let recent7dCount = 0;
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 3600_000;
  const byCategory = new Map<FileSemanticCategory, { count: number; bytes: number }>();
  const topFiles: AiToolFileListItem[] = [];

  for (const row of res.rows) {
    const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
    if (!access.allowed) continue;

    if (row.kind === 'folder') {
      folderCount += 1;
      continue;
    }

    fileCount += 1;
    const bytes = Math.max(0, Number(row.size_bytes ?? 0) || 0);
    totalBytes += bytes;
    const updatedMs = new Date(row.updated_at).getTime();
    if (Number.isFinite(updatedMs) && updatedMs >= sevenDaysAgoMs) {
      recent7dCount += 1;
    }
    const cat = classifyFileCategory(row.extension);
    const bucket = byCategory.get(cat) ?? { count: 0, bytes: 0 };
    bucket.count += 1;
    bucket.bytes += bytes;
    byCategory.set(cat, bucket);

    if (topFiles.length < 5) {
      topFiles.push(toFileListItem(row));
    }
  }

  const breakdown: AiToolStatsBreakdownItem[] = Array.from(byCategory.entries())
    .sort((a, b) => b[1].bytes - a[1].bytes || b[1].count - a[1].count)
    .map(([cat, stat]) => ({
      label: CATEGORY_LABELS[cat],
      count: stat.count,
      sizeBytes: stat.bytes,
      sizeLabel: formatBytesHuman(stat.bytes),
      percent:
        totalBytes > 0
          ? Math.round((stat.bytes / totalBytes) * 1000) / 10
          : fileCount > 0
            ? Math.round((stat.count / fileCount) * 1000) / 10
            : 0,
    }));

  const summary = `${scopeLabel}共 ${fileCount} 个文件、${folderCount} 个文件夹，总占用 ${formatBytesHuman(totalBytes)}，近 7 天活跃更新 ${recent7dCount} 项`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'stats',
      title: `${scopeLabel} · 存储与类型统计`,
      summary,
      metrics: [
        { label: '文件总数', value: `${fileCount} 个`, tone: 'brand' },
        { label: '子目录数', value: `${folderCount} 个`, tone: 'neutral' },
        { label: '总占用空间', value: formatBytesHuman(totalBytes), tone: 'neutral' },
        { label: '近 7 日更新', value: `${recent7dCount} 项`, tone: recent7dCount > 0 ? 'success' : 'neutral' },
      ],
      breakdown,
      topFiles,
    },
    clientActions: [],
    data: { fileCount, folderCount, totalBytes, recent7dCount },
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

  if (rawNodeId) {
    const byId = await pool.query<CandidateNodeRow>(
      `SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
              n.location_id, l.name AS location_name, n.parent_id
       FROM fs_nodes n
       INNER JOIN fs_locations l ON l.id = n.location_id
       WHERE n.id = $1::uuid AND n.status = 'active' AND NOT fs_hidden_by_parent(n.parent_id)`,
      [rawNodeId]
    );
    if (byId.rows[0]) {
      const access = await checkNodeAccess(pool, fileActor, byId.rows[0].id, 'read');
      if (access.allowed) targetRow = byId.rows[0];
    }
  } else if (rawQuery) {
    const candidates = await pool.query<CandidateNodeRow>(
      `SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
              n.location_id, l.name AS location_name, n.parent_id
       FROM fs_nodes n
       INNER JOIN fs_locations l ON l.id = n.location_id
       WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
         AND NOT fs_hidden_by_parent(n.parent_id)
         AND ${clearanceSqlPredicate('n', '$1')}
         AND n.name ILIKE $2 ESCAPE '\\'
       ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
       LIMIT 30`,
      [fileActor.id, `%${escapeLike(rawQuery)}%`, rawQuery]
    );
    for (const row of candidates.rows) {
      if (action === 'preview' && row.kind !== 'file') continue;
      const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
      if (access.allowed) {
        targetRow = row;
        break;
      }
    }
  }

  if (!targetRow) {
    return {
      ok: false,
      summary: rawQuery
        ? `未找到您有权访问的文件「${rawQuery}」`
        : '请指定要预览的文件名或在文件列表中选中一个文件',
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

  const fileRef = buildLatestFileRef(targetRow.id);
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
