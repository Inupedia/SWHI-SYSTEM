import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentToolStep,
  AiAppPolicy,
  AiChatMessage,
  AiEvidenceReceipt,
  AiTeamRunResponse,
  AiToolRichOutput,
  AiUsageCounters,
} from '@swhi/system-contracts';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import type { AiApiConfig } from '../config/env.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import { runSwhiAgentTurn } from '../orchestrator/agent-runtime.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import type { ResolvedTeamMember } from './coordinator.js';
import {
  buildCollabBoardPayload,
  claimReadyTeamTask,
  getTeamRunWithTasks,
  releaseExpiredRunningTeamTasks,
  updateTeamRunState,
  updateTeamTaskOutcome,
  type TeamRunRow,
  type TeamTaskRow,
} from './store.js';

const MAX_PARALLEL_SUBAGENTS = 3;
const CLARIFICATION_MARKER_RE = /\[(?:NEED_HUMAN_INPUT|待补充)[:：]\s*([^\]]{3,360})\]/i;

function addUsage(a: AiUsageCounters, b: AiUsageCounters): AiUsageCounters {
  return {
    modelCalls: a.modelCalls + b.modelCalls,
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    totalTokens: a.totalTokens + b.totalTokens,
  };
}

export async function driveTeamRunWaves(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  actorProof?: AiActorProofHeaders;
  run: TeamRunRow;
  roster: ReadonlyMap<string, ResolvedTeamMember>;
  coordinator: ResolvedTeamMember;
  baseMessages: readonly AiChatMessage[];
  activeContext: AiActiveWorkspaceContext | null;
}): Promise<AiTeamRunResponse> {
  const startedAt = Date.now();
  await releaseExpiredRunningTeamTasks(params.db, params.run.id);

  let cumulativeUsage: AiUsageCounters = params.run.usage ?? {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  const rootMaxCalls =
    params.policy.maxModelCallsPerTask > 0 ? params.policy.maxModelCallsPerTask : 18;
  const rootMaxTokens = params.policy.maxTokensPerTask > 0 ? params.policy.maxTokensPerTask : 0;

  while (true) {
    const snapshot = (await getTeamRunWithTasks(params.db, params.run.id))!;
    const byKey = new Map<string, TeamTaskRow>(snapshot.tasks.map((t) => [t.task_key, t]));

    const ready = snapshot.tasks.filter(
      (t) =>
        t.status === 'pending' &&
        (t.depends_on_keys ?? []).every((dep) => byKey.get(dep)?.status === 'succeeded')
    );
    if (ready.length === 0) break;

    const remainingCalls = Math.max(0, rootMaxCalls - cumulativeUsage.modelCalls);
    const remainingTokens =
      rootMaxTokens > 0 ? Math.max(0, rootMaxTokens - cumulativeUsage.totalTokens) : 0;
    if (
      remainingCalls <= 0 ||
      (rootMaxTokens > 0 && remainingTokens < 64) ||
      new Date(params.run.deadline_at).getTime() <= Date.now()
    ) {
      for (const pending of snapshot.tasks.filter((t) => t.status === 'pending')) {
        await updateTeamTaskOutcome(params.db, pending.id, {
          status: 'skipped',
          summary: '已达根任务共享执行预算上限，跳过后续子任务',
        });
      }
      break;
    }

    const wave = ready.slice(0, MAX_PARALLEL_SUBAGENTS);
    const perSubagentCalls = Math.max(1, Math.min(4, Math.floor(remainingCalls / wave.length)));
    const perSubagentTokens =
      rootMaxTokens > 0 ? Math.max(128, Math.floor(remainingTokens / wave.length)) : 0;

    const claimedWave: TeamTaskRow[] = [];
    for (const candidate of wave) {
      const claimed = await claimReadyTeamTask(params.db, candidate.id, candidate.version);
      if (claimed) claimedWave.push(candidate);
    }
    if (claimedWave.length === 0) break;

    const waveOutcomes = await Promise.all(
      claimedWave.map(async (task) => {
        const specialist =
          params.roster.get(task.assigned_agent_slug) ?? params.coordinator;
        const depContext = (task.depends_on_keys ?? [])
          .map((depKey) => {
            const dep = byKey.get(depKey);
            return dep
              ? `[前置子任务 ${dep.task_key} · ${dep.assigned_agent_name} 结论]\n${dep.result_markdown || dep.summary || '已完成'}`
              : '';
          })
          .filter(Boolean)
          .join('\n\n');
        const answerContext = task.human_answer
          ? `\n\n[用户补充说明]\n${task.human_answer}`
          : '';
        const subPrompt = [
          `【协作总目标】${params.run.goal}`,
          `【当前专员子任务 (${task.task_key})】${task.title}\n${task.instruction}`,
          depContext,
          answerContext,
          '若缺少必须由真人确认的业务边界参数，请在回复末尾标注 `[NEED_HUMAN_INPUT: 需补充的具体问题]`。',
        ]
          .filter(Boolean)
          .join('\n\n');

        try {
          const turnRes = await runSwhiAgentTurn({
            db: params.db,
            callerAppId: params.run.caller_app_id,
            agentId: specialist.agent.id,
            agentSlug: specialist.agent.slug,
            agentName: specialist.agent.name,
            agentVersion: specialist.agent.currentVersion ?? 1,
            sessionKey: `team:${params.run.id}:${task.task_key}`,
            reuseWarmSession: false,
            internalPublicUrl: params.config.internalPublicUrl,
            agentRunnerUrl: params.config.agentRunnerUrl,
            agentRunnerToken: params.config.agentRunnerToken,
            settings: params.settings,
            role: specialist.agent.role,
            actorUserId: params.run.actor_user_id,
            actorLogin: params.run.actor_login ?? undefined,
            actorProof: params.actorProof,
            baseSystemPrompt: specialist.agent.systemPrompt,
            toolPolicy: specialist.authorizedToolIds.length > 0 ? 'allowlist' : 'none',
            allowedToolIds: specialist.authorizedToolIds,
            mountedSkills: specialist.skills,
            messages: [...params.baseMessages.slice(-4), { role: 'user', content: subPrompt }],
            activeContext: params.activeContext,
            audienceScope: params.run.audience_scope,
            maxSteps: perSubagentCalls,
            maxModelCalls: perSubagentCalls,
            ...(perSubagentTokens > 0 ? { maxTokensBudget: perSubagentTokens } : {}),
            allowedOrigins: params.config.allowedModelOrigins,
            toolBroker: params.toolBroker,
            fetchImpl: params.fetchImpl,
          });

          if (!turnRes.usageAlreadyRecorded && turnRes.usage.modelCalls > 0) {
            await recordAiUsage(params.db, {
              callerAppId: params.run.caller_app_id,
              actorUserId: params.run.actor_user_id,
              actorLogin: params.run.actor_login,
              correlationId: params.run.id,
              model: turnRes.model,
              role: specialist.agent.role,
              ...turnRes.usage,
              durationMs: 100,
              outcome: 'success',
            });
          }

          return { task, specialist, ok: true as const, turnRes };
        } catch (err) {
          return {
            task,
            specialist,
            ok: false as const,
            errorMsg: err instanceof Error ? err.message.slice(0, 240) : '子任务执行失败',
          };
        }
      })
    );

    let pausedForHuman: { taskKey: string; agentName: string; prompt: string } | null = null;
    let pausedForPlanToken: string | null = null;

    for (const item of waveOutcomes) {
      if (!item.ok) {
        await updateTeamTaskOutcome(params.db, item.task.id, {
          status: 'failed',
          summary: item.errorMsg,
        });
        continue;
      }

      cumulativeUsage = addUsage(cumulativeUsage, item.turnRes.usage);
      const pendingPlan = item.turnRes.outputs.find(
        (o): o is Extract<AiToolRichOutput, { renderer: 'mutation-plan' }> =>
          o.renderer === 'mutation-plan' && Boolean(o.planToken)
      );
      const questionMatch = !item.task.human_answer
        ? CLARIFICATION_MARKER_RE.exec(item.turnRes.content)
        : null;

      if (pendingPlan?.planToken) {
        pausedForPlanToken = pausedForPlanToken ?? pendingPlan.planToken;
        await updateTeamTaskOutcome(params.db, item.task.id, {
          status: 'awaiting_confirmation',
          summary: pendingPlan.summary.slice(0, 360),
          resultMarkdown: item.turnRes.content,
          steps: item.turnRes.steps,
          outputs: item.turnRes.outputs,
          evidence: item.turnRes.evidence ?? [],
          planToken: pendingPlan.planToken,
        });
      } else if (questionMatch?.[1]) {
        const promptText = questionMatch[1].trim();
        pausedForHuman = pausedForHuman ?? {
          taskKey: item.task.task_key,
          agentName: item.specialist.agent.name,
          prompt: promptText,
        };
        await updateTeamTaskOutcome(params.db, item.task.id, {
          status: 'awaiting_human',
          summary: `待补充：${promptText}`.slice(0, 360),
          resultMarkdown: item.turnRes.content,
          steps: item.turnRes.steps,
          outputs: item.turnRes.outputs,
          evidence: item.turnRes.evidence ?? [],
          questionPrompt: promptText,
        });
      } else {
        const cleanSummary = item.turnRes.content.replace(/\s+/g, ' ').trim().slice(0, 260);
        await updateTeamTaskOutcome(params.db, item.task.id, {
          status: 'succeeded',
          summary: cleanSummary || '已完成专项分析',
          resultMarkdown: item.turnRes.content,
          steps: item.turnRes.steps,
          outputs: item.turnRes.outputs,
          evidence: item.turnRes.evidence ?? [],
        });
      }
    }

    if (pausedForPlanToken) {
      await updateTeamRunState(params.db, params.run.id, {
        status: 'awaiting_confirmation',
        pendingPlanToken: pausedForPlanToken,
        pendingQuestion: null,
        usage: cumulativeUsage,
      });
      break;
    }
    if (pausedForHuman) {
      await updateTeamRunState(params.db, params.run.id, {
        status: 'awaiting_human',
        pendingQuestion: pausedForHuman,
        pendingPlanToken: null,
        usage: cumulativeUsage,
      });
      break;
    }
  }

  const finalLoaded = (await getTeamRunWithTasks(params.db, params.run.id))!;
  const allSteps: AiAgentToolStep[] = [];
  const allOutputs: AiToolRichOutput[] = [];
  const allEvidence: AiEvidenceReceipt[] = [];
  for (const t of finalLoaded.tasks) {
    for (const s of t.steps ?? []) if (allSteps.length < 16) allSteps.push(s);
    for (const o of t.outputs ?? []) if (allOutputs.length < 12) allOutputs.push(o);
    for (const e of t.evidence ?? []) if (allEvidence.length < 24) allEvidence.push(e);
  }

  let finalStatus = finalLoaded.run.status;
  let synthesis = finalLoaded.run.synthesis_markdown;

  if (finalStatus === 'running') {
    const anySucceeded = finalLoaded.tasks.some((t) => t.status === 'succeeded');
    finalStatus = anySucceeded ? 'succeeded' : 'failed';
    synthesis = finalLoaded.tasks
      .filter((t) => t.result_markdown || t.summary)
      .map(
        (t) =>
          `### ${t.task_key} · ${t.assigned_agent_name}（${t.title}）\n${(t.result_markdown || t.summary || '').trim()}`
      )
      .join('\n\n')
      .slice(0, 7800);
    await updateTeamRunState(params.db, params.run.id, {
      status: finalStatus,
      synthesisMarkdown: synthesis || '多智能体协同处理结束。',
      pendingQuestion: null,
      pendingPlanToken: null,
      usage: cumulativeUsage,
    });
    finalLoaded.run.status = finalStatus;
    finalLoaded.run.synthesis_markdown = synthesis || '多智能体协同处理结束。';
    finalLoaded.run.usage = cumulativeUsage;
  }

  await recordAiTaskRun(params.db, {
    runId: params.run.id,
    callerAppId: params.run.caller_app_id,
    agentSlug: params.coordinator.agent.slug,
    actorUserId: params.run.actor_user_id,
    actorLogin: params.run.actor_login,
    correlationId: params.run.conversation_id,
    model: params.settings.model,
    role: params.coordinator.agent.role,
    status:
      finalStatus === 'awaiting_confirmation'
        ? 'awaiting_confirmation'
        : finalStatus === 'failed'
          ? 'failed'
          : 'succeeded',
    modelCalls: cumulativeUsage.modelCalls,
    steps: allSteps,
    evidenceCount: allEvidence.length,
    mutationPlanCount: allOutputs.filter((o) => o.renderer === 'mutation-plan').length,
    totalTokens: cumulativeUsage.totalTokens,
    durationMs: Date.now() - startedAt,
  }).catch(() => {});

  return {
    teamRunId: params.run.id,
    status: finalLoaded.run.status,
    model: params.settings.model,
    board: buildCollabBoardPayload(
      finalLoaded.run,
      finalLoaded.tasks,
      params.coordinator.agent.name
    ),
    steps: allSteps,
    outputs: allOutputs,
    ...(allEvidence.length > 0 ? { evidence: allEvidence } : {}),
    usage: cumulativeUsage,
  };
}
