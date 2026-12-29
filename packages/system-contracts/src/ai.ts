import { z } from 'zod';
import {
  AppIdSchema,
  SafeRelativeRouteSchema,
  SpotlightCommandIdSchema,
  SpotlightParamValuesSchema,
  SpotlightParamsSchemaSpec,
} from './app.js';
import {
  AiCallerIdSchema,
  AiModelProviderSchema,
  AiRoleSchema,
  AiTaskBudgetPolicySchema,
  AiUsageCountersSchema,
} from './ai-models.js';
import {
  AiAgentToolStepSchema,
  AiClientActionSchema,
  AiPlanExecutionRecordSchema,
  AiToolRichOutputSchema,
} from './ai-tool-outputs.js';
import {
  AiGovernanceScopeSchema,
  AiPublishStatusSchema,
  AiSkillSlugSchema,
} from './ai-skills.js';
import { AppAiToolIdSchema } from './ai-tool-primitives.js';
import { WorkspaceContextRefSchema } from './context.js';
import { FileRefSchema } from './files-intent.js';
import { SpotlightCommandModeSchema, SpotlightCommandSourceSchema } from './spotlight.js';

export * from './ai-models.js';

export const AiErrorCodeSchema = z.enum([
  'AI_NOT_CONFIGURED',
  'AI_APP_DISABLED',
  'AI_CAPABILITY_DENIED',
  'AI_ROLE_NOT_ALLOWED',
  'AI_BUDGET_EXHAUSTED',
  'AI_LEASE_INVALID',
  'AI_LEASE_EXPIRED',
  'AI_UPSTREAM_AUTH_FAILED',
  'AI_UPSTREAM_UNAVAILABLE',
  'AI_INVALID_REQUEST',
]);
export type AiErrorCode = z.infer<typeof AiErrorCodeSchema>;

export const AiAvailabilitySchema = z.object({
  configured: z.boolean(),
  appEnabled: z.boolean(),
  supportsVision: z.boolean(),
  supportsReasoning: z.boolean(),
  provider: AiModelProviderSchema.nullable().default(null),
  providerLabel: z.string().max(80).nullable().default(null),
  defaultModel: z.string().max(120).nullable().default(null),
});
export type AiAvailability = z.infer<typeof AiAvailabilitySchema>;

export const AiServiceStatusResponseSchema = AiAvailabilitySchema.extend({
  callerAppId: AiCallerIdSchema,
  policy: AiTaskBudgetPolicySchema.nullable().default(null),
  dailyTokensUsed: z.number().int().min(0).default(0),
  dailyTokenLimit: z.number().int().min(0).default(0),
});
export type AiServiceStatusResponse = z.infer<typeof AiServiceStatusResponseSchema>;

export const AiOpenHubPayloadSchema = z
  .object({
    route: SafeRelativeRouteSchema.optional(),
  })
  .strict();
export type AiOpenHubPayload = z.infer<typeof AiOpenHubPayloadSchema>;

export const AiChatMessageRoleSchema = z.enum(['system', 'user', 'assistant', 'tool']);
export type AiChatMessageRole = z.infer<typeof AiChatMessageRoleSchema>;

export const AiToolCallSchema = z.object({
  id: z.string().min(1).max(120),
  name: z.string().min(1).max(120),
  argumentsJson: z.string().max(16_384),
});
export type AiToolCall = z.infer<typeof AiToolCallSchema>;

export const AiChatMessageSchema = z.object({
  role: AiChatMessageRoleSchema,
  content: z.string().max(64_000),
  name: z.string().max(80).optional(),
  toolCallId: z.string().max(120).optional(),
  toolCalls: z.array(AiToolCallSchema).max(16).optional(),
});
export type AiChatMessage = z.infer<typeof AiChatMessageSchema>;

export const AiToolDefinitionSchema = z.object({
  name: z.string().trim().min(1).max(80).regex(/^[a-zA-Z][a-zA-Z0-9_.-]{0,79}$/),
  description: z.string().trim().min(1).max(400),
  parameters: z.record(z.string(), z.unknown()),
  requiresApproval: z.boolean().default(false),
});
export type AiToolDefinition = z.infer<typeof AiToolDefinitionSchema>;

