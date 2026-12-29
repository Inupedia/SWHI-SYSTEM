import { z } from 'zod';
import { AiCallerIdSchema, AiUsageCountersSchema } from './ai-models.js';
import {
  AiActiveWorkspaceContextSchema,
  AiAgentToolStepSchema,
  AiAudienceScopeSchema,
  AiEvidenceReceiptSchema,
  AiToolRichOutputSchema,
} from './ai-tools.js';
import { AiChatMessageSchema } from './ai.js';

export const AiTeamTaskStatusSchema = z.enum([
  'pending',
  'running',
  'awaiting_human',
  'awaiting_confirmation',
  'succeeded',
  'failed',
  'blocked',
  'skipped',
]);
export type AiTeamTaskStatus = z.infer<typeof AiTeamTaskStatusSchema>;

export const AiTeamRunStatusSchema = z.enum([
  'running',
  'awaiting_human',
  'awaiting_confirmation',
  'succeeded',
  'partially_succeeded',
  'failed',
  'circuit_broken',
]);
export type AiTeamRunStatus = z.infer<typeof AiTeamRunStatusSchema>;

export const AiTeamTaskBoardItemSchema = z.object({
  taskKey: z.string().trim().min(1).max(64),
  title: z.string().trim().min(1).max(160),
  assignedAgentSlug: z.string().trim().min(2).max(64),
  assignedAgentName: z.string().trim().min(1).max(80),
  dependsOnKeys: z.array(z.string().trim().min(1).max(64)).max(8).default([]),
  status: AiTeamTaskStatusSchema,
  summary: z.string().max(400).nullable().optional(),
  planToken: z.string().max(4096).nullable().optional(),
  questionPrompt: z.string().max(400).nullable().optional(),
  humanAnswer: z.string().max(1000).nullable().optional(),
  answeredByLogin: z.string().max(120).nullable().optional(),
});
export type AiTeamTaskBoardItem = z.infer<typeof AiTeamTaskBoardItemSchema>;

export const AiTeamPendingQuestionSchema = z.object({
  taskKey: z.string().trim().min(1).max(64),
  agentName: z.string().trim().min(1).max(80),
  prompt: z.string().trim().min(1).max(400),
});
export type AiTeamPendingQuestion = z.infer<typeof AiTeamPendingQuestionSchema>;

export const AiCollabTaskBoardPayloadSchema = z.object({
  teamRunId: z.string().uuid(),
  coordinatorAgentSlug: z.string().trim().min(2).max(64),
  coordinatorAgentName: z.string().trim().min(1).max(80),
  goal: z.string().trim().min(1).max(500),
  status: AiTeamRunStatusSchema,
  tasks: z.array(AiTeamTaskBoardItemSchema).min(1).max(8),
  pendingQuestion: AiTeamPendingQuestionSchema.nullable().optional(),
  pendingPlanToken: z.string().max(4096).nullable().optional(),
  synthesisMarkdown: z.string().max(8000).nullable().optional(),
  errorMessage: z.string().max(400).nullable().optional(),
});
export type AiCollabTaskBoardPayload = z.infer<typeof AiCollabTaskBoardPayloadSchema>;

export const AiInternalTeamRunRequestSchema = z
  .object({
    callerAppId: AiCallerIdSchema,
    conversationId: z.string().trim().min(1).max(128),
    cardMessageId: z.string().trim().max(128).optional(),
    actorUserId: z.string().trim().min(1).max(64),
    actorLogin: z.string().trim().max(120).optional(),
    coordinatorAgentSlug: z.string().trim().min(2).max(64),
    participantAgentSlugs: z.array(z.string().trim().min(2).max(64)).min(1).max(6),
    goal: z.string().trim().min(1).max(2000),
    messages: z.array(AiChatMessageSchema).min(1).max(40),
    activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
    audienceScope: AiAudienceScopeSchema.default({ mode: 'shared' }),
    asyncMode: z.boolean().optional(),
  })
  .strict();
export type AiInternalTeamRunRequest = z.infer<typeof AiInternalTeamRunRequestSchema>;

export const AiTeamPlanExecutionOutcomeSchema = z.object({
  status: z.enum([
    'succeeded',
    'partially_succeeded',
    'executing',
    'failed',
    'unverified',
    'pending_confirmation',
  ]),
  summary: z.string().max(600).optional(),
});
export type AiTeamPlanExecutionOutcome = z.infer<typeof AiTeamPlanExecutionOutcomeSchema>;

export const AiInternalTeamResumeRequestSchema = z
  .object({
    callerAppId: AiCallerIdSchema,
    actorUserId: z.string().trim().min(1).max(64),
    actorLogin: z.string().trim().max(120).optional(),
    humanAnswer: z.string().trim().min(1).max(1000).optional(),
    planToken: z.string().trim().min(1).max(4096).optional(),
    committedPlanToken: z.string().trim().min(1).max(4096).optional(),
    planExecutionOutcome: AiTeamPlanExecutionOutcomeSchema.optional(),
    audienceScope: AiAudienceScopeSchema.optional(),
    asyncMode: z.boolean().optional(),
  })
  .strict();
export type AiInternalTeamResumeRequest = z.infer<typeof AiInternalTeamResumeRequestSchema>;

export const AiTeamRunResponseSchema = z.object({
  teamRunId: z.string().uuid(),
  status: AiTeamRunStatusSchema,
  model: z.string().min(1).max(160),
  board: AiCollabTaskBoardPayloadSchema,
  steps: z.array(AiAgentToolStepSchema).max(16).default([]),
  outputs: z.array(AiToolRichOutputSchema).max(12).default([]),
  evidence: z.array(AiEvidenceReceiptSchema).max(24).optional(),
  usage: AiUsageCountersSchema,
});
export type AiTeamRunResponse = z.infer<typeof AiTeamRunResponseSchema>;
