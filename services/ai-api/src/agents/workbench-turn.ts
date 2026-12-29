import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  type AiActiveWorkspaceContext,
  type AiAgentDefinition,
  type AiAgentRunResponse,
  type AiAppPolicy,
  type AiChatMessage,
  type AiPlaygroundMessage,
  type AiPlaygroundThread,
  type AiRole,
  type AiSkillDefinition,
} from '@swhi/system-contracts';
import type { FastifyReply } from 'fastify';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import { sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { checkCallerPolicyAndSettings } from '../inference/policy-gate.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import { formatOutputsReferenceDigest } from '../orchestrator/agent-prompt.js';
import { getAiTaskContextForOwner } from '../orchestrator/task-context-store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import { validateAiAgentForCaller } from './store.js';
import {
  getPlaygroundThreadForOwner,
  listPlaygroundMessages,
} from './thread-store.js';

export function buildWorkbenchHistoryMessages(
  history: readonly AiPlaygroundMessage[],
  userPrompt: string
): AiChatMessage[] {
  const chatMessages: AiChatMessage[] = [];
  for (const item of history.slice(-20)) {
    if (item.sender === 'assistant' && item.outputs.length > 0) {
      const digest = formatOutputsReferenceDigest(item.outputs, {
        committedPlanTokens: new Set(item.committedPlanTokens),
        planStates: item.planStates,
      });
      chatMessages.push({
        role: 'assistant',
        content: digest ? `${item.content}\n\n[上轮工具返回对象索引]\n${digest}` : item.content,
      });
    } else {
      chatMessages.push({ role: item.sender, content: item.content });
    }
  }
  chatMessages.push({ role: 'user', content: userPrompt });
  return chatMessages;
}

export interface PreparedWorkbenchTurn {
  runId: string;
  thread: AiPlaygroundThread;
  dshSessionId: string | null;
  agent: AiAgentDefinition | null;
  mountedSkills: AiSkillDefinition[];
  resolvedRole: AiRole;
  policy: AiAppPolicy;
  settings: DecryptedAiModelSettings;
  chatMessages: AiChatMessage[];
  effectiveActiveContext: AiActiveWorkspaceContext | null;
}

/**
 * Unified Workbench policy & agent preflight shared by both synchronous and SSE Workbench endpoints.
 * Strictly enforces `ai.workspace` policy (`enabled`, `allowedRoles`, `dailyTokenLimit`, `maxTokensPerTask`,
 * `maxModelCallsPerTask`, `deadlineMinutes`), agent authorization, and optional `taskId` context hydration.
 */
export async function prepareWorkbenchAgentTurn(params: {
  db: QueryableDb;
  config: AiApiConfig;
  threadId: string;
  actorUserId: string;
  userPrompt: string;
  activeContext?: AiActiveWorkspaceContext | null;
  taskId?: string | null;
  reply: FastifyReply;
  requestId: string;
}): Promise<PreparedWorkbenchTurn | null> {
  const { db, config, threadId, actorUserId, userPrompt, reply, requestId } = params;
  const thread = await getPlaygroundThreadForOwner(db, threadId, actorUserId);
  if (!thread) {
    sendAiError(reply, 404, 'THREAD_NOT_FOUND', '工作台会话不存在', requestId);
    return null;
  }

  let agent: AiAgentDefinition | null = null;
  let mountedSkills: AiSkillDefinition[] = [];
  if (thread.agentSlug) {
    const agentCheck = await validateAiAgentForCaller(
      db,
      thread.agentSlug,
      AI_WORKSPACE_APP_ID,
      { actorUserId, audienceMode: 'private' }
    );
    if (!agentCheck.ok) {
      sendAiError(reply, agentCheck.status, agentCheck.code, agentCheck.message, requestId);
      return null;
    }
    agent = agentCheck.agent;
    const skillSlugs = agent.skillSlugs ?? [];
    if (skillSlugs.length > 0) {
      const resolved = await Promise.all(
        skillSlugs.map((slug) =>
          getAiSkillBySlug(db, slug, { userId: actorUserId })
        )
      );
      mountedSkills = resolved.filter((s): s is AiSkillDefinition => s !== null && s.enabled);
    }
  }

  const resolvedRole: AiRole =
    thread.role === 'chat' && agent && agent.role !== 'chat' ? agent.role : thread.role;

  // Enforce unified policy gate (`enabled`, `allowedRoles`, `dailyTokenLimit`) + model settings
  const gate = await checkCallerPolicyAndSettings(
    db,
    config,
    AI_WORKSPACE_APP_ID,
    resolvedRole,
    reply,
    requestId
  );
  if (!gate) return null;

  const history = await listPlaygroundMessages(db, thread.id);
  const chatMessages = buildWorkbenchHistoryMessages(history, userPrompt);

  let effectiveActiveContext = params.activeContext ?? null;
  if (params.taskId) {
    const taskRes = await getAiTaskContextForOwner(db, params.taskId, actorUserId).catch(
      () => null
    );
    if (taskRes && taskRes.ok) {
      if (!effectiveActiveContext && taskRes.context.activeContext) {
        effectiveActiveContext = {
          ...taskRes.context.activeContext,
          referencedObjects: [
            ...(taskRes.context.activeContext.referencedObjects ?? []),
            ...taskRes.context.referencedObjects,
          ].slice(0, 64),
        };
      } else if (effectiveActiveContext) {
        effectiveActiveContext = {
          ...effectiveActiveContext,
          referencedObjects: [
            ...(effectiveActiveContext.referencedObjects ?? []),
            ...taskRes.context.referencedObjects,
          ].slice(0, 64),
        };
      }
    }
  }

  const dshRow = await db
    .query<{ dsh_session_id: string | null }>(
      `SELECT dsh_session_id FROM ai_playground_threads WHERE id = $1`,
      [thread.id]
    )
    .catch(() => ({ rows: [] as Array<{ dsh_session_id: string | null }> }));

  return {
    runId: randomUUID(),
    thread,
    dshSessionId: dshRow.rows[0]?.dsh_session_id ?? null,
    agent,
    mountedSkills,
    resolvedRole,
    policy: gate.policy,
    settings: gate.settings,
    chatMessages,
    effectiveActiveContext,
  };
}

export async function recordWorkbenchTurnSuccess(params: {
  db: QueryableDb;
  actorUserId: string;
  actorLogin: string;
  thread: AiPlaygroundThread;
  resolvedRole: AiRole;
  taskId?: string | null;
  runRes: AiAgentRunResponse;
  usageAlreadyRecorded?: boolean;
  startedAt: number;
}): Promise<void> {
  const {
    db,
    actorUserId,
    actorLogin,
    thread,
    resolvedRole,
    taskId,
    runRes,
    usageAlreadyRecorded,
    startedAt,
  } = params;
  const durationMs = Date.now() - startedAt;
  const status = runRes.steps.some((s) => s.status === 'awaiting_confirmation')
    ? ('awaiting_confirmation' as const)
    : runRes.budgetTruncated
      ? ('budget_truncated' as const)
      : ('succeeded' as const);
  const mutationPlanCount = runRes.outputs.filter((o) => o.renderer === 'mutation-plan').length;

  await Promise.all([
    usageAlreadyRecorded
      ? Promise.resolve()
      : recordAiUsage(db, {
          callerAppId: AI_WORKSPACE_APP_ID,
          actorUserId,
          actorLogin,
          correlationId: thread.id,
          model: runRes.model,
          role: resolvedRole,
          ...runRes.usage,
          durationMs,
          outcome: 'success',
        }),
    recordAiTaskRun(db, {
      runId: runRes.runId,
      taskId: taskId ?? null,
      callerAppId: AI_WORKSPACE_APP_ID,
      agentSlug: thread.agentSlug,
      actorUserId,
      actorLogin,
      correlationId: thread.id,
      model: runRes.model,
      role: resolvedRole,
      status,
      modelCalls: runRes.usage.modelCalls,
      steps: runRes.steps,
      evidenceCount: runRes.evidence?.length ?? 0,
      mutationPlanCount,
      totalTokens: runRes.usage.totalTokens,
      durationMs,
    }).catch(() => {}),
  ]);
}
