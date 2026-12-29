import { z } from 'zod';
import { AppIdSchema } from './app.js';

export const AI_WORKSPACE_APP_ID = 'ai.workspace' as const;

export const AI_MODEL_PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    supportsVision: false,
    description: '适合代码生成与复杂逻辑推理；视觉任务建议搭配支持多模态的服务商',
  },
  qwen: {
    label: '阿里云百炼 · 通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visualModel: 'qwen3-vl-plus',
    supportsVision: true,
    description: '同一密钥支持通用/编程模型与 Qwen-VL 视觉多模态模型',
  },
  kimi: {
    label: '月之暗面 · Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k2.5',
    visualModel: 'kimi-k2.5',
    supportsVision: true,
    description: '长上下文与多模态一体，适合工程文档分析与视觉审查',
  },
  glm: {
    label: '智谱 · GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.5',
    visualModel: 'glm-4.6v',
    supportsVision: true,
    description: '支持通用对话/编程模型与独立 GLM-V 视觉多模态模型',
  },
  custom: {
    label: '自定义 OpenAI 兼容端点',
    baseUrl: '',
    model: '',
    visualModel: '',
    supportsVision: true,
    description: '接入院内私有化模型网关或受控 OpenAI 兼容服务（需 HTTPS 或白名单源）',
  },
} as const;

export const AiModelProviderSchema = z.enum(['deepseek', 'qwen', 'kimi', 'glm', 'custom']);
export type AiModelProvider = z.infer<typeof AiModelProviderSchema>;

export const AiRoleSchema = z.enum(['chat', 'reasoning', 'vision', 'structured']);
export type AiRole = z.infer<typeof AiRoleSchema>;

export const AiModelIdSchema = z
  .string()
  .trim()
  .min(1)
  .max(120)
  .regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
export const AiApiKeySchema = z.string().trim().min(8).max(512).regex(/^[!-~]+$/);
export const AiModelBaseUrlSchema = z.string().trim().url().max(256);

export const AiVisualConnectionInputSchema = z
  .object({
    provider: AiModelProviderSchema,
    baseUrl: AiModelBaseUrlSchema.optional(),
    apiKey: AiApiKeySchema.optional(),
  })
  .strict();
export type AiVisualConnectionInput = z.infer<typeof AiVisualConnectionInputSchema>;

export const AiVisualConnectionSummarySchema = z.object({
  provider: AiModelProviderSchema,
  baseUrl: AiModelBaseUrlSchema,
  hasApiKey: z.boolean(),
});
export type AiVisualConnectionSummary = z.infer<typeof AiVisualConnectionSummarySchema>;

export const AiSaveModelSettingsSchema = z
  .object({
    provider: AiModelProviderSchema,
    baseUrl: AiModelBaseUrlSchema.optional(),
    model: AiModelIdSchema,
    visualModel: AiModelIdSchema,
    reasoningModel: AiModelIdSchema.nullable().optional(),
    apiKey: AiApiKeySchema.optional(),
    visualConnection: AiVisualConnectionInputSchema.nullable().optional(),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.provider === 'custom' && !value.baseUrl) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: '自定义服务商必须填写接口地址（Base URL）',
      });
    }
    if (
      value.visualConnection &&
      value.visualConnection.provider === 'custom' &&
      !value.visualConnection.baseUrl
    ) {
      context.addIssue({
        code: 'custom',
        path: ['visualConnection', 'baseUrl'],
        message: '自定义视觉服务商必须填写接口地址（Base URL）',
      });
    }
  });
export type AiSaveModelSettings = z.infer<typeof AiSaveModelSettingsSchema>;

