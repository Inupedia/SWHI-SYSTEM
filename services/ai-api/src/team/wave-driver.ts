import { randomUUID } from 'node:crypto';
import type { AiActorProofHeaders, QueryableDb } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAppPolicy,
  AiChatMessage,
  AiTeamRunResponse,
  AiToolRichOutput,
  AiUsageCounters,
} from '@swhi/system-contracts';
import { recordAiUsage } from '../audit/audit.js';
import { recordAiTaskRun } from '../audit/task-runs.js';
import type { AiApiConfig } from '../config/env.js';
import { executeChatCompletion } from '../inference/upstream.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import { runSwhiAgentTurn } from '../orchestrator/agent-runtime.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import {
  settleTeamDagWaveState,
  type ResolvedTeamMember,
} from './dag-state.js';
import {
  buildTeamRunSnapshotResponse,
  claimReadyTeamTask,
  claimTeamRunExecutionLease,
  getTeamRunWithTasks,
  releaseExpiredRunningTeamTasks,
  releaseTeamRunExecutionLease,
  renewRunningTeamWaveLeases,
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

function buildDeterministicTaskDigest(tasks: readonly TeamTaskRow[]): string {
  return tasks
    .filter((t) => t.result_markdown || t.summary)
    .map(
      (t) =>
        `### ${t.task_key} · ${t.assigned_agent_name}（${t.title}）\n${(t.result_markdown || t.summary || '').trim()}`
    )
    .join('\n\n')
    .slice(0, 7800);
}

export async function driveTeamRunWaves(params: {
  db: QueryableDb;
  config: AiApiConfig;
  settings: DecryptedAiModelSettings;
  policy: AiAppPolicy;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  actorProof?: AiActorProofHeaders;
  leaseOwner?: string;
  run: TeamRunRow;
  roster: ReadonlyMap<string, ResolvedTeamMember>;
  coordinator: ResolvedTeamMember;
  baseMessages: readonly AiChatMessage[];
  activeContext: AiActiveWorkspaceContext | null;
}): Promise<AiTeamRunResponse> {
  const startedAt = Date.now();
  const leaseOwner = params.leaseOwner ?? `wave-${randomUUID()}`;
  const effectiveActorProof = params.actorProof ?? params.run.actor_proof ?? undefined;

  const claimedRunLease = await claimTeamRunExecutionLease(
    params.db,
    params.run.id,
    leaseOwner
  );
  if (!claimedRunLease) {
    const current = (await getTeamRunWithTasks(params.db, params.run.id))!;
    return buildTeamRunSnapshotResponse({
      run: current.run,
      tasks: current.tasks,
      coordinatorAgentName: params.coordinator.agent.name,
      model: params.settings.model,
    });
  }

  const leaseHeartbeat = setInterval(() => {
    void renewRunningTeamWaveLeases(params.db, params.run.id, leaseOwner).catch(() => {});
  }, 25_000);
  leaseHeartbeat.unref?.();

  try {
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
      await claimTeamRunExecutionLease(params.db, params.run.id, leaseOwner);
      let snapshot = (await getTeamRunWithTasks(params.db, params.run.id))!;

      // Propagate upstream failures/skips to dependent tasks immediately
      const preSettle = settleTeamDagWaveState(snapshot.tasks);
      if (preSettle.newlyBlockedTaskIds.length > 0) {
        for (const blockedId of preSettle.newlyBlockedTaskIds) {
          await updateTeamTaskOutcome(params.db, blockedId, {
            status: 'blocked',
            summary: '前置依赖节点未完成，已阻塞跳过',
          });
        }
        snapshot = (await getTeamRunWithTasks(params.db, params.run.id))!;
      }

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
            summary: '已达根任务共享执行预算或截止时限，收敛跳过后续子任务',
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
          const answerPrefix = task.answered_by_login
            ? `[用户补充说明]（补充人：@${task.answered_by_login}）`
            : '[用户补充说明]';
          const answerContext = task.human_answer
            ? `\n\n${answerPrefix}\n${task.human_answer}`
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

          const turnStartedAt = Date.now();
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
              actorProof: effectiveActorProof,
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

            const turnDurationMs = Math.max(1, Date.now() - turnStartedAt);
            if (!turnRes.usageAlreadyRecorded && turnRes.usage.modelCalls > 0) {
              await recordAiUsage(params.db, {
                callerAppId: params.run.caller_app_id,
                actorUserId: params.run.actor_user_id,
                actorLogin: params.run.actor_login,
                correlationId: params.run.id,
                model: turnRes.model,
                role: specialist.agent.role,
                ...turnRes.usage,
                durationMs: turnDurationMs,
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

      for (const item of waveOutcomes) {
        if (!item.ok) {
          await updateTeamTaskOutcome(params.db, item.task.id, {
            status: 'failed',
            expectedStatus: 'running',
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
          await updateTeamTaskOutcome(params.db, item.task.id, {
            status: 'awaiting_confirmation',
            expectedStatus: 'running',
            summary: pendingPlan.summary.slice(0, 360),
            resultMarkdown: item.turnRes.content,
            steps: item.turnRes.steps,
            outputs: item.turnRes.outputs,
            evidence: item.turnRes.evidence ?? [],
            planToken: pendingPlan.planToken,
          });
        } else if (questionMatch?.[1]) {
          const promptText = questionMatch[1].trim();
          await updateTeamTaskOutcome(params.db, item.task.id, {
            status: 'awaiting_human',
            expectedStatus: 'running',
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
            expectedStatus: 'running',
            summary: cleanSummary || '已完成专项分析',
            resultMarkdown: item.turnRes.content,
            steps: item.turnRes.steps,
            outputs: item.turnRes.outputs,
            evidence: item.turnRes.evidence ?? [],
          });
        }
      }

      await updateTeamRunState(params.db, params.run.id, {
        status: 'running',
        usage: cumulativeUsage,
      });

      const postWave = (await getTeamRunWithTasks(params.db, params.run.id))!;
      const waveSettled = settleTeamDagWaveState(postWave.tasks);
      for (const blockedId of waveSettled.newlyBlockedTaskIds) {
        await updateTeamTaskOutcome(params.db, blockedId, {
          status: 'blocked',
          summary: '前置依赖节点未完成，已阻塞跳过',
        });
      }

      if (waveSettled.kind === 'paused_confirmation' || waveSettled.kind === 'paused_human') {
        break;
      }
    }

    let finalLoaded = (await getTeamRunWithTasks(params.db, params.run.id))!;
    const finalSettled = settleTeamDagWaveState(finalLoaded.tasks);
    for (const blockedId of finalSettled.newlyBlockedTaskIds) {
      await updateTeamTaskOutcome(params.db, blockedId, {
        status: 'blocked',
        summary: '前置依赖节点未完成，已阻塞跳过',
      });
    }
    if (finalSettled.newlyBlockedTaskIds.length > 0) {
      finalLoaded = (await getTeamRunWithTasks(params.db, params.run.id))!;
    }

    if (finalSettled.kind === 'paused_confirmation') {
      await updateTeamRunState(params.db, params.run.id, {
        status: 'awaiting_confirmation',
        pendingPlanToken: finalSettled.pendingPlanToken,
        pendingQuestion: null,
        errorMessage: null,
        usage: cumulativeUsage,
      });
    } else if (finalSettled.kind === 'paused_human') {
      await updateTeamRunState(params.db, params.run.id, {
        status: 'awaiting_human',
        pendingQuestion: finalSettled.pendingQuestion,
        pendingPlanToken: null,
        errorMessage: null,
        usage: cumulativeUsage,
      });
    } else if (finalSettled.kind === 'terminal') {
      const digest = buildDeterministicTaskDigest(finalLoaded.tasks);
      let synthesis = digest;

      const completedFindingCount = finalLoaded.tasks.filter(
        (t) => t.status === 'succeeded' && (t.result_markdown || t.summary)
      ).length;
      const canRunCoordinatorSynthesis =
        params.roster.size > 1 &&
        completedFindingCount >= 2 &&
        cumulativeUsage.modelCalls < rootMaxCalls &&
        (rootMaxTokens === 0 || cumulativeUsage.totalTokens + 512 < rootMaxTokens);

      if (canRunCoordinatorSynthesis) {
        const synthStartMs = Date.now();
        try {
          const synthRes = await executeChatCompletion({
            settings: params.settings,
            role: params.coordinator.agent.role === 'vision' ? 'chat' : params.coordinator.agent.role,
            messages: [
              {
                role: 'system',
                content: [
                  `你是「${params.coordinator.agent.name}」（多专业协同审查总协调人）。`,
                  '请基于各专员已完成的子任务核查记录，输出一份结构清晰的《协同审查统一结论》（保留关键原文数据引用、跨专业冲突/阻塞项说明与下一步行动项）。严禁编造未出现的证据。',
                ].join('\n'),
              },
              {
                role: 'user',
                content: `【协同总目标】${params.run.goal}\n\n【各专员核查结果】\n${digest}`,
              },
            ],
            temperature: 0.2,
            maxTokens: 1200,
            allowedOrigins: params.config.allowedModelOrigins,
            fetchImpl: params.fetchImpl,
          });
          const synthDurationMs = Math.max(1, Date.now() - synthStartMs);
          cumulativeUsage = addUsage(cumulativeUsage, synthRes.usage);
          await recordAiUsage(params.db, {
            callerAppId: params.run.caller_app_id,
            actorUserId: params.run.actor_user_id,
            actorLogin: params.run.actor_login,
            correlationId: params.run.id,
            model: synthRes.model,
            role: params.coordinator.agent.role,
            ...synthRes.usage,
            durationMs: synthDurationMs,
            outcome: 'success',
          });
          if (synthRes.content.trim()) {
            synthesis = `${synthRes.content.trim()}\n\n---\n\n${digest}`.slice(0, 7800);
          }
        } catch {
          synthesis = digest;
        }
      }

      await updateTeamRunState(params.db, params.run.id, {
        status: finalSettled.status,
        synthesisMarkdown: synthesis || '多智能体协同处理结束。',
        pendingQuestion: null,
        pendingPlanToken: null,
        errorMessage:
          finalSettled.status === 'partially_succeeded'
            ? '部分子任务未完成或因前置失败已阻塞，请核对下方各节点状态'
            : null,
        usage: cumulativeUsage,
      });
    }

    const refreshed = (await getTeamRunWithTasks(params.db, params.run.id))!;
    const snapResponse = buildTeamRunSnapshotResponse({
      run: refreshed.run,
      tasks: refreshed.tasks,
      coordinatorAgentName: params.coordinator.agent.name,
      model: params.settings.model,
    });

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
        refreshed.run.status === 'awaiting_confirmation' ||
        refreshed.run.status === 'awaiting_human'
          ? 'awaiting_confirmation'
          : refreshed.run.status === 'failed'
            ? 'failed'
            : 'succeeded',
      modelCalls: cumulativeUsage.modelCalls,
      steps: snapResponse.steps,
      evidenceCount: snapResponse.evidence?.length ?? 0,
      mutationPlanCount: snapResponse.outputs.filter((o) => o.renderer === 'mutation-plan').length,
      totalTokens: cumulativeUsage.totalTokens,
      durationMs: Math.max(1, Date.now() - startedAt),
    }).catch(() => {});

    return snapResponse;
  } finally {
    clearInterval(leaseHeartbeat);
    await releaseTeamRunExecutionLease(params.db, params.run.id, leaseOwner).catch(() => {});
  }
}
