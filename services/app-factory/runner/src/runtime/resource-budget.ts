import type { HarnessNotification } from '@deepseek-ai/dsh-sdk-client';
import type { UsageSummary } from '../types.js';

export const MAX_TOKEN_SAFETY_RESERVE_RATIO = 0.1;

export type ModelUsageDelta = Pick<UsageSummary, 'modelCalls' | 'inputTokens' | 'outputTokens' | 'totalTokens'>;

export interface ApprovedAdditionalBudget {
  modelCalls: number;
  tokens: number;
}

export interface ResourceBudgetConfig {
  maxModelCalls: number;
  maxTokens: number;
  maxSubagents: number;
  softTokens?: number;
  approvedAdditionalBudget?: ApprovedAdditionalBudget;
}

export interface ResourceBudgetSnapshot {
  lifetimeUsage: UsageSummary;
  attemptUsage: UsageSummary;
  softLimit: number;
  hardLimit: {
    maxModelCalls: number;
    maxTokens: number;
    maxSubagents: number;
  };
  approvedAdditionalBudget: ApprovedAdditionalBudget;
}

/**
 * Unified token safety reserve formula matching @swhi/app-factory-contracts/budget.ts.
 */
export function computeTokenSafetyReserve(
  maxTokens: number,
  options?: { maxObservedCallTokens?: number; activeSubagents?: number }
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  const maxReserve = Math.floor(maxTokens * MAX_TOKEN_SAFETY_RESERVE_RATIO);
  const observed = Math.max(0, Math.floor(Number(options?.maxObservedCallTokens ?? 0) || 0));
  const activeSubagents = Math.max(0, Math.floor(Number(options?.activeSubagents ?? 0) || 0));
  if (observed <= 0) return 0;
  return Math.min(maxReserve, observed * (1 + activeSubagents));
}

/**
 * Unified token safety stop threshold matching @swhi/app-factory-contracts/budget.ts.
 */
export function computeTokenSafeThreshold(
  maxTokens: number,
  options?: { maxObservedCallTokens?: number; activeSubagents?: number }
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  return Math.max(1, maxTokens - computeTokenSafetyReserve(maxTokens, options));
}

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
    totalTokens:
      explicitTotal ||
      inputTokens +
        outputTokens +
        tokenCount(usage?.cacheReadTokens ?? usage?.cacheRead) +
        tokenCount(usage?.cacheWriteTokens ?? usage?.cacheWrite),
  };
}

export function emptyUsage(): UsageSummary {
  return {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
    subagents: 0,
  };
}

export function computeRemainingBudget(
  lifetimeUsage: Pick<UsageSummary, 'modelCalls' | 'totalTokens'>,
  budget: Pick<ResourceBudgetConfig, 'maxModelCalls' | 'maxTokens' | 'approvedAdditionalBudget'>
): {
  effectiveMaxCalls: number;
  effectiveMaxTokens: number;
  remainingCalls: number;
  remainingTokens: number;
  exhausted: boolean;
  reason: 'model_calls' | 'tokens' | null;
} {
  const extraCalls = Math.max(0, budget.approvedAdditionalBudget?.modelCalls ?? 0);
  const extraTokens = Math.max(0, budget.approvedAdditionalBudget?.tokens ?? 0);
  const effectiveMaxCalls = budget.maxModelCalls > 0 ? budget.maxModelCalls + extraCalls : 0;
  const effectiveMaxTokens = budget.maxTokens > 0 ? budget.maxTokens + extraTokens : 0;

  const remainingCalls = effectiveMaxCalls > 0
    ? Math.max(0, effectiveMaxCalls - lifetimeUsage.modelCalls)
    : Infinity;
  const remainingTokens = effectiveMaxTokens > 0
    ? Math.max(0, effectiveMaxTokens - lifetimeUsage.totalTokens)
    : Infinity;

  if (effectiveMaxTokens > 0 && remainingTokens <= 0) {
    return {
      effectiveMaxCalls,
      effectiveMaxTokens,
      remainingCalls,
      remainingTokens: 0,
      exhausted: true,
      reason: 'tokens',
    };
  }
  if (effectiveMaxCalls > 0 && remainingCalls <= 0) {
    return {
      effectiveMaxCalls,
      effectiveMaxTokens,
      remainingCalls: 0,
      remainingTokens,
      exhausted: true,
      reason: 'model_calls',
    };
  }
  return {
    effectiveMaxCalls,
    effectiveMaxTokens,
    remainingCalls,
    remainingTokens,
    exhausted: false,
    reason: null,
  };
}

/**
 * Single authoritative budget engine unifying live notification accounting,
 * in-flight safety margins, soft limits, lifetime hard limits, per-attempt usage,
 * and explicitly approved additional budget.
 */
export class ResourceBudget {
  readonly lifetimeUsage: UsageSummary;
  readonly attemptUsage: UsageSummary;
  readonly softLimit: number;
  readonly hardLimit: { maxModelCalls: number; maxTokens: number; maxSubagents: number };
  readonly approvedAdditionalBudget: ApprovedAdditionalBudget;

