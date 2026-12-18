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
        updatedAt: new Date().toISOString(),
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
