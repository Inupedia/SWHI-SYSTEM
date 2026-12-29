import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAppPolicy,
  AiAudienceScope,
  AiCallerId,
  AiChatMessage,
  AiPlanExecutionStatus,
  AiTeamPlanExecutionOutcome,
  AiTeamRunResponse,
  AiUsageCounters,
} from '@swhi/system-contracts';
import { recordAiUsage } from '../audit/audit.js';
import type { AiApiConfig } from '../config/env.js';
import { executeChatCompletion } from '../inference/upstream.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { sanitizeAcyclicTaskDag } from './dag-state.js';
import { validateAndResolveTeamMembers } from './roster-lock.js';
import {
  buildTeamRunSnapshotResponse,
  createTeamRunWithTasks,
  getTeamRunWithTasks,
  updateTeamRunActorProof,
  updateTeamRunState,
  updateTeamTaskOutcome,
  type PlannedTeamTaskInput,
} from './store.js';
import { driveTeamRunWaves } from './wave-driver.js';

export { validateAndResolveTeamMembers } from './roster-lock.js';
export type { ResolvedTeamMember } from './dag-state.js';

export async function startNewAgentTeamRun(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  onScheduleBackgroundRun?: (teamRunId: string) => void;
  callerAppId: AiCallerId;
  conversationId: string;
  cardMessageId?: string;
  actorUserId: string;
  actorLogin?: string;
  actorProof?: AiActorProofHeaders;
  coordinatorAgentSlug: string;
  participantAgentSlugs: readonly string[];
  goal: string;
  messages: readonly AiChatMessage[];
  activeContext?: AiActiveWorkspaceContext | null;
  audienceScope: AiAudienceScope;
  asyncMode?: boolean;
}): Promise<
  | { ok: true; response: AiTeamRunResponse }
  | { ok: false; status: number; code: string; message: string }