  private maxObservedCallTokens = 0;
  private readonly activeSubagents = new Set<string>();
  private readonly knownSubagents = new Set<string>();
  private anonymousSubagentId = 0;

  constructor(
    lifetimeUsage: UsageSummary,
    config: ResourceBudgetConfig,
    attemptUsage: UsageSummary = emptyUsage()
  ) {
    this.lifetimeUsage = lifetimeUsage;
    this.attemptUsage = attemptUsage;
    this.softLimit = Math.max(0, config.softTokens ?? 0);
    this.hardLimit = {
      maxModelCalls: Math.max(0, config.maxModelCalls),
      maxTokens: Math.max(0, config.maxTokens),
      maxSubagents: Math.max(0, config.maxSubagents),
    };
    this.approvedAdditionalBudget = {
      modelCalls: Math.max(0, config.approvedAdditionalBudget?.modelCalls ?? 0),
      tokens: Math.max(0, config.approvedAdditionalBudget?.tokens ?? 0),
    };
  }

  get effectiveMaxTokens(): number {
    return this.hardLimit.maxTokens > 0
      ? this.hardLimit.maxTokens + this.approvedAdditionalBudget.tokens
      : 0;
  }

  get effectiveMaxModelCalls(): number {
    return this.hardLimit.maxModelCalls > 0
      ? this.hardLimit.maxModelCalls + this.approvedAdditionalBudget.modelCalls
      : 0;
  }

  get tokenSafeLimit(): number {
    const maxTokens = this.effectiveMaxTokens;
    if (maxTokens === 0) return Infinity;
    return computeTokenSafeThreshold(maxTokens, {
      maxObservedCallTokens: this.maxObservedCallTokens,
      activeSubagents: this.activeSubagents.size,
    });
  }

  get exhaustionReason(): 'model_calls' | 'tokens' | 'subagents' | null {
    if (this.activeSubagents.size > this.hardLimit.maxSubagents) return 'subagents';
    if (this.lifetimeUsage.totalTokens >= this.tokenSafeLimit) return 'tokens';
    const maxCalls = this.effectiveMaxModelCalls;
    const safeModelCallLimit = Math.max(1, maxCalls - this.activeSubagents.size);
    if (maxCalls > 0 && this.lifetimeUsage.modelCalls >= safeModelCallLimit) return 'model_calls';
    return null;
  }

  get exhausted(): boolean {
    return this.exhaustionReason !== null;
  }

  get softLimitReached(): boolean {
    return this.softLimit > 0 && this.lifetimeUsage.totalTokens >= this.softLimit;
  }

  record(notification: HarnessNotification): boolean {
    if (notification.method === 'subagent.finished') {
      const childId = notification.params.childSessionId;
      if (typeof childId === 'string') this.activeSubagents.delete(childId);
      return this.exhausted;
    }
    if (notification.method === 'subagent.started') {
      const childId =
        typeof notification.params.childSessionId === 'string'
          ? notification.params.childSessionId
          : `anonymous-${++this.anonymousSubagentId}`;
      this.activeSubagents.add(childId);
      if (!this.knownSubagents.has(childId)) {
        this.knownSubagents.add(childId);
        this.lifetimeUsage.subagents += 1;
        this.attemptUsage.subagents += 1;
      }
      return this.exhausted;
    }

    const delta = readModelUsageDelta(notification);
    if (!delta) return false;

    this.lifetimeUsage.modelCalls += delta.modelCalls;
    this.lifetimeUsage.inputTokens += delta.inputTokens;
    this.lifetimeUsage.outputTokens += delta.outputTokens;
    this.lifetimeUsage.totalTokens += delta.totalTokens;
    this.attemptUsage.modelCalls += delta.modelCalls;
    this.attemptUsage.inputTokens += delta.inputTokens;
    this.attemptUsage.outputTokens += delta.outputTokens;
    this.attemptUsage.totalTokens += delta.totalTokens;
    this.maxObservedCallTokens = Math.max(this.maxObservedCallTokens, delta.totalTokens);
    return this.exhausted;
  }

  recordAttemptDelta(delta: Partial<UsageSummary>): void {
    if (delta.modelCalls) this.attemptUsage.modelCalls += delta.modelCalls;
    if (delta.inputTokens) this.attemptUsage.inputTokens += delta.inputTokens;
    if (delta.outputTokens) this.attemptUsage.outputTokens += delta.outputTokens;
    if (delta.totalTokens) this.attemptUsage.totalTokens += delta.totalTokens;
    if (delta.subagents) this.attemptUsage.subagents += delta.subagents;
  }

  remaining() {
    return computeRemainingBudget(this.lifetimeUsage, {
      maxModelCalls: this.hardLimit.maxModelCalls,
      maxTokens: this.hardLimit.maxTokens,
      approvedAdditionalBudget: this.approvedAdditionalBudget,
    });
  }

  snapshot(): ResourceBudgetSnapshot {
    return {
      lifetimeUsage: { ...this.lifetimeUsage },
      attemptUsage: { ...this.attemptUsage },
      softLimit: this.softLimit,
      hardLimit: { ...this.hardLimit },
      approvedAdditionalBudget: { ...this.approvedAdditionalBudget },
    };
  }
}