export const AiBridgeCompletionInputSchema = z.object({
  role: AiRoleSchema.default('chat'),
  agentSlug: z.string().trim().min(1).max(64).optional(),
  messages: z.array(AiChatMessageSchema).min(1).max(80),
  tools: z.array(AiToolDefinitionSchema).max(32).optional(),
  fileRefs: z.array(FileRefSchema).max(10).optional(),
  temperature: z.number().min(0).max(2).optional(),
  maxTokens: z.number().int().min(16).max(32_768).optional(),
  responseFormat: z.enum(['text', 'json_object']).optional(),
  correlationId: z.string().trim().max(160).optional(),
});
export type AiBridgeCompletionInput = z.infer<typeof AiBridgeCompletionInputSchema>;

export const AiInternalCompletionRequestSchema = AiBridgeCompletionInputSchema.extend({
  callerAppId: AiCallerIdSchema,
  actorUserId: z.string().trim().min(1).max(64),
  actorLogin: z.string().trim().max(120).optional(),
});
export type AiInternalCompletionRequest = z.infer<typeof AiInternalCompletionRequestSchema>;

export const AiCompletionResponseSchema = z.object({
  requestId: z.string().min(1).max(128),
  model: z.string().min(1).max(120),
  content: z.string(),
  reasoningContent: z.string().optional(),
  toolCalls: z.array(AiToolCallSchema).default([]),
  finishReason: z.string().max(64).default('stop'),
  usage: AiUsageCountersSchema,
});
export type AiCompletionResponse = z.infer<typeof AiCompletionResponseSchema>;

export const AiStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('text.delta'),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('reasoning.delta'),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('tool_call'),
    toolCall: AiToolCallSchema,
  }),
  z.object({
    type: z.literal('usage'),
    usage: AiUsageCountersSchema,
  }),
  z.object({
    type: z.literal('done'),
    response: AiCompletionResponseSchema,
  }),
  z.object({
    type: z.literal('error'),
    code: z.string().max(64),
    message: z.string().max(400),
  }),
]);
export type AiStreamEvent = z.infer<typeof AiStreamEventSchema>;

export const AiAppQuotaSummarySchema = z.object({
  appId: AiCallerIdSchema,
  enabled: z.boolean(),
  dailyTokensUsed: z.number().int().min(0),
  dailyTokenLimit: z.number().int().min(0),
  maxTokensPerTask: z.number().int().min(0),
  maxModelCallsPerTask: z.number().int().min(0),
});
export type AiAppQuotaSummary = z.infer<typeof AiAppQuotaSummarySchema>;

export const AiAgentToolPolicySchema = z.enum(['all_authorized', 'allowlist', 'none']);
export type AiAgentToolPolicy = z.infer<typeof AiAgentToolPolicySchema>;

export const AiAgentStarterSchema = z.object({
  title: z.string().trim().min(1).max(60),
  prompt: z.string().trim().min(1).max(400),
  inputHint: z.string().trim().max(160).optional(),
});
export type AiAgentStarter = z.infer<typeof AiAgentStarterSchema>;

