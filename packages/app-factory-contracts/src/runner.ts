import { z } from 'zod';
import {
  AppOriginSchema,
  CreationIdSchema,
  JobIdSchema,
  SemverSchema,
  Sha256Schema,
} from './ids.js';
import {
  ArtifactRefSchema,
  EvidenceEnvelopeSchema,
  BuildReportSchema,
} from './evidence.js';
import { GateResultSchema, GateStatusSchema } from './evidence.js';
import { JobBudgetSchema, JobUsageSchema, JobErrorSchema, JobEventTypeSchema, JobStageSchema, JobStatusSchema } from './jobs.js';
import { ReleaseReportSchema } from './evidence.js';

export const RUNNER_JOB_MODES = ['create', 'refine'] as const;
export const RunnerJobModeSchema = z.enum(RUNNER_JOB_MODES);

export const RunnerOwnerSchema = z.object({
  id: z.string().min(1).max(64),
  login: z.string().min(1).max(120),
  displayName: z.string().min(1).max(120),
});
export type RunnerOwner = z.infer<typeof RunnerOwnerSchema>;

export const PriorRefinementSchema = z.object({
  version: SemverSchema,
  feedback: z.string().min(1).max(2000),
});
export type PriorRefinement = z.infer<typeof PriorRefinementSchema>;

/**
 * Server-controlled job input. Paths and origins are allocated by the trusted
 * service; the model and browser can never supply them.
 */
export const RunnerJobSpecSchema = z.object({
  schemaVersion: z.literal(1),
  jobId: JobIdSchema,
  creationId: CreationIdSchema,
  appId: z.string().min(2).max(64),
  version: SemverSchema,
  attempt: z.number().int().min(1),
  mode: RunnerJobModeSchema,
  owner: RunnerOwnerSchema,
  requirement: z.string().min(1).max(4000),
  feedback: z.string().max(2000).nullable().default(null),
  /** Chronological accepted refinements inherited by `baseVersionId` when refining. */
  priorRefinements: z.array(PriorRefinementSchema).max(50).optional(),
  /** Canonical effective product specification (original + inherited + current feedback). */
  effectiveRequirement: z.string().min(1).max(16000).optional(),
  baseVersionId: z.string().uuid().nullable().default(null),
  /** Read-only snapshot of the previous accepted source, when refining. */
  baseSourcePath: z.string().max(400).nullable().default(null),
  /** Read-only path to the base version's frozen acceptance criteria JSON, when refining. */
  baseAcceptanceCriteriaPath: z.string().max(400).nullable().optional(),
  workspacePath: z.string().min(1).max(400),
  dshHome: z.string().min(1).max(400),
  artifactRoot: z.string().min(1).max(400),
  templateRoot: z.string().min(1).max(400),
  distributionRoot: z.string().min(1).max(400),
  skillsRoot: z.string().min(1).max(400),
  hiddenTestRoot: z.string().min(1).max(400),
  officialOrigin: AppOriginSchema,
  previewOrigin: AppOriginSchema,
  budget: JobBudgetSchema,
  resume: z.boolean().optional(),
  leaseEpoch: z.number().int().min(0).optional(),
  allowProviderMigration: z.boolean().optional(),
  previousUsage: JobUsageSchema.optional(),
  /** sha256 of the immutable requirement text and template snapshot. */
  requirementSha256: Sha256Schema,
  templateSha256: Sha256Schema,
});
export type RunnerJobSpec = z.infer<typeof RunnerJobSpecSchema>;

export const RunnerEventSchema = z.object({
  type: JobEventTypeSchema,
  stage: JobStageSchema.nullable(),
  message: z.string().max(280),
  payload: z.record(z.string(), z.unknown()).default({}),
});
export type RunnerEvent = z.infer<typeof RunnerEventSchema>;

export const RunnerEventNotificationSchema = z.object({
  jobId: JobIdSchema,
  events: z.array(RunnerEventSchema).max(50),
  usage: JobUsageSchema.pick({
    modelCalls: true, inputTokens: true, outputTokens: true, totalTokens: true, subagents: true,
  }).optional(),
});
export type RunnerEventNotification = z.infer<typeof RunnerEventNotificationSchema>;

export const RunnerArtifactNotificationSchema = z.object({
  jobId: JobIdSchema,
  artifact: ArtifactRefSchema,
});
export type RunnerArtifactNotification = z.infer<typeof RunnerArtifactNotificationSchema>;

export const RunnerPrototypePreviewRequestSchema = z
  .object({
    jobId: JobIdSchema,
    relativePath: z.string().min(1).max(400),
    sha256: Sha256Schema,
    title: z.string().trim().min(1).max(80).optional(),
  })
  .strict();
