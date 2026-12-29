import { randomUUID } from 'node:crypto';
import {
  AiAgentRunResponseSchema,
  toOpenAiParametersJsonSchema,
  toOpenAiToolName,
  type AiActiveWorkspaceContext,
  type AiAgentRunResponse,
  type AiAgentStreamEvent,
  type AiAgentToolPolicy,
  type AiAgentToolStep,
  type AiAudienceScope,
  type AiChatMessage,
  type AiClientAction,
  type AiEvidenceReceipt,
  type AiRole,
  type AiRuntimeBudget,
  type AiSkillDefinition,
  type AiToolDefinition,
  type AiToolRichOutput,
  type AiUsageCounters,
  type AppAiToolDescriptor,
  type SpotlightActionDescriptor,
  type SpotlightAiResolvedAction,
} from '@swhi/system-contracts';
import {
  executeChatCompletion,
  executeChatCompletionStream,
} from '../inference/upstream.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import {
  planNextModelCallBudget,
  resolveEffectiveRuntimeBudget,
  synthesizeBudgetFinalizeOutput,
} from './agent-budget.js';
import {
  buildOrchestratorSystemPrompt,
  buildSpotlightNavToolDef,
  filterToolsByAgentPolicy,
} from './agent-prompt.js';
import { executeAgentToolBatch } from './agent-tool-executor.js';
import {
  buildMountedSkillToolDefs,
  partitionAndExecuteSkillToolCalls,
} from './skill-tools.js';
import type { AiToolBrokerAdapter } from './tool-broker-client.js';
import { selectRoutedToolsForTurn } from './tool-router.js';

export interface DirectHarnessTurnOptions {
  runId?: string;
  taskId?: string;
  settings: DecryptedAiModelSettings;
  role: AiRole;
  actorUserId: string;
  actorLogin?: string;
  actorProof?: import('@swhi/service-kit').AiActorProofHeaders;
  baseSystemPrompt?: string | null;
  toolPolicy?: AiAgentToolPolicy;
  allowedToolIds?: readonly string[];
  mountedSkills?: readonly AiSkillDefinition[];
  messages: readonly AiChatMessage[];
  activeContext?: AiActiveWorkspaceContext | null;
  audienceScope?: AiAudienceScope | null;
  availableActions?: readonly SpotlightActionDescriptor[];
  maxSteps?: number;
  maxModelCalls?: number;
  softTokensBudget?: number;
  maxTokensBudget?: number;
  deadlineMinutes?: number;
  runtimeBudget?: Partial<AiRuntimeBudget>;
  allowedOrigins: readonly string[];
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
  onEvent?: (event: AiAgentStreamEvent) => void;
  onUsageUpdate?: (usage: AiUsageCounters) => void;
}

/**
 * Pure TypeScript deterministic harness loop used when `AGENT_RUNNER_INTERNAL_URL` is not configured
 * (e.g. fast unit tests with custom `fetchImpl` and zero LangGraph / LangChain dependencies).
 */
