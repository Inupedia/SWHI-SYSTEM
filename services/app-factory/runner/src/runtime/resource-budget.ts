import type { UsageSummary } from '../types.js';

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
 * Separates cumulative lifetime usage across resumes from per-attempt usage,
 * while tracking soft limits, hard limits and explicitly approved top-ups.
 */
export class ResourceBudget {
  readonly lifetimeUsage: UsageSummary;
  readonly attemptUsage: UsageSummary;
  readonly softLimit: number;
  readonly hardLimit: { maxModelCalls: number; maxTokens: number; maxSubagents: number };
  readonly approvedAdditionalBudget: ApprovedAdditionalBudget;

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

  recordAttemptDelta(delta: Partial<UsageSummary>): void {
    if (delta.modelCalls) this.attemptUsage.modelCalls += delta.modelCalls;
    if (delta.inputTokens) this.attemptUsage.inputTokens += delta.inputTokens;
    if (delta.outputTokens) this.attemptUsage.outputTokens += delta.outputTokens;
    if (delta.totalTokens) this.attemptUsage.totalTokens += delta.totalTokens;
    if (delta.subagents) this.attemptUsage.subagents += delta.subagents;
  }

  get softLimitReached(): boolean {
    return this.softLimit > 0 && this.lifetimeUsage.totalTokens >= this.softLimit;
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
