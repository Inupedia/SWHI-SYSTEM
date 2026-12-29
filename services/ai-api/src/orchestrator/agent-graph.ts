import { randomUUID } from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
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
  type AiToolCall,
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

const AgentGraphAnnotation = Annotation.Root({
  messages: Annotation<AiChatMessage[]>({ reducer: (_p, n) => n, default: () => [] }),
  openAiTools: Annotation<AiToolDefinition[]>({ reducer: (_p, n) => n, default: () => [] }),
  toolLookup: Annotation<Map<string, AppAiToolDescriptor>>({
    reducer: (_p, n) => n,
    default: () => new Map(),
  }),
  agentAllowedTools: Annotation<AppAiToolDescriptor[]>({
    reducer: (_p, n) => n,
    default: () => [],
  }),
  pendingToolCalls: Annotation<AiToolCall[]>({ reducer: (_p, n) => n, default: () => [] }),
  steps: Annotation<AiAgentToolStep[]>({ reducer: (_p, n) => n, default: () => [] }),
  outputs: Annotation<AiToolRichOutput[]>({ reducer: (_p, n) => n, default: () => [] }),
  clientActions: Annotation<AiClientAction[]>({ reducer: (_p, n) => n, default: () => [] }),
  evidenceReceipts: Annotation<AiEvidenceReceipt[]>({ reducer: (_p, n) => n, default: () => [] }),
  evidenceBytesUsed: Annotation<number>({ reducer: (_p, n) => n, default: () => 0 }),
  mutationPlanCount: Annotation<number>({ reducer: (_p, n) => n, default: () => 0 }),
  legacyAction: Annotation<SpotlightAiResolvedAction | null>({
    reducer: (_p, n) => n,
    default: () => null,
  }),
  awaitingConfirmation: Annotation<boolean>({ reducer: (_p, n) => n, default: () => false }),
  toolBudgetExhausted: Annotation<boolean>({ reducer: (_p, n) => n, default: () => false }),
  budgetPreBlocked: Annotation<boolean>({ reducer: (_p, n) => n, default: () => false }),
  budgetTruncated: Annotation<boolean>({ reducer: (_p, n) => n, default: () => false }),
  budgetNotice: Annotation<string>({ reducer: (_p, n) => n, default: () => '' }),
  iteration: Annotation<number>({ reducer: (_p, n) => n, default: () => 0 }),
  model: Annotation<string>({ reducer: (_p, n) => n, default: () => '' }),
  finalContent: Annotation<string>({ reducer: (_p, n) => n, default: () => '' }),
  reasoningContent: Annotation<string>({ reducer: (_p, n) => n, default: () => '' }),
  usage: Annotation<AiUsageCounters>({
    reducer: (_p, n) => n,
    default: () => ({ modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0 }),
  }),
});

