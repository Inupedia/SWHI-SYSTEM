import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import type {
  AiToolExecutionResult,
  AiToolResourceListItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkNodeAccess } from '../../auth/scope.js';
import { computeUpstreamImpactReport } from '../../storage/dependencies.js';
import { clearanceSqlPredicate } from '../files/shared-view.js';
import {
  isNodeVisibleToSharedAudience,
  resolveFilesAudienceConstraint,
  resolveToolFileActor,
} from './audience-scope.js';
import { buildLatestFileRef, extractFilesContextHints } from './declarations.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export async function handleFilesInspectCollabTool(
  pool: Pool,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const fileActor = await resolveToolFileActor(pool, ctx);
  if (!fileActor) {
    return { ok: false, summary: '无法解析当前文件访问身份', clientActions: [] };
  }

  const audience = await resolveFilesAudienceConstraint(pool, fileActor, ctx.audienceScope);
  const hints = extractFilesContextHints(ctx.activeContext);
  const rawNodeId =
    typeof ctx.input.nodeId === 'string' && UUID_RE.test(ctx.input.nodeId)
      ? ctx.input.nodeId
      : !ctx.input.query && hints.selectedIds.length >= 1
        ? hints.selectedIds[0]!
        : null;
  const rawQuery = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';

  let targetNodeId = rawNodeId;
  if (!targetNodeId && rawQuery) {
    const esc = rawQuery.replace(/[\\%_]/g, (ch) => `\\${ch}`);
    const found = await pool.query<{ id: string }>(
      `SELECT n.id
       FROM fs_nodes n
       INNER JOIN fs_locations l ON l.id = n.location_id
       WHERE l.enabled = true AND l.category <> 'chat' AND n.status = 'active'
         AND ($4::boolean = false OR l.category <> 'personal')
         AND n.kind = 'file'
         AND NOT fs_hidden_by_parent(n.parent_id)
         AND ${clearanceSqlPredicate('n', '$1')}
         AND n.name ILIKE $2 ESCAPE '\\'
       ORDER BY (lower(n.name) = lower($3)) DESC, n.updated_at DESC
       LIMIT 15`,
      [fileActor.id, `%${esc}%`, rawQuery, audience.excludePersonal]
    );
    for (const row of found.rows) {
      const acc = await checkNodeAccess(pool, fileActor, row.id, 'read');
      if (acc.allowed && (await isNodeVisibleToSharedAudience(pool, row.id, audience))) {
        targetNodeId = row.id;
        break;
      }
    }
  }

  if (!targetNodeId) {
    return {
      ok: false,
      summary: rawQuery
        ? `未找到可核查的授权文件「${rawQuery}」`
        : '请指定要核查的文件名称或在文件管理器中选中目标文件',
      clientActions: [],
    };
  }

  const access = await checkNodeAccess(pool, fileActor, targetNodeId, 'read');
  if (!access.allowed || !access.node || access.node.kind !== 'file') {
    return { ok: false, summary: '目标文件不存在或当前账号无权核查协同状态', clientActions: [] };
  }
  if (
    (audience.excludePersonal && access.node.location_category === 'personal') ||
    !(await isNodeVisibleToSharedAudience(pool, targetNodeId, audience))
  ) {
    return {
      ok: false,
      summary: '目标文件不在当前会话全员共享可见范围内，请前往智能体 1v1 私聊或 AI 工作台核查',
      clientActions: [],
    };
  }

  const node = access.node;
  const [verRes, lockRes, holdRes, upstreamBasisRes, downstreamImpact] = await Promise.all([
    pool.query<{ id: string; version: number; retention_state: string; created_at: Date | string }>(
      `SELECT id, version, retention_state, created_at
       FROM fs_file_versions
       WHERE node_id = $1::uuid
       ORDER BY version DESC
       LIMIT 5`,
      [node.id]
    ),
    pool.query<{
      holder_login: string;
      holder_display_name: string;
      client_app: string;
      reason: string;
      expires_at: Date | string;
    }>(
      `SELECT holder_login, holder_display_name, client_app, reason, expires_at
       FROM fs_edit_locks
       WHERE node_id = $1::uuid AND expires_at > now()
       LIMIT 1`,
      [node.id]
    ),
    pool.query<{ id: string; status: string; expires_at: Date | string }>(
      `SELECT id, status, expires_at
       FROM fs_submission_holds
       WHERE node_id = $1::uuid AND status IN ('pending', 'confirmed')
       ORDER BY updated_at DESC
       LIMIT 5`,
      [node.id]
    ),
    pool.query<{
      id: string;
      upstream_node_id: string;
      upstream_name: string;
      upstream_latest_version: number;
      pinned_version: number;
      relation_type: string;
      review_status: string;
      note: string;
    }>(
      `SELECT d.id,
              d.upstream_node_id,
              un.name AS upstream_name,
              un.version AS upstream_latest_version,
              uv.version AS pinned_version,
              d.relation_type,
              d.review_status,
              d.note
       FROM fs_version_dependencies d
       JOIN fs_nodes un ON un.id = d.upstream_node_id
       JOIN fs_file_versions uv ON uv.id = d.upstream_version_id
       WHERE d.downstream_node_id = $1::uuid
       ORDER BY d.updated_at DESC
       LIMIT 15`,
      [node.id]
    ),
    computeUpstreamImpactReport(pool, { id: node.id, name: node.name, version: node.version }),
  ]);

  const latestRetention = verRes.rows[0]?.retention_state ?? 'standard';
  const activeLock = lockRes.rows[0] ?? null;
  const confirmedHolds = holdRes.rows.filter((h) => h.status === 'confirmed').length;
  const pendingHolds = holdRes.rows.filter((h) => h.status === 'pending').length;
  const staleUpstreams = upstreamBasisRes.rows.filter(
    (u) => u.review_status === 'review_needed' || u.upstream_latest_version > u.pinned_version
  );

  const items: AiToolResourceListItem[] = [
    {
      id: `ver:${node.id}`,
      title: `${node.name}（当前版本 V${node.version}）`,
      subtitle: `保留态：${latestRetention} · 历史版本数：${verRes.rows.length} · 空间：${node.location_id}`,
      badge:
        latestRetention === 'pinned_submission'
          ? '正式提资锁定'
          : latestRetention === 'archived'
            ? '已归档冻结'
            : `V${node.version}`,
      statusTone:
        latestRetention === 'pinned_submission' || latestRetention === 'archived'
          ? 'brand'
          : 'neutral',
      appId: 'files.workspace',
      fileRef: buildLatestFileRef(node.id),
    },
  ];

  if (activeLock) {
    items.push({
      id: `lock:${node.id}`,
      title: `独占编辑锁：${activeLock.holder_display_name || activeLock.holder_login}`,
      subtitle: `客户端：${activeLock.client_app}${activeLock.reason ? ` · 原因：${activeLock.reason}` : ''}`,
      badge: 'Checkout 锁定中',
      statusTone: 'warning',
      appId: 'files.workspace',
    });
  }

  if (confirmedHolds > 0 || pendingHolds > 0) {
    items.push({
      id: `hold:${node.id}`,
      title: `提资保留锁：正式生效 ${confirmedHolds} 项 / 待提交 ${pendingHolds} 项`,
      subtitle: '受提资保留锁保护的历史版本禁止物理覆盖或误删，确保跨专业提资依据可追溯',
      badge: confirmedHolds > 0 ? '已提资存证' : '提资草稿保留',
      statusTone: 'success',
      appId: 'files.workspace',
    });
  }

  for (const up of upstreamBasisRes.rows) {
    const outdated = up.upstream_latest_version > up.pinned_version || up.review_status === 'review_needed';
    items.push({
      id: `up:${up.id}`,
      title: `上游设计依据：${up.upstream_name}`,
      subtitle: `引用版本 V${up.pinned_version} / 上游最新 V${up.upstream_latest_version}（${up.relation_type}）`,
      badge: outdated ? '上游已升版待复核' : '依据有效',
      statusTone: outdated ? 'danger' : 'success',
      appId: 'files.workspace',
    });
  }

  for (const down of downstreamImpact.items.slice(0, 8)) {
    items.push({
      id: `down:${down.dependencyId}`,
      title: `下游引用成果：${down.downstreamName}`,
      subtitle: `${down.downstreamDiscipline ? `${down.downstreamDiscipline}专业 · ` : ''}负责人 ${down.ownerLogin} · 引用 V${down.pinnedUpstreamVersion}`,
      badge: down.outdated || down.reviewStatus === 'review_needed' ? '需通知下游复核' : '已同步',
      statusTone: down.outdated || down.reviewStatus === 'review_needed' ? 'warning' : 'neutral',
      appId: 'files.workspace',
    });
  }

  const riskFlags: string[] = [];
  if (activeLock) riskFlags.push(`正由 ${activeLock.holder_display_name || activeLock.holder_login} 独占签出`);
  if (staleUpstreams.length > 0) riskFlags.push(`${staleUpstreams.length} 项上游设计输入已升版待复核`);
  if (downstreamImpact.reviewNeededCount > 0) {
    riskFlags.push(`升版影响 ${downstreamImpact.reviewNeededCount} 项下游专业成果待复核`);
  }
  const summary =
    riskFlags.length > 0
      ? `「${node.name}」（V${node.version}）协同核查发现注意事项：${riskFlags.join('；')}`
      : `「${node.name}」（V${node.version}）无独占锁冲突，上下游跨专业引用版本均处于有效同步状态（正式提资锁 ${confirmedHolds} 项）`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'resource-list',
      title: `工程协同与依赖核查 · ${node.name}`,
      summary,
      totalCount: items.length,
      items,
    },
    clientActions: [],
    data: {
      nodeId: node.id,
      fileName: node.name,
      currentVersion: node.version,
      retentionState: latestRetention,
      hasActiveEditLock: Boolean(activeLock),
      confirmedSubmissionHolds: confirmedHolds,
      pendingSubmissionHolds: pendingHolds,
      staleUpstreamCount: staleUpstreams.length,
      impactedDownstreamCount: downstreamImpact.impactedCount,
      downstreamReviewNeededCount: downstreamImpact.reviewNeededCount,
      impactedDisciplines: downstreamImpact.impactedDisciplines,
    },
  };
}
