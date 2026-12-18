import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import type { ProductionApiConfig } from '../config/env.js';
import { sendError, timingSafeEqualString } from '../auth/session.js';
import {
  buildProjectAuthPredicate,
  isPrivilegedBusinessRole,
  type ScopedActor,
} from '../auth/scope.js';
import {
  ApiErrorEnvelopeSchema,
  ProviderTodosBodySchema,
  ProviderTodosResponseSchema,
  ProviderWidgetSummaryBodySchema,
  WidgetMetricDataSchema,
  WidgetProgressDataSchema,
} from '../schemas.js';

function requireProviderToken(
  request: FastifyRequest,
  reply: FastifyReply,
  config: ProductionApiConfig
): boolean {
  const auth = request.headers.authorization;
  if (!auth || !auth.startsWith('Bearer ')) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Missing Bearer provider token', request.id);
    return false;
  }
  const token = auth.slice('Bearer '.length);
  if (!timingSafeEqualString(token, config.providerToken)) {
    sendError(reply, 401, 'UNAUTHORIZED_PROVIDER', 'Invalid Bearer provider token', request.id);
    return false;
  }
  return true;
}

interface ProviderActorInput {
  userId?: string;
  userLogin?: string;
  userRoles?: string[];
}

async function resolveProviderActor(
  pool: Pool,
  body: ProviderActorInput
): Promise<ScopedActor | null> {
  const userId = body.userId?.trim() || null;
  const bodyLogin = body.userLogin?.trim() || null;
  const bodyRoles = Array.isArray(body.userRoles) ? body.userRoles : null;

  if (bodyLogin) {
    const roles = bodyRoles ?? [];
    if (userId) {
      await pool
        .query(
          `INSERT INTO pm_platform_users (platform_user_id, user_login, user_roles, updated_at)
           VALUES ($1, $2, $3::jsonb, now())
           ON CONFLICT (platform_user_id)
           DO UPDATE SET user_login = EXCLUDED.user_login,
                         user_roles = EXCLUDED.user_roles,
                         updated_at = now()`,
          [userId, bodyLogin, JSON.stringify(roles)]
        )
        .catch(() => {});
    }
    return { login: bodyLogin, roles };
  }

  if (userId) {
    const res = await pool.query<{ user_login: string; user_roles: string[] }>(
      `SELECT user_login, user_roles FROM pm_platform_users WHERE platform_user_id = $1`,
      [userId]
    );
    const row = res.rows[0];
    if (row) {
      return {
        login: row.user_login,
        roles: Array.isArray(row.user_roles) ? row.user_roles : [],
      };
    }
  }

  return null;
}

/**
 * ADR-012 Remote Provider Gateway endpoints called by @swhi/platform-api.
 * Delivers user-scoped live Production Management PostgreSQL metrics & actionable todos even when Production Management iframe is closed or unloaded.
 * Fail-closed: unknown/unscoped user identity receives 0 / [] rather than global enterprise totals.
 */
