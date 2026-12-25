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
  checkProjectAccess,
  isPrivilegedBusinessRole,
  type ScopedActor,
} from '../auth/scope.js';
import type { ProductionApiConfig } from '../config/env.js';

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
  description: '统计当前用户负责或参与的生产项目数量、任务完成率、各状态任务分布及逾期情况（支持单项目或全盘统计）',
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

export function registerProductionAiToolRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig
): void {
  const hideDemoClause = (alias: string) =>
    config.enterprise ? ` AND ${alias}.code NOT LIKE 'DEMO-%'` : '';

  registerAppAiToolRoutes(app, {
    providerToken: config.providerToken,
    tools: [
      defineBackendAiTool(PM_PROJECTS_QUERY_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const params: unknown[] = [];
        const where: string[] = [buildProjectAuthPredicate(scopedActor, params, 'p')];
        if (config.enterprise) where.push(`p.code NOT LIKE 'DEMO-%'`);

        const q = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
        if (q) {
          params.push(`%${escapeLike(q)}%`);
          const pIdx = `$${params.length}`;
          where.push(`(p.name ILIKE ${pIdx} ESCAPE '\\' OR p.code ILIKE ${pIdx} ESCAPE '\\' OR p.region ILIKE ${pIdx} ESCAPE '\\')`);
        }
        const status = typeof ctx.input.status === 'string' ? ctx.input.status : 'all';
        if (status === '进行中' || status === '已关闭') {
          params.push(status);
          where.push(`p.status = $${params.length}`);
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

        const summary =
          items.length > 0
            ? `共找到 ${items.length} 个授权生产项目`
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
          },
          clientActions: [],
        };
      }),

      defineBackendAiTool(PM_STATS_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const privileged = isPrivilegedBusinessRole(scopedActor.roles);
        const contextProjectId =
          ctx.activeContext?.appId === 'production.management' &&
          ctx.activeContext.context.type === 'production.project'
            ? ctx.activeContext.context.id
            : null;
        const targetProjectId =
          typeof ctx.input.projectId === 'string' && ctx.input.projectId.trim()
            ? ctx.input.projectId.trim()
            : ctx.input.portfolioAll === true
              ? null
              : contextProjectId;

        if (targetProjectId) {
          const access = await checkProjectAccess(pool, scopedActor, targetProjectId);
          if (access !== 'ok') {
            return { ok: false, summary: `项目「${targetProjectId}」不存在或当前账号无权访问`, clientActions: [] };
          }
        }

        const params: unknown[] = [];
        const projPred = buildProjectAuthPredicate(scopedActor, params, 'p');
        const projFilter = targetProjectId
          ? (() => {
              params.push(targetProjectId);
              return ` AND p.id = $${params.length}`;
            })()
          : hideDemoClause('p');

        const projCountRes = await pool.query<{ total: string; active: string }>(
          `SELECT COUNT(*)::text AS total,
                  COUNT(*) FILTER (WHERE p.status = '进行中')::text AS active
           FROM pm_projects p
           WHERE ${projPred}${projFilter}`,
          params
        );

        const taskParams: unknown[] = [];
        const taskProjPred = buildProjectAuthPredicate(scopedActor, taskParams, 'p');
        const taskProjFilter = targetProjectId
          ? (() => {
              taskParams.push(targetProjectId);
              return ` AND p.id = $${taskParams.length}`;
            })()
          : hideDemoClause('p');
        const assigneeFilter =
          privileged || targetProjectId
            ? ''
            : (() => {
                taskParams.push(scopedActor.login);
                return ` AND (t.assignee_login IS NULL OR t.assignee_login = $${taskParams.length})`;
              })();

        const taskBreakdownRes = await pool.query<{
          state: string;
          cnt: string;
          overdue_cnt: string;
        }>(
          `SELECT t.state,
                  COUNT(*)::text AS cnt,
                  COUNT(*) FILTER (WHERE t.state NOT IN ('已完成', '已终止') AND t.due_date < now())::text AS overdue_cnt
           FROM pm_tasks t
           INNER JOIN pm_projects p ON p.id = t.project_id
           WHERE ${taskProjPred}${taskProjFilter}${assigneeFilter}
           GROUP BY t.state
           ORDER BY COUNT(*) DESC`,
          taskParams
        );

        let totalTasks = 0;
        let completedTasks = 0;
        let overdueTasks = 0;
        for (const r of taskBreakdownRes.rows) {
          const c = Number(r.cnt ?? 0) || 0;
          totalTasks += c;
          if (r.state === '已完成') completedTasks += c;
          overdueTasks += Number(r.overdue_cnt ?? 0) || 0;
        }
        const openTasks = Math.max(0, totalTasks - completedTasks);
        const completionPct = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

        const breakdown: AiToolStatsBreakdownItem[] = taskBreakdownRes.rows.map((r) => {
          const c = Number(r.cnt ?? 0) || 0;
          return {
            label: r.state,
            count: c,
            percent: totalTasks > 0 ? Math.round((c / totalTasks) * 1000) / 10 : 0,
          };
        });

        const totalProjects = Number(projCountRes.rows[0]?.total ?? 0);
        const activeProjects = Number(projCountRes.rows[0]?.active ?? 0);
        const scopeTitle = targetProjectId ? `项目 ${targetProjectId}` : '生产项目总览';
        const summary = `${scopeTitle}：在建项目 ${activeProjects}/${totalProjects} 个，任务完成率 ${completionPct}%（待办 ${openTasks} 项，逾期 ${overdueTasks} 项）`;

        return {
          ok: true,
          summary,
          output: {
            renderer: 'stats',
            title: `${scopeTitle} · 进度与任务统计`,
            summary,
            metrics: [
              { label: '在建项目', value: `${activeProjects} 个`, hint: `共 ${totalProjects} 个`, tone: 'brand' },
              { label: '任务完成率', value: `${completionPct}%`, hint: `${completedTasks}/${totalTasks} 项`, tone: 'success' },
              { label: '待推进任务', value: `${openTasks} 项`, tone: 'neutral' },
              { label: '逾期任务', value: `${overdueTasks} 项`, tone: overdueTasks > 0 ? 'danger' : 'neutral' },
            ],
            breakdown,
          },
          clientActions: [],
          data: { totalProjects, activeProjects, totalTasks, completedTasks, openTasks, overdueTasks },
        };
      }),

      defineBackendAiTool(PM_TASKS_QUERY_TOOL, async (ctx): Promise<AiToolExecutionResult> => {
        const scopedActor = await syncAndBuildScopedActor(pool, ctx.actor);
        const privileged = isPrivilegedBusinessRole(scopedActor.roles);
        const params: unknown[] = [];
        const where: string[] = [buildProjectAuthPredicate(scopedActor, params, 'p')];
        if (config.enterprise) where.push(`p.code NOT LIKE 'DEMO-%'`);

        if (!privileged) {
          params.push(scopedActor.login);
          where.push(`(t.assignee_login IS NULL OR t.assignee_login = $${params.length})`);
        }
        const projectId = typeof ctx.input.projectId === 'string' ? ctx.input.projectId.trim() : '';
        if (projectId) {
          params.push(projectId);
          where.push(`p.id = $${params.length}`);
        }
        const q = typeof ctx.input.query === 'string' ? ctx.input.query.trim() : '';
        if (q) {
          params.push(`%${escapeLike(q)}%`);
          where.push(`t.title ILIKE $${params.length} ESCAPE '\\'`);
        }
        if (ctx.input.openOnly !== false) {
          where.push(`t.state NOT IN ('已完成', '已终止')`);
        }
        if (ctx.input.overdueOnly === true) {
          where.push(`t.state NOT IN ('已完成', '已终止') AND t.due_date < now()`);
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

        const nowMs = Date.now();
        const items: AiToolResourceListItem[] = res.rows.map((r) => {
          const dueIso = r.due_date ? (r.due_date instanceof Date ? r.due_date.toISOString() : String(r.due_date)) : null;
          const isOverdue = Boolean(dueIso && new Date(dueIso).getTime() < nowMs && r.state !== '已完成');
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

        const summary =
          items.length > 0 ? `共检索到 ${items.length} 项生产任务` : '未找到匹配条件的生产任务';

        return {
          ok: true,
          summary,
          output: {
            renderer: 'resource-list',
            title: ctx.input.overdueOnly === true ? '逾期生产任务' : '生产任务清单',
            summary,
            totalCount: items.length,
            items,
          },
          clientActions: [],
        };
      }),
    ],
  });
}