export async function runDirectHarnessLoop(
  options: DirectHarnessTurnOptions
): Promise<AiAgentRunResponse> {
  const runId = options.runId ?? randomUUID();
  const budget = resolveEffectiveRuntimeBudget({
    maxSteps: options.maxSteps,
    maxModelCalls: options.maxModelCalls,
    maxTokensBudget: options.maxTokensBudget,
    deadlineMinutes: options.deadlineMinutes,
    runtimeBudget: options.runtimeBudget,
  });
  const hardCallCap = budget.maxModelCalls;
  const hardTokenCap = budget.maxTotalTokens;
  const softTokenCap =
    options.softTokensBudget && options.softTokensBudget > 0 ? options.softTokensBudget : 0;
  const deadlineAtMs = Date.now() + budget.deadlineMs;

  const activeContext = options.activeContext ?? null;
  const audienceScope = options.audienceScope ?? null;
  const availableActions = options.availableActions ?? [];
  const latestUserQuery =
    [...options.messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  const isHardBudgetExhausted = (usage: AiUsageCounters): boolean =>
    usage.modelCalls >= hardCallCap ||
    (hardTokenCap > 0 && usage.totalTokens >= hardTokenCap) ||
    Date.now() >= deadlineAtMs;

  // 1. Discover context & route tools
  const catalog = await options.toolBroker.fetchCatalog(options.actorUserId, options.signal, {
    actorProof: options.actorProof,
  });
  if (
    catalog.brokerError &&
    (catalog.brokerError.statusCode === 401 ||
      catalog.brokerError.statusCode === 403 ||
      catalog.brokerError.statusCode === 423)
  ) {
    const { UpstreamInferenceError } = await import('../inference/upstream.js');
    throw new UpstreamInferenceError(
      catalog.brokerError.statusCode,
      catalog.brokerError.code,
      catalog.brokerError.message
    );
  }
  const agentAllowedTools = filterToolsByAgentPolicy(
    catalog.tools,
    options.toolPolicy,
    options.allowedToolIds
  );
  const routed = selectRoutedToolsForTurn({
    authorizedTools: agentAllowedTools,
    userQuery: latestUserQuery,
    activeContext,
    audienceScope,
  });

  const toolLookup = new Map<string, AppAiToolDescriptor>();
  for (const desc of agentAllowedTools) {
    toolLookup.set(toOpenAiToolName(desc.tool.id), desc);
    toolLookup.set(desc.tool.id, desc);
  }

  let openAiTools: AiToolDefinition[] = routed.selectedTools.map((desc) => ({
    name: toOpenAiToolName(desc.tool.id),
    description: `[${desc.appName}] ${desc.tool.title}：${desc.tool.description}`,
    parameters: toOpenAiParametersJsonSchema(desc.tool.inputSchema),
    requiresApproval: desc.tool.kind === 'mutation',
  }));

  const spotlightTool =
    options.toolPolicy === 'none' ? null : buildSpotlightNavToolDef(availableActions);
  if (spotlightTool) openAiTools.push(spotlightTool);
  for (const skillTool of buildMountedSkillToolDefs(options.mountedSkills ?? [])) {
    openAiTools.push(skillTool);
  }

  const systemPrompt = buildOrchestratorSystemPrompt({
    baseSystemPrompt: options.baseSystemPrompt,
    actorDisplayName: catalog.actor.displayName,
    actorLogin: options.actorLogin || catalog.actor.login,
    activeContext,
    audienceScope,
    tools: routed.selectedTools,
    availableActions: options.toolPolicy === 'none' ? [] : availableActions,
    mountedSkills: options.mountedSkills,
  });

  let messages: AiChatMessage[] = [
    { role: 'system', content: systemPrompt },
    ...options.messages.filter((m) => m.role !== 'system'),
  ];
  let steps: AiAgentToolStep[] = [];
  let outputs: AiToolRichOutput[] = [];
  let clientActions: AiClientAction[] = [];
  let evidenceReceipts: AiEvidenceReceipt[] = [];
  let evidenceBytesUsed = 0;
  let mutationPlanCount = 0;
  let legacyAction: SpotlightAiResolvedAction | null = null;
  let awaitingConfirmation = false;
  let toolBudgetExhausted = false;
  let budgetTruncated = false;
  let budgetNotice = '';
  let iteration = 0;
  let model = options.settings.model;
  let finalContent = '';
  let reasoningContent = '';
  let usage: AiUsageCounters = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  const applyBudgetFinalize = () => {
    const fin = synthesizeBudgetFinalizeOutput({
      usage,
      hardTokenCap,
      hardCallCap,
      existingNotice: budgetNotice,
      finalContent,
      steps,
    });
    options.onEvent?.({ type: 'text.delta', delta: fin.streamDelta });
    finalContent = fin.synthesized;
    budgetTruncated = true;
    budgetNotice = fin.notice;
  };

  while (true) {
    if (isHardBudgetExhausted(usage)) {
      if (Date.now() >= deadlineAtMs && !budgetNotice) {
        budgetNotice = `已达单任务执行时限预算（${Math.round(budget.deadlineMs / 1000)}s），已输出当前阶段结论。`;
      }
      applyBudgetFinalize();
      break;
    }

    const hitSoftTokens = softTokenCap > 0 && usage.totalTokens >= softTokenCap;
    const hitToolCap =
      toolBudgetExhausted || steps.length >= budget.maxToolCalls || budget.maxToolCalls === 0;
    const allowToolsOnThisStep =
      !awaitingConfirmation &&
      !hitSoftTokens &&
      !hitToolCap &&
      iteration + 1 < hardCallCap &&
      openAiTools.length > 0;

    const toolsForCall = allowToolsOnThisStep ? openAiTools : undefined;
    const budgetPlan = planNextModelCallBudget({
      hardTokenCap,
      maxInputTokens: budget.maxInputTokens,
      maxOutputTokens: budget.maxOutputTokens,
      currentTotalTokens: usage.totalTokens,
      messages,
      tools: toolsForCall,
    });
    if (!budgetPlan.allowCall) {
      if (budgetPlan.blockNotice) budgetNotice = budgetPlan.blockNotice;
      applyBudgetFinalize();
      break;
    }

    let emittedSeparatorForStep = false;
    const sharedCallOpts = {
      settings: options.settings,
      role: options.role,
      messages,
      tools: toolsForCall,
      temperature: 0.2,
      ...(budgetPlan.maxCompletionTokens !== undefined
        ? { maxTokens: budgetPlan.maxCompletionTokens }
        : {}),
      allowedOrigins: options.allowedOrigins,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
    };

    const completion = options.onEvent
      ? await executeChatCompletionStream({
          ...sharedCallOpts,
          onEvent: (ev) => {
            if (ev.type === 'reasoning.delta' && ev.delta) {
              options.onEvent?.({ type: 'reasoning.delta', delta: ev.delta });
            } else if (ev.type === 'text.delta' && ev.delta) {
              if (finalContent.length > 0 && !emittedSeparatorForStep) {
                emittedSeparatorForStep = true;
                options.onEvent?.({ type: 'text.delta', delta: '\n\n' });
              }
              options.onEvent?.({ type: 'text.delta', delta: ev.delta });
            }
          },
        })
      : await executeChatCompletion(sharedCallOpts);

    usage = {
      modelCalls: usage.modelCalls + completion.usage.modelCalls,
      inputTokens: usage.inputTokens + completion.usage.inputTokens,
      outputTokens: usage.outputTokens + completion.usage.outputTokens,
      totalTokens: usage.totalTokens + completion.usage.totalTokens,
    };
    options.onUsageUpdate?.(usage);

    reasoningContent = [reasoningContent, completion.reasoningContent ?? '']
      .filter(Boolean)
      .join('\n');
    finalContent = [finalContent, completion.content]
      .filter((s) => Boolean(s && s.trim()))
      .join('\n\n');
    model = completion.model;
    iteration += 1;

    if (completion.toolCalls.length > 0 && allowToolsOnThisStep && iteration < hardCallCap) {
      messages = [
        ...messages,
        {
          role: 'assistant',
          content: completion.content || '',
          toolCalls: completion.toolCalls,
        },
      ];

      const pre = partitionAndExecuteSkillToolCalls({
        pendingToolCalls: completion.toolCalls,
        messages,
        steps,
        openAiTools,
        mountedSkills: options.mountedSkills ?? [],
        agentAllowedTools,
        maxEvidenceBytes: budget.maxEvidenceBytes,
        onEvent: options.onEvent,
      });
      openAiTools = pre.openAiTools;
      messages = pre.messages;
      steps = pre.steps;

      if (pre.remainingCalls.length > 0) {
        const batch = await executeAgentToolBatch({
          pendingToolCalls: pre.remainingCalls,
          messages,
          steps,
          outputs,
          clientActions,
          evidenceReceipts,
          evidenceBytesUsed,
          mutationPlanCount,
          legacyAction,
          awaitingConfirmation,
          toolLookup,
          availableActions,
          actorUserId: options.actorUserId,
          actorProof: options.actorProof,
          activeContext,
          audienceScope,
          usage,
          budget,
          deadlineAtMs,
          toolBroker: options.toolBroker,
          signal: options.signal,
          onEvent: options.onEvent,
        });
        messages = batch.messages;
        steps = batch.steps;
        outputs = batch.outputs;
        clientActions = batch.clientActions;
        evidenceReceipts = batch.evidenceReceipts;
        evidenceBytesUsed = batch.evidenceBytesUsed;
        mutationPlanCount = batch.mutationPlanCount;
        legacyAction = batch.legacyAction;
        awaitingConfirmation = batch.awaitingConfirmation;
        toolBudgetExhausted = toolBudgetExhausted || batch.toolBudgetExhausted;
        budgetTruncated = budgetTruncated || batch.budgetTruncated;
        budgetNotice = batch.budgetNotice || budgetNotice;
      }

      if (isHardBudgetExhausted(usage)) {
        applyBudgetFinalize();
        break;
      }
      continue;
    }

    const hitDirectTokenCap =
      hardTokenCap > 0 && (usage.totalTokens >= hardTokenCap || completion.finishReason === 'length');
    const hitToolBudgetConvergence = hitToolCap && budget.maxToolCalls > 0;
    let directBudgetNotice =
      budgetNotice ||
      (hitToolBudgetConvergence
        ? `已达单任务工具执行次数预算上限（${steps.length}/${budget.maxToolCalls}），已停止继续调用工具并汇总当前结果。`
        : '');
    if (hitDirectTokenCap) {
      directBudgetNotice = `已达单任务 Token 硬预算上限（${usage.totalTokens}/${hardTokenCap}），输出已按硬预算边界截断。`;
      const quote = `> ${directBudgetNotice}`;
      finalContent = finalContent ? `${finalContent}\n\n${quote}` : quote;
      options.onEvent?.({ type: 'text.delta', delta: `\n\n${quote}` });
      budgetTruncated = true;
      budgetNotice = directBudgetNotice;
    } else if (
      (budgetTruncated || hitToolBudgetConvergence) &&
      directBudgetNotice &&
      !finalContent.includes(directBudgetNotice)
    ) {
      const quote = `> ${directBudgetNotice}`;
      finalContent = finalContent ? `${finalContent}\n\n${quote}` : quote;
      options.onEvent?.({ type: 'text.delta', delta: `\n\n${quote}` });
      budgetTruncated = true;
      budgetNotice = directBudgetNotice;
    }
    break;
  }

  const safeSteps = steps.slice(0, 16);
  const safeOutputs = outputs.slice(0, 12);
  const safeClientActions = clientActions.slice(0, 8);
  const safeEvidence = evidenceReceipts.slice(0, 24);
  const fallbackSummary =
    safeSteps[safeSteps.length - 1]?.summary ||
    (legacyAction
      ? `已匹配操作：${legacyAction.appName} · ${legacyAction.title}`
      : '已完成处理。');

  const response = AiAgentRunResponseSchema.parse({
    requestId: randomUUID(),
    runId,
    ...(options.taskId ? { taskId: options.taskId } : {}),
    model: model || options.settings.model,
    content: (finalContent.trim() || fallbackSummary).slice(0, 24_000),
    ...(reasoningContent ? { reasoningContent: reasoningContent.slice(0, 24_000) } : {}),
    steps: safeSteps,
    outputs: safeOutputs,
    ...(safeEvidence.length > 0 ? { evidence: safeEvidence } : {}),
    clientActions: safeClientActions,
    ...(legacyAction ? { legacyAction } : {}),
    ...(budgetTruncated ? { budgetTruncated: true } : {}),
    ...(budgetNotice ? { budgetNotice: budgetNotice.slice(0, 500) } : {}),
    usage,
  });

  options.onEvent?.({ type: 'done', response });
  return response;
}
