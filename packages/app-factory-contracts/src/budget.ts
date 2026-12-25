import {
  AI_DEFAULT_MIN_TOKEN_SAFETY_RESERVE,
  AI_HARD_CAP_DEADLINE_MINUTES,
  AI_HARD_CAP_MODEL_CALLS,
  AI_HARD_CAP_TOKENS,
  AI_MAX_TOKEN_SAFETY_RESERVE_RATIO,
  AiBudgetExceededActionSchema,
  computeAiTokenSafeThreshold,
  computeAiTokenSafetyReserve,
  estimateAiObservedCallTokens,
  type AiBudgetExceededAction,
  type AiTokenSafetyOptions,
} from '@swhi/system-contracts';
import { z } from 'zod';

export const HARD_CAP_MODEL_CALLS = AI_HARD_CAP_MODEL_CALLS;
export const HARD_CAP_TOKENS = AI_HARD_CAP_TOKENS;
export const HARD_CAP_DEADLINE_MINUTES = AI_HARD_CAP_DEADLINE_MINUTES;
export const DEFAULT_MIN_TOKEN_SAFETY_RESERVE = AI_DEFAULT_MIN_TOKEN_SAFETY_RESERVE;
export const MAX_TOKEN_SAFETY_RESERVE_RATIO = AI_MAX_TOKEN_SAFETY_RESERVE_RATIO;

export const BudgetExceededActionSchema = AiBudgetExceededActionSchema;
export type BudgetExceededAction = AiBudgetExceededAction;

export const BudgetPolicySchema = z.object({
  maxModelCalls: z.number().int().min(0).max(HARD_CAP_MODEL_CALLS),
  maxTokens: z.number().int().min(0).max(HARD_CAP_TOKENS),
  softTokens: z.number().int().min(0).max(HARD_CAP_TOKENS).default(0),
  deadlineMinutes: z.number().int().min(0).max(HARD_CAP_DEADLINE_MINUTES),
  onBudgetExceeded: BudgetExceededActionSchema.default('pause_for_approval'),
  updatedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type BudgetPolicy = z.infer<typeof BudgetPolicySchema>;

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

export type TokenSafetyOptions = AiTokenSafetyOptions;
export const computeTokenSafetyReserve = computeAiTokenSafetyReserve;
export const computeTokenSafeThreshold = computeAiTokenSafeThreshold;
export const estimateObservedCallTokens = estimateAiObservedCallTokens;
