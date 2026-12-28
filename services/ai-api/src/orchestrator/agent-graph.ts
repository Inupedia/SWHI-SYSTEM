import { randomUUID } from 'node:crypto';
import { Annotation, END, START, StateGraph } from '@langchain/langgraph';
import {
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
  type AiRole,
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
  buildOrchestratorSystemPrompt,
  buildSpotlightNavToolDef,
  filterToolsByAgentPolicy,
  safeParseJsonObject,
  SPOTLIGHT_NAV_TOOL_NAME,
  summarizeRichOutputForModel,
} from './agent-prompt.js';
import type { AiToolBrokerAdapter } from './tool-broker-client.js';

const AgentGraphAnnotation = Annotation.Root({
  messages: Annotation<AiChatMessage[]>({ reducer: (_p, n) => n, default: () => [] }),
  openAiTools: Annotation<AiToolDefinition[]>({ reducer: (_p, n) => n, default: () => [] }),
  toolLookup: Annotation<Map<string, AppAiToolDescriptor>>({
    reducer: (_p, n) => n,
    default: () => new Map(),
  }),
  pendingToolCalls: Annotation<AiToolCall[]>({ reducer: (_p, n) => n, default: () => [] }),
  steps: Annotation<AiAgentToolStep[]>({ reducer: (_p, n) => n, default: () => [] }),
  outputs: Annotation<AiToolRichOutput[]>({ reducer: (_p, n) => n, default: () => [] }),
  clientActions: Annotation<AiClientAction[]>({ reducer: (_p, n) => n, default: () => [] }),
  legacyAction: Annotation<SpotlightAiResolvedAction | null>({
    reducer: (_p, n) => n,
    default: () => null,
  }),
  awaitingConfirmation: Annotation<boolean>({ reducer: (_p, n) => n, default: () => false }),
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
  settings: DecryptedAiModelSettings;
  role: AiRole;
  actorUserId: string;
  actorLogin?: string;
  baseSystemPrompt?: string | null;
  toolPolicy?: AiAgentToolPolicy;
  allowedToolIds?: readonly string[];
  messages: readonly AiChatMessage[];
  activeContext?: AiActiveWorkspaceContext | null;
  audienceScope?: AiAudienceScope | null;
  availableActions?: readonly SpotlightActionDescriptor[];
  maxSteps?: number;
  maxModelCalls?: number;
  softTokensBudget?: number;
  maxTokensBudget?: number;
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
 * Enforces zero-overrun hard budget cutoffs on both `maxTokensBudget` and `maxModelCalls`.
 */
export async function runLangGraphAgent(
  options: RunLangGraphAgentOptions
): Promise<AiAgentRunResponse> {
  const stepCap = Math.min(Math.max(1, options.maxSteps ?? 5), 6);
  const hardCallCap =
    options.maxModelCalls && options.maxModelCalls > 0
      ? Math.min(stepCap, options.maxModelCalls)
      : stepCap;
  const hardTokenCap =
    options.maxTokensBudget && options.maxTokensBudget > 0 ? options.maxTokensBudget : 0;
  const softTokenCap =
    options.softTokensBudget && options.softTokensBudget > 0 ? options.softTokensBudget : 0;

  const activeContext = options.activeContext ?? null;
  const audienceScope = options.audienceScope ?? null;
  const availableActions = options.availableActions ?? [];

  const isHardBudgetExhausted = (usage: AiUsageCounters): boolean =>
    usage.modelCalls >= hardCallCap || (hardTokenCap > 0 && usage.totalTokens >= hardTokenCap);

  const graph = new StateGraph(AgentGraphAnnotation)
    .addNode('discover_context', async () => {
      const catalog = await options.toolBroker.fetchCatalog(options.actorUserId, options.signal);
      const scopedTools = filterToolsByAgentPolicy(
        catalog.tools,
        options.toolPolicy,
        options.allowedToolIds
      );
      const lookup = new Map<string, AppAiToolDescriptor>();
      const openAiTools: AiToolDefinition[] = [];

      for (const desc of scopedTools) {
        const fnName = toOpenAiToolName(desc.tool.id);
        lookup.set(fnName, desc);
        lookup.set(desc.tool.id, desc);
        openAiTools.push({
          name: fnName,
          description: `[${desc.appName}] ${desc.tool.title}：${desc.tool.description}`,
          parameters: toOpenAiParametersJsonSchema(desc.tool.inputSchema),
          requiresApproval: desc.tool.kind === 'mutation',
        });
      }

      const spotlightTool =
        options.toolPolicy === 'none' ? null : buildSpotlightNavToolDef(availableActions);
      if (spotlightTool) {
        openAiTools.push(spotlightTool);
      }

      const systemPrompt = buildOrchestratorSystemPrompt({
        baseSystemPrompt: options.baseSystemPrompt,
        actorDisplayName: catalog.actor.displayName,
        actorLogin: options.actorLogin || catalog.actor.login,
        activeContext,
        audienceScope,
        tools: scopedTools,
        availableActions: options.toolPolicy === 'none' ? [] : availableActions,
      });

      const nonSystemMessages = options.messages.filter((m) => m.role !== 'system');
      return {
        messages: [{ role: 'system' as const, content: systemPrompt }, ...nonSystemMessages],
        openAiTools,
        toolLookup: lookup,
        model: options.settings.model,
      };
    })
    .addNode('reason_model', async (state) => {
      const hitSoftTokens = softTokenCap > 0 && state.usage.totalTokens >= softTokenCap;
      const allowToolsOnThisStep =
        !state.awaitingConfirmation &&
        !hitSoftTokens &&
        state.iteration + 1 < hardCallCap &&
        state.openAiTools.length > 0 &&
        !isHardBudgetExhausted(state.usage);

      const toolsForCall = allowToolsOnThisStep ? state.openAiTools : undefined;
      let emittedSeparatorForStep = false;

      const completion = options.onEvent
        ? await executeChatCompletionStream({
            settings: options.settings,
            role: options.role,
            messages: state.messages,
            tools: toolsForCall,
            temperature: 0.2,
            allowedOrigins: options.allowedOrigins,
            fetchImpl: options.fetchImpl,
            signal: options.signal,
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
        : await executeChatCompletion({
            settings: options.settings,
            role: options.role,
            messages: state.messages,
            tools: toolsForCall,
            temperature: 0.2,
            allowedOrigins: options.allowedOrigins,
            fetchImpl: options.fetchImpl,
            signal: options.signal,
          });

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
      const combinedContent = [state.finalContent, completion.content]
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

      return {
        messages: [...state.messages, { role: 'assistant' as const, content: completion.content }],
        pendingToolCalls: [],
        iteration: state.iteration + 1,
        model: completion.model,
        finalContent: combinedContent,
        reasoningContent: nextReasoning,
        usage: nextUsage,
      };
    })
    .addNode('execute_tools', async (state) => {
      const nextMessages = [...state.messages];
      const nextSteps = [...state.steps];
      const nextOutputs = [...state.outputs];
      const nextClientActions = [...state.clientActions];
      let nextLegacyAction = state.legacyAction;
      let nextAwaitingConfirmation = state.awaitingConfirmation;

      for (const tc of state.pendingToolCalls) {
        const parsedArgs = safeParseJsonObject(tc.argumentsJson);

        if (tc.name === SPOTLIGHT_NAV_TOOL_NAME) {
          const matched = availableActions.find(
            (a) => a.appId === parsedArgs.appId && a.commandId === parsedArgs.commandId
          );
          if (matched) {
            nextLegacyAction = {
              appId: matched.appId,
              appName: matched.appName,
              commandId: matched.commandId,
              source: matched.source,
              mode: matched.mode,
              title: matched.title,
              ...(matched.route ? { route: matched.route } : {}),
              ...(typeof parsedArgs.inputText === 'string' && parsedArgs.inputText
                ? { inputText: parsedArgs.inputText }
                : {}),
              ...(matched.windowId ? { windowId: matched.windowId } : {}),
              ...(matched.instanceId ? { instanceId: matched.instanceId } : {}),
            };
            nextMessages.push({
              role: 'tool',
              toolCallId: tc.id,
              name: tc.name,
              content: JSON.stringify({
                ok: true,
                summary: `已准备快捷动作：${matched.appName} · ${matched.title}`,
              }),
            });
          } else {
            nextMessages.push({
              role: 'tool',
              toolCallId: tc.id,
              name: tc.name,
              content: JSON.stringify({ ok: false, summary: '未找到匹配的已授权快捷命令' }),
            });
          }
          continue;
        }

        const descriptor = state.toolLookup.get(tc.name);
        if (!descriptor) {
          nextMessages.push({
            role: 'tool',
            toolCallId: tc.id,
            name: tc.name,
            content: JSON.stringify({ ok: false, summary: `未知或未授权的工具 ${tc.name}` }),
          });
          continue;
        }

        const runningStep: AiAgentToolStep = {
          callId: tc.id,
          toolId: descriptor.tool.id,
          title: descriptor.tool.title,
          appId: descriptor.appId,
          appName: descriptor.appName,
          kind: descriptor.tool.kind,
          status: 'running',
        };
        options.onEvent?.({ type: 'tool.start', step: runningStep });

        if (descriptor.tool.executionTarget === 'client' && descriptor.appId !== 'system') {
          const clientAction: AiClientAction = {
            type: 'client.tool',
            appId: descriptor.appId,
            toolId: descriptor.tool.id,
            args: parsedArgs,
            title: descriptor.tool.title,
          };
          nextClientActions.push(clientAction);
          const doneStep: AiAgentToolStep = {
            ...runningStep,
            status: 'completed',
            summary: `已向「${descriptor.appName}」前端窗口下发指令`,
          };
          nextSteps.push(doneStep);
          options.onEvent?.({
            type: 'tool.result',
            step: doneStep,
            clientActions: [clientAction],
          });
          nextMessages.push({
            role: 'tool',
            toolCallId: tc.id,
            name: tc.name,
            content: JSON.stringify({ ok: true, summary: doneStep.summary }),
          });
          continue;
        }

        const phase = descriptor.tool.kind === 'mutation' ? 'plan' : 'query';
        const outcome = await options.toolBroker.executeTool(
          {
            actorUserId: options.actorUserId,
            toolId: descriptor.tool.id,
            phase,
            input: parsedArgs,
            activeContext,
            audienceScope,
          },
          options.signal
        );

        const isPendingConfirm =
          outcome.ok &&
          descriptor.tool.kind === 'mutation' &&
          outcome.output?.renderer === 'mutation-plan';
        if (isPendingConfirm) {
          nextAwaitingConfirmation = true;
        }

        const finishedStep: AiAgentToolStep = {
          ...runningStep,
          status: !outcome.ok
            ? 'error'
            : isPendingConfirm
              ? 'awaiting_confirmation'
              : 'completed',
          summary: outcome.summary,
        };
        nextSteps.push(finishedStep);
        if (outcome.output && nextOutputs.length < 12) {
          nextOutputs.push(outcome.output);
        }
        for (const action of outcome.clientActions) {
          if (nextClientActions.length < 8) {
            nextClientActions.push(action);
          }
        }

        options.onEvent?.({
          type: 'tool.result',
          step: finishedStep,
          ...(outcome.output ? { output: outcome.output } : {}),
          ...(outcome.clientActions.length > 0 ? { clientActions: outcome.clientActions } : {}),
        });

        nextMessages.push({
          role: 'tool',
          toolCallId: tc.id,
          name: tc.name,
          content: JSON.stringify({
            ok: outcome.ok,
            phase,
            awaitingUserConfirmation: isPendingConfirm,
            summary: outcome.summary,
            ...(outcome.data ? { data: outcome.data } : {}),
            ...(outcome.output ? { outputSummary: summarizeRichOutputForModel(outcome.output) } : {}),
          }).slice(0, 12_000),
        });
      }

      return {
        messages: nextMessages,
        pendingToolCalls: [],
        steps: nextSteps,
        outputs: nextOutputs,
        clientActions: nextClientActions,
        legacyAction: nextLegacyAction,
        awaitingConfirmation: nextAwaitingConfirmation,
      };
    })
    .addNode('budget_finalize', async (state) => {
      const hitTokens = hardTokenCap > 0 && state.usage.totalTokens >= hardTokenCap;
      const notice = hitTokens
        ? `已达单任务 Token 硬预算上限（${state.usage.totalTokens}/${hardTokenCap}），已零超额停机并保留全部已完成工具结果。`
        : `已达单任务模型请求次数上限（${state.usage.modelCalls}/${hardCallCap}），已零超额停机并保留全部已完成工具结果。`;
      const stepLines = state.steps
        .map((s) => `- **${s.appName} · ${s.title}**：${s.summary ?? '已执行'}`)
        .join('\n');
      const synthesized = [
        state.finalContent.trim(),
        stepLines || '已完成工具调用。',
        `> ${notice}`,
      ]
        .filter(Boolean)
        .join('\n\n');

      if (options.onEvent) {
        const delta = state.finalContent.trim()
          ? `\n\n${stepLines}\n\n> ${notice}`
          : synthesized;
        options.onEvent({ type: 'text.delta', delta });
      }

      return {
        finalContent: synthesized,
        budgetTruncated: true,
        budgetNotice: notice,
      };
    })
    .addEdge(START, 'discover_context')
    .addEdge('discover_context', 'reason_model')
    .addConditionalEdges('reason_model', (state) => {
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
  const fallbackSummary =
    finalState.steps[finalState.steps.length - 1]?.summary ||
    (finalState.legacyAction
      ? `已匹配操作：${finalState.legacyAction.appName} · ${finalState.legacyAction.title}`
      : '已完成处理。');

  const response: AiAgentRunResponse = {
    requestId: randomUUID(),
    model: finalState.model || options.settings.model,
    content: finalState.finalContent.trim() || fallbackSummary,
    ...(finalState.reasoningContent ? { reasoningContent: finalState.reasoningContent } : {}),
    steps: finalState.steps,
    outputs: finalState.outputs,
    clientActions: finalState.clientActions,
    ...(finalState.legacyAction ? { legacyAction: finalState.legacyAction } : {}),
    ...(finalState.budgetTruncated ? { budgetTruncated: true } : {}),
    ...(finalState.budgetNotice ? { budgetNotice: finalState.budgetNotice } : {}),
    usage: finalState.usage,
  };

  options.onEvent?.({ type: 'done', response });
  return response;
}
