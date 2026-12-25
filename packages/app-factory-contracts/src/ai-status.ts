import { z } from 'zod';

export const FactoryAiStatusResponseSchema = z.object({
  configured: z.boolean(),
  appEnabled: z.boolean(),
  runnerReady: z.boolean(),
  supportsVision: z.boolean(),
  supportsReasoning: z.boolean(),
  providerLabel: z.string().max(80).nullable().default(null),
  defaultModel: z.string().max(120).nullable().default(null),
  aiHubAppId: z.literal('ai.workspace').default('ai.workspace'),
});
export type FactoryAiStatusResponse = z.infer<typeof FactoryAiStatusResponseSchema>;
