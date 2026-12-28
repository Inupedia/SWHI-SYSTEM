import { randomUUID } from 'node:crypto';
import type { BackendAiToolExecutionContext } from '@swhi/service-kit';
import {
  AppAiToolDeclarationSchema,
  type AiToolExecutionResult,
  type AiToolMutationChangeItem,
  type AppAiToolDeclaration,
  type MessageCard,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import { checkProjectAccess, type ScopedActor } from '../auth/scope.js';
import type { ProductionApiConfig } from '../config/env.js';
import { ensureProjectConversation, publishWorkflowCard } from '../message-bridge/client.js';
import {
  isProjectVisibleToPeers,
  loadSharedPeerActors,
  resolveEffectiveProjectId,
} from './ai-specialist-tools.js';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export const PM_DRAFT_FOLLOWUP_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'production.management.draft_task_followup',
  title: '生成逾期任务催办提醒并投递项目群',
  description:
    '针对指定生产项目的逾期或待办任务生成结构化 PMO 进度催办单预览（列出责任人、专业、截止日期与催办说明），经用户点击确认后投递至该项目协同群',
  kind: 'mutation',
  executionTarget: 'backend',
  resultRenderer: 'mutation-plan',
  inputSchema: {
    properties: {
      projectId: {
        type: 'string',
        description: '目标项目 ID（留空时取当前项目群或活动窗口项目上下文）',
        maxLength: 80,
      },
      overdueOnly: {
        type: 'boolean',
        description: '是否仅催办已逾期任务（默认 true；若无逾期任务可设为 false 催办临近待办）',
        default: true,
      },
      note: {
        type: 'string',
        description: '可选催办协调说明（如节点要求或跨专业配合提示）',
        maxLength: 400,
      },
    },
    required: [],
  },
});

interface FollowupCommitTaskItem {
  id: string;
  title: string;
  discipline: string;
  assigneeName: string;
  dueDate: string | null;
  overdue: boolean;
}

interface FollowupCommitPayload {
  projectId: string;
  projectName: string;
  projectCode: string;
  note: string;
  idempotencyKey: string;
  memberUserIds?: string[];
  _planId?: string;
  tasks: FollowupCommitTaskItem[];
}

function truncateCardText(input: string, maxChars: number): string {
  const clean = input.trim();
  if (clean.length <= maxChars) return clean;
  return `${clean.slice(0, Math.max(1, maxChars - 1))}…`;
}

async function resolveProjectMemberUserIds(
  pool: Pool,
  projectId: string,
  actorUserId: string,
  extraMemberIds?: readonly string[]
): Promise<string[]> {
  const ids = new Set<string>();
  if (UUID_RE.test(actorUserId)) ids.add(actorUserId);
  for (const id of extraMemberIds ?? []) {
    if (UUID_RE.test(id)) ids.add(id);
  }
  try {
    const res = await pool.query<{ uid: string | null }>(
      `SELECT DISTINCT uid
       FROM (
         SELECT m.user_id::text AS uid
         FROM pm_project_memberships m
         WHERE m.project_id = $1 AND m.active = true AND m.user_id IS NOT NULL
         UNION
         SELECT p.created_by_user_id::text AS uid
         FROM pm_projects p
         WHERE p.id = $1 AND p.created_by_user_id IS NOT NULL
         UNION
         SELECT s.user_id::text AS uid
         FROM pm_business_sessions s
         WHERE s.user_login IN (
           SELECT m2.user_login FROM pm_project_memberships m2 WHERE m2.project_id = $1 AND m2.active = true
           UNION
           SELECT p2.lead_id FROM pm_projects p2 WHERE p2.id = $1 AND p2.lead_id IS NOT NULL
           UNION
           SELECT t.assignee_login FROM pm_tasks t WHERE t.project_id = $1 AND t.assignee_login IS NOT NULL
         )
       ) candidates
       WHERE uid IS NOT NULL`,
      [projectId]
    );
    for (const row of res.rows) {
      if (row.uid && UUID_RE.test(row.uid)) ids.add(row.uid);
    }
  } catch {
    // Graceful fallback when mock pools do not implement full membership join tables
  }
  return Array.from(ids);
}

