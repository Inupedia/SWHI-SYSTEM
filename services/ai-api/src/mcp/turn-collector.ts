import type {
  AiAgentStreamEvent,
  AiAgentToolStep,
  AiClientAction,
  AiEvidenceReceipt,
  AiToolRichOutput,
  AiUsageCounters,
  SpotlightAiResolvedAction,
} from '@swhi/system-contracts';

export interface McpTurnCollectorOptions {
  startedAtMs?: number;
  defaultModel: string;
  onEvent?: (event: AiAgentStreamEvent) => void;
  onUsageUpdate?: (usage: AiUsageCounters) => void;
}

export class ActiveMcpTurnCollector {
  readonly startedAtMs: number;
  ttftMs: number | null = null;
  model: string;
  reasoningContent = '';
  streamedText = '';
  readonly steps: AiAgentToolStep[] = [];
  readonly outputs: AiToolRichOutput[] = [];
  readonly clientActions: AiClientAction[] = [];
  readonly evidenceReceipts: AiEvidenceReceipt[] = [];
  evidenceBytesUsed = 0;
  mutationPlanCount = 0;
  legacyAction: SpotlightAiResolvedAction | null = null;
  awaitingConfirmation = false;
  budgetTruncated = false;
  budgetNotice = '';
  usage: AiUsageCounters = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };
  usageLedgerRecordedCalls = 0;

  private needSeparatorBeforeNextText = false;
  private emittedTextInCurrentCall = false;
  private readonly onEvent?: (event: AiAgentStreamEvent) => void;
  private readonly onUsageUpdate?: (usage: AiUsageCounters) => void;

  constructor(options: McpTurnCollectorOptions) {
    this.startedAtMs = options.startedAtMs ?? Date.now();
    this.model = options.defaultModel;
    this.onEvent = options.onEvent;
    this.onUsageUpdate = options.onUsageUpdate;
  }

  beginModelCall(resolvedModel: string): void {
    this.model = resolvedModel || this.model;
    if (this.streamedText.trim().length > 0) {
      this.needSeparatorBeforeNextText = true;
    }
    this.emittedTextInCurrentCall = false;
  }

  private markFirstToken(): void {
    if (this.ttftMs === null) {
      this.ttftMs = Math.max(0, Date.now() - this.startedAtMs);
    }
  }

  emitReasoningDelta(delta: string): void {
    if (!delta) return;
    this.markFirstToken();
    this.reasoningContent += delta;
    this.onEvent?.({ type: 'reasoning.delta', delta });
  }

  emitTextDelta(delta: string): void {
    if (!delta) return;
    this.markFirstToken();
    if (this.needSeparatorBeforeNextText && !this.emittedTextInCurrentCall) {
      this.needSeparatorBeforeNextText = false;
      this.emittedTextInCurrentCall = true;
      this.streamedText += '\n\n';
      this.onEvent?.({ type: 'text.delta', delta: '\n\n' });
    } else {
      this.emittedTextInCurrentCall = true;
    }
    this.streamedText += delta;
    this.onEvent?.({ type: 'text.delta', delta });
  }

  recordNonStreamCompletion(params: {
    model: string;
    content?: string;
    reasoningContent?: string;
  }): void {
    if (params.model) this.model = params.model;
    if (params.reasoningContent) {
      this.emitReasoningDelta(
        this.reasoningContent ? `\n${params.reasoningContent}` : params.reasoningContent
      );
    }
    if (params.content && params.content.trim()) {
      this.emitTextDelta(params.content);
    }
  }

  addModelUsage(
    delta: { inputTokens: number; outputTokens: number; totalTokens: number },
    ledgerRecorded: boolean
  ): void {
    this.usage = {
      modelCalls: this.usage.modelCalls + 1,
      inputTokens: this.usage.inputTokens + Math.max(0, delta.inputTokens),
      outputTokens: this.usage.outputTokens + Math.max(0, delta.outputTokens),
      totalTokens: this.usage.totalTokens + Math.max(0, delta.totalTokens),
    };
    if (ledgerRecorded) {
      this.usageLedgerRecordedCalls += 1;
    }
    this.onUsageUpdate?.(this.usage);
  }

  recordToolStart(step: AiAgentToolStep): void {
    this.onEvent?.({ type: 'tool.start', step });
  }

  recordToolResult(params: {
    step: AiAgentToolStep;
    output?: AiToolRichOutput;
    clientActions?: readonly AiClientAction[];
    receipts?: readonly AiEvidenceReceipt[];
    consumedBytes?: number;
    isPendingConfirmation?: boolean;
  }): void {
    if (this.steps.length < 16) {
      this.steps.push(params.step);
    }
    if (params.output && this.outputs.length < 12) {
      this.outputs.push(params.output);
    }
    for (const action of params.clientActions ?? []) {
      if (this.clientActions.length < 8) {
        this.clientActions.push(action);
      }
    }
    for (const receipt of params.receipts ?? []) {
      if (this.evidenceReceipts.length < 24) {
        this.evidenceReceipts.push(receipt);
      }
    }
    if (params.consumedBytes && params.consumedBytes > 0) {
      this.evidenceBytesUsed += params.consumedBytes;
    }
    if (params.isPendingConfirmation) {
      this.awaitingConfirmation = true;
      this.mutationPlanCount += 1;
    }
    this.onEvent?.({
      type: 'tool.result',
      step: params.step,
      ...(params.output ? { output: params.output } : {}),
      ...(params.clientActions && params.clientActions.length > 0
        ? { clientActions: [...params.clientActions] }
        : {}),
    });
  }

  markBudgetTruncated(notice: string): void {
    this.budgetTruncated = true;
    if (notice && !this.budgetNotice) {
      this.budgetNotice = notice;
    }
  }
}

const activeTurnCollectors = new Map<string, ActiveMcpTurnCollector>();

export function registerMcpTurnCollector(
  mcpRunId: string,
  options: McpTurnCollectorOptions
): { collector: ActiveMcpTurnCollector; dispose: () => void } {
  const collector = new ActiveMcpTurnCollector(options);
  activeTurnCollectors.set(mcpRunId, collector);
  return {
    collector,
    dispose: () => {
      if (activeTurnCollectors.get(mcpRunId) === collector) {
        activeTurnCollectors.delete(mcpRunId);
      }
    },
  };
}

export function getMcpTurnCollector(
  runId: string,
  rootRunId?: string | null
): ActiveMcpTurnCollector | null {
  return (
    activeTurnCollectors.get(runId) ??
    (rootRunId && rootRunId !== runId ? activeTurnCollectors.get(rootRunId) : undefined) ??
    null
  );
}
