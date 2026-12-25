import { z } from 'zod';
import { AiCallerIdSchema, AiRoleSchema, AiUsageCountersSchema } from './ai-models.js';
import {
  AppAiToolDeclarationSchema,
  AppAiToolIdSchema,
  AppAiToolKindSchema,
} from './ai-tool-primitives.js';
import {
  AiChatMessageSchema,
  SpotlightActionDescriptorSchema,
  SpotlightAiResolvedActionSchema,
} from './ai.js';
import { AppIdSchema, SafeRelativeRouteSchema } from './app.js';
import { WorkspaceContextRefSchema } from './context.js';
import { FileRefSchema } from './files-intent.js';

/**
 * Standardized Host / Client UI actions returned by cross-app AI tools so both
 * Spotlight (⌘K) and Message Agent can trigger host-native Quick Look preview,
 * file directory reveal, app deep-link navigation, or live client-side tool callbacks.
 */
export const AiClientActionSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('files.preview'),
    fileRef: FileRefSchema,
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('files.reveal'),
    fileRef: FileRefSchema,
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('files.open_directory'),
    locationId: z.string().trim().min(1).max(64),
    folderId: z.string().uuid().nullable().optional(),
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('app.open'),
    appId: AppIdSchema,
    route: SafeRelativeRouteSchema.optional(),
    title: z.string().trim().max(120).optional(),
  }),
  z.object({
    type: z.literal('client.tool'),
    appId: AppIdSchema,
    toolId: AppAiToolIdSchema,
    args: z.record(z.string().max(64), z.unknown()),
    title: z.string().trim().max(120).optional(),
  }),
]);
export type AiClientAction = z.infer<typeof AiClientActionSchema>;

export const AiToolFileListItemSchema = z.object({
  nodeId: z.string().uuid(),
  name: z.string().trim().min(1).max(255),
  kind: z.enum(['file', 'folder']),
  extension: z.string().max(32).optional(),
  sizeBytes: z.number().int().min(0),
  updatedAt: z.string().max(64).optional(),
  virtualPath: z.string().max(512).optional(),
  locationId: z.string().min(1).max(64),
  locationName: z.string().max(120).optional(),
  fileRef: FileRefSchema.optional(),
});
export type AiToolFileListItem = z.infer<typeof AiToolFileListItemSchema>;

export const AiToolStatsMetricSchema = z.object({
  label: z.string().trim().min(1).max(60),
  value: z.string().trim().min(1).max(80),
  hint: z.string().trim().max(120).optional(),
  tone: z.enum(['neutral', 'brand', 'success', 'warning', 'danger']).optional(),
});
export type AiToolStatsMetric = z.infer<typeof AiToolStatsMetricSchema>;

export const AiToolStatsBreakdownItemSchema = z.object({
  label: z.string().trim().min(1).max(60),
  count: z.number().int().min(0),
  sizeBytes: z.number().int().min(0).optional(),
  sizeLabel: z.string().max(40).optional(),
  percent: z.number().min(0).max(100),
});
export type AiToolStatsBreakdownItem = z.infer<typeof AiToolStatsBreakdownItemSchema>;

export const AiToolMutationChangeItemSchema = z.object({
  action: z.string().trim().min(1).max(40),
  sourceLabel: z.string().trim().min(1).max(240),
  targetLabel: z.string().trim().max(240).optional(),
  detail: z.string().trim().max(240).optional(),
});
export type AiToolMutationChangeItem = z.infer<typeof AiToolMutationChangeItemSchema>;

export const AiToolResourceListItemSchema = z.object({
  id: z.string().trim().min(1).max(128),
  title: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().max(200).optional(),
  badge: z.string().trim().max(48).optional(),
  statusTone: z.enum(['neutral', 'brand', 'success', 'warning', 'danger']).optional(),
  appId: AppIdSchema,
  route: SafeRelativeRouteSchema.optional(),
  fileRef: FileRefSchema.optional(),
});
export type AiToolResourceListItem = z.infer<typeof AiToolResourceListItemSchema>;