export type RunnerPrototypePreviewRequest = z.infer<typeof RunnerPrototypePreviewRequestSchema>;

export const RunnerStageResultSchema = z.object({
  stage: JobStageSchema,
  decision: GateStatusSchema,
  gates: z.array(GateResultSchema).min(1),
  evidence: z.array(EvidenceEnvelopeSchema).default([]),
  artifacts: z.array(ArtifactRefSchema).default([]),
  reports: z.record(z.string(), z.unknown()).default({}),
  attempts: z.number().int().min(1).default(1),
  reworkReasons: z.array(z.string().max(300)).max(12).default([]),
});
export type RunnerStageResult = z.infer<typeof RunnerStageResultSchema>;

export const RunnerCompletionSchema = z.object({
  jobId: JobIdSchema,
  status: JobStatusSchema,
  stages: z.array(RunnerStageResultSchema).default([]),
  artifacts: z.array(ArtifactRefSchema).default([]),
  release: ReleaseReportSchema.nullable().default(null),
  build: BuildReportSchema.nullable().default(null),
  /** Final frozen manifest. Validated by the trusted service, never trusted as-is. */
  manifest: z.unknown().nullable().default(null),
  usage: z
    .object({
      modelCalls: z.number().int().min(0),
      inputTokens: z.number().int().min(0),
      outputTokens: z.number().int().min(0),
      totalTokens: z.number().int().min(0).optional(),
      subagents: z.number().int().min(0),
    })
    .default({ modelCalls: 0, inputTokens: 0, outputTokens: 0, subagents: 0 }),
  error: JobErrorSchema.nullable().default(null),
});
export type RunnerCompletion = z.infer<typeof RunnerCompletionSchema>;

export const RunnerCompleteRequestSchema = z
  .object({
    jobId: JobIdSchema,
    token: z.string().min(24).max(256),
    completion: RunnerCompletionSchema,
  })
  .strict();
export type RunnerCompleteRequest = z.infer<typeof RunnerCompleteRequestSchema>;

export const RunnerVisualConnectionSchema = z
  .object({
    connectionId: z.string().min(1).max(160).optional(),
    baseUrl: z.string().trim().url().max(256),
    model: z.string().min(1).max(120),
    apiKey: z.string().min(8).max(512),
  })
  .strict();
export type RunnerVisualConnection = z.infer<typeof RunnerVisualConnectionSchema>;

export const RunnerModelConnectionSchema = z
  .object({
    connectionId: z.string().min(1).max(160).optional(),
    baseUrl: z.string().trim().url().max(256),
    model: z.string().min(1).max(120),
    visualModel: z.string().min(1).max(120),
    reasoningModel: z.string().min(1).max(120).optional(),
    apiKey: z.string().min(8).max(512),
    accessTokenExpiresAt: z.iso.datetime({ offset: true }).optional(),
    visualConnection: RunnerVisualConnectionSchema.optional(),
  })
  .strict();
export type RunnerModelConnection = z.infer<typeof RunnerModelConnectionSchema>;

export const RunnerStartRequestSchema = z
  .object({
    spec: RunnerJobSpecSchema,
    token: z.string().min(24).max(256),
    callbackBaseUrl: z.string().url(),
    modelConnection: RunnerModelConnectionSchema.optional(),
  })
  .strict();
export type RunnerStartRequest = z.infer<typeof RunnerStartRequestSchema>;

export const RunnerStartResponseSchema = z.object({
  accepted: z.boolean(),
  runnerId: z.string().max(80),
});
export type RunnerStartResponse = z.infer<typeof RunnerStartResponseSchema>;

export const RunnerCancelRequestSchema = z.object({ jobId: JobIdSchema }).strict();
export type RunnerCancelRequest = z.infer<typeof RunnerCancelRequestSchema>;

export const RunnerHealthSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('@swhi/app-factory-runner'),
  node: z.string().max(40),
  dsh: z.string().max(40).nullable(),
  sdk: z.string().max(40).nullable(),
  activeJobs: z.number().int().min(0),
  sandboxReachable: z.boolean(),
  timestamp: z.iso.datetime(),
});
export type RunnerHealth = z.infer<typeof RunnerHealthSchema>;

/** Test-only command used by the trusted verifier. */
export const VerifierBuildRequestSchema = z
  .object({
    workspacePath: z.string().min(1).max(400),
    artifactRoot: z.string().min(1).max(400),
    expectedAppId: z.string().min(2).max(64),
    expectedVersion: SemverSchema,
  })
  .strict();
export type VerifierBuildRequest = z.infer<typeof VerifierBuildRequestSchema>;