export interface RunLangGraphAgentOptions {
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
 * Executes a multi-step cross-app SWHI Agent turn orchestrated via `@langchain/langgraph` `StateGraph`:
 * `START -> discover_context -> reason_model <-> execute_tools -> (budget_finalize | END)`.
 * Enforces `ResolvedRuntimeBudget` across model calls, tool calls (<= 16), mutation plans,
 * evidence bytes, input/output token limits, and deadline, plus pre-inference Tool Routing.
 */
export async function runLangGraphAgent(
  options: RunLangGraphAgentOptions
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

  const graph = new StateGraph(AgentGraphAnnotation)
    .addNode('discover_context', async () => {
      const catalog = await options.toolBroker.fetchCatalog(options.actorUserId, options.signal, {
        actorProof: options.actorProof,
      });
      // 1. Filter by Agent allowlist BEFORE any Tool Router selection
      const agentAllowedTools = filterToolsByAgentPolicy(
        catalog.tools,
        options.toolPolicy,
        options.allowedToolIds
      );
      // 2. Deterministic Tool Router selects focused tools for the current intent & context
      const routed = selectRoutedToolsForTurn({
        authorizedTools: agentAllowedTools,
        userQuery: latestUserQuery,
        activeContext,
        audienceScope,
      });

      const lookup = new Map<string, AppAiToolDescriptor>();
      // Allow lookup on all agent-authorized tools while sending only routed OpenAI tool schemas
      for (const desc of agentAllowedTools) {
        lookup.set(toOpenAiToolName(desc.tool.id), desc);
        lookup.set(desc.tool.id, desc);
      }

      const openAiTools: AiToolDefinition[] = routed.selectedTools.map((desc) => ({
        name: toOpenAiToolName(desc.tool.id),
        description: `[${desc.appName}] ${desc.tool.title}：${desc.tool.description}`,
        parameters: toOpenAiParametersJsonSchema(desc.tool.inputSchema),
        requiresApproval: desc.tool.kind === 'mutation',
      }));

      const spotlightTool =
        options.toolPolicy === 'none' ? null : buildSpotlightNavToolDef(availableActions);
      if (spotlightTool) {
        openAiTools.push(spotlightTool);
      }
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

      const nonSystemMessages = options.messages.filter((m) => m.role !== 'system');
      return {
        messages: [{ role: 'system' as const, content: systemPrompt }, ...nonSystemMessages],
        openAiTools,
        toolLookup: lookup,
        agentAllowedTools,
        model: options.settings.model,
      };
    })
    .addNode('reason_model', async (state) => {
      if (isHardBudgetExhausted(state.usage)) {
        const hitDeadline = Date.now() >= deadlineAtMs;
        return {
          pendingToolCalls: [],
          budgetPreBlocked: true,
          ...(hitDeadline
            ? {
                budgetNotice: `已达单任务执行时限预算（${Math.round(budget.deadlineMs / 1000)}s），已输出当前阶段结论。`,
              }
            : {}),
        };
      }
      const hitSoftTokens = softTokenCap > 0 && state.usage.totalTokens >= softTokenCap;
      const hitToolCap =
        state.toolBudgetExhausted ||
        state.steps.length >= budget.maxToolCalls ||
        budget.maxToolCalls === 0;
      const allowToolsOnThisStep =
        !state.awaitingConfirmation &&
        !hitSoftTokens &&
        !hitToolCap &&
        state.iteration + 1 < hardCallCap &&
        state.openAiTools.length > 0;

      const toolsForCall = allowToolsOnThisStep ? state.openAiTools : undefined;
      const budgetPlan = planNextModelCallBudget({
        hardTokenCap,
        maxInputTokens: budget.maxInputTokens,
        maxOutputTokens: budget.maxOutputTokens,
        currentTotalTokens: state.usage.totalTokens,
        messages: state.messages,
        tools: toolsForCall,
      });
      if (!budgetPlan.allowCall) {
        return {
          pendingToolCalls: [],
          budgetPreBlocked: true,
          budgetTruncated: true,
          budgetNotice: budgetPlan.blockNotice ?? state.budgetNotice,
        };
      }

      let emittedSeparatorForStep = false;
      const sharedCallOpts = {
        settings: options.settings,
        role: options.role,
        messages: state.messages,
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
                if (state.finalContent.length > 0 && !emittedSeparatorForStep) {
                  emittedSeparatorForStep = true;
                  options.onEvent?.({ type: 'text.delta', delta: '\n\n' });
                }
                options.onEvent?.({ type: 'text.delta', delta: ev.delta });
              }
            },
          })
        : await executeChatCompletion(sharedCallOpts);

      const nextUsage: AiUsageCounters = {
        modelCalls: state.usage.modelCalls + completion.usage.modelCalls,
        inputTokens: state.usage.inputTokens + completion.usage.inputTokens,
        outputTokens: state.usage.outputTokens + completion.usage.outputTokens,
        totalTokens: state.usage.totalTokens + completion.usage.totalTokens,
      };
      options.onUsageUpdate?.(nextUsage);

