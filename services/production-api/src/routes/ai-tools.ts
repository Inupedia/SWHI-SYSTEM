import { defineBackendAiTool, registerAppAiToolRoutes } from '@swhi/service-kit';
import {
  AppAiToolDeclarationSchema,
  type AiToolExecutionResult,
  type AiToolResourceListItem,
  type AiToolStatsBreakdownItem,
  type AppAiToolDeclaration,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import {
  buildProjectAuthPredicate,
  buildSharedPeersProjectAuthPredicate,
  checkProjectAccess,
  isPrivilegedBusinessRole,
  type ScopedActor,
} from '../auth/scope.js';
import type { ProductionApiConfig } from '../config/env.js';
import { queryScopedProductionStats } from '../domain/project-stats.js';
import {
  handleDraftTaskFollowupTool,
  PM_DRAFT_FOLLOWUP_TOOL,
} from './ai-followup-tool.js';
import {
  handleMilestonesAndHandoffsTool,
  isProjectVisibleToPeers,
  loadSharedPeerActors,
  PM_MILESTONES_HANDOFFS_TOOL,
  resolveEffectiveProjectId,
} from './ai-specialist-tools.js';

export const PM_PROJECTS_QUERY_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'production.management.projects_query',
  title: '检索生产工程项目',
  description: '按项目名称、项目编号、状态（进行中/已关闭）或流域地区检索当前用户有权访问的生产项目及阶段进度',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'resource-list',
  inputSchema: {
    properties: {
      query: { type: 'string', description: '项目名称、编号或地区关键词', maxLength: 120 },
      status: {
        type: 'string',
        description: '项目状态过滤',
        enum: ['all', '进行中', '已关闭'],
        default: 'all',
      },
      limit: { type: 'integer', description: '返回条数（1-20）', minimum: 1, maximum: 20, default: 10 },
    },
    required: [],
  },
});

export const PM_STATS_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'production.management.stats',
  title: '生产项目与任务统计',
  description: '统计当前用户负责或参与的生产项目数量、任务完成率（自动排除已终止任务）、各状态任务分布及逾期情况（支持单项目或全盘统计）',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'stats',
  inputSchema: {
    properties: {
      projectId: { type: 'string', description: '可选指定项目 ID（留空时若当前窗口正在查看某项目则统计该项目，否则统计全盘）', maxLength: 80 },
      portfolioAll: { type: 'boolean', description: '是否强制统计用户全部授权项目组合' },
    },
    required: [],
  },
});

export const PM_TASKS_QUERY_TOOL: AppAiToolDeclaration = AppAiToolDeclarationSchema.parse({
  id: 'production.management.tasks_query',
  title: '检索生产任务与校审进度',
  description: '按项目、关键词、是否逾期或未完成状态检索生产设计/校审任务清单及截止日期',
  kind: 'query',
  executionTarget: 'backend',
  resultRenderer: 'resource-list',
  inputSchema: {
    properties: {
      projectId: { type: 'string', description: '限定项目 ID', maxLength: 80 },
      query: { type: 'string', description: '任务名称关键词', maxLength: 120 },
      overdueOnly: { type: 'boolean', description: '仅看已逾期任务' },
      openOnly: { type: 'boolean', description: '仅看未完成任务', default: true },
      limit: { type: 'integer', description: '返回条数（1-25）', minimum: 1, maximum: 25, default: 12 },
    },
    required: [],
  },
});

export const PM_AI_TOOL_DECLARATIONS: readonly AppAiToolDeclaration[] = [
  PM_PROJECTS_QUERY_TOOL,
  PM_STATS_TOOL,
  PM_TASKS_QUERY_TOOL,
  PM_MILESTONES_HANDOFFS_TOOL,
  PM_DRAFT_FOLLOWUP_TOOL,
];