> {
  const audienceMode = params.audienceScope.mode === 'shared' ? 'shared' : 'private';
  const resolved = await validateAndResolveTeamMembers({
    db: params.db,
    toolBroker: params.toolBroker,
    callerAppId: params.callerAppId,
    initiatorUserId: params.actorUserId,
    initiatorActorProof: params.actorProof,
    audienceMode,
    coordinatorSlug: params.coordinatorAgentSlug,
    participantSlugs: params.participantAgentSlugs,
  });
  if (!resolved.ok) return resolved;

  const rosterSummary = [...resolved.roster.values()]
    .map((m) => `- ${m.agent.slug}（${m.agent.name}）：${m.agent.description}`)
    .join('\n');

  let planUsage: AiUsageCounters = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  let plannedTasks: PlannedTeamTaskInput[];

  if (resolved.roster.size === 1) {
    const only = resolved.coordinator;
    plannedTasks = [
      {
        taskKey: 'T1',
        title: `${only.agent.name}协同处理`,
        instruction: params.goal,
        assignedAgentSlug: only.agent.slug,
        assignedAgentName: only.agent.name,
        dependsOnKeys: [],
      },
    ];
  } else {
    const planStartMs = Date.now();
    try {
      const planRes = await executeChatCompletion({
        settings: params.settings,
        role: 'structured',
        messages: [
          {
            role: 'system',
            content: [
              '你是 SWHI 多智能体协同调度器。请将用户目标拆解为 2~5 个有明确分工与依赖关系的子任务图（DAG），严格输出 JSON 对象：',
              '{"tasks":[{"taskKey":"T1","title":"简短标题","instruction":"明确执行指令","assignedAgentSlug":"specialist-slug","dependsOnKeys":[]}]}',
              '规则：1. assignedAgentSlug 必须从下方参战专员中选择；2. dependsOnKeys 只能引用排在前面的 taskKey（无环）；3. 若缺少关键参数需要用户补充，可在对应子任务 instruction 中提示输出 `[NEED_HUMAN_INPUT: 具体问题]`。',
              `参战专员目录：\n${rosterSummary}`,
            ].join('\n'),
          },
          ...params.messages.slice(-6),
        ],
        responseFormat: 'json_object',
        temperature: 0.1,
        maxTokens: 900,
        allowedOrigins: params.config.allowedModelOrigins,
        fetchImpl: params.fetchImpl,
      });
      const planDurationMs = Math.max(1, Date.now() - planStartMs);
      planUsage = planRes.usage;
      await recordAiUsage(params.db, {
        callerAppId: params.callerAppId,
        actorUserId: params.actorUserId,
        actorLogin: params.actorLogin ?? null,
        correlationId: params.conversationId,
        model: planRes.model,
        role: 'structured',
        ...planRes.usage,
        durationMs: planDurationMs,
        outcome: 'success',
      });
      const parsed = JSON.parse(planRes.content) as { tasks?: Array<Record<string, unknown>> };
      plannedTasks = sanitizeAcyclicTaskDag(parsed.tasks ?? [], resolved.roster, params.goal);
    } catch {
      plannedTasks = sanitizeAcyclicTaskDag([], resolved.roster, params.goal);
    }
  }

  const deadlineMinutes = params.policy.deadlineMinutes > 0 ? params.policy.deadlineMinutes : 10;
  const created = await createTeamRunWithTasks(params.db, {
    conversationId: params.conversationId,
    cardMessageId: params.cardMessageId,
    callerAppId: params.callerAppId,
    actorUserId: params.actorUserId,
    actorLogin: params.actorLogin,
    actorProof: params.actorProof,
    lockedRoster: resolved.lockedRoster,
    baseMessages: params.messages,
    activeContext: params.activeContext ?? null,
    coordinatorAgentSlug: resolved.coordinator.agent.slug,
    participantAgentSlugs: [...resolved.roster.keys()],
    goal: params.goal,
    audienceScope: params.audienceScope,
    deadlineAt: new Date(Date.now() + deadlineMinutes * 60_000),
    tasks: plannedTasks,
  });

  if (planUsage.modelCalls > 0) {
    await updateTeamRunState(params.db, created.run.id, {
      status: 'running',
      usage: planUsage,
    });
    created.run.usage = planUsage;
  }

  if (params.asyncMode && params.onScheduleBackgroundRun) {
    params.onScheduleBackgroundRun(created.run.id);
    return {
      ok: true,
      response: buildTeamRunSnapshotResponse({
        run: created.run,
        tasks: created.tasks,
        coordinatorAgentName: resolved.coordinator.agent.name,
        model: params.settings.model,
      }),
    };
  }

  const response = await driveTeamRunWaves({
    db: params.db,
    config: params.config,
    settings: params.settings,
    policy: params.policy,
    toolBroker: params.toolBroker,
    fetchImpl: params.fetchImpl,
    actorProof: params.actorProof,
    run: created.run,
    roster: resolved.roster,
    coordinator: resolved.coordinator,
    baseMessages: params.messages,
    activeContext: params.activeContext ?? null,
  });
  return { ok: true, response };
}

async function resolveAuthoritativePlanOutcome(params: {
  toolBroker: AiToolBrokerAdapter;
  initiatorUserId: string;
  planToken: string;
  actorProof?: AiActorProofHeaders;
  fallbackOutcome?: AiTeamPlanExecutionOutcome;
}): Promise<
  | { ok: true; status: AiPlanExecutionStatus; summary: string | null }
  | { ok: false; status: number; code: string; message: string }
> {
  if (params.toolBroker.verifyPlanStatus) {
    const verified = await params.toolBroker.verifyPlanStatus({
      actorUserId: params.initiatorUserId,
      planToken: params.planToken,
      actorProof: params.actorProof,
    });
    if (!verified.ok) {
      return {
        ok: false,
        status: verified.statusCode,
        code: verified.code,
        message: verified.message,
      };
    }
    const receiptSummary =
      verified.data.receipt?.summary ?? verified.data.lastSummary ?? null;
    return {
      ok: true,
      status: verified.data.status,
      summary: receiptSummary,
    };
  }

  if (params.fallbackOutcome) {
    return {
      ok: true,
      status: params.fallbackOutcome.status,
      summary: params.fallbackOutcome.summary ?? null,
    };
  }

  return {
    ok: false,
    status: 409,
    code: 'PLAN_RECEIPT_UNVERIFIED',
    message: '未获取到平台权威变更执行回执，拒绝直接推进下游任务',
  };
}