export const AiDiscoverModelsRequestSchema = z
  .object({
    provider: AiModelProviderSchema,
    baseUrl: AiModelBaseUrlSchema.optional(),
    apiKey: AiApiKeySchema.optional(),
    useSavedKey: z.boolean().optional(),
    target: z.enum(['primary', 'visual']).default('primary'),
  })
  .strict()
  .superRefine((value, context) => {
    if (value.provider === 'custom' && !value.baseUrl) {
      context.addIssue({
        code: 'custom',
        path: ['baseUrl'],
        message: '自定义服务商必须填写接口地址（Base URL）',
      });
    }
    if (!value.apiKey && !value.useSavedKey) {
      context.addIssue({
        code: 'custom',
        path: ['apiKey'],
        message: '请填写 API Key 或使用已保存密钥',
      });
    }
  });
export type AiDiscoverModelsRequest = z.infer<typeof AiDiscoverModelsRequestSchema>;

export const AiDiscoveredModelSchema = z.object({
  id: AiModelIdSchema,
  ownedBy: z.string().max(120).optional(),
  supportsVisionHint: z.boolean().default(false),
  supportsReasoningHint: z.boolean().default(false),
});
export type AiDiscoveredModel = z.infer<typeof AiDiscoveredModelSchema>;

export const AiDiscoverModelsResponseSchema = z.object({
  provider: AiModelProviderSchema,
  baseUrl: AiModelBaseUrlSchema,
  models: z.array(AiDiscoveredModelSchema).max(500),
  source: z.enum(['remote', 'fallback']),
  warning: z.string().max(400).optional(),
});
export type AiDiscoverModelsResponse = z.infer<typeof AiDiscoverModelsResponseSchema>;

export const AiStoredModelSettingsSchema = z.object({
  provider: AiModelProviderSchema,
  baseUrl: z.string().min(1).max(256),
  model: AiModelIdSchema,
  visualModel: AiModelIdSchema,
  reasoningModel: AiModelIdSchema.nullable().default(null),
  hasApiKey: z.boolean().default(true),
  visualConnection: AiVisualConnectionSummarySchema.nullable().default(null),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AiStoredModelSettings = z.infer<typeof AiStoredModelSettingsSchema>;

export const AiModelSettingsResponseSchema = z.object({
  settings: AiStoredModelSettingsSchema.nullable(),
  customBaseUrlAllowed: z.boolean().default(true),
  allowedCustomOrigins: z.array(z.string().max(256)).default([]),
});
export type AiModelSettingsResponse = z.infer<typeof AiModelSettingsResponseSchema>;

export const AI_HARD_CAP_MODEL_CALLS = 10_000;
export const AI_HARD_CAP_TOKENS = 500_000_000;
export const AI_HARD_CAP_DEADLINE_MINUTES = 1_440;
export const AI_DEFAULT_MIN_TOKEN_SAFETY_RESERVE = 4_096;
export const AI_MAX_TOKEN_SAFETY_RESERVE_RATIO = 0.1;

export const AiBudgetExceededActionSchema = z.enum(['pause_for_approval', 'fail']);
export type AiBudgetExceededAction = z.infer<typeof AiBudgetExceededActionSchema>;

export const AI_BUDGET_PRESETS = {
  light: {
    label: '轻量任务',
    description: '瞬时意图、摘要提炼或小型工具生成，严格控本',
    maxModelCalls: 60,
    maxTokens: 1_500_000,
    softTokens: 900_000,
    deadlineMinutes: 15,
  },
  standard: {
    label: '标准任务（推荐）',
    description: '常规桌面应用构建或多轮智能体协同任务',
    maxModelCalls: 150,
    maxTokens: 4_000_000,
    softTokens: 2_500_000,
    deadlineMinutes: 30,
  },
  complex: {
    label: '复杂任务',
    description: '大型工作台构建或深度多步推理审查任务',
    maxModelCalls: 300,
    maxTokens: 8_000_000,
    softTokens: 5_000_000,
    deadlineMinutes: 60,
  },
  unlimited: {
    label: '不限制',
    description: '仅计量不中断（适合内网调试与压测）',
    maxModelCalls: 0,
    maxTokens: 0,
    softTokens: 0,
    deadlineMinutes: 0,
  },
} as const;

export const AiTaskBudgetPolicySchema = z.object({
  maxModelCalls: z.number().int().min(0).max(AI_HARD_CAP_MODEL_CALLS),
  maxTokens: z.number().int().min(0).max(AI_HARD_CAP_TOKENS),
  softTokens: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).default(0),
  deadlineMinutes: z.number().int().min(0).max(AI_HARD_CAP_DEADLINE_MINUTES),
  onBudgetExceeded: AiBudgetExceededActionSchema.default('pause_for_approval'),
});
export type AiTaskBudgetPolicy = z.infer<typeof AiTaskBudgetPolicySchema>;

/**
 * Per-consumer application access & quota policy managed centrally in `ai.workspace`.
 * Out of the box, ONLY `factory.workspace` is enabled (`enabled: true`).
 */
export const AiCallerIdSchema = z.union([
  AppIdSchema,
  z.literal('system.spotlight'),
]);
export type AiCallerId = z.infer<typeof AiCallerIdSchema>;

export const AiAppPolicySchema = z.object({
  appId: AiCallerIdSchema,
  label: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  enabled: z.boolean(),
  allowedRoles: z.array(AiRoleSchema).min(1).max(4),
  maxModelCallsPerTask: z.number().int().min(0).max(AI_HARD_CAP_MODEL_CALLS),
  maxTokensPerTask: z.number().int().min(0).max(AI_HARD_CAP_TOKENS),
  softTokensPerTask: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).default(0),
  dailyTokenLimit: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).default(0),
  deadlineMinutes: z.number().int().min(0).max(AI_HARD_CAP_DEADLINE_MINUTES),
  onBudgetExceeded: AiBudgetExceededActionSchema.default('pause_for_approval'),
  updatedAt: z.iso.datetime({ offset: true }).nullable().optional(),
});
export type AiAppPolicy = z.infer<typeof AiAppPolicySchema>;

