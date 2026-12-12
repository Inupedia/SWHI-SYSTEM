import { z } from 'zod';
import {
  CreationIdSchema,
  EvidenceIdSchema,
  JobIdSchema,
  PreviewIdSchema,
  SemverSchema,
  VersionIdSchema,
} from './ids.js';

export const JobStageSchema = z.enum(['design', 'build', 'ship']);
export type JobStage = z.infer<typeof JobStageSchema>;

export const JOB_STAGES: readonly JobStage[] = ['design', 'build', 'ship'];

/** Terminal and in-flight states are intentionally separate from the stage. */
export const JobStatusSchema = z.enum([
  'queued',
  'running',
  'cancelling',
  'cancelled',
  'failed',
  'blocked',
  'succeeded',
]);
export type JobStatus = z.infer<typeof JobStatusSchema>;

export const JobKindSchema = z.enum(['create', 'refine']);
export type JobKind = z.infer<typeof JobKindSchema>;

export const JOB_ERROR_CODES = [
  'invalid_requirement',
  'provider_auth_failed',
  'provider_unavailable',
  'budget_exhausted',
  'deadline_exceeded',
  'design_gate_failed',
  'build_gate_failed',
  'test_gate_failed',
  'visual_gate_failed',
  'artifact_missing',
  'runner_lost',
  'no_progress',
  'workspace_violation',
  'model_migration_required',
  'corrupted_checkpoint',
  'cancelled',
  'internal',
] as const;
export const JobErrorCodeSchema = z.enum(JOB_ERROR_CODES);
export type JobErrorCode = z.infer<typeof JobErrorCodeSchema>;

export const JobErrorSchema = z.object({
  code: JobErrorCodeSchema,
  message: z.string().max(600),
  retryable: z.boolean().default(false),
  /** Stable evidence/report reference, never a raw provider payload or disk path. */
  evidenceRef: z.string().max(160).optional(),
});
export type JobError = z.infer<typeof JobErrorSchema>;

export const JobBudgetSchema = z.object({
  maxModelCalls: z.number().int().min(0).max(10_000),
  maxTokens: z.number().int().min(0).max(500_000_000),
  maxSubagents: z.number().int().min(0).max(12),
  deadlineAt: z.iso.datetime().nullable(),
  softTokens: z.number().int().min(0).max(500_000_000).optional(),
  onBudgetExceeded: z.enum(['pause_for_approval', 'fail']).optional(),
});
export type JobBudget = z.infer<typeof JobBudgetSchema>;

export const JobUsageSchema = z.object({
  modelCalls: z.number().int().min(0).default(0),
  inputTokens: z.number().int().min(0).default(0),
  outputTokens: z.number().int().min(0).default(0),
  totalTokens: z.number().int().min(0).optional(),
  subagents: z.number().int().min(0).default(0),
  startedAt: z.iso.datetime().nullable().default(null),
  finishedAt: z.iso.datetime().nullable().default(null),
  durationMs: z.number().int().min(0).nullable().default(null),
});
export type JobUsage = z.infer<typeof JobUsageSchema>;

export const JOB_EVENT_TYPES = [
  'job.queued',
  'job.started',
  'job.reconnected',
  'stage.started',
  'stage.completed',
  'stage.failed',
  'phase.activity',
  'agent.activity',
  'review.started',
  'review.completed',
  'artifact.created',
  'build.completed',
  'test.completed',
  'visual.completed',
  'preview.ready',
  'job.rework',
  'job.succeeded',
  'job.blocked',
  'job.failed',
  'job.cancelling',
  'job.cancelled',
] as const;
export const JobEventTypeSchema = z.enum(JOB_EVENT_TYPES);
export type JobEventType = z.infer<typeof JobEventTypeSchema>;

/** Sanitised payload. Raw provider payloads, file paths and secrets never enter events. */
export const JobEventPayloadSchema = z.record(z.string(), z.unknown());
export type JobEventPayload = z.infer<typeof JobEventPayloadSchema>;

