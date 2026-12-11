import { z } from 'zod';

export const FACTORY_MODEL_PROVIDERS = {
  deepseek: {
    label: 'DeepSeek',
    baseUrl: 'https://api.deepseek.com',
    model: 'deepseek-flash',
    visualModel: 'deepseek-flash',
  },
  qwen: {
    label: '阿里云百炼 · 通义千问',
    baseUrl: 'https://dashscope.aliyuncs.com/compatible-mode/v1',
    model: 'qwen-plus',
    visualModel: 'qwen3-vl-plus',
  },
  kimi: {
    label: '月之暗面 · Kimi',
    baseUrl: 'https://api.moonshot.cn/v1',
    model: 'kimi-k2.6',
    visualModel: 'kimi-k2.6',
  },
  glm: {
    label: '智谱 · GLM',
    baseUrl: 'https://open.bigmodel.cn/api/paas/v4',
    model: 'glm-5',
    visualModel: 'glm-4.6v',
  },
} as const;

export const ModelProviderSchema = z.enum(['deepseek', 'qwen', 'kimi', 'glm']);
export type ModelProvider = z.infer<typeof ModelProviderSchema>;

const ModelIdSchema = z.string().trim().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
const ApiKeySchema = z.string().trim().min(8).max(512).regex(/^[!-~]+$/);
const ModelSelectionSchema = z.object({
  provider: ModelProviderSchema,
  model: ModelIdSchema,
  visualModel: ModelIdSchema,
});

export const SaveModelSettingsSchema = ModelSelectionSchema.extend({ apiKey: ApiKeySchema }).strict();
export type SaveModelSettings = z.infer<typeof SaveModelSettingsSchema>;

export const ModelSettingsResponseSchema = z.object({
  settings: ModelSelectionSchema.extend({ updatedAt: z.iso.datetime() }).nullable(),
  runnerReady: z.boolean(),
});
export type ModelSettingsResponse = z.infer<typeof ModelSettingsResponseSchema>;
