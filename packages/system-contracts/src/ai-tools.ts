import { z } from 'zod';
import { AiCallerIdSchema, AiRoleSchema, AiUsageCountersSchema } from './ai-models.js';
import {
  AiAgentToolStepSchema,
  AiClientActionSchema,
  AiEvidenceReceiptSchema,
  AiPlanExecutionStatusSchema,
  AiRuntimeBudgetSchema,
  AiToolEvidenceItemSchema,
  AiToolRichOutputSchema,
  type AiAgentToolStep,
  type AiClientAction,
  type AiEvidenceCoverage,
  type AiEvidenceReceipt,
  type AiPlanExecutionRecord,
  type AiPlanExecutionStatus,
  type AiRuntimeBudget,
  type AiToolEvidenceItem,
  type AiToolRichOutput,
} from './ai-tool-outputs.js';
import {
  AppAiToolDeclarationSchema,
  AppAiToolIdSchema,
} from './ai-tool-primitives.js';
import {
  AiChatMessageSchema,
  SpotlightActionDescriptorSchema,
  SpotlightAiResolvedActionSchema,
} from './ai.js';
import { AppIdSchema } from './app.js';
import { BusinessResourceRefSchema } from './business-resource.js';
import { WorkspaceContextRefSchema } from './context.js';
import { FileRefSchema } from './files-intent.js';

export * from './ai-tool-outputs.js';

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
  pinnedFiles: z.array(FileRefSchema).max(50).optional(),
  referencedObjects: z.array(BusinessResourceRefSchema).max(50).optional(),
});
export type AiActiveWorkspaceContext = z.infer<typeof AiActiveWorkspaceContextSchema>;

/**
 * Audience visibility boundary for shared vs private AI turns (e.g. group/project chat vs 1v1 private chat).
 * When `mode === 'shared'`, domain tools enforce shared-audience scoping BEFORE returning results to the LLM:
 * - personal file space (`space.personal`) is excluded;
 * - project conversations lock to `projectId`;
 * - returned items must be readable by all `memberUserIds` (non-shared items are omitted and counted).
 */
export const AiAudienceScopeSchema = z.object({
  mode: z.enum(['private', 'shared']).default('private'),
  conversationKind: z.enum(['direct', 'group', 'project', 'department']).optional(),
  projectId: z.string().trim().min(1).max(128).nullable().optional(),
  departmentId: z.string().trim().min(1).max(128).nullable().optional(),
  memberUserIds: z.array(z.string().uuid()).max(200).optional(),
});
export type AiAudienceScope = z.infer<typeof AiAudienceScopeSchema>;

export const AiToolExecutionPhaseSchema = z.enum(['query', 'plan', 'commit']);
export type AiToolExecutionPhase = z.infer<typeof AiToolExecutionPhaseSchema>;

export const AiToolExecutionRequestSchema = z.object({
  toolId: AppAiToolIdSchema,
  phase: AiToolExecutionPhaseSchema.default('query'),
  actor: AiToolActorSchema,
  input: z.record(z.string().max(64), z.unknown()).default({}),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  audienceScope: AiAudienceScopeSchema.optional(),
});
export type AiToolExecutionRequest = z.infer<typeof AiToolExecutionRequestSchema>;

export const AiToolExecutionResultSchema = z.object({
  ok: z.boolean(),
  executionStatus: AiPlanExecutionStatusSchema.optional(),
  summary: z.string().trim().min(1).max(1200),
  output: AiToolRichOutputSchema.optional(),
  evidence: z.array(AiToolEvidenceItemSchema).max(16).optional(),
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
  tools: z.array(AppAiToolDescriptorSchema).max(500),
});
export type AiToolCatalogResponse = z.infer<typeof AiToolCatalogResponseSchema>;

export const AiBrokerToolExecuteRequestSchema = z.object({
  actorUserId: z.string().uuid(),
  toolId: AppAiToolIdSchema,
  phase: AiToolExecutionPhaseSchema.default('query'),
  input: z.record(z.string().max(64), z.unknown()).default({}),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  audienceScope: AiAudienceScopeSchema.optional(),
  planToken: z.string().min(16).max(16_384).optional(),
});
export type AiBrokerToolExecuteRequest = z.infer<typeof AiBrokerToolExecuteRequestSchema>;

export const AiMutationCommitRequestSchema = z.object({
  planToken: z.string().trim().min(16).max(16_384),
});
export type AiMutationCommitRequest = z.infer<typeof AiMutationCommitRequestSchema>;

export const AiMutationCommitResponseSchema = z.object({
  ok: z.boolean(),
  planId: z.string().uuid().optional(),
  executionStatus: AiPlanExecutionStatusSchema.optional(),
  appId: z.union([AppIdSchema, z.literal('system')]),
  toolId: AppAiToolIdSchema,
  summary: z.string().trim().min(1).max(1200),
  output: AiToolRichOutputSchema.optional(),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
});
export type AiMutationCommitResponse = z.infer<typeof AiMutationCommitResponseSchema>;