export function registerProviderRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/internal/providers/widget-summary',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal widget summary provider',
        operationId: 'getInternalWidgetSummary',
        body: ProviderWidgetSummaryBodySchema,
        response: {
          200: WidgetMetricDataSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveProviderActor(pool, request.body);
      if (!actor) {
        return reply.code(200).send({
          kind: 'metric',
          headline: '在建生产项目',
          value: '0',
          unit: '项',
          delta: '暂无已授权项目',
          status: 'neutral',
          updatedAt: new Date().toISOString(),
        });
      }

      const privileged = isPrivilegedBusinessRole(actor.roles);
      const params: unknown[] = [];
      const projPredicate = buildProjectAuthPredicate(actor, params, 'p');
      const enterpriseDemoGuard = config.enterprise ? ` AND p.code NOT LIKE 'DEMO-%'` : '';

      const stats = await pool.query<{
        active_projects: string;
        overdue_tasks: string;
        open_tasks: string;
      }>(
        `SELECT
           (SELECT COUNT(*) FROM pm_projects p WHERE ${projPredicate}${enterpriseDemoGuard} AND p.status = '进行中')::text AS active_projects,
           (SELECT COUNT(*) FROM pm_tasks t JOIN pm_projects p ON p.id = t.project_id
            WHERE ${projPredicate}${enterpriseDemoGuard} AND t.state NOT IN ('已完成', '已终止') AND t.due_date < now()
            ${privileged ? '' : `AND (t.assignee_login IS NULL OR t.assignee_login = $1)`})::text AS overdue_tasks,
           (SELECT COUNT(*) FROM pm_tasks t JOIN pm_projects p ON p.id = t.project_id
            WHERE ${projPredicate}${enterpriseDemoGuard} AND t.state NOT IN ('已完成', '已终止')
            ${privileged ? '' : `AND (t.assignee_login IS NULL OR t.assignee_login = $1)`})::text AS open_tasks`,
        params
      );

      const activeProjects = Number(stats.rows[0]?.active_projects ?? 0);
      const overdueTasks = Number(stats.rows[0]?.overdue_tasks ?? 0);
      const openTasks = Number(stats.rows[0]?.open_tasks ?? 0);

      return reply.code(200).send({
        kind: 'metric',
        headline: '在建生产项目',
        value: String(activeProjects),
        unit: '项',
        delta:
          overdueTasks > 0
            ? `${overdueTasks} 项逾期 / ${openTasks} 待办`
            : `${openTasks} 项待办正常`,
        status: overdueTasks > 0 ? 'warning' : activeProjects > 0 ? 'positive' : 'neutral',
        secondaryMetrics: [
          { label: '进行中待办', value: `${openTasks} 项`, tone: 'neutral' },
          { label: '逾期提醒', value: `${overdueTasks} 项`, tone: overdueTasks > 0 ? 'warning' : 'positive' },
        ],
        action: { appId: config.appId, route: '/projects' },
        updatedAt: new Date().toISOString(),
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/providers/widget-project-progress',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal project progress widget provider (supports per-project multi-instance config)',
        operationId: 'getInternalProjectProgressWidget',
        body: ProviderWidgetSummaryBodySchema,
        response: {
          200: WidgetProgressDataSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const actor = await resolveProviderActor(pool, request.body);
      const nowIso = new Date().toISOString();
      if (!actor) {
        return reply.code(200).send({
          kind: 'progress',
          heading: '项目进度',
          subject: '暂无已授权项目',
          percent: 0,
          overdueCount: 0,
          status: 'neutral',
          breakdown: [],
          milestones: [],
          updatedAt: nowIso,
        });
      }

      const rawProjectId =
        typeof request.body.config?.projectId === 'string'
          ? request.body.config.projectId.trim()
          : '';
      const enterpriseDemoGuard = config.enterprise ? ` AND p.code NOT LIKE 'DEMO-%'` : '';
      const nowMs = Date.now();

      // Single-project multi-instance mode (strictly scoped by buildProjectAuthPredicate)
      if (rawProjectId) {
        const projParams: unknown[] = [];
        const projPredicate = buildProjectAuthPredicate(actor, projParams, 'p');
        projParams.push(rawProjectId);
        const projIdx = projParams.length;

        const projRes = await pool.query<{
          id: string;
          name: string;
          status: string;
          stage_name: string | null;
        }>(
          `SELECT p.id, p.name, p.status, st.name AS stage_name
           FROM pm_projects p
           LEFT JOIN pm_stages st ON st.id = p.current_stage_id
           WHERE ${projPredicate}${enterpriseDemoGuard} AND (p.id = $${projIdx} OR p.code = $${projIdx})
           LIMIT 1`,
          projParams
        );

        const project = projRes.rows[0];
        if (!project) {
          return reply.code(200).send({
            kind: 'progress',
            heading: '项目进度',
            subject: '未找到或无权访问该项目',
            percent: 0,
            summary: '请检查项目编号或确认项目成员权限',
            overdueCount: 0,
            status: 'neutral',
            breakdown: [],
            milestones: [],
            updatedAt: nowIso,
          });
        }

        const [discRes, msRes] = await Promise.all([
          pool.query<{
            discipline: string;
            total: string;
            done: string;
            overdue: string;
          }>(
            `SELECT t.discipline,
                    COUNT(*)::text AS total,
                    COUNT(*) FILTER (WHERE t.state = '已完成')::text AS done,
                    COUNT(*) FILTER (WHERE t.state NOT IN ('已完成', '已终止') AND t.due_date < now())::text AS overdue
             FROM pm_tasks t
             WHERE t.project_id = $1 AND t.state <> '已终止'
             GROUP BY t.discipline
             ORDER BY COUNT(*) DESC, t.discipline ASC
             LIMIT 6`,
            [project.id]
          ),
          pool.query<{
            id: string;
            title: string;
            target_date: Date | string;
            done: boolean;
          }>(
            `SELECT id, title, target_date, done
             FROM pm_milestones
             WHERE project_id = $1
             ORDER BY done ASC, target_date ASC
             LIMIT 4`,
            [project.id]
          ),
        ]);

        let totalTasks = 0;
        let doneTasks = 0;
        let overdueTasks = 0;
        const breakdown = discRes.rows.map((row, idx) => {
          const total = Number(row.total ?? 0);
          const done = Number(row.done ?? 0);
          const overdue = Number(row.overdue ?? 0);
          totalTasks += total;
          doneTasks += done;
          overdueTasks += overdue;
          const pct = total > 0 ? Math.round((done / total) * 100) : 0;
          return {
            id: `disc-${idx}-${row.discipline.slice(0, 16)}`,
            label: row.discipline.slice(0, 48),
            percent: pct,
            detail: `${done}/${total}`,
            status: (overdue > 0 ? 'warning' : pct >= 100 ? 'positive' : 'neutral') as
              | 'neutral'
              | 'positive'
              | 'warning'
              | 'danger',
          };
        });

        const overallPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
        const milestones = msRes.rows.map((ms) => {
          const targetDate = new Date(ms.target_date);
          const dateLabel = Number.isNaN(targetDate.getTime())
            ? String(ms.target_date).slice(0, 10)
            : targetDate.toISOString().slice(5, 10);
          const isOverdue = !ms.done && !Number.isNaN(targetDate.getTime()) && targetDate.getTime() < nowMs;
          return {
            id: ms.id.slice(0, 64),
            title: ms.title.slice(0, 64),
            dateLabel,
            done: Boolean(ms.done),
            overdue: isOverdue,
          };
        });

        return reply.code(200).send({
          kind: 'progress',
          heading: '项目进度',
          subject: project.name.slice(0, 80),
          percent: overallPct,
          stage: (project.stage_name || project.status).slice(0, 48),
          summary: `已完成 ${doneTasks}/${totalTasks} 项任务`,
          overdueCount: overdueTasks,
          status: overdueTasks > 0 ? 'warning' : overallPct >= 100 ? 'positive' : 'neutral',
          action: { appId: config.appId, route: `/projects/${encodeURIComponent(project.id)}` },
          breakdown,
          milestones,
          updatedAt: nowIso,
        });
      }

      // Portfolio aggregate mode across all user-authorized active projects
      const params: unknown[] = [];
      const projPredicate = buildProjectAuthPredicate(actor, params, 'p');

      const [projectsRes, milestonesRes] = await Promise.all([
        pool.query<{
          id: string;
          name: string;
          stage_name: string | null;
          total_tasks: string;
          done_tasks: string;
          overdue_tasks: string;
        }>(
          `SELECT p.id, p.name, st.name AS stage_name,
                  COUNT(t.id) FILTER (WHERE t.state <> '已终止')::text AS total_tasks,
                  COUNT(t.id) FILTER (WHERE t.state = '已完成')::text AS done_tasks,
                  COUNT(t.id) FILTER (WHERE t.state NOT IN ('已完成', '已终止') AND t.due_date < now())::text AS overdue_tasks
           FROM pm_projects p
           LEFT JOIN pm_stages st ON st.id = p.current_stage_id
           LEFT JOIN pm_tasks t ON t.project_id = p.id
           WHERE ${projPredicate}${enterpriseDemoGuard} AND p.status = '进行中'
           GROUP BY p.id, p.name, st.name, p.updated_at
           ORDER BY p.updated_at DESC
           LIMIT 6`,
          params
        ),
        pool.query<{
          id: string;
          title: string;
          project_name: string;
          target_date: Date | string;
          done: boolean;
        }>(
          `SELECT m.id, m.title, p.name AS project_name, m.target_date, m.done
           FROM pm_milestones m
           JOIN pm_projects p ON p.id = m.project_id
           WHERE ${projPredicate}${enterpriseDemoGuard} AND p.status = '进行中'
           ORDER BY m.done ASC, m.target_date ASC
           LIMIT 4`,
          params
        ),
      ]);

      let totalTasks = 0;
      let doneTasks = 0;
      let overdueTasks = 0;
      const breakdown = projectsRes.rows.slice(0, 4).map((row) => {
        const total = Number(row.total_tasks ?? 0);
        const done = Number(row.done_tasks ?? 0);
        const overdue = Number(row.overdue_tasks ?? 0);
        totalTasks += total;
        doneTasks += done;
        overdueTasks += overdue;
        const pct = total > 0 ? Math.round((done / total) * 100) : 0;
        return {
          id: row.id.slice(0, 64),
          label: row.name.slice(0, 48),
          percent: pct,
          detail: row.stage_name ? row.stage_name.slice(0, 24) : `${done}/${total}`,
          status: (overdue > 0 ? 'warning' : pct >= 100 ? 'positive' : 'neutral') as
            | 'neutral'
            | 'positive'
            | 'warning'
            | 'danger',
        };
      });

      const overallPct = totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0;
      const milestones = milestonesRes.rows.map((ms) => {
        const targetDate = new Date(ms.target_date);
        const dateLabel = Number.isNaN(targetDate.getTime())
          ? String(ms.target_date).slice(0, 10)
          : targetDate.toISOString().slice(5, 10);
        const isOverdue = !ms.done && !Number.isNaN(targetDate.getTime()) && targetDate.getTime() < nowMs;
        return {
          id: ms.id.slice(0, 64),
          title: `${ms.project_name} · ${ms.title}`.slice(0, 64),
          dateLabel,
          done: Boolean(ms.done),
          overdue: isOverdue,
        };
      });

      return reply.code(200).send({
        kind: 'progress',
        heading: '项目进度总览',
        subject: projectsRes.rows.length > 0 ? `${projectsRes.rows.length} 个在建项目` : '暂无在建项目',
        percent: overallPct,
        stage: projectsRes.rows[0]?.stage_name?.slice(0, 48) || '全部授权项目',
        summary: `任务完成 ${doneTasks}/${totalTasks}`,
        overdueCount: overdueTasks,
        status: overdueTasks > 0 ? 'warning' : overallPct >= 80 ? 'positive' : 'neutral',
        action: { appId: config.appId, route: '/projects' },
        breakdown,
        milestones,
        updatedAt: nowIso,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/providers/todos',
    {
      schema: {
        hide: true,
        tags: ['Internal'],
        summary: 'ADR-012 internal todo provider',
        operationId: 'getInternalProviderTodos',
        body: ProviderTodosBodySchema,
        response: {
          200: ProviderTodosResponseSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireProviderToken(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const body = request.body;
      const providerId =
        typeof body.providerId === 'string' && /^[a-z][a-z0-9._-]{1,63}$/.test(body.providerId)
          ? body.providerId
          : 'production.management.todos';
      const includeClosed = body.status === 'all';

      const actor = await resolveProviderActor(pool, body);
      if (!actor) {
        return reply.code(200).send([]);
      }

      const privileged = isPrivilegedBusinessRole(actor.roles);
      const params: unknown[] = [];
      const projPredicate = buildProjectAuthPredicate(actor, params, 'p');
      const conditions: string[] = [projPredicate];
      if (config.enterprise) {
        conditions.push(`p.code NOT LIKE 'DEMO-%'`);
      }
      if (!includeClosed) {
        conditions.push(`t.state NOT IN ('已完成', '已终止')`);
      }
      if (!privileged) {
        params.push(actor.login);
        conditions.push(`(t.assignee_login IS NULL OR t.assignee_login = $${params.length})`);
      }

      const rows = await pool.query<{
        id: string;
        project_id: string;
        stage_id: string;
        project_name: string;
        stage_name: string;
        title: string;
        state: string;
        role_label: string;
        due_date: Date | null;
        updated_at: Date;
      }>(
        `SELECT t.id, t.project_id, t.stage_id, p.name AS project_name, st.name AS stage_name,
                t.title, t.state, t.role_label, t.due_date, t.updated_at
         FROM pm_tasks t
         JOIN pm_projects p ON p.id = t.project_id
         JOIN pm_stages st ON st.id = t.stage_id
         WHERE ${conditions.join(' AND ')}
         ORDER BY t.due_date ASC NULLS LAST
         LIMIT 20`,
        params
      );

      const nowMs = Date.now();
      const items = rows.rows.map((row) => {
        const isDone = row.state === '已完成';
        const isCancelled = row.state === '已终止';
        const isOverdue = Boolean(
          row.due_date && row.due_date.getTime() < nowMs && !isDone && !isCancelled
        );
        return {
          id: `${providerId}:${row.id}`,
          providerId,
          appId: config.appId,
          externalId: row.id,
          title: row.title,
          summary: `${row.project_name} · ${row.stage_name} · ${row.role_label} (${row.state})`,
          status: (isDone
            ? 'completed'
            : isCancelled
              ? 'cancelled'
              : row.state === '待开始'
                ? 'pending'
                : 'in_progress') as 'pending' | 'in_progress' | 'completed' | 'cancelled',
          priority: (isOverdue ? 'urgent' : 'normal') as 'low' | 'normal' | 'high' | 'urgent',
          dueAt: row.due_date ? row.due_date.toISOString() : null,
          sourceLabel: '生产项目管理',
          deepLink: {
            appId: config.appId,
            route: `/projects/${row.project_id}/stages/${row.stage_id}/execution`,
          },
          updatedAt: row.updated_at.toISOString(),
        };
      });

      return reply.code(200).send(items);
    }
  );
}
