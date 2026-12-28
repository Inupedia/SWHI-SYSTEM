import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import {
  AppAiToolDeclarationSchema,
  type AiAudienceScope,
  type AiToolExecutionResult,
  type AiToolResourceListItem,
  type AppAiToolDeclaration,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkProjectAccess, type ScopedActor } from '../auth/scope.js';

export const PM_MILESTONES_HANDOFFS_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'production.management.milestones_and_handoffs',
  title: '查询项目里程碑与跨专业提资',
  description:
    '查询指定生产项目（或当前活动项目）的阶段节点、里程碑达成/滞后状态、跨专业提资单（待接收/退回/已接收）及近期校审退回意见',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'resource-list',
  inputSchema: {
    properties: {
      projectId: {
        type: 'string',
        description: '项目 ID（留空时自动取当前项目群或当前打开的生产项目上下文）',
        maxLength: 80,
      },
      includeCompletedMilestones: {
        type: 'boolean',
        description: '是否包含已完成的里程碑（默认 false 聚焦未完成与风险节点）',
        default: false,
      },
    },
    required: [],
  },
});

export async function loadSharedPeerActors(
  pool: Pool,
  audienceScope: AiAudienceScope | null | undefined,
  triggerUserId: string
): Promise<ScopedActor[]> {
  if (!audienceScope || audienceScope.mode !== 'shared') return [];
  const peerIds = [...new Set((audienceScope.memberUserIds ?? []).filter((id) => id !== triggerUserId))];
  if (peerIds.length === 0) return [];

  const res = await pool.query<{
    platform_user_id: string;
    user_login: string;
    user_roles: unknown;
  }>(
    `SELECT platform_user_id, user_login, user_roles
     FROM pm_platform_users
     WHERE platform_user_id = ANY($1::text[])`,
    [peerIds]
  );
  const byId = new Map<string, ScopedActor>();
  for (const row of res.rows) {
    const roles = Array.isArray(row.user_roles)
      ? row.user_roles.filter((r): r is string => typeof r === 'string')
      : [];
    byId.set(row.platform_user_id, { login: row.user_login, roles });
  }
  return peerIds.map((id) => byId.get(id) ?? { login: `__member_${id.slice(0, 8)}`, roles: [] });
}

export async function isProjectVisibleToPeers(
  pool: Pool,
  projectId: string,
  peerActors: readonly ScopedActor[]
): Promise<boolean> {
  for (const peer of peerActors) {
    const access = await checkProjectAccess(pool, peer, projectId);
    if (access !== 'ok') return false;
  }
  return true;
}

export function resolveEffectiveProjectId(
  ctx: BackendAiToolExecutionContext
): { ok: true; projectId: string | null } | { ok: false; error: string } {
  const lockedProjectId =
    ctx.audienceScope?.mode === 'shared' && ctx.audienceScope.projectId
      ? ctx.audienceScope.projectId.trim()
      : null;
  const inputProjectId =
    typeof ctx.input.projectId === 'string' && ctx.input.projectId.trim()
      ? ctx.input.projectId.trim()
      : null;
  if (lockedProjectId && inputProjectId && inputProjectId !== lockedProjectId) {
    return {
      ok: false,
      error: `当前项目群会话仅允许查询本项目（${lockedProjectId}）数据，如需跨项目查询请前往智能体 1v1 私聊或 AI 工作台`,
    };
  }
  if (lockedProjectId) return { ok: true, projectId: lockedProjectId };
  if (inputProjectId) return { ok: true, projectId: inputProjectId };

  const contextProjectId =
    ctx.activeContext?.appId === 'production.management' &&
    ctx.activeContext.context.type === 'production.project'
      ? ctx.activeContext.context.id
      : null;
  return { ok: true, projectId: contextProjectId };
}