export async function resumeExistingAgentTeamRun(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  onScheduleBackgroundRun?: (teamRunId: string) => void;
  teamRunId: string;
  callerAppId: AiCallerId;
  actorUserId: string;
  actorLogin?: string;
  actorProof?: AiActorProofHeaders;
  humanAnswer?: string;
  planToken?: string;
  committedPlanToken?: string;
  planExecutionOutcome?: AiTeamPlanExecutionOutcome;
  audienceScope?: AiAudienceScope;
  asyncMode?: boolean;
}): Promise<
  | { ok: true; response: AiTeamRunResponse }
  | { ok: false; status: number; code: string; message: string }
> {
  const loaded = await getTeamRunWithTasks(params.db, params.teamRunId);
  if (!loaded) {
    return { ok: false, status: 404, code: 'TEAM_RUN_NOT_FOUND', message: '协作任务不存在' };
  }
  const { run, tasks } = loaded;
  if (new Date(run.deadline_at).getTime() <= Date.now()) {
    return { ok: false, status: 410, code: 'TEAM_RUN_EXPIRED', message: '协作任务已超过截止有效期' };
  }
  if (run.status !== 'awaiting_human' && run.status !== 'awaiting_confirmation') {
    return {
      ok: false,
      status: 409,
      code: 'TEAM_RUN_NOT_PAUSED',
      message: '当前协作任务不在待人工干预或待确认状态，无法恢复执行',
    };
  }

  const targetPlanToken = params.planToken ?? params.committedPlanToken;
  if (targetPlanToken) {
    if (run.status !== 'awaiting_confirmation') {
      return {
        ok: false,
        status: 409,
        code: 'TEAM_RUN_NOT_AWAITING_CONFIRMATION',
        message: '当前协作任务不在待确认方案状态',
      };
    }
    if (params.actorUserId !== run.actor_user_id) {
      return {
        ok: false,
        status: 403,
        code: 'TEAM_PLAN_CONFIRM_INITIATOR_ONLY',
        message: '仅发起该协同任务的成员可确认并推进变更方案',
      };
    }
  } else if (params.humanAnswer) {
    if (run.status !== 'awaiting_human') {
      return {
        ok: false,
        status: 409,
        code: 'TEAM_RUN_NOT_AWAITING_HUMAN',
        message: '当前协作任务不在待补充说明状态',
      };
    }
  } else {
    return {
      ok: false,
      status: 400,
      code: 'TEAM_RESUME_PAYLOAD_MISSING',
      message: '恢复协作任务须提供补充说明或变更确认令牌',
    };
  }

  const isInitiator = params.actorUserId === run.actor_user_id;
  if (isInitiator && params.actorProof) {
    await updateTeamRunActorProof(params.db, run.id, params.actorProof);
    run.actor_proof = params.actorProof;
  }
  const effectiveInitiatorProof =
    (isInitiator ? params.actorProof : undefined) ?? run.actor_proof ?? undefined;

  const effectiveAudience = params.audienceScope ?? run.audience_scope;
  const audienceMode = effectiveAudience.mode === 'shared' ? 'shared' : 'private';

  // Always resolve against initiator's identity + locked historical snapshots!
  const resolved = await validateAndResolveTeamMembers({
    db: params.db,
    toolBroker: params.toolBroker,
    callerAppId: params.callerAppId,
    initiatorUserId: run.actor_user_id,
    initiatorActorProof: effectiveInitiatorProof,
    audienceMode,
    coordinatorSlug: run.coordinator_agent_slug,
    participantSlugs: run.participant_agent_slugs,
    lockedRoster: run.locked_roster ?? null,
  });
  if (!resolved.ok) return resolved;

  if (targetPlanToken) {
    const planTask = tasks.find(
      (t) => t.status === 'awaiting_confirmation' && t.plan_token === targetPlanToken
    );
    if (!planTask) {
      return {
        ok: false,
        status: 400,
        code: 'PLAN_TOKEN_MISMATCH',
        message: '该变更确认凭据不匹配当前待确认的协作子任务',
      };
    }

    const verifiedOutcome = await resolveAuthoritativePlanOutcome({
      toolBroker: params.toolBroker,
      initiatorUserId: run.actor_user_id,
      planToken: targetPlanToken,
      actorProof: effectiveInitiatorProof,
      fallbackOutcome: params.planExecutionOutcome,
    });
    if (!verifiedOutcome.ok) return verifiedOutcome;

    if (
      verifiedOutcome.status === 'succeeded' ||
      verifiedOutcome.status === 'partially_succeeded'
    ) {
      const receiptNote =
        verifiedOutcome.summary || `${planTask.summary ?? '变更方案'}（已由平台回执确认执行）`;
      await updateTeamTaskOutcome(params.db, planTask.id, {
        status: 'succeeded',
        summary: receiptNote.slice(0, 360),
        planToken: planTask.plan_token,
      });
    } else if (
      verifiedOutcome.status === 'executing' ||
      verifiedOutcome.status === 'pending_confirmation'
    ) {
      const latest = (await getTeamRunWithTasks(params.db, run.id))!;
      return {
        ok: true,
        response: buildTeamRunSnapshotResponse({
          run: latest.run,
          tasks: latest.tasks,
          coordinatorAgentName: resolved.coordinator.agent.name,
          model: params.settings.model,
        }),
      };
    } else if (verifiedOutcome.status === 'unverified') {
      const warnMsg =
        verifiedOutcome.summary ||
        '业务执行超时，结果待核实；请先核实业务回执，避免重复提交';
      await updateTeamTaskOutcome(params.db, planTask.id, {
        status: 'awaiting_confirmation',
        summary: `待核实：${warnMsg}`.slice(0, 360),
        planToken: planTask.plan_token,
      });
      await updateTeamRunState(params.db, run.id, {
        status: 'awaiting_confirmation',
        pendingPlanToken: planTask.plan_token,
        pendingQuestion: null,
        errorMessage: warnMsg.slice(0, 360),
      });
      const latest = (await getTeamRunWithTasks(params.db, run.id))!;
      return {
        ok: true,
        response: buildTeamRunSnapshotResponse({
          run: latest.run,
          tasks: latest.tasks,
          coordinatorAgentName: resolved.coordinator.agent.name,
          model: params.settings.model,
        }),
      };
    } else {
      // 'failed' -> mark planTask failed and let DAG settle blocked dependents & remaining waves!
      const failSummary = verifiedOutcome.summary || '变更方案执行失败';
      await updateTeamTaskOutcome(params.db, planTask.id, {
        status: 'failed',
        summary: failSummary.slice(0, 360),
        planToken: planTask.plan_token,
      });
    }
  }

  if (params.humanAnswer) {
    const waitingTask = tasks.find((t) => t.status === 'awaiting_human');
    if (!waitingTask) {
      return {
        ok: false,
        status: 409,
        code: 'TEAM_RUN_NOT_AWAITING_HUMAN',
        message: '未找到待补充说明的协作子任务',
      };
    }
    await updateTeamTaskOutcome(params.db, waitingTask.id, {
      status: 'pending',
      questionPrompt: waitingTask.question_prompt,
      humanAnswer: params.humanAnswer,
      answeredByUserId: params.actorUserId,
      answeredByLogin: params.actorLogin ?? null,
    });
  }

  await updateTeamRunState(params.db, run.id, {
    status: 'running',
    pendingQuestion: null,
    pendingPlanToken: null,
    errorMessage: null,
  });

  const refreshed = (await getTeamRunWithTasks(params.db, run.id))!;
  const baseMessages: readonly AiChatMessage[] =
    Array.isArray(refreshed.run.base_messages) && refreshed.run.base_messages.length > 0
      ? refreshed.run.base_messages
      : [{ role: 'user', content: refreshed.run.goal }];

  if (params.asyncMode && params.onScheduleBackgroundRun) {
    params.onScheduleBackgroundRun(refreshed.run.id);
    return {
      ok: true,
      response: buildTeamRunSnapshotResponse({
        run: refreshed.run,
        tasks: refreshed.tasks,
        coordinatorAgentName: resolved.coordinator.agent.name,
        model: params.settings.model,
      }),
    };
  }

  const response = await driveTeamRunWaves({
    db: params.db,
    config: params.config,
    settings: params.settings,
    policy: params.policy,
    toolBroker: params.toolBroker,
    fetchImpl: params.fetchImpl,
    actorProof: effectiveInitiatorProof,
    run: refreshed.run,
    roster: resolved.roster,
    coordinator: resolved.coordinator,
    baseMessages,
    activeContext: refreshed.run.active_context ?? null,
  });
  return { ok: true, response };
}