function escapeLike(input: string): string {
  return input.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

async function syncAndBuildScopedActor(
  pool: Pool,
  actor: { userId: string; login: string; roles: string[] }
): Promise<ScopedActor> {
  await pool
    .query(
      `INSERT INTO pm_platform_users (platform_user_id, user_login, user_roles, updated_at)
       VALUES ($1, $2, $3::jsonb, now())
       ON CONFLICT (platform_user_id)
       DO UPDATE SET user_login = EXCLUDED.user_login,
                     user_roles = EXCLUDED.user_roles,
                     updated_at = now()`,
      [actor.userId, actor.login, JSON.stringify(actor.roles)]
    )
    .catch(() => {});
  return { login: actor.login, roles: actor.roles };
}

async function countOmittedPeerRows(pool: Pool, fromSql: string, baseWhere: readonly string[], baseParams: readonly unknown[], peers: readonly ScopedActor[]): Promise<number> {
  if (peers.length === 0) return 0;
  const omitParams = [...baseParams];
  const peerPred = buildSharedPeersProjectAuthPredicate(peers, omitParams, 'p');
  const res = await pool
    .query<{ cnt: string }>(`SELECT COUNT(*)::text AS cnt FROM ${fromSql} WHERE ${baseWhere.join(' AND ')} AND NOT (${peerPred})`, omitParams)
    .catch(() => ({ rows: [] as Array<{ cnt: string }> }));
  return Math.max(0, Number(res.rows[0]?.cnt ?? 0) || 0);
}

export function registerProductionAiToolRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig
): void {
  registerAppAiToolRoutes(app, {
    providerToken: config.providerToken,
    tools: [
      defineBackendAiTool(PM_PROJECTS_QUERY_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const peers = await loadSharedPeerActors(pool, ctx.audienceScope, ctx.actor.userId);
        const lockedProjectId =
          ctx.audienceScope?.mode === 'shared' && ctx.audienceScope.projectId
            ? ctx.audienceScope.projectId.trim()
            : null;

        const params: unknown[] = [];
        const baseWhere: string[] = [buildProjectAuthPredicate(scopedActor, params, 'p')];
        if (config.enterprise && !lockedProjectId) baseWhere.push(`p.code NOT LIKE 'DEMO-%'`);
        if (lockedProjectId) {
          params.push(lockedProjectId);
          baseWhere.push(`p.id = $${params.length}`);
        }

        const q = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
        if (q) {
          params.push(`%${escapeLike(q)}%`);
          const pIdx = `$${params.length}`;
          baseWhere.push(`(p.name ILIKE ${pIdx} ESCAPE '\\' OR p.code ILIKE ${pIdx} ESCAPE '\\' OR p.region ILIKE ${pIdx} ESCAPE '\\')`);
        }
        const status = typeof ctx.input.status === 'string' ? ctx.input.status : 'all';
        if (status === '进行中' || status === '已关闭') {
          params.push(status);
          baseWhere.push(`p.status = $${params.length}`);
        }

        const baseParamSnapshot = [...params];
        const where: string[] = [...baseWhere];
        if (peers.length > 0) {
          where.push(buildSharedPeersProjectAuthPredicate(peers, params, 'p'));
        }
        const limit = typeof ctx.input.limit === 'number' ? Math.min(20, Math.max(1, ctx.input.limit)) : 10;
        params.push(limit);

        const res = await pool.query<{
          id: string;
          code: string;
          name: string;
          status: string;
          lead_name: string;
          region: string;
          stage_name: string | null;
          open_tasks: string;
        }>(
          `SELECT p.id, p.code, p.name, p.status, p.lead_name, p.region,
                  st.name AS stage_name,
                  (SELECT COUNT(*) FROM pm_tasks t WHERE t.project_id = p.id AND t.state NOT IN ('已完成', '已终止'))::text AS open_tasks
           FROM pm_projects p
           LEFT JOIN pm_stages st ON st.id = p.current_stage_id
           WHERE ${where.join(' AND ')}
           ORDER BY p.updated_at DESC
           LIMIT $${params.length}`,
          params
        );

        const omittedPrivateCount = await countOmittedPeerRows(
          pool,
          'pm_projects p',
          baseWhere,
          baseParamSnapshot,
          peers
        );

        const items: AiToolResourceListItem[] = res.rows.map((row) => ({
          id: row.id,
          title: `${row.name}（${row.code}）`,
          subtitle: [
            row.stage_name ? `当前阶段：${row.stage_name}` : null,
            `负责人：${row.lead_name}`,
            `待办任务 ${row.open_tasks} 项`,
          ]
            .filter(Boolean)
            .join(' · '),
          badge: row.status,
          statusTone: row.status === '进行中' ? 'brand' : 'neutral',
          appId: 'production.management',
          route: `/projects/${encodeURIComponent(row.id)}`,
        }));

        const omitSuffix =
          omittedPrivateCount > 0
            ? `（已过滤 ${omittedPrivateCount} 个非全群共享项目，如需全盘项目请转 1v1 私聊）`
            : '';
        const summary =
          items.length > 0
            ? `共找到 ${items.length} 个可见生产项目${omitSuffix}`
            : omittedPrivateCount > 0
              ? `匹配到的 ${omittedPrivateCount} 个项目不在当前会话全员可见范围内，请前往智能体 1v1 私聊或 AI 工作台查看`
              : `未找到匹配${q ? `「${q}」的` : ''}授权生产项目`;

        return {
          ok: true,
          summary,
          output: {
            renderer: 'resource-list',
            title: q ? `项目检索 · ${q}` : '授权生产项目',
            summary,
            totalCount: items.length,
            items,
            ...(omittedPrivateCount > 0 ? { omittedPrivateCount } : {}),
          },
          clientActions: [],
        };
      }),

      defineBackendAiTool(PM_STATS_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const peers = await loadSharedPeerActors(pool, ctx.audienceScope, ctx.actor.userId);
        const lockedProjectId =
          ctx.audienceScope?.mode === 'shared' && ctx.audienceScope.projectId
            ? ctx.audienceScope.projectId.trim()
            : null;
        if (lockedProjectId && ctx.input.portfolioAll === true) {
          return {
            ok: false,
            summary: '当前项目群会话仅允许统计本项目进度，如需跨项目全盘统计请前往智能体 1v1 私聊或 AI 工作台',
            clientActions: [],
          };
        }

        const resolvedProj = resolveEffectiveProjectId(ctx);
        if (!resolvedProj.ok) {
          return { ok: false, summary: resolvedProj.error, clientActions: [] };
        }
        const targetProjectId =
          ctx.input.portfolioAll === true && !lockedProjectId ? null : resolvedProj.projectId;

        let allowedProjectIds: string[] | null = null;
        if (targetProjectId) {
          const access = await checkProjectAccess(pool, scopedActor, targetProjectId);
          if (access !== 'ok') {
            return { ok: false, summary: `项目「${targetProjectId}」不存在或当前账号无权访问`, clientActions: [] };
          }
          if (peers.length > 0 && !(await isProjectVisibleToPeers(pool, targetProjectId, peers))) {
            return {
              ok: false,
              summary: `项目「${targetProjectId}」不在当前多人会话全员共享可见范围内，请前往智能体 1v1 私聊查询`,
              clientActions: [],
            };
          }
          allowedProjectIds = [targetProjectId];
        } else if (peers.length > 0) {
          const pParams: unknown[] = [];
          const pPred = buildProjectAuthPredicate(scopedActor, pParams, 'p');
          const peerPred = buildSharedPeersProjectAuthPredicate(peers, pParams, 'p');
          const candProjRes = await pool.query<{ id: string }>(
            `SELECT p.id FROM pm_projects p WHERE ${pPred} AND ${peerPred}${config.enterprise ? " AND p.code NOT LIKE 'DEMO-%'" : ''}`,
            pParams
          );
          allowedProjectIds = candProjRes.rows.map((r) => r.id);
        }

        const stats = await queryScopedProductionStats({
          pool,
          scopedActor,
          enterprise: Boolean(config.enterprise),
          allowedProjectIds,
        });

        const totalAllRows = stats.activeTaskCount + stats.terminatedTaskCount;
        const breakdown: AiToolStatsBreakdownItem[] = stats.breakdown.map((r) => ({
          label: r.state === '已终止' ? '已终止（不计入完成率分母）' : r.state,
          count: r.count,
          percent:
            r.state === '已终止'
              ? totalAllRows > 0
                ? Math.round((r.count / totalAllRows) * 1000) / 10
                : 0
              : stats.activeTaskCount > 0
                ? Math.round((r.count / stats.activeTaskCount) * 1000) / 10
                : 0,
        }));

        const asOf = new Date().toISOString();
        const scopeTitle = targetProjectId ? `项目 ${targetProjectId}` : peers.length > 0 ? '会话共享可见项目' : '生产项目总览';
        const rateValueLabel =
          stats.completionRatePct === null ? '无任务' : `${stats.completionRatePct}%`;
        const terminatedHint =
          stats.terminatedTaskCount > 0 ? `，另已排除已终止任务 ${stats.terminatedTaskCount} 项` : '';
        const summary = `${scopeTitle}（全量精确统计）：在建项目 ${stats.activeProjects}/${stats.totalProjects} 个，有效任务完成率 ${rateValueLabel}（已完成 ${stats.completedTaskCount}/${stats.activeTaskCount} 项，待办 ${stats.openTaskCount} 项，逾期 ${stats.overdueTaskCount} 项${terminatedHint}）`;

        return {
          ok: true,
          summary,
          output: {
            renderer: 'stats',
            title: `${scopeTitle} · 进度与任务统计`,
            summary,
            scopeLabel: scopeTitle,
            completeness: 'exact',
            sampledCount: stats.activeTaskCount + stats.terminatedTaskCount,
            totalCount: stats.activeTaskCount + stats.terminatedTaskCount,
            asOf,
            ...(stats.terminatedTaskCount > 0
              ? { note: `与业务系统口径一致：${stats.terminatedTaskCount} 项「已终止」任务不计入完成率分母与待办数` }
              : {}),
            metrics: [
              { label: '在建项目', value: `${stats.activeProjects} 个`, hint: `共 ${stats.totalProjects} 个`, tone: 'brand' },
              {
                label: '任务完成率',
                value: rateValueLabel,
                hint:
                  stats.completionRatePct === null
                    ? '暂无有效任务'
                    : `${stats.completedTaskCount}/${stats.activeTaskCount} 有效项`,
                tone: stats.completionRatePct === null ? 'neutral' : 'success',
              },
              { label: '待推进任务', value: `${stats.openTaskCount} 项`, tone: 'neutral' },
              { label: '逾期任务', value: `${stats.overdueTaskCount} 项`, tone: stats.overdueTaskCount > 0 ? 'danger' : 'neutral' },
            ],
            breakdown,
          },
          clientActions: [],
          data: {
            scopeLabel: scopeTitle,
            completeness: 'exact',
            asOf,
            totalProjects: stats.totalProjects,
            activeProjects: stats.activeProjects,
            activeTasks: stats.activeTaskCount,
            completedTasks: stats.completedTaskCount,
            terminatedTasks: stats.terminatedTaskCount,
            openTasks: stats.openTaskCount,
            overdueTasks: stats.overdueTaskCount,
            completionRatePct: stats.completionRatePct,
            completionRateLabel: stats.completionRateLabel,
          },
        };
      }),

      defineBackendAiTool(PM_TASKS_QUERY_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const peers = await loadSharedPeerActors(pool, ctx.audienceScope, ctx.actor.userId);
        const privileged = isPrivilegedBusinessRole(scopedActor.roles);
        const resolvedProj = resolveEffectiveProjectId(ctx);
        if (!resolvedProj.ok) {
          return { ok: false, summary: resolvedProj.error, clientActions: [] };
        }
        const effectiveProjectId =
          typeof ctx.input.projectId === 'string' && ctx.input.projectId.trim()
            ? resolvedProj.projectId
            : ctx.audienceScope?.mode === 'shared' && ctx.audienceScope.projectId
              ? ctx.audienceScope.projectId.trim()
              : null;

        const params: unknown[] = [];
        const baseWhere: string[] = [buildProjectAuthPredicate(scopedActor, params, 'p')];
        if (config.enterprise && !effectiveProjectId) baseWhere.push(`p.code NOT LIKE 'DEMO-%'`);

        if (!privileged && !effectiveProjectId) {
          params.push(scopedActor.login);
          baseWhere.push(`(t.assignee_login IS NULL OR t.assignee_login = $${params.length})`);
        }
        if (effectiveProjectId) {
          params.push(effectiveProjectId);
          baseWhere.push(`p.id = $${params.length}`);
        }
        const q = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
        if (q) {
          params.push(`%${escapeLike(q)}%`);
          baseWhere.push(`t.title ILIKE $${params.length} ESCAPE '\\'`);
        }
        if (ctx.input.openOnly !== false) {
          baseWhere.push(`t.state NOT IN ('已完成', '已终止')`);
        }
        if (ctx.input.overdueOnly === true) {
          baseWhere.push(`t.state NOT IN ('已完成', '已终止') AND t.due_date < now()`);
        }

        const baseTaskParams = [...params];
        const where: string[] = [...baseWhere];
        if (peers.length > 0) {
          where.push(buildSharedPeersProjectAuthPredicate(peers, params, 'p'));
        }
        const limit = typeof ctx.input.limit === 'number' ? Math.min(25, Math.max(1, ctx.input.limit)) : 12;
        params.push(limit);

        const res = await pool.query<{
          id: string;
          project_id: string;
          project_name: string;
          stage_name: string;
          title: string;
          state: string;
          due_date: Date | string | null;
        }>(
          `SELECT t.id, t.project_id, p.name AS project_name, st.name AS stage_name,
                  t.title, t.state, t.due_date
           FROM pm_tasks t
           INNER JOIN pm_projects p ON p.id = t.project_id
           INNER JOIN pm_stages st ON st.id = t.stage_id
           WHERE ${where.join(' AND ')}
           ORDER BY t.due_date ASC NULLS LAST
           LIMIT $${params.length}`,
          params
        );

        const omittedPrivateCount = await countOmittedPeerRows(
          pool,
          'pm_tasks t INNER JOIN pm_projects p ON p.id = t.project_id',
          baseWhere,
          baseTaskParams,
          peers
        );

        const nowMs = Date.now();
        const items: AiToolResourceListItem[] = res.rows.map((r) => {
          const dueIso = r.due_date ? (r.due_date instanceof Date ? r.due_date.toISOString() : String(r.due_date)) : null;
          const isOverdue = Boolean(dueIso && new Date(dueIso).getTime() < nowMs && r.state !== '已完成' && r.state !== '已终止');
          return {
            id: r.id,
            title: r.title,
            subtitle: [r.project_name, r.stage_name, dueIso ? `截止 ${dueIso.slice(0, 10)}` : null]
              .filter(Boolean)
              .join(' · '),
            badge: isOverdue ? '已逾期' : r.state,
            statusTone: isOverdue ? 'danger' : r.state === '已完成' ? 'success' : 'brand',
            appId: 'production.management',
            route: `/projects/${encodeURIComponent(r.project_id)}`,
          };
        });

        const omitSuffix =
          omittedPrivateCount > 0 ? `（另有 ${omittedPrivateCount} 项非共享项目任务未在群聊公开）` : '';
        const summary =
          items.length > 0
            ? `共检索到 ${items.length} 项生产任务${omitSuffix}`
            : omittedPrivateCount > 0
              ? `匹配到的任务所属项目不在当前会话全员共享范围内，请前往智能体 1v1 私聊查询`
              : '未找到匹配条件的生产任务';

        return {
          ok: true,
          summary,
          output: {
            renderer: 'resource-list',
            title: ctx.input.overdueOnly === true ? '逾期生产任务' : '生产任务清单',
            summary,
            totalCount: items.length,
            items,
            ...(omittedPrivateCount > 0 ? { omittedPrivateCount } : {}),
          },
          clientActions: [],
        };
      }),

      defineBackendAiTool(PM_MILESTONES_HANDOFFS_TOOL, async (ctx) => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        return handleMilestonesAndHandoffsTool(pool, scopedActor, ctx);
      }),

      defineBackendAiTool(PM_DRAFT_FOLLOWUP_TOOL, async (ctx) => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        return handleDraftTaskFollowupTool(pool, config, scopedActor, ctx);
      }),
    ],
  });
}
