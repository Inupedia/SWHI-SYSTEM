import { z } from 'zod';

export const JobStageSchema = z.enum(['design', 'build', 'ship']);
export type JobStage = z.infer<typeof JobStageSchema>;

export const JobEventTypeSchema = z.enum([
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
]);

export interface RunnerJobSpec {
  schemaVersion: 1;
  jobId: string;
  creationId: string;
  appId: string;
  version: string;
  attempt: number;
  mode: 'create' | 'refine';
  owner: { id: string; login: string; displayName: string };
  requirement: string;
  feedback: string | null;
  baseVersionId: string | null;
  baseSourcePath: string | null;
  workspacePath: string;
  dshHome: string;
  artifactRoot: string;
  templateRoot: string;
  distributionRoot: string;
  skillsRoot: string;
  hiddenTestRoot: string;
  officialOrigin: string;
  previewOrigin: string;
  budget: {
    maxModelCalls: number;
    maxTokens: number;
    maxSubagents: number;
    deadlineAt: string;
  };
  requirementSha256: string;
  templateSha256: string;
}

export interface RunnerEvent {
  type: z.infer<typeof JobEventTypeSchema>;
  stage: JobStage | null;
  message: string;
  payload: Record<string, unknown>;
}

export interface ArtifactRef {
  kind:
    | 'source_snapshot'
    | 'design_plan'
    | 'acceptance_criteria'
    | 'prototype'
    | 'app_manifest'
    | 'build_report'
    | 'code_review'
    | 'design_review'
    | 'qa_report'
    | 'visual_report'
    | 'release_report'
    | 'dist'
    | 'screenshots'
    | 'job_log';
  sha256: string;
  size: number;
  relativePath: string;
  mediaType: string;
}

export interface GateResult {
  id: string;
  status: 'pass' | 'fail' | 'blocked' | 'not_run';
  detail: string;
  evidence: string[];
}

export interface StageResult {
  stage: JobStage;
  decision: 'pass' | 'fail' | 'blocked' | 'not_run';
  gates: GateResult[];
  evidence: unknown[];
  artifacts: ArtifactRef[];
  reports: Record<string, unknown>;
  attempts: number;
  reworkReasons: string[];
}

export interface UsageSummary {
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  subagents: number;
}

export interface RunnerCompletion {
  jobId: string;
  status: 'succeeded' | 'failed' | 'blocked' | 'cancelled';
  stages: StageResult[];
  artifacts: ArtifactRef[];
  release: unknown | null;
  build: unknown | null;
  manifest: unknown | null;
  usage: UsageSummary;
  error: {
    code: string;
    message: string;
    retryable: boolean;
  } | null;
}

export interface RunnerStartRequest {
  spec: RunnerJobSpec;
  token: string;
  callbackBaseUrl: string;
}

export const RunnerStartRequestSchema = z.object({
  spec: z.object({
    schemaVersion: z.literal(1),
    jobId: z.uuid(),
    creationId: z.uuid(),
    appId: z.string().min(2).max(64),
    version: z.string().min(5).max(40),
    attempt: z.number().int().min(1),
    mode: z.enum(['create', 'refine']),
    owner: z.object({
      id: z.string().min(1).max(64),
      login: z.string().min(1).max(120),
      displayName: z.string().min(1).max(120),
    }),
    requirement: z.string().min(1).max(4000),
    feedback: z.string().max(2000).nullable(),
    baseVersionId: z.string().uuid().nullable(),
    baseSourcePath: z.string().max(400).nullable(),
    workspacePath: z.string().min(1).max(400),
    dshHome: z.string().min(1).max(400),
    artifactRoot: z.string().min(1).max(400),
    templateRoot: z.string().min(1).max(400),
    distributionRoot: z.string().min(1).max(400),
    skillsRoot: z.string().min(1).max(400),
    hiddenTestRoot: z.string().min(1).max(400),
    officialOrigin: z.string().url(),
    previewOrigin: z.string().url(),
    budget: z.object({
      maxModelCalls: z.number().int().min(1),
      maxTokens: z.number().int().min(1000),
      maxSubagents: z.number().int().min(0),
      deadlineAt: z.string().datetime(),
    }),
    requirementSha256: z.string().regex(/^[a-f0-9]{64}$/),
    templateSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  token: z.string().min(24).max(256),
  callbackBaseUrl: z.string().url(),
});

export const RunnerCompleteRequestSchema = z.object({
  jobId: z.uuid(),
  token: z.string().min(24).max(256),
  completion: z.object({
    jobId: z.uuid(),
    status: z.enum(['succeeded', 'failed', 'blocked', 'cancelled']),
    stages: z.array(z.unknown()),
    artifacts: z.array(z.unknown()),
    release: z.unknown().nullable(),
    build: z.unknown().nullable(),
    manifest: z.unknown().nullable(),
    usage: z.object({
      modelCalls: z.number().int().min(0),
      inputTokens: z.number().int().min(0),
      outputTokens: z.number().int().min(0),
      subagents: z.number().int().min(0),
    }),
    error: z
      .object({
        code: z.string().max(60),
        message: z.string().max(600),
        retryable: z.boolean(),
      })
      .nullable(),
  }),
});
