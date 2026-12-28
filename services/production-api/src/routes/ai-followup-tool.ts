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
  tasks: FollowupCommitTaskItem[];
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
      return { ok: false, summary: '催办方案载荷无效或为空', clientActions: [] };
    }
    if ((await checkProjectAccess(pool, scopedActor, payload.projectId)) !== 'ok') {
      return { ok: false, summary: '当前账号对该项目的访问权限已变更', clientActions: [] };
    }

    const projRes = await pool.query<{ id: string; conversation_id: string | null }>(
      `SELECT id, conversation_id FROM pm_projects WHERE id = $1`,
      [payload.projectId]
    );
    let conversationId = projRes.rows[0]?.conversation_id ?? null;
    if (!conversationId) {
      const ensured = await ensureProjectConversation(config, {
        projectId: payload.projectId,
        title: `${payload.projectName} · 协同群`,
        actorUserId: ctx.actor.userId,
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

    const card: MessageCard = {
      kind: 'task_assigned',
      title: `进度催办 · ${payload.projectName}（${payload.tasks.length} 项待推进）`,
      subtitle:
        payload.note || `请相关专业负责人核对以下任务节点并及时更新进度或提交校审`,
      statusLabel: 'PMO 进度提醒',
      statusTone: 'warning',
      fields: payload.tasks.slice(0, 5).map((t) => ({
        label: `${t.discipline} · ${t.assigneeName}`,
        value: `${t.title}${t.dueDate ? `（截止 ${t.dueDate}）` : ''}`.slice(0, 180),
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

    const published = conversationId
      ? await publishWorkflowCard(config, {
          conversationId,
          senderUserId: ctx.actor.userId,
          senderLogin: ctx.actor.login,
          senderRoles: ctx.actor.roles,
          senderDisplayName: ctx.actor.displayName || ctx.actor.login,
          cardKey: `pmo-followup:${payload.projectId}:${randomUUID()}`,
          body: bodyText.slice(0, 3500),
          card,
        })
      : null;

    await pool
      .query(
        `INSERT INTO pm_audit_events (actor_user_id, action, target_type, target_id, outcome, request_id, metadata)
         VALUES ($1::uuid, 'pm.ai.task_followup', 'project', $2, 'success', $3, $4::jsonb)`,
        [
          ctx.actor.userId,
          payload.projectId,
          ctx.requestId,
          JSON.stringify({
            taskCount: payload.tasks.length,
            conversationId,
            deliveredToMessage: Boolean(published?.messageId),
          }),
        ]
      )
      .catch(() => {});

    const summary = published?.messageId
      ? `已向「${payload.projectName} · 协同群」投递 ${payload.tasks.length} 项任务的进度催办卡片`
      : `已记录「${payload.projectName}」${payload.tasks.length} 项任务催办单（当前环境未连接消息网桥，可直接在生产管理查看）`;

    return {
      ok: true,
      summary,
      clientActions: [
        conversationId && published?.messageId
          ? {
              type: 'app.open',
              appId: 'system.message',
              route: `/conversations/${encodeURIComponent(conversationId)}`,
              title: '打开项目协同群查看催办卡',
            }
          : {
              type: 'app.open',
              appId: 'production.management',
              route: `/projects/${encodeURIComponent(payload.projectId)}`,
              title: '打开生产项目管理',
            },
      ],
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
  const note = typeof ctx.input.note === 'string' ? ctx.input.note.trim() : '';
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
    sourceLabel: `[${t.discipline}] ${t.title}`,
    targetLabel: `${t.assigneeName}${t.dueDate ? `（截止 ${t.dueDate}）` : ''}`,
  }));

  const commitPayload: FollowupCommitPayload = {
    projectId: proj.id,
    projectName: proj.name,
    projectCode: proj.code,
    note,
    tasks,
  };

  const title = `项目群催办方案预览 · ${proj.name}`;
  const summary = `将向「${proj.name}（${proj.code}）· 协同群」发送 ${tasks.length} 项${overdueOnly ? '逾期' : '待办'}任务催办提醒卡片`;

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