export async function handleMilestonesAndHandoffsTool(
  pool: Pool,
  scopedActor: ScopedActor,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  const resolvedProj = resolveEffectiveProjectId(ctx);
  if (!resolvedProj.ok) {
    return { ok: false, summary: resolvedProj.error, clientActions: [] };
  }
  const projectId = resolvedProj.projectId;
  if (!projectId) {
    return {
      ok: false,
      summary: '请指定项目 ID，或在生产管理窗口打开目标项目、在对应项目群中提问',
      clientActions: [],
    };
  }

  if ((await checkProjectAccess(pool, scopedActor, projectId)) !== 'ok') {
    return { ok: false, summary: `项目「${projectId}」不存在或当前账号无权访问`, clientActions: [] };
  }
  const peers = await loadSharedPeerActors(pool, ctx.audienceScope, ctx.actor.userId);
  if (!(await isProjectVisibleToPeers(pool, projectId, peers))) {
    return {
      ok: false,
      summary: `项目「${projectId}」不在当前多人会话全体成员共享可见范围内，请前往该项目专属群或智能体 1v1 私聊查询`,
      clientActions: [],
    };
  }

  const includeDone = ctx.input.includeCompletedMilestones === true;
  const [projRes, milestonesRes, handoffsRes, rejectsRes] = await Promise.all([
    pool.query<{ id: string; code: string; name: string; status: string }>(
      `SELECT id, code, name, status FROM pm_projects WHERE id = $1`,
      [projectId]
    ),
    pool.query<{
      id: string;
      title: string;
      target_date: Date | string;
      done: boolean;
      stage_name: string;
    }>(
      `SELECT m.id, m.title, m.target_date, m.done, st.name AS stage_name
       FROM pm_milestones m
       JOIN pm_stages st ON st.id = m.stage_id
       WHERE m.project_id = $1 AND ($2::boolean = true OR m.done = false)
       ORDER BY m.done ASC, m.target_date ASC
       LIMIT 12`,
      [projectId, includeDone]
    ),
    pool
      .query<{
        id: string;
        title: string;
        from_discipline: string;
        to_discipline: string;
        receiver_name: string;
        status: string;
        decision_note: string;
        created_at: Date | string;
      }>(
        `SELECT id, title, from_discipline, to_discipline, receiver_name, status, decision_note, created_at
         FROM pm_handoffs
         WHERE project_id = $1
         ORDER BY (status = 'sent') DESC, updated_at DESC
         LIMIT 10`,
        [projectId]
      )
      .catch(() => ({ rows: [] })),
    pool
      .query<{
        id: string;
        task_title: string;
        action: string;
        actor_name: string;
        comment: string;
      }>(
        `SELECT r.id, t.title AS task_title, r.action, r.actor_name, r.comment
         FROM pm_task_reviews r
         JOIN pm_tasks t ON t.id = r.task_id
         WHERE r.project_id = $1 AND r.action IN ('check_reject', 'review_reject')
         ORDER BY r.created_at DESC
         LIMIT 6`,
        [projectId]
      )
      .catch(() => ({ rows: [] })),
  ]);

  const proj = projRes.rows[0];
  if (!proj) return { ok: false, summary: `未找到项目 ${projectId}`, clientActions: [] };

  const nowMs = Date.now();
  const items: AiToolResourceListItem[] = [];
  let overdueMilestones = 0;

  for (const ms of milestonesRes.rows) {
    const dateStr =
      ms.target_date instanceof Date
        ? ms.target_date.toISOString().slice(0, 10)
        : String(ms.target_date).slice(0, 10);
    const isLagging = !ms.done && new Date(dateStr).getTime() + 86_400_000 < nowMs;
    if (isLagging) overdueMilestones += 1;
    items.push({
      id: `ms:${ms.id}`,
      title: `[里程碑] ${ms.title}`,
      subtitle: `${ms.stage_name} · 目标日期 ${dateStr}`,
      badge: ms.done ? '已达成' : isLagging ? '里程碑滞后' : '待达成',
      statusTone: ms.done ? 'success' : isLagging ? 'danger' : 'brand',
      appId: 'production.management',
      route: `/projects/${encodeURIComponent(projectId)}`,
    });
  }

  let pendingHandoffs = 0;
  for (const ho of handoffsRes.rows) {
    if (ho.status === 'sent') pendingHandoffs += 1;
    items.push({
      id: `ho:${ho.id}`,
      title: `[提资] ${ho.from_discipline} → ${ho.to_discipline}：${ho.title}`,
      subtitle: `接收人：${ho.receiver_name}${ho.decision_note ? ` · 意见：${ho.decision_note.slice(0, 60)}` : ''}`,
      badge: ho.status === 'sent' ? '待接收确认' : ho.status === 'rejected' ? '已退回修改' : '已接收',
      statusTone: ho.status === 'sent' ? 'warning' : ho.status === 'rejected' ? 'danger' : 'success',
      appId: 'production.management',
      route: `/projects/${encodeURIComponent(projectId)}`,
    });
  }

  for (const rej of rejectsRes.rows) {
    items.push({
      id: `rev:${rej.id}`,
      title: `[校审退回] ${rej.task_title}`,
      subtitle: `${rej.actor_name}：${(rej.comment || '需按意见修改复核').slice(0, 80)}`,
      badge: rej.action === 'check_reject' ? '校核退回' : '审查退回',
      statusTone: 'danger',
      appId: 'production.management',
      route: `/projects/${encodeURIComponent(projectId)}`,
    });
  }

  const summary = `项目「${proj.name}（${proj.code}）」：待达成里程碑 ${milestonesRes.rows.filter((m) => !m.done).length} 项（滞后 ${overdueMilestones} 项），跨专业提资记录 ${handoffsRes.rows.length} 项（待接收 ${pendingHandoffs} 项），近期校审退回 ${rejectsRes.rows.length} 项`;

  return {
    ok: true,
    summary,
    output: {
      renderer: 'resource-list',
      title: `${proj.name} · 里程碑与提资校审节点`,
      summary,
      totalCount: items.length,
      items: items.slice(0, 30),
    },
    clientActions: [],
    data: {
      projectId,
      projectName: proj.name,
      milestoneCount: milestonesRes.rows.length,
      overdueMilestones,
      handoffCount: handoffsRes.rows.length,
      pendingHandoffs,
      reviewRejectCount: rejectsRes.rows.length,
    },
  };
}