export const AiUpdateAppPolicySchema = z
  .object({
    enabled: z.boolean(),
    allowedRoles: z.array(AiRoleSchema).min(1).max(4).optional(),
    maxModelCallsPerTask: z.number().int().min(0).max(AI_HARD_CAP_MODEL_CALLS),
    maxTokensPerTask: z.number().int().min(0).max(AI_HARD_CAP_TOKENS),
    softTokensPerTask: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).default(0),
    dailyTokenLimit: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).default(0),
    deadlineMinutes: z.number().int().min(0).max(AI_HARD_CAP_DEADLINE_MINUTES),
    onBudgetExceeded: AiBudgetExceededActionSchema.default('pause_for_approval'),
  })
  .strict()
  .superRefine((val, ctx) => {
    if (
      val.maxTokensPerTask > 0 &&
      val.softTokensPerTask > 0 &&
      val.softTokensPerTask >= val.maxTokensPerTask
    ) {
      ctx.addIssue({
        code: 'custom',
        path: ['softTokensPerTask'],
        message: '软提醒 Token 阈值必须小于单任务硬上限 Token',
      });
    }
  });
export type AiUpdateAppPolicy = z.infer<typeof AiUpdateAppPolicySchema>;

export const AiAppPoliciesResponseSchema = z.object({
  items: z.array(AiAppPolicySchema),
});
export type AiAppPoliciesResponse = z.infer<typeof AiAppPoliciesResponseSchema>;

export interface AiTokenSafetyOptions {
  maxObservedCallTokens?: number;
  activeSubagents?: number;
}

export function computeAiTokenSafetyReserve(
  maxTokens: number,
  options?: AiTokenSafetyOptions
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  const maxReserve = Math.floor(maxTokens * AI_MAX_TOKEN_SAFETY_RESERVE_RATIO);
  const observed = Math.max(0, Math.floor(Number(options?.maxObservedCallTokens ?? 0) || 0));
  const activeSubagents = Math.max(0, Math.floor(Number(options?.activeSubagents ?? 0) || 0));
  if (observed <= 0) return 0;
  return Math.min(maxReserve, observed * (1 + activeSubagents));
}

