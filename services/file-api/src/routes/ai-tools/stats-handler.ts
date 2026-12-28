import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolFileListItem,
  AiToolStatsBreakdownItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkNodeAccess, personalOwnerMatchSql } from '../../auth/scope.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import {
  isNodeVisibleToSharedAudience,
  resolveFilesAudienceConstraint,
  resolveToolFileActor,
} from './audience-scope.js';
import {
  CATEGORY_LABELS,
  classifyFileCategory,
  extractFilesContextHints,
  formatBytesHuman,
  type FileSemanticCategory,
} from './declarations.js';
import { toFileListItem, type CandidateNodeRow } from './search-preview-handlers.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const STATS_SCAN_CAP = 5_000;

interface StatsCandidateRow extends CandidateNodeRow {
  total_candidates?: string | number;
}

export async function handleFilesStatsTool(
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
      ok: true,
      summary: '当前项目群尚未初始化关联项目文件空间，暂无项目文件统计数据',
      output: {
        renderer: 'stats',
        title: '项目文件空间 · 统计',
        summary: '当前项目尚未初始化项目文件空间',
        scopeLabel: '当前项目空间',
        completeness: 'exact',
        sampledCount: 0,
        totalCount: 0,
        asOf: new Date().toISOString(),
        metrics: [{ label: '文件总数', value: '0 个', tone: 'neutral' }],
      },
      clientActions: [],
    };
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

  if (audience.excludePersonal && explicitLocationId === 'space.personal') {
    return {
      ok: false,
      summary: '多人会话与群聊已屏蔽个人私有空间统计，请前往智能体 1v1 私聊或 AI 工作台查看个人空间占用',
      clientActions: [],
    };
  }

  let folderId: string | null = null;
  let locationId: string | null = null;
  let scopeLabel = audience.isShared ? '当前会话共享可见空间' : '全部已授权空间';

  if (audience.lockedRootFolderId) {
    folderId = audience.lockedRootFolderId;
    locationId = audience.lockedLocationId;
    scopeLabel = audience.lockedProjectLabel
      ? `项目「${audience.lockedProjectLabel}」文件空间`
      : '当前项目文件空间';
  } else if (requestedScope === 'folder' && explicitFolderId) {
    folderId = explicitFolderId;
  } else if (requestedScope === 'location' && explicitLocationId) {
    locationId = explicitLocationId;
    scopeLabel = `空间 ${locationId}`;
  } else if (requestedScope === 'current') {
    if (explicitFolderId || hints.folderId) {
      folderId = explicitFolderId ?? hints.folderId;
      scopeLabel = hints.label ? `目录「${hints.label}」` : '当前目录';
    } else if (
      (explicitLocationId || hints.locationId) &&
      (!audience.excludePersonal || (explicitLocationId ?? hints.locationId) !== 'space.personal')
    ) {
      locationId = explicitLocationId ?? hints.locationId;
      scopeLabel = hints.label ? `空间「${hints.label}」` : `空间 ${locationId}`;
    }
  }

  if (folderId) {
    const folderAccess = await checkNodeAccess(pool, fileActor, folderId, 'read');
    if (!folderAccess.allowed || !folderAccess.node) {
      return { ok: false, summary: '目标目录不存在或当前账号无权统计', clientActions: [] };
    }
    if (!(await isNodeVisibleToSharedAudience(pool, folderId, audience))) {
      return {
        ok: false,
        summary: '目标目录不在当前会话全体成员共享可见范围内，请前往智能体 1v1 私聊或 AI 工作台统计',
        clientActions: [],
      };
    }
    if (!audience.lockedProjectLabel) {
      scopeLabel = `目录「${folderAccess.node.name}」`;
    }
  }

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

  const res = await pool.query<StatsCandidateRow>(
    `${cteSql}
     SELECT n.id, n.name, n.kind, n.extension, n.size_bytes, n.updated_at, n.virtual_path,
            n.location_id, l.name AS location_name, l.category AS location_category, n.parent_id,
            COUNT(*) OVER()::int AS total_candidates
     FROM fs_nodes n
     INNER JOIN fs_locations l ON l.id = n.location_id
     WHERE ${where.join(' AND ')}
     ORDER BY n.size_bytes DESC
     LIMIT ${addParam(STATS_SCAN_CAP)}`,
    params
  );

  const totalCandidates =
    res.rows.length > 0
      ? Math.max(res.rows.length, Number(res.rows[0]?.total_candidates ?? res.rows.length) || res.rows.length)
      : 0;
  const isSampled = totalCandidates > STATS_SCAN_CAP;
  const asOf = new Date().toISOString();

  let fileCount = 0;
  let folderCount = 0;
  let totalBytes = 0;
  let recent7dCount = 0;
  let omittedPrivateCount = 0;
  const sevenDaysAgoMs = Date.now() - 7 * 24 * 3600_000;
  const byCategory = new Map<FileSemanticCategory, { count: number; bytes: number }>();
  const topFiles: AiToolFileListItem[] = [];

  for (const row of res.rows) {
    const access = await checkNodeAccess(pool, fileActor, row.id, 'read');
    if (!access.allowed) continue;
    if (!(await isNodeVisibleToSharedAudience(pool, row.id, audience))) {
      omittedPrivateCount += 1;
      continue;
    }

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

  const completeness = isSampled ? ('sampled' as const) : ('exact' as const);
  const notes: string[] = [];
  if (isSampled) {
    notes.push(`候选节点共 ${totalCandidates} 项，当前按体积降序精确核验前 ${STATS_SCAN_CAP} 项（非全量精确值）`);
  }
  if (omittedPrivateCount > 0) {
    notes.push(`已自动过滤 ${omittedPrivateCount} 项非全群共享节点`);
  }
  const noteText = notes.length > 0 ? notes.join('；') : undefined;

  const countLabel = isSampled ? '抽样可见文件数' : '文件总数';
  const summary = isSampled
    ? `${scopeLabel}（抽样前 ${STATS_SCAN_CAP}/${totalCandidates} 个候选节点）：已核验可见文件 ${fileCount} 个、文件夹 ${folderCount} 个，合计 ${formatBytesHuman(totalBytes)}，近 7 天更新 ${recent7dCount} 项`
    : `${scopeLabel}（全量精确统计）：共 ${fileCount} 个文件、${folderCount} 个文件夹，总占用 ${formatBytesHuman(totalBytes)}，近 7 天活跃更新 ${recent7dCount} 项`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'stats',
      title: `${scopeLabel} · 存储与类型统计`,
      summary,
      scopeLabel,
      completeness,
      sampledCount: res.rows.length,
      totalCount: totalCandidates,
      asOf,
      ...(noteText ? { note: noteText } : {}),
      metrics: [
        {
          label: countLabel,
          value: `${fileCount} 个`,
          ...(isSampled ? { hint: `候选 ${totalCandidates} 项` } : {}),
          tone: isSampled ? 'warning' : 'brand',
        },
        { label: '子目录数', value: `${folderCount} 个`, tone: 'neutral' },
        { label: '总占用空间', value: formatBytesHuman(totalBytes), tone: 'neutral' },
        {
          label: '近 7 日更新',
          value: `${recent7dCount} 项`,
          tone: recent7dCount > 0 ? 'success' : 'neutral',
        },
      ],
      breakdown,
      topFiles,
    },
    clientActions: [],
    data: {
      scopeLabel,
      completeness,
      sampledCount: res.rows.length,
      totalCandidateCount: totalCandidates,
      omittedPrivateCount,
      asOf,
      fileCount,
      folderCount,
      totalBytes,
      recent7dCount,
    },
  };
}