      const nextReasoning = [state.reasoningContent, completion.reasoningContent ?? '']
        .filter(Boolean)
        .join('\n');
      let combinedContent = [state.finalContent, completion.content]
        .filter((s) => Boolean(s && s.trim()))
        .join('\n\n');

      if (completion.toolCalls.length > 0 && allowToolsOnThisStep) {
        return {
          messages: [
            ...state.messages,
            {
              role: 'assistant' as const,
              content: completion.content || '',
              toolCalls: completion.toolCalls,
            },
          ],
          pendingToolCalls: completion.toolCalls,
          iteration: state.iteration + 1,
          model: completion.model,
          finalContent: combinedContent,
          reasoningContent: nextReasoning,
          usage: nextUsage,
        };
      }

      const hitDirectTokenCap =
        hardTokenCap > 0 &&
        (nextUsage.totalTokens >= hardTokenCap || completion.finishReason === 'length');
      const hitToolBudgetConvergence = hitToolCap && budget.maxToolCalls > 0;
      let directBudgetNotice =
        state.budgetNotice ||
        (hitToolBudgetConvergence
          ? `已达单任务工具执行次数预算上限（${state.steps.length}/${budget.maxToolCalls}），已停止继续调用工具并汇总当前结果。`
          : '');
      if (hitDirectTokenCap) {
        directBudgetNotice = `已达单任务 Token 硬预算上限（${nextUsage.totalTokens}/${hardTokenCap}），输出已按硬预算边界截断。`;
        const quote = `> ${directBudgetNotice}`;
        combinedContent = combinedContent ? `${combinedContent}\n\n${quote}` : quote;
        options.onEvent?.({ type: 'text.delta', delta: `\n\n${quote}` });
      } else if (
        (state.budgetTruncated || hitToolBudgetConvergence) &&
        directBudgetNotice &&
        !combinedContent.includes(directBudgetNotice)
      ) {
        const quote = `> ${directBudgetNotice}`;
        combinedContent = combinedContent ? `${combinedContent}\n\n${quote}` : quote;
        options.onEvent?.({ type: 'text.delta', delta: `\n\n${quote}` });
      }

