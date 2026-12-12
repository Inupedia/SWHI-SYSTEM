import type { UsageSummary } from './types.js';
import {
  readModelUsageDelta,
  ResourceBudget,
  type ModelUsageDelta,
} from './runtime/resource-budget.js';

type Budget = { maxModelCalls: number; maxTokens: number; maxSubagents: number };

export { readModelUsageDelta, type ModelUsageDelta };

/**
 * Backward-compatible alias over the unified ResourceBudget engine.
 */
export class LiveUsageBudget extends ResourceBudget {
  constructor(usage: UsageSummary, budget: Budget) {
    super(usage, budget);
  }
}
