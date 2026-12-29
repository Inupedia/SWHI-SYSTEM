import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentDefinition,
  AiAppPolicy,
  AiAudienceScope,
  AiCallerId,
  AiChatMessage,
  AiSkillDefinition,
  AiTeamRunResponse,
  AiUsageCounters,
} from '@swhi/system-contracts';
import { evaluateEffectiveAgentPermissions } from '../agents/permissions.js';
import { validateAiAgentForCaller } from '../agents/store.js';
import { recordAiUsage } from '../audit/audit.js';
import type { AiApiConfig } from '../config/env.js';
import { executeChatCompletion } from '../inference/upstream.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import {
  createTeamRunWithTasks,
  getTeamRunWithTasks,
  updateTeamRunState,
  updateTeamTaskOutcome,
  type PlannedTeamTaskInput,
} from './store.js';
import { driveTeamRunWaves } from './wave-driver.js';

const MAX_TEAM_TASKS = 6;

export interface ResolvedTeamMember {
  agent: AiAgentDefinition;
  skills: AiSkillDefinition[];
  authorizedToolIds: string[];
}

export async function validateAndResolveTeamMembers(params: {
  db: QueryableDb;
  toolBroker: AiToolBrokerAdapter;
  callerAppId: AiCallerId;
  actorUserId: string;
  actorProof?: AiActorProofHeaders;
  audienceMode: 'private' | 'shared';
  coordinatorSlug: string;
  participantSlugs: readonly string[];
}): Promise<
  | { ok: true; coordinator: ResolvedTeamMember; roster: Map<string, ResolvedTeamMember> }
  | { ok: false; status: number; code: string; message: string }
> {
  const uniqueSlugs = Array.from(
    new Set([params.coordinatorSlug, ...params.participantSlugs])
  );
  const [catalog, policies] = await Promise.all([
    params.toolBroker.fetchCatalog(params.actorUserId, undefined, {
      actorProof: params.actorProof,
    }),
    listAiAppPolicies(params.db),
  ]);

  const roster = new Map<string, ResolvedTeamMember>();
  for (const slug of uniqueSlugs) {
    const checked = await validateAiAgentForCaller(params.db, slug, params.callerAppId, {
      actorUserId: params.actorUserId,
      audienceMode: params.audienceMode,
    });
    if (!checked.ok) return checked;
    const { agent } = checked;

    if (
      params.audienceMode === 'shared' &&
      (agent.scope !== 'org' || agent.publishStatus !== 'published')
    ) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_GROUP_FORBIDDEN',
        message: `群聊多智能体协作仅允许已发布的组织级智能体（「${agent.name}」为个人或未发布状态）`,
      };
    }

    const rawSkills = await Promise.all(
      (agent.skillSlugs ?? []).map((sk) =>
        getAiSkillBySlug(params.db, sk, {
          userId: params.actorUserId,
          audienceMode: 'private',
        })
      )
    );
    const activeSkills = rawSkills.filter((s): s is AiSkillDefinition => s !== null && s.enabled);

    if (params.audienceMode === 'shared') {
      const illegalSkill = activeSkills.find(
        (s) => s.scope !== 'org' || s.publishStatus !== 'published'
      );
      if (illegalSkill) {
        return {
          ok: false,
          status: 403,
          code: 'AI_SKILL_GROUP_FORBIDDEN',
          message: `群聊协作禁止加载个人或未发布 Skill（「${illegalSkill.name}」）以防私人参考资料外泄`,
        };
      }
    }

    const preview = evaluateEffectiveAgentPermissions({
      request: {
        scope: agent.scope ?? 'org',
        publishStatus: agent.publishStatus ?? 'published',
        allowedAppIds: agent.allowedAppIds,
        toolPolicy: agent.toolPolicy,
        allowedToolIds: agent.allowedToolIds,
        skillSlugs: activeSkills.map((s) => s.slug),
        audienceMode: params.audienceMode,
      },
      userAuthorizedTools: catalog.tools,
      allDeclaredTools: catalog.tools,
      policies,
      mountedSkills: activeSkills,
    });
    if (params.audienceMode === 'shared' && !preview.groupChatEligible) {
      return {
        ok: false,
        status: 403,
        code: 'AI_AGENT_GROUP_FORBIDDEN',
        message: preview.groupChatIneligibleReason ?? `智能体「${agent.name}」不可用于群聊协同`,
      };
    }

    roster.set(agent.slug, {
      agent,
      skills: activeSkills,
      authorizedToolIds: preview.authorizationCeilingToolIds,
    });
  }

  return {
    ok: true,
    coordinator: roster.get(params.coordinatorSlug)!,
    roster,
  };
}

