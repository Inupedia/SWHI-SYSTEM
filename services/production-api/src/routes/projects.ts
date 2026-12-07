import type { FastifyInstance } from 'fastify';
import type { Pool } from 'pg';
import { z } from 'zod';
import {
  PlanNodeSchema,
  computeTaskCompletionRate,
  validateWbsTree,
} from '@swhi/production-domain';
import type { ProductionApiConfig } from '../config/env.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireBusinessSession, sendError, verifyTrustedOrigin } from '../auth/session.js';
import { buildProjectAuthPredicate, checkProjectAccess, isPrivilegedBusinessRole } from '../auth/scope.js';

const ProjectListQuerySchema = z.object({
  search: z.string().max(120).optional(),
  status: z.enum(['', '进行中', '已关闭']).optional(),
  type: z.string().max(40).optional(),
  region: z.string().max(40).optional(),
  basin: z.string().max(40).optional(),
  leadId: z.string().max(64).optional(),
  stage: z.string().max(40).optional(),
  sort: z.enum(['updated', 'name']).default('updated'),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
});

const ValidatePlanBodySchema = z.object({
  nodes: z.array(PlanNodeSchema).max(500),
});

interface ProjectSummaryRow {
  id: string;
  code: string;
  name: string;
  type: string;
  region: string;
  basin: string;
  owner_name: string;
  contract_ref: string;
  lead_id: string;
  lead_name: string;
  status: '进行中' | '已关闭';
  current_stage_id: string;
  current_stage_name: string | null;
  current_stage_start: Date | null;
  current_stage_end: Date | null;
  description: string;
  updated_at: Date;
  active_task_count: string;
  completed_task_count: string;
  next_milestone_title: string | null;
  next_milestone_date: Date | null;
}

function buildFilteredProjectWhere(
  q: z.infer<typeof ProjectListQuerySchema>,
  actor: { login: string; roles: readonly string[] }
): { whereSql: string; params: unknown[] } {
  const params: unknown[] = [];
  const conditions: string[] = [buildProjectAuthPredicate(actor, params, 'p')];

  if (q.search && q.search.trim()) {
    params.push(`%${q.search.trim()}%`);
    const idx = params.length;
    conditions.push(`(p.name ILIKE $${idx} OR p.code ILIKE $${idx} OR p.owner_name ILIKE $${idx})`);
  }
  if (q.status) {
    params.push(q.status);
    conditions.push(`p.status = $${params.length}`);
  }
  if (q.type && q.type.trim()) {
    params.push(q.type.trim());
    conditions.push(`p.type = $${params.length}`);
  }
  if (q.region && q.region.trim()) {
    params.push(q.region.trim());
    conditions.push(`p.region = $${params.length}`);
  }
  if (q.basin && q.basin.trim()) {
    params.push(q.basin.trim());
    conditions.push(`p.basin = $${params.length}`);
  }
  if (q.leadId && q.leadId.trim()) {
    params.push(q.leadId.trim());
    conditions.push(`p.lead_id = $${params.length}`);
  }
  if (q.stage && q.stage.trim()) {
    params.push(q.stage.trim());
    conditions.push(
      `EXISTS (SELECT 1 FROM s01_stages st WHERE st.id = p.current_stage_id AND st.name = $${params.length})`
    );
  }

  return { whereSql: conditions.join(' AND '), params };
}

function mapProjectRow(row: ProjectSummaryRow) {
  const activeLeafTaskCount = Number(row.active_task_count);
  const completedLeafTaskCount = Number(row.completed_task_count);
  const completion = computeTaskCompletionRate({
    activeLeafTaskCount,
    completedLeafTaskCount,
  });
  const stageStart = row.current_stage_start?.toISOString().slice(0, 10) ?? '';
  const stageEnd = row.current_stage_end?.toISOString().slice(0, 10) ?? '';
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    type: row.type,
    region: row.region,
    basin: row.basin,
    owner: row.owner_name,
    contract: row.contract_ref,
    leadId: row.lead_id,
    leadName: row.lead_name,
    status: row.status,
    currentStageId: row.current_stage_id,
    currentStageName: row.current_stage_name ?? '初步设计',
    currentStageStart: stageStart,
    currentStageEnd: stageEnd,
    currentStageRange: stageStart && stageEnd ? `${stageStart} — ${stageEnd}` : '',
    description: row.description,
    updatedAt: row.updated_at.toISOString(),
    taskStats: {
      active: activeLeafTaskCount,
      completed: completedLeafTaskCount,
      ratio: completion.ratio,
      label: completion.label,
    },
    nextMilestone: row.next_milestone_title
      ? {
          title: row.next_milestone_title,
          date: row.next_milestone_date?.toISOString().slice(0, 10) ?? '',
        }
      : null,
  };
}