export const AiToolRichOutputSchema = z.discriminatedUnion('renderer', [
  z.object({
    renderer: z.literal('file-list'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    totalCount: z.number().int().min(0),
    items: z.array(AiToolFileListItemSchema).max(30),
  }),
  z.object({
    renderer: z.literal('stats'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    metrics: z.array(AiToolStatsMetricSchema).min(1).max(8),
    breakdown: z.array(AiToolStatsBreakdownItemSchema).max(12).optional(),
    topFiles: z.array(AiToolFileListItemSchema).max(8).optional(),
  }),
  z.object({
    renderer: z.literal('mutation-plan'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().min(1).max(400),
    appId: AppIdSchema,
    toolId: AppAiToolIdSchema,
    confirmLabel: z.string().trim().min(1).max(40).default('确认执行'),
    riskTone: z.enum(['neutral', 'warning', 'danger']).default('warning'),
    totalAffected: z.number().int().min(0),
    changes: z.array(AiToolMutationChangeItemSchema).max(40),
    commitPayload: z.record(z.string().max(64), z.unknown()).optional(),
    planToken: z.string().max(16_384).optional(),
    expiresAt: z.string().datetime().optional(),
  }),
  z.object({
    renderer: z.literal('resource-list'),
    title: z.string().trim().min(1).max(120),
    summary: z.string().trim().max(320).optional(),
    totalCount: z.number().int().min(0),
    items: z.array(AiToolResourceListItemSchema).max(30),
  }),
  z.object({
    renderer: z.literal('markdown'),
    title: z.string().trim().max(120).optional(),
    markdown: z.string().max(12_000),
  }),
]);
export type AiToolRichOutput = z.infer<typeof AiToolRichOutputSchema>;

export const AiToolActorSchema = z.object({
  userId: z.string().uuid(),
  login: z.string().trim().min(1).max(64),
  displayName: z.string().trim().max(80).optional(),
  roles: z.array(z.string().trim().min(1).max(64)).max(32).default([]),
  grantedPermissions: z.array(z.string().trim().min(1).max(100)).max(200).nullable().optional(),
});
export type AiToolActor = z.infer<typeof AiToolActorSchema>;

export const AiActiveWorkspaceContextSchema = z.object({
  appId: AppIdSchema,
  context: WorkspaceContextRefSchema,
});
export type AiActiveWorkspaceContext = z.infer<typeof AiActiveWorkspaceContextSchema>;

export const AiToolExecutionPhaseSchema = z.enum(['query', 'plan', 'commit']);
export type AiToolExecutionPhase = z.infer<typeof AiToolExecutionPhaseSchema>;

export const AiToolExecutionRequestSchema = z.object({
  toolId: AppAiToolIdSchema,
  phase: AiToolExecutionPhaseSchema.default('query'),
  actor: AiToolActorSchema,
  input: z.record(z.string().max(64), z.unknown()).default({}),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
});
export type AiToolExecutionRequest = z.infer<typeof AiToolExecutionRequestSchema>;

export const AiToolExecutionResultSchema = z.object({
  ok: z.boolean(),
  summary: z.string().trim().min(1).max(1200),
  output: AiToolRichOutputSchema.optional(),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
  data: z.record(z.string().max(64), z.unknown()).optional(),
});
export type AiToolExecutionResult = z.infer<typeof AiToolExecutionResultSchema>;

export const AppAiToolDescriptorSchema = z.object({
  appId: z.union([AppIdSchema, z.literal('system')]),
  appName: z.string().trim().min(1).max(80),
  tool: AppAiToolDeclarationSchema,
});
export type AppAiToolDescriptor = z.infer<typeof AppAiToolDescriptorSchema>;

export const AiToolCatalogResponseSchema = z.object({
  actor: AiToolActorSchema,
  tools: z.array(AppAiToolDescriptorSchema).max(120),
});
export type AiToolCatalogResponse = z.infer<typeof AiToolCatalogResponseSchema>;

export const AiBrokerToolExecuteRequestSchema = z.object({
  actorUserId: z.string().uuid(),
  toolId: AppAiToolIdSchema,
  phase: AiToolExecutionPhaseSchema.default('query'),
  input: z.record(z.string().max(64), z.unknown()).default({}),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  planToken: z.string().min(16).max(16_384).optional(),
});
export type AiBrokerToolExecuteRequest = z.infer<typeof AiBrokerToolExecuteRequestSchema>;

export const AiMutationCommitRequestSchema = z.object({
  planToken: z.string().trim().min(16).max(16_384),
});
export type AiMutationCommitRequest = z.infer<typeof AiMutationCommitRequestSchema>;

export const AiMutationCommitResponseSchema = z.object({
  ok: z.boolean(),
  appId: z.union([AppIdSchema, z.literal('system')]),
  toolId: AppAiToolIdSchema,
  summary: z.string().trim().min(1).max(1200),
  output: AiToolRichOutputSchema.optional(),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
});
export type AiMutationCommitResponse = z.infer<typeof AiMutationCommitResponseSchema>;

export const AiAgentToolStepSchema = z.object({
  callId: z.string().min(1).max(128),
  toolId: AppAiToolIdSchema,
  title: z.string().trim().min(1).max(80),
  appId: z.union([AppIdSchema, z.literal('system')]),
  appName: z.string().trim().min(1).max(80),
  kind: AppAiToolKindSchema,
  status: z.enum(['running', 'completed', 'awaiting_confirmation', 'error']),
  summary: z.string().trim().max(600).optional(),
});
export type AiAgentToolStep = z.infer<typeof AiAgentToolStepSchema>;

export const AiInternalAgentRunRequestSchema = z.object({
  callerAppId: AiCallerIdSchema,
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  role: AiRoleSchema.default('chat'),
  agentSlug: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/).optional(),
  messages: z.array(AiChatMessageSchema).min(1).max(64),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  availableActions: z.array(SpotlightActionDescriptorSchema).max(120).optional(),
  maxSteps: z.number().int().min(1).max(8).optional(),
  correlationId: z.string().trim().max(128).optional(),
});
export type AiInternalAgentRunRequest = z.infer<typeof AiInternalAgentRunRequestSchema>;

export const AiAgentRunResponseSchema = z.object({
  requestId: z.string().min(1).max(128),
  model: z.string().min(1).max(120),
  content: z.string(),
  reasoningContent: z.string().optional(),
  steps: z.array(AiAgentToolStepSchema).max(16).default([]),
  outputs: z.array(AiToolRichOutputSchema).max(12).default([]),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
  legacyAction: SpotlightAiResolvedActionSchema.nullable().optional(),
  usage: AiUsageCountersSchema,
});
export type AiAgentRunResponse = z.infer<typeof AiAgentRunResponseSchema>;

export const AiAgentStreamEventSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('reasoning.delta'),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('text.delta'),
    delta: z.string(),
  }),
  z.object({
    type: z.literal('tool.start'),
    step: AiAgentToolStepSchema,
  }),
  z.object({
    type: z.literal('tool.result'),
    step: AiAgentToolStepSchema,
    output: AiToolRichOutputSchema.optional(),
    clientActions: z.array(AiClientActionSchema).max(8).optional(),
  }),
  z.object({
    type: z.literal('done'),
    response: AiAgentRunResponseSchema,
  }),
  z.object({
    type: z.literal('error'),
    code: z.string().max(64),
    message: z.string().max(400),
  }),
]);
export type AiAgentStreamEvent = z.infer<typeof AiAgentStreamEventSchema>;

export const SpotlightAiRunRequestSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  availableActions: z.array(SpotlightActionDescriptorSchema).max(120).default([]),
  history: z
    .array(
      z.object({
        role: z.enum(['user', 'assistant']),
        content: z.string().trim().min(1).max(4000),
      })
    )
    .max(12)
    .default([]),
});
export type SpotlightAiRunRequest = z.infer<typeof SpotlightAiRunRequestSchema>;

export const SpotlightAiRunResponseSchema = AiAgentRunResponseSchema;
export type SpotlightAiRunResponse = AiAgentRunResponse;

/**
 * Client-side SDK tool RPC payloads (`MessagePort` Host <-> Embedded App iframe).
 */
export const AiExecuteClientToolEventSchema = z.object({
  invocationId: z.string().min(8).max(128),
  toolId: AppAiToolIdSchema,
  args: z.record(z.string().max(64), z.unknown()).default({}),
  activeContext: WorkspaceContextRefSchema.nullable().optional(),
});
export type AiExecuteClientToolEvent = z.infer<typeof AiExecuteClientToolEventSchema>;

export const AiClientToolResultPayloadSchema = z.object({
  invocationId: z.string().min(8).max(128),
  ok: z.boolean(),
  summary: z.string().trim().min(1).max(600),
  data: z.record(z.string().max(64), z.unknown()).optional(),
});
export type AiClientToolResultPayload = z.infer<typeof AiClientToolResultPayloadSchema>;