export function computeAiTokenSafeThreshold(
  maxTokens: number,
  options?: AiTokenSafetyOptions
): number {
  if (!Number.isFinite(maxTokens) || maxTokens <= 0) return 0;
  const reserve = computeAiTokenSafetyReserve(maxTokens, options);
  return Math.max(1, maxTokens - reserve);
}

export function estimateAiObservedCallTokens(usage?: {
  modelCalls?: number;
  totalTokens?: number;
} | null): number {
  const calls = Math.max(0, Math.floor(Number(usage?.modelCalls ?? 0) || 0));
  const total = Math.max(0, Math.floor(Number(usage?.totalTokens ?? 0) || 0));
  if (calls <= 0 || total <= 0) return AI_DEFAULT_MIN_TOKEN_SAFETY_RESERVE;
  return Math.max(AI_DEFAULT_MIN_TOKEN_SAFETY_RESERVE, Math.ceil(total / calls));
}

export const AiUsageCountersSchema = z.object({
  modelCalls: z.number().int().min(0).default(0),
  inputTokens: z.number().int().min(0).default(0),
  outputTokens: z.number().int().min(0).default(0),
  totalTokens: z.number().int().min(0).default(0),
});
export type AiUsageCounters = z.infer<typeof AiUsageCountersSchema>;

export const AiCreateLeaseRequestSchema = z
  .object({
    callerAppId: AiCallerIdSchema,
    externalRef: z.string().trim().min(1).max(160),
    actorUserId: z.string().trim().min(1).max(64),
    actorLogin: z.string().trim().max(120).optional(),
    requestedBudget: AiTaskBudgetPolicySchema.partial().optional(),
    shortCredentialTtlSeconds: z.number().int().min(1).max(3600).optional(),
  })
  .strict();
export type AiCreateLeaseRequest = z.infer<typeof AiCreateLeaseRequestSchema>;

export const AiLeaseResponseSchema = z.object({
  leaseId: z.string().uuid(),
  callerAppId: AiCallerIdSchema,
  externalRef: z.string().min(1).max(160),
  leaseToken: z.string().min(32).max(256),
  proxyBaseUrl: z.string().url().max(256),
  connectionId: z.string().min(1).max(160),
  provider: AiModelProviderSchema,
  model: AiModelIdSchema,
  visualModel: AiModelIdSchema,
  reasoningModel: AiModelIdSchema.nullable().default(null),
  supportsVision: z.boolean(),
  budget: AiTaskBudgetPolicySchema,
  usage: AiUsageCountersSchema,
  expiresAt: z.iso.datetime({ offset: true }),
  accessTokenExpiresAt: z.iso.datetime({ offset: true }).optional(),
});
export type AiLeaseResponse = z.infer<typeof AiLeaseResponseSchema>;

export const AiRenewLeaseRequestSchema = z
  .object({
    shortCredentialTtlSeconds: z.number().int().min(1).max(3600).default(900),
  })
  .strict();
export type AiRenewLeaseRequest = z.infer<typeof AiRenewLeaseRequestSchema>;

export const AiTopupLeaseRequestSchema = z
  .object({
    externalRef: z.string().trim().min(1).max(160).optional(),
    additionalModelCalls: z.number().int().min(0).max(AI_HARD_CAP_MODEL_CALLS).optional(),
    additionalTokens: z.number().int().min(0).max(AI_HARD_CAP_TOKENS).optional(),
    extendMinutes: z.number().int().min(1).max(AI_HARD_CAP_DEADLINE_MINUTES).optional(),
  })
  .strict();
export type AiTopupLeaseRequest = z.infer<typeof AiTopupLeaseRequestSchema>;

export const AiCompleteLeaseRequestSchema = z
  .object({
    status: z.enum(['completed', 'cancelled', 'failed']),
    reportedUsage: AiUsageCountersSchema.optional(),
  })
  .strict();
export type AiCompleteLeaseRequest = z.infer<typeof AiCompleteLeaseRequestSchema>;