function sanitizeAcyclicTaskDag(
  rawTasks: Array<Record<string, unknown>>,
  roster: ReadonlyMap<string, ResolvedTeamMember>,
  defaultGoal: string
): PlannedTeamTaskInput[] {
  const members = [...roster.values()];
  const fallbackList = (): PlannedTeamTaskInput[] =>
    members.slice(0, MAX_TEAM_TASKS).map((m, idx) => ({
      taskKey: `T${idx + 1}`,
      title: `${m.agent.name}专项核查`,
      instruction: `请围绕目标「${defaultGoal}」，从「${m.agent.name}」职责完成专项分析并给出结论。`,
      assignedAgentSlug: m.agent.slug,
      assignedAgentName: m.agent.name,
      dependsOnKeys: [],
    }));

  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    return fallbackList();
  }

  const prelim: PlannedTeamTaskInput[] = [];
  const validKeys = new Set<string>();
  for (let i = 0; i < Math.min(rawTasks.length, MAX_TEAM_TASKS); i += 1) {
    const item = rawTasks[i] ?? {};
    const key =
      typeof item.taskKey === 'string' && /^[A-Za-z0-9_-]{1,32}$/.test(item.taskKey.trim())
        ? item.taskKey.trim()
        : `T${i + 1}`;
    if (validKeys.has(key)) continue;
    validKeys.add(key);

    const reqSlug = typeof item.assignedAgentSlug === 'string' ? item.assignedAgentSlug.trim() : '';
    const assigned = roster.get(reqSlug) ?? members[i % members.length]!;
    prelim.push({
      taskKey: key,
      title:
        typeof item.title === 'string' && item.title.trim()
          ? item.title.trim().slice(0, 160)
          : `${assigned.agent.name}子任务 ${key}`,
      instruction:
        typeof item.instruction === 'string' && item.instruction.trim()
          ? item.instruction.trim().slice(0, 4000)
          : defaultGoal,
      assignedAgentSlug: assigned.agent.slug,
      assignedAgentName: assigned.agent.name,
      dependsOnKeys: Array.isArray(item.dependsOnKeys)
        ? item.dependsOnKeys.filter((d): d is string => typeof d === 'string')
        : [],
    });
  }

  if (prelim.length === 0) return fallbackList();

  const acceptedKeys = new Set<string>();
  for (const t of prelim) {
    t.dependsOnKeys = t.dependsOnKeys.filter((dep) => dep !== t.taskKey && acceptedKeys.has(dep));
    acceptedKeys.add(t.taskKey);
  }
  return prelim;
}

export async function startNewAgentTeamRun(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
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
}): Promise<
  | { ok: true; response: AiTeamRunResponse }
  | { ok: false; status: number; code: string; message: string }
> {
  const audienceMode = params.audienceScope.mode === 'shared' ? 'shared' : 'private';
  const resolved = await validateAndResolveTeamMembers({
    db: params.db,
    toolBroker: params.toolBroker,
    callerAppId: params.callerAppId,
    actorUserId: params.actorUserId,
    actorProof: params.actorProof,
    audienceMode,
    coordinatorSlug: params.coordinatorAgentSlug,
    participantSlugs: params.participantAgentSlugs,
  });
  if (!resolved.ok) return resolved;

  const rosterSummary = [...resolved.roster.values()]
    .map((m) => `- ${m.agent.slug}（${m.agent.name}）：${m.agent.description}`)
    .join('\n');

  let planUsage: AiUsageCounters = { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 };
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
      planUsage = planRes.usage;
      await recordAiUsage(params.db, {
        callerAppId: params.callerAppId,
        actorUserId: params.actorUserId,
        actorLogin: params.actorLogin ?? null,
        correlationId: params.conversationId,
        model: planRes.model,
        role: 'structured',
        ...planRes.usage,
        durationMs: 50,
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

export async function resumeExistingAgentTeamRun(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  teamRunId: string;
  callerAppId: AiCallerId;
  actorUserId: string;
  actorLogin?: string;
  actorProof?: AiActorProofHeaders;
  humanAnswer?: string;
  committedPlanToken?: string;
  audienceScope?: AiAudienceScope;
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

  const effectiveAudience = params.audienceScope ?? run.audience_scope;
  const audienceMode = effectiveAudience.mode === 'shared' ? 'shared' : 'private';

  const resolved = await validateAndResolveTeamMembers({
    db: params.db,
    toolBroker: params.toolBroker,
    callerAppId: params.callerAppId,
    actorUserId: params.actorUserId,
    actorProof: params.actorProof,
    audienceMode,
    coordinatorSlug: run.coordinator_agent_slug,
    participantSlugs: run.participant_agent_slugs,
  });
  if (!resolved.ok) return resolved;

  if (params.humanAnswer) {
    const waitingTask = tasks.find((t) => t.status === 'awaiting_human');
    if (waitingTask) {
      await updateTeamTaskOutcome(params.db, waitingTask.id, {
        status: 'pending',
        questionPrompt: waitingTask.question_prompt,
        humanAnswer: params.humanAnswer,
      });
    }
  }

  if (params.committedPlanToken) {
    const planTask = tasks.find(
      (t) => t.status === 'awaiting_confirmation' && t.plan_token === params.committedPlanToken
    );
    if (planTask) {
      await updateTeamTaskOutcome(params.db, planTask.id, {
        status: 'succeeded',
        summary: `${planTask.summary ?? '变更方案'}（已由真人确认执行）`,
        planToken: planTask.plan_token,
      });
    }
  }

  await updateTeamRunState(params.db, run.id, {
    status: 'running',
    pendingQuestion: null,
    pendingPlanToken: null,
  });

  const refreshed = (await getTeamRunWithTasks(params.db, run.id))!;
  const response = await driveTeamRunWaves({
    db: params.db,
    config: params.config,
    settings: params.settings,
    policy: params.policy,
    toolBroker: params.toolBroker,
    fetchImpl: params.fetchImpl,
    actorProof: params.actorProof,
    run: refreshed.run,
    roster: resolved.roster,
    coordinator: resolved.coordinator,
    baseMessages: [{ role: 'user', content: refreshed.run.goal }],
    activeContext: null,
  });
  return { ok: true, response };
}