export async function handleDraftTaskFollowupTool(
  pool: Pool,
  config: ProductionApiConfig,
  scopedActor: ScopedActor,
  ctx: BackendAiToolExecutionContext
): Promise<AiToolExecutionResult> {
  if (ctx.phase === 'commit') {
    const payload = ctx.input as unknown as FollowupCommitPayload;
    if (!payload?.projectId || !Array.isArray(payload.tasks) || payload.tasks.length === 0) {
      return {
        ok: false,
        executionStatus: 'failed',
        summary: '催办方案载荷无效或为空',
        clientActions: [],
      };
    }
    if (!config.messageApi) {
      return {
        ok: false,
        executionStatus: 'failed',
        summary: '当前环境未启用即时通讯服务网桥（message-api），催办卡片无法送达项目群',
        clientActions: [],
      };
    }
    if ((await checkProjectAccess(pool, scopedActor, payload.projectId)) !== 'ok') {
      return {
        ok: false,
        executionStatus: 'failed',
        summary: '当前账号对该项目的访问权限已变更，催办未发送',
        clientActions: [],
      };
    }

    const projRes = await pool.query<{ id: string; conversation_id: string | null }>(
      `SELECT id, conversation_id FROM pm_projects WHERE id = $1`,
      [payload.projectId]
    );
    let conversationId = projRes.rows[0]?.conversation_id ?? null;
    if (!conversationId) {
      const memberUserIds = await resolveProjectMemberUserIds(
        pool,
        payload.projectId,
        ctx.actor.userId,
        payload.memberUserIds
      );
      const ensured = await ensureProjectConversation(config, {
        projectId: payload.projectId,
        title: truncateCardText(`${payload.projectName} · 协同群`, 150),
        actorUserId: ctx.actor.userId,
        memberUserIds,
      });
      conversationId = ensured?.conversationId ?? null;
      if (conversationId) {
        await pool
          .query(`UPDATE pm_projects SET conversation_id = $2 WHERE id = $1`, [
            payload.projectId,
            conversationId,
          ])
          .catch(() => {});
      }
    }

    if (!conversationId) {
      await pool
        .query(
          `INSERT INTO pm_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
           VALUES ($1::uuid, 'pm.ai.task_followup', 'project', $2, 'failure', $3, $4::jsonb)`,
          [
            ctx.actor.userId,
            payload.projectId,
            ctx.requestId,
            JSON.stringify({ reason: 'CONVERSATION_UNAVAILABLE', taskCount: payload.tasks.length }),
          ]
        )
        .catch(() => {});
      return {
        ok: false,
        executionStatus: 'failed',
        summary: `未能建立或连接「${payload.projectName}」项目协同群，催办卡片未送达，请稍后重试`,
        clientActions: [],
      };
    }

    const rawSubtitle =
      payload.note?.trim() || '请相关专业负责人核对以下任务节点并及时更新进度或提交校审';
    const card: MessageCard = {
      kind: 'task_assigned',
      title: truncateCardText(
        `进度催办 · ${payload.projectName}（${payload.tasks.length} 项待推进）`,
        150
      ),
      subtitle: truncateCardText(rawSubtitle, 220),
      statusLabel: 'PMO 进度提醒',
      statusTone: 'warning',
      fields: payload.tasks.slice(0, 5).map((t) => ({
        label: truncateCardText(`${t.discipline} · ${t.assigneeName}`, 38),
        value: truncateCardText(
          `${t.title}${t.dueDate ? `（截止 ${t.dueDate}）` : ''}`,
          180
        ),
      })),
      actions: [
        {
          id: 'open-pm-project',
          label: '打开生产项目看板',
          kind: 'open_app',
          appId: 'production.management',
          route: `/projects/${encodeURIComponent(payload.projectId)}`,
          primary: true,
        },
      ],
    };

    const lines = payload.tasks.map(
      (t, idx) =>
        `${idx + 1}. [${t.discipline}] ${t.title} — 责任人：${t.assigneeName}${t.dueDate ? `（截止 ${t.dueDate}${t.overdue ? ' · 已逾期' : ''}）` : ''}`
    );
    const bodyText = `【项目进度催办】${payload.projectName}（${payload.projectCode}）\n${payload.note ? `说明：${payload.note}\n` : ''}${lines.join('\n')}`;
    const stableCardKey =
      (typeof payload.idempotencyKey === 'string' && payload.idempotencyKey.trim()) ||
      `pmo-followup:${payload.projectId}:${payload._planId ?? 'plan'}`;

    const published = await publishWorkflowCard(config, {
      conversationId,
      senderUserId: ctx.actor.userId,
      senderLogin: ctx.actor.login,
      senderRoles: ctx.actor.roles,
      senderDisplayName: ctx.actor.displayName || ctx.actor.login,
      cardKey: stableCardKey.slice(0, 150),
      body: bodyText.slice(0, 3500),
      card,
    });

    const deliveredMessageId =
      published?.messageId && UUID_RE.test(published.messageId) ? published.messageId : null;

    await pool
      .query(
        `INSERT INTO pm_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1::uuid, 'pm.ai.task_followup', 'project', $2, $3, $4, $5::jsonb)`,
        [
          ctx.actor.userId,
          payload.projectId,
          deliveredMessageId ? 'success' : 'failure',
          ctx.requestId,
          JSON.stringify({
            taskCount: payload.tasks.length,
            conversationId,
            messageId: deliveredMessageId,
            cardKey: stableCardKey,
          }),
        ]
      )
      .catch(() => {});

    if (!deliveredMessageId) {
      return {
        ok: false,
        executionStatus: 'failed',
        summary: `向「${payload.projectName} · 协同群」投递催办卡片失败（未收到消息送达回执），请稍后点击重试`,
        clientActions: [],
      };
    }

    return {
      ok: true,
      executionStatus: 'succeeded',
      summary: `已向「${payload.projectName} · 协同群」成功送达 ${payload.tasks.length} 项任务的进度催办卡片（消息回执 ${deliveredMessageId.slice(0, 8)}）`,
      data: {
        conversationId,
        messageId: deliveredMessageId,
        cardKey: stableCardKey,
      },
      clientActions: [
        {
          type: 'app.open',
          appId: 'system.message',
          route: `/conversations/${encodeURIComponent(conversationId)}`,
          title: '打开项目协同群查看催办卡',
        },
      ],
    };
  }

  if (!config.messageApi) {
    return {
      ok: false,
      summary: '当前环境未启用即时通讯服务网桥（message-api），暂无法向项目协同群投递催办卡片',
      clientActions: [],
    };
  }

  const resolvedProj = resolveEffectiveProjectId(ctx);
  if (!resolvedProj.ok) {
    return { ok: false, summary: resolvedProj.error, clientActions: [] };
  }
  const projectId = resolvedProj.projectId;
  if (!projectId) {
    return {
      ok: false,
      summary: '发起进度催办请明确指定目标项目，或在生产管理打开项目后发起',
      clientActions: [],
    };
  }
  if ((await checkProjectAccess(pool, scopedActor, projectId)) !== 'ok') {
    return { ok: false, summary: `项目「${projectId}」不存在或无权操作`, clientActions: [] };
  }
  const peers = await loadSharedPeerActors(pool, ctx.audienceScope, ctx.actor.userId);
  if (!(await isProjectVisibleToPeers(pool, projectId, peers))) {
    return {
      ok: false,
      summary: `项目「${projectId}」不在当前多人会话共享范围内，请在该项目协同群或 1v1 私聊发起催办`,
      clientActions: [],
    };
  }

  const projRes = await pool.query<{ id: string; code: string; name: string }>(
    `SELECT id, code, name FROM pm_projects WHERE id = $1`,
    [projectId]
  );
  const proj = projRes.rows[0];
  if (!proj) return { ok: false, summary: `未找到项目 ${projectId}`, clientActions: [] };

  const overdueOnly = ctx.input.overdueOnly !== false;
  const note = typeof ctx.input.note === 'string' ? ctx.input.note.trim().slice(0, 400) : '';
  const tasksRes = await pool.query<{
    id: string;
    title: string;
    discipline: string;
    assignee_name: string;
    due_date: Date | string | null;
  }>(
    `SELECT id, title, discipline, assignee_name, due_date
     FROM pm_tasks
     WHERE project_id = $1
       AND state NOT IN ('已完成', '已终止')
       AND ($2::boolean = false OR due_date < now())
     ORDER BY due_date ASC NULLS LAST
     LIMIT 12`,
    [projectId, overdueOnly]
  );

  if (tasksRes.rows.length === 0) {
    return {
      ok: true,
      summary: overdueOnly
        ? `项目「${proj.name}」当前没有逾期未完成任务，无需发起逾期催办`
        : `项目「${proj.name}」当前没有待办任务`,
      clientActions: [],
    };
  }

  const nowMs = Date.now();
  const tasks: FollowupCommitTaskItem[] = tasksRes.rows.map((r) => {
    const dueIso = r.due_date
      ? r.due_date instanceof Date
        ? r.due_date.toISOString()
        : String(r.due_date)
      : null;
    const dueDate = dueIso ? dueIso.slice(0, 10) : null;
    const overdue = Boolean(dueIso && new Date(dueIso).getTime() < nowMs);
    return {
      id: r.id,
      title: r.title,
      discipline: r.discipline,
      assigneeName: r.assignee_name,
      dueDate,
      overdue,
    };
  });

  const changes: AiToolMutationChangeItem[] = tasks.map((t) => ({
    action: t.overdue ? '逾期催办' : '进度提醒',
    sourceLabel: truncateCardText(`[${t.discipline}] ${t.title}`, 230),
    targetLabel: truncateCardText(
      `${t.assigneeName}${t.dueDate ? `（截止 ${t.dueDate}）` : ''}`,
      230
    ),
  }));

  const memberUserIds = await resolveProjectMemberUserIds(
    pool,
    proj.id,
    ctx.actor.userId,
    ctx.audienceScope?.memberUserIds
  );
  const planKey = randomUUID();
  const commitPayload: FollowupCommitPayload = {
    projectId: proj.id,
    projectName: proj.name,
    projectCode: proj.code,
    note,
    idempotencyKey: `pmo-followup:${proj.id}:${planKey}`,
    memberUserIds,
    tasks,
  };

  const title = truncateCardText(`项目群催办方案预览 · ${proj.name}`, 115);
  const summary = truncateCardText(
    `将向「${proj.name}（${proj.code}）· 协同群」发送 ${tasks.length} 项${overdueOnly ? '逾期' : '待办'}任务催办提醒卡片`,
    380
  );

  return {
    ok: true,
    summary,
    output: {
      renderer: 'mutation-plan',
      title,
      summary,
      appId: 'production.management',
      toolId: 'production.management.draft_task_followup',
      confirmLabel: '确认发送至项目群',
      riskTone: 'warning',
      totalAffected: tasks.length,
      changes,
      commitPayload: commitPayload as unknown as Record<string, unknown>,
    },
    clientActions: [],
  };
}