export const AiAgentDefinitionSchema = z.object({
  id: z.string().uuid(),
  slug: z.string().trim().min(2).max(64).regex(/^[a-z][a-z0-9-]{1,63}$/),
  name: z.string().trim().min(1).max(60),
  description: z.string().trim().min(1).max(240),
  category: z.enum(['general', 'engineering', 'project', 'document']),
  role: AiRoleSchema.default('chat'),
  systemPrompt: z.string().trim().min(1).max(16_000),
  scope: AiGovernanceScopeSchema.optional(),
  ownerUserId: z.string().max(64).nullable().optional(),
  ownerLogin: z.string().max(120).nullable().optional(),
  publishStatus: AiPublishStatusSchema.optional(),
  allowedAppIds: z.array(AiCallerIdSchema).max(16).default([]),
  toolPolicy: AiAgentToolPolicySchema.default('all_authorized'),
  allowedToolIds: z.array(AppAiToolIdSchema).max(48).default([]),
  skillSlugs: z.array(AiSkillSlugSchema).max(24).optional(),
  allowedChildAgentSlugs: z.array(AiSkillSlugSchema).max(12).optional(),
  maxDelegationDepth: z.number().int().min(0).max(4).optional(),
  deliverables: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
  starters: z.array(AiAgentStarterSchema).max(6).default([]),
  currentVersion: z.number().int().min(1).optional(),
  contentSha256: z.string().max(64).optional(),
  enabled: z.boolean().default(true),
  builtIn: z.boolean().default(false),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AiAgentDefinition = z.infer<typeof AiAgentDefinitionSchema>;

export const AiAgentSummarySchema = AiAgentDefinitionSchema.omit({
  systemPrompt: true,
});
export type AiAgentSummary = z.infer<typeof AiAgentSummarySchema>;

export const AiAgentsListResponseSchema = z.object({
  items: z.array(AiAgentSummarySchema),
});
export type AiAgentsListResponse = z.infer<typeof AiAgentsListResponseSchema>;

export const AiUpsertAgentSchema = z
  .object({
    slug: z.string().trim().min(2).max(64).regex(/^[a-z][a-z0-9-]{1,63}$/),
    name: z.string().trim().min(1).max(60),
    description: z.string().trim().min(1).max(240),
    category: z.enum(['general', 'engineering', 'project', 'document']).default('general'),
    role: AiRoleSchema.default('chat'),
    systemPrompt: z.string().trim().min(1).max(16_000),
    allowedAppIds: z.array(AiCallerIdSchema).max(16).default([]),
    toolPolicy: AiAgentToolPolicySchema.default('all_authorized'),
    allowedToolIds: z.array(AppAiToolIdSchema).max(48).default([]),
    skillSlugs: z.array(AiSkillSlugSchema).max(24).default([]),
    allowedChildAgentSlugs: z.array(AiSkillSlugSchema).max(12).default([]),
    maxDelegationDepth: z.number().int().min(0).max(4).default(0),
    deliverables: z.array(z.string().trim().min(1).max(120)).max(6).default([]),
    starters: z.array(AiAgentStarterSchema).max(6).default([]),
    publishStatus: AiPublishStatusSchema.optional(),
    enabled: z.boolean().default(true),
  })
  .strict();
export type AiUpsertAgent = z.infer<typeof AiUpsertAgentSchema>;

export const AiPlaygroundThreadSchema = z.object({
  id: z.string().uuid(),
  title: z.string().min(1).max(120),
  agentSlug: z.string().max(64).nullable().default(null),
  role: AiRoleSchema,
  messageCount: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AiPlaygroundThread = z.infer<typeof AiPlaygroundThreadSchema>;

export const AiPlaygroundMessageSchema = z.object({
  id: z.string().uuid(),
  threadId: z.string().uuid(),
  sender: z.enum(['user', 'assistant']),
  content: z.string(),
  reasoningContent: z.string().nullable().default(null),
  model: z.string().max(120).nullable().default(null),
  totalTokens: z.number().int().min(0).default(0),
  steps: z.array(AiAgentToolStepSchema).max(16).default([]),
  outputs: z.array(AiToolRichOutputSchema).max(12).default([]),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
  committedPlanTokens: z.array(z.string().max(16_384)).max(16).default([]),
  planStates: z.record(z.string(), AiPlanExecutionRecordSchema).default({}),
  budgetTruncated: z.boolean().default(false),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AiPlaygroundMessage = z.infer<typeof AiPlaygroundMessageSchema>;

export const AiUsageLedgerSummaryByAppSchema = z.object({
  callerAppId: AiCallerIdSchema,
  label: z.string().max(80),
  enabled: z.boolean(),
  /** Exact upstream LLM request count (`SUM(model_calls)`). */
  callCount: z.number().int().min(0),
  /** Number of user/agent turns or task executions (`COUNT(*)`). */
  taskCount: z.number().int().min(0).default(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  activeLeases: z.number().int().min(0),
});
export type AiUsageLedgerSummaryByApp = z.infer<typeof AiUsageLedgerSummaryByAppSchema>;

export const AiUsageLedgerItemSchema = z.object({
  id: z.string().uuid(),
  callerAppId: AiCallerIdSchema,
  actorUserId: z.string().max(64).nullable(),
  actorLogin: z.string().max(120).nullable(),
  correlationId: z.string().max(160).nullable(),
  model: z.string().max(120),
  role: AiRoleSchema,
  modelCalls: z.number().int().min(0).default(1),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  durationMs: z.number().int().min(0),
  outcome: z.enum(['success', 'error', 'budget_blocked']),
  errorCode: z.string().max(64).nullable(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AiUsageLedgerItem = z.infer<typeof AiUsageLedgerItemSchema>;

export const AiAuditEventItemSchema = z.object({
  id: z.string().uuid(),
  actorUserId: z.string().max(64).nullable(),
  actorLogin: z.string().max(120).nullable(),
  action: z.string().max(120),
  targetType: z.string().max(64),
  targetId: z.string().max(160),
  outcome: z.enum(['success', 'denied', 'failed']),
  metadata: z.record(z.string(), z.unknown()),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AiAuditEventItem = z.infer<typeof AiAuditEventItemSchema>;

export const AiTaskRunStatusSchema = z.enum([
  'succeeded',
  'awaiting_confirmation',
  'budget_truncated',
  'failed',
  'aborted',
]);
export type AiTaskRunStatus = z.infer<typeof AiTaskRunStatusSchema>;

export const AiTaskRunItemSchema = z.object({
  runId: z.string().min(1).max(128),
  taskId: z.string().uuid().nullable().optional(),
  callerAppId: AiCallerIdSchema,
  agentSlug: z.string().max(64).nullable(),
  actorUserId: z.string().max(64).nullable(),
  actorLogin: z.string().max(120).nullable(),
  model: z.string().max(120),
  role: AiRoleSchema,
  status: AiTaskRunStatusSchema,
  modelCalls: z.number().int().min(0),
  toolCalls: z.number().int().min(0),
  failedToolCalls: z.number().int().min(0),
  permissionDeniedCount: z.number().int().min(0).default(0),
  evidenceCount: z.number().int().min(0),
  mutationPlanCount: z.number().int().min(0).default(0),
  totalTokens: z.number().int().min(0),
  durationMs: z.number().int().min(0),
  errorCode: z.string().max(64).nullable().optional(),
  createdAt: z.iso.datetime({ offset: true }),
});
export type AiTaskRunItem = z.infer<typeof AiTaskRunItemSchema>;

export const AiAgentObservabilitySummarySchema = z.object({
  agentSlug: z.string().max(64),
  totalRuns: z.number().int().min(0),
  succeededRuns: z.number().int().min(0),
  successRatePct: z.number().min(0).max(100),
  avgModelCalls: z.number().min(0),
  avgToolCalls: z.number().min(0),
  avgTokensPerRun: z.number().min(0),
  evidenceBackedRuns: z.number().int().min(0),
});
export type AiAgentObservabilitySummary = z.infer<typeof AiAgentObservabilitySummarySchema>;

export const AiToolObservabilitySummarySchema = z.object({
  toolId: z.string().max(120),
  appId: z.string().max(80),
  callCount: z.number().int().min(0),
  failureCount: z.number().int().min(0),
  permissionDeniedCount: z.number().int().min(0).default(0),
  failureRatePct: z.number().min(0).max(100),
});
export type AiToolObservabilitySummary = z.infer<typeof AiToolObservabilitySummarySchema>;

/**
 * Spotlight IoC AI Intent Resolution contracts:
 * Allows System Spotlight (⌘K) and Message Agent to resolve natural-language
 * intent into any authorized app's registered `navigate` or `draft` Spotlight command.
 */
export const SpotlightActionDescriptorSchema = z.object({
  appId: AppIdSchema,
  appName: z.string().trim().min(1).max(80),
  commandId: SpotlightCommandIdSchema,
  source: SpotlightCommandSourceSchema,
  mode: SpotlightCommandModeSchema,
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  description: z.string().trim().max(240).optional(),
  route: SafeRelativeRouteSchema.optional(),
  paramsSchema: SpotlightParamsSchemaSpec.optional(),
  windowId: z.string().max(128).optional(),
  instanceId: z.string().max(128).optional(),
});
export type SpotlightActionDescriptor = z.infer<typeof SpotlightActionDescriptorSchema>;

export const SpotlightAiIntentRequestSchema = z.object({
  query: z.string().trim().min(1).max(600),
  activeContext: z
    .object({
      appId: AppIdSchema,
      context: WorkspaceContextRefSchema,
    })
    .nullable()
    .optional(),
  availableActions: z.array(SpotlightActionDescriptorSchema).max(120),
});
export type SpotlightAiIntentRequest = z.infer<typeof SpotlightAiIntentRequestSchema>;

export const SpotlightAiResolvedActionSchema = z.object({
  appId: AppIdSchema,
  appName: z.string().trim().min(1).max(80),
  commandId: SpotlightCommandIdSchema,
  source: SpotlightCommandSourceSchema,
  mode: SpotlightCommandModeSchema,
  title: z.string().trim().min(1).max(80),
  route: SafeRelativeRouteSchema.optional(),
  inputText: z.string().max(2000).optional(),
  params: SpotlightParamValuesSchema.optional(),
  windowId: z.string().max(128).optional(),
  instanceId: z.string().max(128).optional(),
});
export type SpotlightAiResolvedAction = z.infer<typeof SpotlightAiResolvedActionSchema>;

export const SpotlightAiIntentResponseSchema = z.object({
  matched: z.boolean(),
  summary: z.string().trim().min(1).max(320),
  confidence: z.enum(['high', 'medium', 'low']).default('medium'),
  action: SpotlightAiResolvedActionSchema.nullable().default(null),
});
export type SpotlightAiIntentResponse = z.infer<typeof SpotlightAiIntentResponseSchema>;