export const JobEventSchema = z.object({
  schemaVersion: z.literal(1).default(1),
  jobId: JobIdSchema,
  seq: z.number().int().min(1),
  type: JobEventTypeSchema,
  stage: JobStageSchema.nullable(),
  at: z.iso.datetime(),
  message: z.string().max(280),
  payload: JobEventPayloadSchema.default({}),
});
export type JobEvent = z.infer<typeof JobEventSchema>;

export const JobProgressSchema = z.object({
  stage: JobStageSchema,
  message: z.string().max(280),
  percent: z.number().int().min(0).max(100),
});
export type JobProgress = z.infer<typeof JobProgressSchema>;

export const JobPreviewStateSchema = z.object({
  available: z.boolean(),
  previewId: PreviewIdSchema.nullable().default(null),
  version: SemverSchema.nullable().default(null),
  status: z.enum(['prototype', 'pending', 'ready', 'expired', 'revoked']).nullable().default(null),
  expiresAt: z.iso.datetime().nullable().optional(),
});
export type JobPreviewState = z.infer<typeof JobPreviewStateSchema>;

export const JobSnapshotSchema = z.object({
  id: JobIdSchema,
  creationId: CreationIdSchema,
  kind: JobKindSchema,
  stage: JobStageSchema,
  status: JobStatusSchema,
  attempt: z.number().int().min(1),
  requirement: z.string().min(1).max(4000),
  feedback: z.string().max(2000).nullable().default(null),
  baseVersionId: VersionIdSchema.nullable().default(null),
  progress: JobProgressSchema.nullable().default(null),
  budget: JobBudgetSchema,
  usage: JobUsageSchema,
  preview: JobPreviewStateSchema,
  candidateVersion: SemverSchema.nullable().default(null),
  error: JobErrorSchema.nullable().default(null),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  startedAt: z.iso.datetime().nullable().default(null),
  finishedAt: z.iso.datetime().nullable().default(null),
});
export type JobSnapshot = z.infer<typeof JobSnapshotSchema>;

export const JobEventPageSchema = z.object({
  jobId: JobIdSchema,
  events: z.array(JobEventSchema),
  nextAfter: z.number().int().min(0),
  /** True when the client should re-fetch the snapshot (retention window exceeded). */
  resyncRequired: z.boolean().default(false),
});
export type JobEventPage = z.infer<typeof JobEventPageSchema>;

export const CreateCreationRequestSchema = z
  .object({
    requirement: z.string().trim().min(1, '请描述要创建的应用').max(4000),
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();
export type CreateCreationRequest = z.infer<typeof CreateCreationRequestSchema>;

export const CreateCreationResponseSchema = z.object({
  creationId: CreationIdSchema,
  jobId: JobIdSchema,
});
export type CreateCreationResponse = z.infer<typeof CreateCreationResponseSchema>;

export const CreateRefinementRequestSchema = z
  .object({
    feedback: z.string().trim().min(5, '请描述要修改的内容').max(2000),
    baseVersionId: VersionIdSchema,
    idempotencyKey: z.string().min(8).max(128),
  })
  .strict();
export type CreateRefinementRequest = z.infer<typeof CreateRefinementRequestSchema>;

export const CancelJobRequestSchema = z
  .object({ idempotencyKey: z.string().min(8).max(128) })
  .strict();

export const CancelJobResponseSchema = z.object({
  jobId: JobIdSchema,
  status: JobStatusSchema,
  operationState: z.enum(['requested', 'draining', 'stopped', 'timeout']),
});
export type CancelJobResponse = z.infer<typeof CancelJobResponseSchema>;

export const PreviewRequestSchema = z.object({
  /** Only opaque record ids cross the browser boundary. */
  versionId: VersionIdSchema.optional(),
  evidenceId: EvidenceIdSchema.optional(),
});
export type PreviewRequest = z.infer<typeof PreviewRequestSchema>;

export const GateIdSchema = z.string().regex(/^[A-Z]{2,4}-[A-Z0-9-]+$/);
export type GateId = z.infer<typeof GateIdSchema>;