const PROJECT_SELECT_BODY = `
  SELECT p.id, p.code, p.name, p.type, p.region, p.basin, p.owner_name,
         p.contract_ref, p.lead_id, p.lead_name, p.status,
         p.current_stage_id, st.name AS current_stage_name,
         st.start_date AS current_stage_start, st.end_date AS current_stage_end,
         p.description, p.updated_at,
         (SELECT COUNT(*) FROM s01_tasks t WHERE t.project_id = p.id AND t.state <> '已终止')::text AS active_task_count,
         (SELECT COUNT(*) FROM s01_tasks t WHERE t.project_id = p.id AND t.state = '已完成')::text AS completed_task_count,
         nm.title AS next_milestone_title,
         nm.target_date AS next_milestone_date
  FROM s01_projects p
  LEFT JOIN s01_stages st ON st.id = p.current_stage_id
  LEFT JOIN LATERAL (
    SELECT m.title, m.target_date
    FROM s01_milestones m
    WHERE m.project_id = p.id AND m.done = false
    ORDER BY m.target_date ASC
    LIMIT 1
  ) nm ON true
`;

export function registerProjectRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: ProductionApiConfig,
  platformClient: PlatformAuthClient
): void {
  // P0-01 + Fix 1: Server-side user-scoped, filtered, sorted, paginated project directory
  app.get('/api/v1/projects', async (request, reply) => {
    const session = await requireBusinessSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const parsed = ProjectListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid project query parameters', request.id);
    }

    const q = parsed.data;
    const { whereSql, params } = buildFilteredProjectWhere(q, session.user);
    const orderSql = q.sort === 'name' ? 'p.name ASC' : 'p.updated_at DESC, p.id ASC';

    const countRes = await pool.query<{ total: string }>(
      `SELECT COUNT(*)::text AS total FROM s01_projects p WHERE ${whereSql}`,
      params
    );
    const total = Number(countRes.rows[0]?.total ?? 0);

    const offset = (q.page - 1) * q.pageSize;
    const queryParams = [...params, q.pageSize, offset];
    const limitIdx = queryParams.length - 1;
    const offsetIdx = queryParams.length;

    const rowsRes = await pool.query<ProjectSummaryRow>(
      `${PROJECT_SELECT_BODY}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT $${limitIdx} OFFSET $${offsetIdx}`,
      queryParams
    );

    const items = rowsRes.rows.map(mapProjectRow);

    return reply.send({
      items,
      ids: items.map((item) => item.id),
      total,
      page: q.page,
      pageSize: q.pageSize,
    });
  });

  // Fix 2: Server-side authorized project export (strictly same user scope & filter criteria)
  app.get('/api/v1/projects/export', async (request, reply) => {
    const session = await requireBusinessSession(request, reply, pool, config, platformClient, {
      forceVerify: true,
    });
    if (!session) return;

    const parsed = ProjectListQuerySchema.safeParse(request.query);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid project export parameters', request.id);
    }

    const q = parsed.data;
    const { whereSql, params } = buildFilteredProjectWhere(q, session.user);
    const orderSql = q.sort === 'name' ? 'p.name ASC' : 'p.updated_at DESC, p.id ASC';

    const rowsRes = await pool.query<ProjectSummaryRow>(
      `${PROJECT_SELECT_BODY}
       WHERE ${whereSql}
       ORDER BY ${orderSql}
       LIMIT 500`,
      params
    );

    const items = rowsRes.rows.map(mapProjectRow);
    return reply.send({
      items,
      total: items.length,
    });
  });

  // Fix 1: On-demand single project detail enforcing real per-user authorization (403 on forbidden)
  app.get('/api/v1/projects/:projectId', async (request, reply) => {
    const session = await requireBusinessSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const projectId = (request.params as { projectId?: string }).projectId?.trim() ?? '';
    const access = await checkProjectAccess(pool, session.user, projectId);
    if (access === 'not_found') {
      return sendError(reply, 404, 'PROJECT_NOT_FOUND', 'Project not found', request.id);
    }
    if (access === 'forbidden') {
      return sendError(reply, 403, 'FORBIDDEN', 'You do not have access to this project', request.id);
    }

    const projRes = await pool.query(
      `SELECT id, code, name, type, region, basin, owner_name, contract_ref,
              lead_id, lead_name, status, current_stage_id, description, updated_at
       FROM s01_projects
       WHERE id = $1`,
      [projectId]
    );
    const proj = projRes.rows[0];
    if (!proj) {
      return sendError(reply, 404, 'PROJECT_NOT_FOUND', 'Project not found', request.id);
    }

    const [stagesRes, milestonesRes, taskStatsRes] = await Promise.all([
      pool.query(
        `SELECT id, project_id, name, status, start_date, end_date, approved_hours
         FROM s01_stages WHERE project_id = $1 ORDER BY sort_order ASC`,
        [projectId]
      ),
      pool.query(
        `SELECT id, stage_id, title, target_date, done
         FROM s01_milestones WHERE project_id = $1 ORDER BY target_date ASC`,
        [projectId]
      ),
      pool.query<{ active: string; completed: string }>(
        `SELECT COUNT(*) FILTER (WHERE state <> '已终止')::text AS active,
                COUNT(*) FILTER (WHERE state = '已完成')::text AS completed
         FROM s01_tasks WHERE project_id = $1`,
        [projectId]
      ),
    ]);

    const completion = computeTaskCompletionRate({
      activeLeafTaskCount: Number(taskStatsRes.rows[0]?.active ?? 0),
      completedLeafTaskCount: Number(taskStatsRes.rows[0]?.completed ?? 0),
    });

    return reply.send({
      project: proj,
      stages: stagesRes.rows,
      milestones: milestonesRes.rows,
      taskCompletion: completion,
    });
  });

  // Fix 1: Server-aggregated workbench summary strictly scoped to the current user
  app.get('/api/v1/workbench/summary', async (request, reply) => {
    const session = await requireBusinessSession(request, reply, pool, config, platformClient);
    if (!session) return;

    const privileged = isPrivilegedBusinessRole(session.user.roles);
    const countParams: unknown[] = [];
    const projPredicate = buildProjectAuthPredicate(session.user, countParams, 'p');

    const taskParams: unknown[] = [];
    const taskProjPredicate = buildProjectAuthPredicate(session.user, taskParams, 'p');
    const taskOwnerClause = privileged
      ? ''
      : (() => {
          taskParams.push(session.user.login);
          return ` AND (t.assignee_login IS NULL OR t.assignee_login = $${taskParams.length})`;
        })();

    const msParams: unknown[] = [];
    const msProjPredicate = buildProjectAuthPredicate(session.user, msParams, 'p');

    const [countsRes, overdueRes, milestonesRes] = await Promise.all([
      pool.query<{ active_projects: string; open_tasks: string; overdue_tasks: string }>(
        `SELECT
           (SELECT COUNT(*) FROM s01_projects p WHERE ${projPredicate} AND p.status = '进行中')::text AS active_projects,
           (SELECT COUNT(*) FROM s01_tasks t JOIN s01_projects p ON p.id = t.project_id
            WHERE ${projPredicate} AND t.state NOT IN ('已完成', '已终止')
            ${privileged ? '' : `AND (t.assignee_login IS NULL OR t.assignee_login = $1)`})::text AS open_tasks,
           (SELECT COUNT(*) FROM s01_tasks t JOIN s01_projects p ON p.id = t.project_id
            WHERE ${projPredicate} AND t.state NOT IN ('已完成', '已终止') AND t.due_date < now()
            ${privileged ? '' : `AND (t.assignee_login IS NULL OR t.assignee_login = $1)`})::text AS overdue_tasks`,
        countParams
      ),
      pool.query<{
        id: string;
        project_id: string;
        stage_id: string;
        project_name: string;
        stage_name: string;
        title: string;
        state: string;
        role_label: string;
        due_date: Date | null;
      }>(
        `SELECT t.id, t.project_id, t.stage_id, p.name AS project_name, st.name AS stage_name,
                t.title, t.state, t.role_label, t.due_date
         FROM s01_tasks t
         JOIN s01_projects p ON p.id = t.project_id
         JOIN s01_stages st ON st.id = t.stage_id
         WHERE ${taskProjPredicate} AND t.state NOT IN ('已完成', '已终止')${taskOwnerClause}
         ORDER BY t.due_date ASC NULLS LAST
         LIMIT 20`,
        taskParams
      ),
      pool.query<{
        id: string;
        project_id: string;
        project_name: string;
        title: string;
        target_date: Date;
      }>(
        `SELECT m.id, m.project_id, p.name AS project_name, m.title, m.target_date
         FROM s01_milestones m
         JOIN s01_projects p ON p.id = m.project_id
         WHERE ${msProjPredicate} AND m.done = false
         ORDER BY m.target_date ASC
         LIMIT 10`,
        msParams
      ),
    ]);

    return reply.send({
      user: session.user,
      counts: {
        activeProjects: Number(countsRes.rows[0]?.active_projects ?? 0),
        openTasks: Number(countsRes.rows[0]?.open_tasks ?? 0),
        overdueTasks: Number(countsRes.rows[0]?.overdue_tasks ?? 0),
      },
      pendingTasks: overdueRes.rows,
      upcomingMilestones: milestonesRes.rows,
    });
  });

  // Authoritative server-side WBS domain validation powered directly by @swhi/production-domain (P1-02)
  // Enforces live platform session verification (Fix 3)
  app.post('/api/v1/rules/validate-plan', async (request, reply) => {
    if (!verifyTrustedOrigin(request, reply, config)) return;
    const session = await requireBusinessSession(request, reply, pool, config, platformClient, {
      forceVerify: true,
    });
    if (!session) return;

    const parsed = ValidatePlanBodySchema.safeParse(request.body);
    if (!parsed.success) {
      return sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid WBS plan nodes payload', request.id);
    }

    const issues = validateWbsTree(parsed.data.nodes);
    return reply.send({
      valid: issues.length === 0,
      issues,
    });
  });
}