export const AiMutationPlanStatusResponseSchema = z.object({
  planId: z.string().uuid(),
  appId: z.union([AppIdSchema, z.literal('system')]),
  toolId: AppAiToolIdSchema,
  title: z.string().trim().min(1).max(160),
  status: AiPlanExecutionStatusSchema,
  attemptCount: z.number().int().min(0),
  lastSummary: z.string().trim().max(1200).nullable(),
  expiresAt: z.string().datetime(),
  leaseExpiresAt: z.string().datetime().nullable().optional(),
  updatedAt: z.string().datetime(),
  receipt: z
    .object({
      ok: z.boolean(),
      status: AiPlanExecutionStatusSchema,
      summary: z.string().trim().max(1200),
      output: AiToolRichOutputSchema.optional(),
      completedAt: z.string().datetime(),
    })
    .optional(),
});
export type AiMutationPlanStatusResponse = z.infer<typeof AiMutationPlanStatusResponseSchema>;

export const AiInternalAgentRunRequestSchema = z.object({
  callerAppId: AiCallerIdSchema,
  actorUserId: z.string().uuid(),
  actorLogin: z.string().trim().max(120).optional(),
  role: AiRoleSchema.default('chat'),
  agentSlug: z.string().regex(/^[a-z][a-z0-9-]{1,63}$/).optional(),
  messages: z.array(AiChatMessageSchema).min(1).max(64),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  audienceScope: AiAudienceScopeSchema.optional(),
  availableActions: z.array(SpotlightActionDescriptorSchema).max(120).optional(),
  maxSteps: z.number().int().min(1).max(8).optional(),
  runtimeBudget: AiRuntimeBudgetSchema.partial().optional(),
  runId: z.string().trim().min(1).max(128).optional(),
  taskId: z.string().uuid().optional(),
  persistTaskContext: z.boolean().optional(),
  correlationId: z.string().trim().max(128).optional(),
});
export type AiInternalAgentRunRequest = z.infer<typeof AiInternalAgentRunRequestSchema>;

export const AiAgentRunResponseSchema = z.object({
  requestId: z.string().min(1).max(128),
  runId: z.string().min(1).max(128).optional(),
  taskId: z.string().uuid().optional(),
  model: z.string().min(1).max(120),
  content: z.string(),
  reasoningContent: z.string().optional(),
  steps: z.array(AiAgentToolStepSchema).max(16).default([]),
  outputs: z.array(AiToolRichOutputSchema).max(12).default([]),
  evidence: z.array(AiEvidenceReceiptSchema).max(24).default([]),
  clientActions: z.array(AiClientActionSchema).max(8).default([]),
  legacyAction: SpotlightAiResolvedActionSchema.nullable().optional(),
  budgetTruncated: z.boolean().optional(),
  budgetNotice: z.string().trim().max(500).optional(),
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

export const SpotlightAiHistoryTurnSchema = z.object({
  role: z.enum(['user', 'assistant']),
  content: z.string().trim().min(1).max(4000),
  /** Compact structured reference list of tool outputs from that assistant turn (e.g. #1..#N IDs & names). */
  toolContext: z.string().trim().max(4000).optional(),
});
export type SpotlightAiHistoryTurn = z.infer<typeof SpotlightAiHistoryTurnSchema>;

export const SpotlightAiRunRequestSchema = z.object({
  query: z.string().trim().min(1).max(1000),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  availableActions: z.array(SpotlightActionDescriptorSchema).max(120).default([]),
  history: z.array(SpotlightAiHistoryTurnSchema).max(12).default([]),
});
export type SpotlightAiRunRequest = z.infer<typeof SpotlightAiRunRequestSchema>;

export const SpotlightAiRunResponseSchema = AiAgentRunResponseSchema;
export type SpotlightAiRunResponse = AiAgentRunResponse;

export const AiTaskContextSchema = z.object({
  taskId: z.string().uuid(),
  ownerUserId: z.string().uuid(),
  ownerLogin: z.string().max(120),
  sourceAppId: z.string().max(80),
  conversationId: z.string().max(128).nullable().optional(),
  agentSlug: z.string().max(64).nullable().optional(),
  audienceMode: z.enum(['private', 'shared']).default('private'),
  query: z.string().max(8000),
  assistantSummary: z.string().max(8000).nullable().optional(),
  activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
  referencedObjects: z.array(BusinessResourceRefSchema).max(64).default([]),
  evidenceRefs: z.array(AiEvidenceReceiptSchema).max(24).default([]),
  planTokens: z.array(z.string().max(16_384)).max(16).default([]),
  expiresAt: z.iso.datetime({ offset: true }),
  createdAt: z.iso.datetime({ offset: true }),
  updatedAt: z.iso.datetime({ offset: true }),
});
export type AiTaskContext = z.infer<typeof AiTaskContextSchema>;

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

export type {
  AiAgentToolStep,
  AiClientAction,
  AiEvidenceCoverage,
  AiEvidenceReceipt,
  AiPlanExecutionRecord,
  AiPlanExecutionStatus,
  AiRuntimeBudget,
  AiToolEvidenceItem,
  AiToolRichOutput,
};
