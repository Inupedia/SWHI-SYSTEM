import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import type { UsageSummary } from './types.js';

type Budget = { maxModelCalls: number; maxTokens: number; maxSubagents: number };
export type ModelUsageDelta = Pick<UsageSummary, 'modelCalls' | 'inputTokens' | 'outputTokens' | 'totalTokens'>;

function tokenCount(value: unknown): number {
  const count = Number(value ?? 0);
  return Number.isFinite(count) && count > 0 ? count : 0;
}

export function readModelUsageDelta(notification: HarnessNotification): ModelUsageDelta | null {
  if (notification.method !== 'session.event') return null;
  const event = notification.params.event as
    | { type?: unknown; data?: Record<string, unknown> }
    | undefined;
  if (!event || (event.type !== 'assistant/message' && event.type !== 'assistant/attempt')) {
    return null;
  }

  const data = event.data ?? {};
  const message = data.message as { usage?: Record<string, unknown> } | undefined;
  const usage = (data.usage ?? message?.usage) as Record<string, unknown> | undefined;
  const inputTokens = tokenCount(usage?.inputTokens);
  const outputTokens = tokenCount(usage?.outputTokens);
  const explicitTotal = tokenCount(usage?.totalTokens);
  return {
    // A settled attempt counts even when it emitted no surface message or token accounting.
    modelCalls: 1,
    inputTokens,
    outputTokens,
    totalTokens: explicitTotal || inputTokens + outputTokens +
      tokenCount(usage?.cacheReadTokens ?? usage?.cacheRead) + tokenCount(usage?.cacheWriteTokens ?? usage?.cacheWrite),
  };
}

export class LiveUsageBudget {
  private maxObservedCallTokens = 0;
  private readonly activeSubagents = new Set<string>();
  private readonly knownSubagents = new Set<string>();
  private anonymousSubagentId = 0;

  constructor(
    private readonly usage: UsageSummary,
    private readonly budget: Budget
  ) {}

  get tokenSafeLimit(): number {
    if (this.budget.maxTokens === 0) return Infinity;
    const tokenReserve = Math.min(
      Math.floor(this.budget.maxTokens * 0.1),
      this.maxObservedCallTokens * (1 + this.activeSubagents.size)
    );
    return Math.max(1, this.budget.maxTokens - tokenReserve);
  }

  get exhaustionReason(): 'model_calls' | 'tokens' | 'subagents' | null {
    if (this.activeSubagents.size > this.budget.maxSubagents) return 'subagents';
    if (this.usage.totalTokens >= this.tokenSafeLimit) return 'tokens';
    // A child session can already have a provider request in flight when the
    // parent or another child finishes. Reserve one request per active child
    // so aborting at the safe threshold cannot leave those calls over budget.
    const safeModelCallLimit = Math.max(1, this.budget.maxModelCalls - this.activeSubagents.size);
    if (this.budget.maxModelCalls > 0 && this.usage.modelCalls >= safeModelCallLimit) return 'model_calls';
    return null;
  }

  get exhausted(): boolean {
    return this.exhaustionReason !== null;
  }

  record(notification: HarnessNotification): boolean {
    if (notification.method === 'subagent.finished') {
      const childId = notification.params.childSessionId;
      if (typeof childId === 'string') this.activeSubagents.delete(childId);
      return this.exhausted;
    }
    if (notification.method === 'subagent.started') {
      const childId = typeof notification.params.childSessionId === 'string'
        ? notification.params.childSessionId
        : `anonymous-${++this.anonymousSubagentId}`;
      this.activeSubagents.add(childId);
      if (!this.knownSubagents.has(childId)) {
        this.knownSubagents.add(childId);
        this.usage.subagents += 1;
      }
      return this.exhausted;
    }

    const delta = readModelUsageDelta(notification);
    if (!delta) return false;

    this.usage.modelCalls += delta.modelCalls;
    this.usage.inputTokens += delta.inputTokens;
    this.usage.outputTokens += delta.outputTokens;
    this.usage.totalTokens += delta.totalTokens;
    this.maxObservedCallTokens = Math.max(this.maxObservedCallTokens, delta.totalTokens);
    return this.exhausted;
  }
}
