import type { QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentRunResponse,
  AiInternalAgentRunRequest,
  AiRole,
  AiTaskRunStatus,
} from '@swhi/system-contracts';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import type { SwhiAgentTurnResult } from './agent-runtime.js';
import { getAiTaskContextForOwner, saveAiTaskContext } from './task-context-store.js';

export function classifyCompletedRunStatus(res: AiAgentRunResponse): AiTaskRunStatus {
  if (res.steps.some((s) => s.status === 'awaiting_confirmation')) {
    return 'awaiting_confirmation';
  }
  if (res.budgetTruncated) {
    return 'budget_truncated';
  }
  return 'succeeded';
}

export async function hydrateActiveContextFromTask(
  db: QueryableDb,
  taskId: string | undefined,
  actorUserId: string,
  providedContext: AiActiveWorkspaceContext | null | undefined
): Promise<AiActiveWorkspaceContext | null> {
  if (!taskId) return providedContext ?? null;
  const loaded = await getAiTaskContextForOwner(db, taskId, actorUserId).catch(() => null);
  if (!loaded || !loaded.ok) return providedContext ?? null;
  if (!providedContext) {
    if (loaded.context.activeContext) {
      return {
        ...loaded.context.activeContext,
        referencedObjects: [
          ...(loaded.context.activeContext.referencedObjects ?? []),
          ...loaded.context.referencedObjects,
        ].slice(0, 64),
      };
    }
    return null;
  }
  return {
    ...providedContext,
    referencedObjects: [
      ...(providedContext.referencedObjects ?? []),
      ...loaded.context.referencedObjects,
    ].slice(0, 64),
  };
}

export async function persistCompletedTurnArtifacts(
  db: QueryableDb,
  params: {
    data: AiInternalAgentRunRequest;
    resolvedRole: AiRole;
    effectiveActiveContext: AiActiveWorkspaceContext | null;
    effectiveTaskId?: string;
    result: SwhiAgentTurnResult;
    startedAt: number;
  }
): Promise<void> {
  const { data, resolvedRole, effectiveActiveContext, effectiveTaskId, result, startedAt } = params;
  const latestQuery = [...data.messages].reverse().find((m) => m.role === 'user')?.content ?? '';
  if (effectiveTaskId) {
    await saveAiTaskContext(db, {
      taskId: effectiveTaskId,
      ownerUserId: data.actorUserId,
      ownerLogin: data.actorLogin ?? 'user',
      sourceAppId: data.callerAppId,
      conversationId: data.correlationId ?? null,
      agentSlug: data.agentSlug ?? null,
      audienceMode: data.audienceScope?.mode === 'shared' ? 'shared' : 'private',
      query: latestQuery,
      assistantSummary: result.content,
      activeContext: effectiveActiveContext,
      outputs: result.outputs,
      evidenceRefs: result.evidence ?? [],
    }).catch(() => {});
    if (result.dshSessionId) {
      await db
        .query(
          `UPDATE ai_task_contexts SET dsh_session_id = $2 WHERE id = $1::uuid`,
          [effectiveTaskId, result.dshSessionId]
        )
        .catch(() => {});
    }
  }
  const mutationPlans = result.outputs.filter((o) => o.renderer === 'mutation-plan').length;
  await Promise.all([
    result.usageAlreadyRecorded
      ? Promise.resolve()
      : recordAiUsage(db, {
          callerAppId: data.callerAppId,
          actorUserId: data.actorUserId,
          actorLogin: data.actorLogin ?? null,
          correlationId: data.correlationId ?? result.runId,
          model: result.model,
          role: resolvedRole,
          ...result.usage,
          durationMs: Date.now() - startedAt,
          outcome: 'success',
        }),
    recordAiTaskRun(db, {
      runId: result.runId,
      taskId: effectiveTaskId ?? null,
      callerAppId: data.callerAppId,
      agentSlug: data.agentSlug ?? null,
      actorUserId: data.actorUserId,
      actorLogin: data.actorLogin ?? null,
      correlationId: data.correlationId ?? null,
      model: result.model,
      role: resolvedRole,
      status: classifyCompletedRunStatus(result),
      modelCalls: result.usage.modelCalls,
      steps: result.steps,
      evidenceCount: result.evidence?.length ?? 0,
      mutationPlanCount: mutationPlans,
      totalTokens: result.usage.totalTokens,
      durationMs: Date.now() - startedAt,
    }).catch(() => {}),
  ]);
}

export async function recordFailedTurnArtifacts(
  db: QueryableDb,
  params: {
    data: AiInternalAgentRunRequest;
    resolvedRole: AiRole;
    runId: string;
    effectiveTaskId?: string;
    model: string;
    status: 'failed' | 'aborted';
    usage: { modelCalls: number; inputTokens: number; outputTokens: number; totalTokens: number };
    errorCode: string;
    startedAt: number;
  }
): Promise<void> {
  const durationMs = Date.now() - params.startedAt;
  await Promise.all([
    recordAiUsage(db, {
      callerAppId: params.data.callerAppId,
      actorUserId: params.data.actorUserId,
      actorLogin: params.data.actorLogin ?? null,
      correlationId: params.data.correlationId ?? params.runId,
      model: params.model,
      role: params.resolvedRole,
      ...params.usage,
      durationMs,
      outcome: 'error',
      errorCode: params.errorCode,
    }).catch(() => {}),
    recordAiTaskRun(db, {
      runId: params.runId,
      taskId: params.effectiveTaskId ?? null,
      callerAppId: params.data.callerAppId,
      agentSlug: params.data.agentSlug ?? null,
      actorUserId: params.data.actorUserId,
      actorLogin: params.data.actorLogin ?? null,
      correlationId: params.data.correlationId ?? null,
      model: params.model,
      role: params.resolvedRole,
      status: params.status,
      modelCalls: params.usage.modelCalls,
      steps: [],
      evidenceCount: 0,
      mutationPlanCount: 0,
      totalTokens: params.usage.totalTokens,
      durationMs,
      errorCode: params.errorCode,
    }).catch(() => {}),
  ]);
}
