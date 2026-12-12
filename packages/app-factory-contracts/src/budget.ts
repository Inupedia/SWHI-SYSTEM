import { z } from 'zod';

export const HARD_CAP_MODEL_CALLS = 10_000;
export const HARD_CAP_TOKENS = 500_000_000;
export const HARD_CAP_DEADLINE_MINUTES = 1_440;
export const DEFAULT_MIN_TOKEN_SAFETY_RESERVE = 4_096;
export const MAX_TOKEN_SAFETY_RESERVE_RATIO = 0.1;

export const BudgetExceededActionSchema = z.enum(['pause_for_approval', 'fail']);
export type BudgetExceededAction = z.infer<typeof BudgetExceededActionSchema>;

export const FACTORY_BUDGET_PRESETS = {
  light: {
    label: '轻量工具',
    description: '计算器、单位换算、便签等轻量应用，严格控本',
    maxModelCalls: 60,
    maxTokens: 1_500_000,
    softTokens: 900_000,
    deadlineMinutes: 15,
  },
  standard: {
    label: '标准应用（推荐）',
    description: '个人任务、台账、可视化等常规桌面应用',
    maxModelCalls: 150,
    maxTokens: 4_000_000,
    softTokens: 2_500_000,
    deadlineMinutes: 30,
  },
  complex: {
    label: '复杂应用',
    description: '多关卡互动游戏、复杂计算或大型工作台',
    maxModelCalls: 300,
    maxTokens: 8_000_000,
    softTokens: 5_000_000,
    deadlineMinutes: 60,
  },
  unlimited: {
    label: '不限制',
    description: '仅计量不中断（适合离线调试与压测）',
    maxModelCalls: 0,
    maxTokens: 0,
    softTokens: 0,
    deadlineMinutes: 0,
  },
} as const;

export const BudgetPolicySchema = z.object({
  maxModelCalls: z.number().int().min(0).max(HARD_CAP_MODEL_CALLS),
  maxTokens: z.number().int().min(0).max(HARD_CAP_TOKENS),
  softTokens: z.number().int().min(0).max(HARD_CAP_TOKENS).default(0),
  deadlineMinutes: z.number().int().min(0).max(HARD_CAP_DEADLINE_MINUTES),
  onBudgetExceeded: BudgetExceededActionSchema.default('pause_for_approval'),
  updatedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type BudgetPolicy = z.infer<typeof BudgetPolicySchema>;

export const SaveBudgetSettingsSchema = z
  .object({
    maxModelCalls: z.number().int().min(0).max(HARD_CAP_MODEL_CALLS),
    maxTokens: z.number().int().min(0).max(HARD_CAP_TOKENS),
    softTokens: z.number().int().min(0).max(HARD_CAP_TOKENS).default(0),
    deadlineMinutes: z.number().int().min(0).max(HARD_CAP_DEADLINE_MINUTES),
    onBudgetExceeded: BudgetExceededActionSchema.default('pause_for_approval'),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.maxTokens > 0 && value.softTokens > 0 && value.softTokens >= value.maxTokens) {
      context.addIssue({
        code: 'custom',
        path: ['softTokens'],
        message: '软提醒 Token 阈值必须小于单任务硬上限 Token',
      });
    }
  });
export type SaveBudgetSettings = z.infer<typeof SaveBudgetSettingsSchema>;

export const BudgetSettingsResponseSchema = z.object({
  policy: BudgetPolicySchema,
  source: z.enum(['database', 'env']),
});
export type BudgetSettingsResponse = z.infer<typeof BudgetSettingsResponseSchema>;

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