      return {
        messages: [...state.messages, { role: 'assistant' as const, content: completion.content }],
        pendingToolCalls: [],
        iteration: state.iteration + 1,
        model: completion.model,
        finalContent: combinedContent,
        reasoningContent: nextReasoning,
        usage: nextUsage,
        ...(hitDirectTokenCap || hitToolBudgetConvergence
          ? { budgetTruncated: true, budgetNotice: directBudgetNotice }
          : {}),
      };
    })
    .addNode('execute_tools', async (state) => {
      const pre = partitionAndExecuteSkillToolCalls({
        pendingToolCalls: state.pendingToolCalls,
        messages: state.messages,
        steps: state.steps,
        openAiTools: state.openAiTools,
        mountedSkills: options.mountedSkills ?? [],
        agentAllowedTools: state.agentAllowedTools,
        maxEvidenceBytes: budget.maxEvidenceBytes,
        onEvent: options.onEvent,
      });
      if (pre.remainingCalls.length === 0) {
        return {
          openAiTools: pre.openAiTools,
          messages: pre.messages,
          pendingToolCalls: [],
          steps: pre.steps,
        };
      }

      const batch = await executeAgentToolBatch({
        pendingToolCalls: pre.remainingCalls,
        messages: pre.messages,
        steps: pre.steps,
        outputs: state.outputs,
        clientActions: state.clientActions,
        evidenceReceipts: state.evidenceReceipts,
        evidenceBytesUsed: state.evidenceBytesUsed,
        mutationPlanCount: state.mutationPlanCount,
        legacyAction: state.legacyAction,
        awaitingConfirmation: state.awaitingConfirmation,
        toolLookup: state.toolLookup,
        availableActions,
        actorUserId: options.actorUserId,
        actorProof: options.actorProof,
        activeContext,
        audienceScope,
        usage: state.usage,
        budget,
        deadlineAtMs,
        toolBroker: options.toolBroker,
        signal: options.signal,
        onEvent: options.onEvent,
      });

      return {
        openAiTools: pre.openAiTools,
        messages: batch.messages,
        pendingToolCalls: [],
        steps: batch.steps,
        outputs: batch.outputs,
        clientActions: batch.clientActions,
        evidenceReceipts: batch.evidenceReceipts,
        evidenceBytesUsed: batch.evidenceBytesUsed,
        mutationPlanCount: batch.mutationPlanCount,
        legacyAction: batch.legacyAction,
        awaitingConfirmation: batch.awaitingConfirmation,
        toolBudgetExhausted: state.toolBudgetExhausted || batch.toolBudgetExhausted,
        budgetTruncated: state.budgetTruncated || batch.budgetTruncated,
        budgetNotice: batch.budgetNotice || state.budgetNotice,
      };
    })
    .addNode('budget_finalize', async (state) => {
      const { synthesized, notice, streamDelta } = synthesizeBudgetFinalizeOutput({
        usage: state.usage,
        hardTokenCap,
        hardCallCap,
        existingNotice: state.budgetNotice,
        finalContent: state.finalContent,
        steps: state.steps,
      });
      options.onEvent?.({ type: 'text.delta', delta: streamDelta });
      return {
        finalContent: synthesized,
        budgetPreBlocked: false,
        budgetTruncated: true,
        budgetNotice: notice,
      };
    })
    .addEdge(START, 'discover_context')
    .addEdge('discover_context', 'reason_model')
    .addConditionalEdges('reason_model', (state) => {
      if (state.budgetPreBlocked) {
        return 'budget_finalize';
      }
      if (state.pendingToolCalls.length > 0 && state.iteration < hardCallCap) {
        return 'execute_tools';
      }
      return END;
    })
    .addConditionalEdges('execute_tools', (state) => {
      if (isHardBudgetExhausted(state.usage)) {
        return 'budget_finalize';
      }
      return 'reason_model';
    })
    .addEdge('budget_finalize', END)
    .compile();

  const finalState = await graph.invoke({});
  const safeSteps = finalState.steps.slice(0, 16);
  const safeOutputs = finalState.outputs.slice(0, 12);
  const safeClientActions = finalState.clientActions.slice(0, 8);
  const safeEvidence = finalState.evidenceReceipts.slice(0, 24);
  const fallbackSummary =
    safeSteps[safeSteps.length - 1]?.summary ||
    (finalState.legacyAction
      ? `已匹配操作：${finalState.legacyAction.appName} · ${finalState.legacyAction.title}`
      : '已完成处理。');

  const response = AiAgentRunResponseSchema.parse({
    requestId: randomUUID(),
    runId,
    ...(options.taskId ? { taskId: options.taskId } : {}),
    model: finalState.model || options.settings.model,
    content: (finalState.finalContent.trim() || fallbackSummary).slice(0, 24_000),
    ...(finalState.reasoningContent
      ? { reasoningContent: finalState.reasoningContent.slice(0, 24_000) }
      : {}),
    steps: safeSteps,
    outputs: safeOutputs,
    ...(safeEvidence.length > 0 ? { evidence: safeEvidence } : {}),
    clientActions: safeClientActions,
    ...(finalState.legacyAction ? { legacyAction: finalState.legacyAction } : {}),
    ...(finalState.budgetTruncated ? { budgetTruncated: true } : {}),
    ...(finalState.budgetNotice ? { budgetNotice: finalState.budgetNotice.slice(0, 500) } : {}),
    usage: finalState.usage,
  });

  options.onEvent?.({ type: 'done', response });
  return response;
}
