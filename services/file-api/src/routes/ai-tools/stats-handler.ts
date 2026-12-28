import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolFileListItem,
  AiToolStatsBreakdownItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { batchEvaluateAudienceNodeAccess } from '../../auth/batch-authorize.js';
import { personalOwnerMatchSql } from '../../auth/scope.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import {
  checkUnifiedFileToolNodeScope,
  isNodeWithinFolderSubtree,
  missingProjectSpaceSummary,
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
      ok: false,
      summary: missingProjectSpaceSummary(audience.projectId),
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

  if (audience.lockedRootFolderId && audience.lockedLocationId) {
    if (
      requestedScope === 'all' ||
      (explicitLocationId && explicitLocationId !== audience.lockedLocationId)
    ) {
      return {
        ok: false,
        summary: '当前项目群会话仅允许统计本项目文件目录，如需跨项目全盘统计请前往智能体 1v1 私聊或 AI 工作台',
        clientActions: [],
      };
    }
    if (explicitFolderId) {
      const inProjectTree = await isNodeWithinFolderSubtree(
        pool,
        explicitFolderId,
        audience.lockedLocationId,
        audience.lockedRootFolderId
      );
      if (!inProjectTree) {
        return {
          ok: false,
          summary: '指定统计目录不在当前项目文件空间范围内，已中止执行',
          clientActions: [],
        };
      }
      folderId = explicitFolderId;
    } else {
      folderId = audience.lockedRootFolderId;
    }
    locationId = audience.lockedLocationId;
    scopeLabel = audience.lockedProjectLabel
      ? `项目「${audience.lockedProjectLabel}」文件空间`
      : '当前项目文件空间';
  } else if (requestedScope === 'folder') {
    if (!explicitFolderId) {
      return {
        ok: false,
        summary: '按指定目录统计（scope=folder）时必须提供有效的目录 folderId，已中止以避免自动扩大统计范围',
        clientActions: [],
      };
    }
    folderId = explicitFolderId;
  } else if (requestedScope === 'location') {
    if (!explicitLocationId) {
      return {
        ok: false,
        summary: '按指定空间统计（scope=location）时必须提供有效的空间 locationId，已中止以避免自动扩大统计范围',
        clientActions: [],
      };
    }
    locationId = explicitLocationId;
    scopeLabel = `空间 ${locationId}`;
  } else if (requestedScope === 'current') {
    const candidateFolder = explicitFolderId ?? hints.folderId;
    const candidateLocation = explicitLocationId ?? hints.locationId;
    if (candidateFolder) {
      folderId = candidateFolder;
      scopeLabel = hints.label ? `目录「${hints.label}」` : '当前目录';
    } else if (candidateLocation) {
      if (audience.excludePersonal && candidateLocation === 'space.personal') {
        return {
          ok: false,
          summary: '当前打开的个人私有空间在多人会话中不可公开统计，请指定共享空间或前往 1v1 私聊/工作台查看',
          clientActions: [],
        };
      }
      locationId = candidateLocation;
      scopeLabel = hints.label ? `空间「${hints.label}」` : `空间 ${locationId}`;
    } else {
      return {
        ok: false,
        summary:
          '当前未定位到已打开的具体文件目录或空间，已中止以避免自动扩大为全盘统计；请指定空间/目录，或显式请求统计全部已授权空间（scope=all）',
        clientActions: [],
      };
    }
  } else if (requestedScope !== 'all') {
    return {
      ok: false,
      summary: `不支持的统计范围参数（${requestedScope}）`,
      clientActions: [],
    };
  }

  if (folderId) {
    const folderCheck = await checkUnifiedFileToolNodeScope({
      db: pool,
      fileActor,
      nodeId: folderId,
      requiredAccess: 'read',
      audience,
    });
    if (!folderCheck.ok) {
      return { ok: false, summary: folderCheck.message, clientActions: [] };
    }
    if (!audience.lockedProjectLabel || folderId !== audience.lockedRootFolderId) {
      scopeLabel = `目录「${folderCheck.node.name}」`;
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

  const batchDecisions = await batchEvaluateAudienceNodeAccess({
    db: pool,
    nodeIds: res.rows.map((r) => r.id),
    primaryActor: fileActor,
    peerActors: audience.isShared ? audience.otherMemberActors : [],
    requiredAccess: 'read',
  });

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
