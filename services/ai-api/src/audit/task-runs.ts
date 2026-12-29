import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiAgentObservabilitySummary,
  AiAgentToolStep,
  AiCallerId,
  AiRole,
  AiTaskRunItem,
  AiTaskRunStatus,
  AiToolObservabilitySummary,
} from '@swhi/system-contracts';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const PERMISSION_DENIED_SUMMARY_RE =
  /(无权|权限|拒绝|禁止|未获授权|密级|非全员共享|可见范围|私有空间|未在公屏展示)/;

interface StoredToolStepMetric {
  toolId: string;
  appId: string;
  status: string;
  permissionDenied: boolean;
}

interface TaskRunDbRow {
  run_id: string;
  task_id: string | null;
  caller_app_id: AiCallerId;
  agent_slug: string | null;
  actor_user_id: string | null;
  actor_login: string | null;
  model: string;
  role: AiRole;
  status: AiTaskRunStatus;
  model_calls: number | string;
  tool_calls: number | string;
  failed_tool_calls: number | string;
  permission_denied_count: number | string;
  evidence_count: number | string;
  mutation_plan_count: number | string;
  total_tokens: number | string;
  duration_ms: number | string;
  tool_steps?: StoredToolStepMetric[] | null;
  error_code: string | null;
  created_at: Date | string;
}

export function isPermissionDeniedStep(step: AiAgentToolStep): boolean {
  if (!step.summary) return false;
  return step.status === 'error' && PERMISSION_DENIED_SUMMARY_RE.test(step.summary);
}

export async function recordAiTaskRun(
  db: QueryableDb,
  entry: {
    runId?: string | null;
    taskId?: string | null;
    callerAppId: AiCallerId;
    agentSlug?: string | null;
    actorUserId?: string | null;
    actorLogin?: string | null;
    correlationId?: string | null;
    model: string;
    role: AiRole;
    status: AiTaskRunStatus;
    modelCalls: number;
    steps: readonly AiAgentToolStep[];
    evidenceCount: number;
    mutationPlanCount: number;
    totalTokens: number;
    durationMs: number;
    errorCode?: string | null;
  }
): Promise<void> {
  const safeRunId = entry.runId && UUID_RE.test(entry.runId) ? entry.runId : randomUUID();
  const safeTaskId = entry.taskId && UUID_RE.test(entry.taskId) ? entry.taskId : null;
  const failedToolCalls = entry.steps.filter((s) => s.status === 'error').length;
  const permissionDeniedCount = entry.steps.filter(isPermissionDeniedStep).length;
  const compactSteps: StoredToolStepMetric[] = entry.steps.slice(0, 16).map((s) => ({
    toolId: s.toolId,
    appId: s.appId,
    status: s.status,
    permissionDenied: isPermissionDeniedStep(s),
  }));

  await db.query(
    `INSERT INTO ai_task_runs (
       run_id, task_id, caller_app_id, agent_slug, actor_user_id, actor_login,
       correlation_id, model, role, status, model_calls, tool_calls,
       failed_tool_calls, permission_denied_count, evidence_count, mutation_plan_count,
       total_tokens, duration_ms, tool_steps, error_code
     ) VALUES (
       $1::uuid, $2::uuid, $3, $4, $5, $6,
       $7, $8, $9, $10, $11, $12,
       $13, $14, $15, $16,
       $17, $18, $19::jsonb, $20
     )
     ON CONFLICT (run_id) DO UPDATE SET
       status = EXCLUDED.status,
       model_calls = EXCLUDED.model_calls,
       tool_calls = EXCLUDED.tool_calls,
       failed_tool_calls = EXCLUDED.failed_tool_calls,
       permission_denied_count = EXCLUDED.permission_denied_count,
       evidence_count = EXCLUDED.evidence_count,
       mutation_plan_count = EXCLUDED.mutation_plan_count,
       total_tokens = EXCLUDED.total_tokens,
       duration_ms = EXCLUDED.duration_ms,
       tool_steps = EXCLUDED.tool_steps,
       error_code = EXCLUDED.error_code`,
    [
      safeRunId,
      safeTaskId,
      entry.callerAppId,
      entry.agentSlug ?? null,
      entry.actorUserId ?? null,
      entry.actorLogin ?? null,
      entry.correlationId ?? null,
      entry.model,
      entry.role,
      entry.status,
      Math.max(0, Math.floor(entry.modelCalls)),
      entry.steps.length,
      failedToolCalls,
      permissionDeniedCount,
      Math.max(0, Math.floor(entry.evidenceCount)),
      Math.max(0, Math.floor(entry.mutationPlanCount)),
      Math.max(0, Math.floor(entry.totalTokens)),
      Math.max(0, Math.floor(entry.durationMs)),
      JSON.stringify(compactSteps),
      entry.errorCode ?? null,
    ]
  );
}

