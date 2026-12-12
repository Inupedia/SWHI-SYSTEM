import { z } from 'zod';

export const HARD_CAP_MODEL_CALLS = 10_000;
export const HARD_CAP_TOKENS = 500_000_000;
export const DEFAULT_MIN_TOKEN_SAFETY_RESERVE = 4_096;
export const MAX_TOKEN_SAFETY_RESERVE_RATIO = 0.1;

export const ApprovedAdditionalBudgetSchema = z
  .object({
    modelCalls: z.number().int().min(0).max(HARD_CAP_MODEL_CALLS).optional(),
    tokens: z.number().int().min(0).max(HARD_CAP_TOKENS).optional(),
  })
  .strict();
export type ApprovedAdditionalBudget = z.infer<typeof ApprovedAdditionalBudgetSchema>;

export const ResumeJobRequestSchema = z
  .object({
    approvedAdditionalBudget: ApprovedAdditionalBudgetSchema.optional(),
    allowProviderMigration: z.boolean().optional(),
  })
  .strict();
export type ResumeJobRequest = z.infer<typeof ResumeJobRequestSchema>;

export interface TokenSafetyOptions {
  /** Largest observed single model call in tokens, or average tokens per call on cold resume. */
  maxObservedCallTokens?: number;
  /** Number of currently active concurrent subagents. */
  activeSubagents?: number;
}

/**
 * Unified token safety reserve shared by Factory Service (resume.ts) and
 * Runner (resource-budget.ts).
 *
 * - Returns 0 when maxTokens <= 0 (unlimited budget).
 * - Never exceeds floor(10% * maxTokens).
 * - When observed call size is known (> 0), reserves enough headroom for
 *   (1 + activeSubagents) in-flight calls up to the 10% cap.
 * - When no call size has been observed yet, reserves 0 (or min(10%, 4096) only
 *   when explicitly requested for cold resume checks).
 */
export function computeTokenSafetyReserve(
  maxTokens: number,
  options?: TokenSafetyOptions
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  const maxReserve = Math.floor(maxTokens * MAX_TOKEN_SAFETY_RESERVE_RATIO);
  const observed = Math.max(0, Math.floor(Number(options?.maxObservedCallTokens ?? 0) || 0));
  const activeSubagents = Math.max(0, Math.floor(Number(options?.activeSubagents ?? 0) || 0));
  if (observed <= 0) return 0;
  return Math.min(maxReserve, observed * (1 + activeSubagents));
}

/**
 * Unified token stop threshold shared by Factory Service and Runner.
 * Returns 0 when maxTokens <= 0 (unlimited).
 */
export function computeTokenSafeThreshold(
  maxTokens: number,
  options?: TokenSafetyOptions
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  const reserve = computeTokenSafetyReserve(maxTokens, options);
  return Math.max(1, maxTokens - reserve);
}

/**
 * Estimates observed per-call token footprint from aggregate usage when
 * resuming a job in Factory Service (where live per-call maxima are not stored).
 */
export function estimateObservedCallTokens(usage?: {
  modelCalls?: number;
  totalTokens?: number;
} | null): number {
  const calls = Math.max(0, Math.floor(Number(usage?.modelCalls ?? 0) || 0));
  const total = Math.max(0, Math.floor(Number(usage?.totalTokens ?? 0) || 0));
  if (calls <= 0 || total <= 0) return DEFAULT_MIN_TOKEN_SAFETY_RESERVE;
  return Math.max(DEFAULT_MIN_TOKEN_SAFETY_RESERVE, Math.ceil(total / calls));
}
