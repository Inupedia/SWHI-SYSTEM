import { computeTaskCompletionRate } from '@swhi/production-domain';
import type { Pool } from 'pg';
import {
  buildProjectAuthPredicate,
  isPrivilegedBusinessRole,
  type ScopedActor,
} from '../auth/scope.js';

export interface ScopedTaskBreakdownRow {
  state: string;
  count: number;
  overdueCount: number;
}

export interface ScopedProductionStatsResult {
  totalProjects: number;
  activeProjects: number;
  activeTaskCount: number;
  completedTaskCount: number;
  terminatedTaskCount: number;
  openTaskCount: number;
  overdueTaskCount: number;
  completionRatePct: number | null;
  completionRateLabel: string;
  breakdown: ScopedTaskBreakdownRow[];
}

/**
 * Single authoritative task-completion query for a single project (`GET /api/v1/projects/:projectId`).
 * Excludes `'已终止'` tasks from the active denominator via `@swhi/production-domain`.
 */
export async function querySingleProjectTaskCompletion(
  pool: Pool,
  projectId: string
): Promise<{ ratio: number | null; label: string }> {
  const taskStatsRes = await pool.query<{ active: string; completed: string }>(
    `SELECT COUNT(*) FILTER (WHERE state <> '已终止')::text AS active,
            COUNT(*) FILTER (WHERE state = '已完成')::text AS completed
     FROM pm_tasks WHERE project_id = $1`,
    [projectId]
  );

  return computeTaskCompletionRate({
    activeLeafTaskCount: Number(taskStatsRes.rows[0]?.active ?? 0),
    completedLeafTaskCount: Number(taskStatsRes.rows[0]?.completed ?? 0),
  });
}

/**
 * Single authoritative portfolio / single-project statistics query shared with `production.management.stats` AI tool.
 * Uses the exact same active/terminated/completed definitions as `querySingleProjectTaskCompletion` & workbench summary.
 */
export async function queryScopedProductionStats(params: {
  pool: Pool;
  scopedActor: ScopedActor;
  enterprise: boolean;
  allowedProjectIds?: readonly string[] | null;
}): Promise<ScopedProductionStatsResult> {
  const { pool, scopedActor, enterprise, allowedProjectIds } = params;
  if (allowedProjectIds && allowedProjectIds.length === 0) {
    return {
      totalProjects: 0,
      activeProjects: 0,
      activeTaskCount: 0,
      completedTaskCount: 0,
      terminatedTaskCount: 0,
      openTaskCount: 0,
      overdueTaskCount: 0,
      completionRatePct: null,
      completionRateLabel: '无任务',
      breakdown: [],
    };
  }

  const privileged = isPrivilegedBusinessRole(scopedActor.roles);
  const singleProject = allowedProjectIds && allowedProjectIds.length === 1;
  const hideDemo = (alias: string) =>
    enterprise && !singleProject ? ` AND ${alias}.code NOT LIKE 'DEMO-%'` : '';

  const projParams: unknown[] = [];
  const projPred = buildProjectAuthPredicate(scopedActor, projParams, 'p');
  const projScopeClause = allowedProjectIds
    ? (() => {
        projParams.push([...allowedProjectIds]);
        return ` AND p.id = ANY($${projParams.length}::text[])`;
      })()
    : '';

  const projCountRes = await pool.query<{ total: string; active: string }>(
    `SELECT COUNT(*)::text AS total,
            COUNT(*) FILTER (WHERE p.status = '进行中')::text AS active
     FROM pm_projects p
     WHERE ${projPred}${projScopeClause}${hideDemo('p')}`,
    projParams
  );

  const taskParams: unknown[] = [];
  const taskProjPred = buildProjectAuthPredicate(scopedActor, taskParams, 'p');
  const taskProjClause = allowedProjectIds
    ? (() => {
        taskParams.push([...allowedProjectIds]);
        return ` AND p.id = ANY($${taskParams.length}::text[])`;
      })()
    : '';
  const assigneeFilter =
    privileged || singleProject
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
     WHERE ${taskProjPred}${taskProjClause}${hideDemo('p')}${assigneeFilter}
     GROUP BY t.state
     ORDER BY COUNT(*) DESC`,
    taskParams
  );

  let activeTaskCount = 0;
  let completedTaskCount = 0;
  let terminatedTaskCount = 0;
  let overdueTaskCount = 0;
  const breakdown: ScopedTaskBreakdownRow[] = [];

  for (const row of taskBreakdownRes.rows) {
    const count = Number(row.cnt ?? 0) || 0;
    const overdueCount = Number(row.overdue_cnt ?? 0) || 0;
    breakdown.push({ state: row.state, count, overdueCount });
    if (row.state === '已终止') {
      terminatedTaskCount += count;
    } else {
      activeTaskCount += count;
      if (row.state === '已完成') {
        completedTaskCount += count;
      }
    }
    overdueTaskCount += overdueCount;
  }

  const openTaskCount = Math.max(0, activeTaskCount - completedTaskCount);
  const completion = computeTaskCompletionRate({
    activeLeafTaskCount: activeTaskCount,
    completedLeafTaskCount: completedTaskCount,
  });

  return {
    totalProjects: Number(projCountRes.rows[0]?.total ?? 0) || 0,
    activeProjects: Number(projCountRes.rows[0]?.active ?? 0) || 0,
    activeTaskCount,
    completedTaskCount,
    terminatedTaskCount,
    openTaskCount,
    overdueTaskCount,
    completionRatePct: completion.ratio,
    completionRateLabel: completion.label,
    breakdown,
  };
}
