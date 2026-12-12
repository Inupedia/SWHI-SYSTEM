import { z } from 'zod';

export const FACTORY_MODEL_PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-chat',
    visualModel: 'deepseek-chat',
    supportsVision: false,
    description: '适合代码生成与复杂逻辑推理；视觉验收建议搭配支持多模态的服务商',
  },
  qwen: {
    label: '阿里云百炼 · 通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visualModel: 'qwen3-vl-plus',
    supportsVision: true,
    description: '同一密钥支持编程模型与 Qwen-VL 视觉验收模型',
  },
  kimi: {
    label: '月之暗面 · Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k2.5',
    visualModel: 'kimi-k2.5',
    supportsVision: true,
    description: '长上下文与多模态一体，适合大型应用与视觉审查',
  },
  glm: {
    label: '智谱 · GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-4.5',
    visualModel: 'glm-4.6v',
    supportsVision: true,
    description: '支持通用编程模型与独立 GLM-V 视觉验收模型',
  },
  custom: {
    label: '自定义 OpenAI 兼容端点',
    baseUrl: '',
    model: '',
    visualModel: '',
    supportsVision: true,
    description: '接入企业模型网关或第三方 OpenAI 兼容服务（需 HTTPS）',
  },
} as const;

export const ModelProviderSchema = z.enum(['deepseek', 'qwen', 'kimi', 'glm', 'custom']);
export type ModelProvider = z.infer<typeof ModelProviderSchema>;

export const ModelIdSchema = z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
export const ApiKeySchema = z.string().trim().min(8).max(512).regex(/^[!-~]+$/);
export const ModelBaseUrlSchema = z.string().trim().url().max(256);

export const VisualConnectionInputSchema = z
  .object({
    provider: ModelProviderSchema,
    baseUrl: ModelBaseUrlSchema.optional(),
    apiKey: ApiKeySchema.optional(),
  })
  .strict();
export type VisualConnectionInput = z.infer<typeof VisualConnectionInputSchema>;

export const VisualConnectionSummarySchema = z.object({
  provider: ModelProviderSchema,
  baseUrl: ModelBaseUrlSchema,
  hasApiKey: z.boolean(),
});
export type VisualConnectionSummary = z.infer<typeof VisualConnectionSummarySchema>;

const ModelSelectionSchema = z.object({
  provider: ModelProviderSchema,
  baseUrl: ModelBaseUrlSchema.optional(),
  model: ModelIdSchema,
  visualModel: ModelIdSchema,
  reasoningModel: ModelIdSchema.nullable().optional(),
});

export const SaveModelSettingsSchema = ModelSelectionSchema.extend({
  apiKey: ApiKeySchema.optional(),
  visualConnection: VisualConnectionInputSchema.nullable().optional(),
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
    if (value.visualConnection && value.visualConnection.provider === 'custom' && !value.visualConnection.baseUrl) {
      context.addIssue({
        code: 'custom',
        path: ['visualConnection', 'baseUrl'],
        message: '自定义视觉服务商必须填写接口地址（Base URL）',
      });
    }
  });
export type SaveModelSettings = z.infer<typeof SaveModelSettingsSchema>;

export const DiscoverModelsRequestSchema = z
  .object({
    provider: ModelProviderSchema,
    baseUrl: ModelBaseUrlSchema.optional(),
    apiKey: ApiKeySchema.optional(),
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
export type DiscoverModelsRequest = z.infer<typeof DiscoverModelsRequestSchema>;

export const DiscoveredModelSchema = z.object({
  id: ModelIdSchema,
  ownedBy: z.string().max(120).optional(),
  supportsVisionHint: z.boolean().default(false),
  supportsReasoningHint: z.boolean().default(false),
});
export type DiscoveredModel = z.infer<typeof DiscoveredModelSchema>;

export const DiscoverModelsResponseSchema = z.object({
  provider: ModelProviderSchema,
  baseUrl: ModelBaseUrlSchema,
  models: z.array(DiscoveredModelSchema).max(500),
  source: z.enum(['remote', 'fallback']),
  warning: z.string().max(400).optional(),
});
export type DiscoverModelsResponse = z.infer<typeof DiscoverModelsResponseSchema>;

export const StoredModelSettingsSchema = z
  .object({
    provider: ModelProviderSchema,
    baseUrl: z.string().trim().max(256).optional(),
    model: ModelIdSchema,
    visualModel: ModelIdSchema,
    reasoningModel: ModelIdSchema.nullable().default(null),
    hasApiKey: z.boolean().default(true),
    visualConnection: VisualConnectionSummarySchema.nullable().default(null),
    updatedAt: z.iso.datetime({ offset: true }),
  })
  .transform((value) => ({
    ...value,
    baseUrl: value.baseUrl?.trim() || FACTORY_MODEL_PROVIDERS[value.provider].baseUrl,
  }));
export type StoredModelSettings = z.infer<typeof StoredModelSettingsSchema>;

export const ModelSettingsResponseSchema = z.object({
  settings: StoredModelSettingsSchema.nullable(),
  runnerReady: z.boolean(),
  customBaseUrlAllowed: z.boolean().default(true),
  allowedCustomOrigins: z.array(z.string().max(256)).default([]),
});
export type ModelSettingsResponse = z.infer<typeof ModelSettingsResponseSchema>;