export async function queryAiTaskObservability(db: QueryableDb): Promise<{
  taskRuns: AiTaskRunItem[];
  byAgent: AiAgentObservabilitySummary[];
  byTool: AiToolObservabilitySummary[];
}> {
  const { rows } = await db.query<TaskRunDbRow>(
    `SELECT run_id, task_id, caller_app_id, agent_slug, actor_user_id, actor_login,
            model, role, status, model_calls, tool_calls, failed_tool_calls,
            permission_denied_count, evidence_count, mutation_plan_count,
            total_tokens, duration_ms, tool_steps, error_code, created_at
     FROM ai_task_runs
     ORDER BY created_at DESC
     LIMIT 200`
  );

  const taskRuns: AiTaskRunItem[] = rows.slice(0, 30).map((r) => ({
    runId: r.run_id,
    taskId: r.task_id ?? null,
    callerAppId: r.caller_app_id,
    agentSlug: r.agent_slug ?? null,
    actorUserId: r.actor_user_id ?? null,
    actorLogin: r.actor_login ?? null,
    model: r.model,
    role: r.role,
    status: r.status,
    modelCalls: Math.max(0, Number(r.model_calls) || 0),
    toolCalls: Math.max(0, Number(r.tool_calls) || 0),
    failedToolCalls: Math.max(0, Number(r.failed_tool_calls) || 0),
    permissionDeniedCount: Math.max(0, Number(r.permission_denied_count) || 0),
    evidenceCount: Math.max(0, Number(r.evidence_count) || 0),
    mutationPlanCount: Math.max(0, Number(r.mutation_plan_count) || 0),
    totalTokens: Math.max(0, Number(r.total_tokens) || 0),
    durationMs: Math.max(0, Number(r.duration_ms) || 0),
    errorCode: r.error_code ?? null,
    createdAt:
      r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
  }));

  const agentAgg = new Map<
    string,
    {
      totalRuns: number;
      succeededRuns: number;
      sumModelCalls: number;
      sumToolCalls: number;
      sumTokens: number;
      evidenceBackedRuns: number;
    }
  >();
  const toolAgg = new Map<
    string,
    {
      appId: string;
      callCount: number;
      failureCount: number;
      permissionDeniedCount: number;
    }
  >();

  for (const r of rows) {
    const slug = r.agent_slug || 'default';
    const ag = agentAgg.get(slug) ?? {
      totalRuns: 0,
      succeededRuns: 0,
      sumModelCalls: 0,
      sumToolCalls: 0,
      sumTokens: 0,
      evidenceBackedRuns: 0,
    };
    ag.totalRuns += 1;
    if (r.status === 'succeeded' || r.status === 'awaiting_confirmation') {
      ag.succeededRuns += 1;
    }
    ag.sumModelCalls += Math.max(0, Number(r.model_calls) || 0);
    ag.sumToolCalls += Math.max(0, Number(r.tool_calls) || 0);
    ag.sumTokens += Math.max(0, Number(r.total_tokens) || 0);
    if ((Number(r.evidence_count) || 0) > 0) {
      ag.evidenceBackedRuns += 1;
    }
    agentAgg.set(slug, ag);

    const steps = Array.isArray(r.tool_steps) ? r.tool_steps : [];
    for (const st of steps) {
      if (!st?.toolId) continue;
      const tg = toolAgg.get(st.toolId) ?? {
        appId: st.appId || 'unknown',
        callCount: 0,
        failureCount: 0,
        permissionDeniedCount: 0,
      };
      tg.callCount += 1;
      if (st.status === 'error') tg.failureCount += 1;
      if (st.permissionDenied) tg.permissionDeniedCount += 1;
      toolAgg.set(st.toolId, tg);
    }
  }

  const byAgent: AiAgentObservabilitySummary[] = Array.from(agentAgg.entries())
    .map(([agentSlug, a]) => ({
      agentSlug,
      totalRuns: a.totalRuns,
      succeededRuns: a.succeededRuns,
      successRatePct:
        a.totalRuns > 0 ? Math.round((a.succeededRuns / a.totalRuns) * 1000) / 10 : 0,
      avgModelCalls:
        a.totalRuns > 0 ? Math.round((a.sumModelCalls / a.totalRuns) * 10) / 10 : 0,
      avgToolCalls:
        a.totalRuns > 0 ? Math.round((a.sumToolCalls / a.totalRuns) * 10) / 10 : 0,
      avgTokensPerRun: a.totalRuns > 0 ? Math.round(a.sumTokens / a.totalRuns) : 0,
      evidenceBackedRuns: a.evidenceBackedRuns,
    }))
    .sort((a, b) => b.totalRuns - a.totalRuns);

  const byTool: AiToolObservabilitySummary[] = Array.from(toolAgg.entries())
    .map(([toolId, t]) => ({
      toolId,
      appId: t.appId,
      callCount: t.callCount,
      failureCount: t.failureCount,
      permissionDeniedCount: t.permissionDeniedCount,
      failureRatePct:
        t.callCount > 0 ? Math.round((t.failureCount / t.callCount) * 1000) / 10 : 0,
    }))
    .sort((a, b) => b.failureCount - a.failureCount || b.callCount - a.callCount);

  return { taskRuns, byAgent, byTool };
}
