import net from 'node:net';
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
  priorRefinements?: Array<{ version: string; feedback: string }>;
  effectiveRequirement?: string;
  baseVersionId: string | null;
  baseSourcePath: string | null;
  baseAcceptanceCriteriaPath?: string | null;
  workspacePath: string;
  dshHome: string;
  artifactRoot: string;
  templateRoot: string;
  distributionRoot: string;
  skillsRoot: string;
  hiddenTestRoot: string;
  officialOrigin: string;
  previewOrigin: string;
  resume?: boolean;
  leaseEpoch?: number;
  allowProviderMigration?: boolean;
  previousUsage?: UsageSummary;
  budget: {
    maxModelCalls: number;
    maxTokens: number;
    maxSubagents: number;
    deadlineAt: string | null;
    softTokens?: number;
    onBudgetExceeded?: 'pause_for_approval' | 'fail';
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

export const AcceptanceTargetSchema = z.discriminatedUnion('by', [
  z.object({ by: z.literal('role'), role: z.string().min(1).max(40), name: z.string().min(1).max(120) }),
  z.object({ by: z.literal('label'), value: z.string().min(1).max(120) }),
  z.object({ by: z.literal('text'), value: z.string().min(1).max(160) }),
  z.object({ by: z.literal('testId'), value: z.string().min(1).max(80) }),
  z.object({ by: z.literal('placeholder'), value: z.string().min(1).max(120) }),
]);
export type AcceptanceTarget = z.infer<typeof AcceptanceTargetSchema>;

const TIMEOUT = z.number().int().min(100).max(5_000).optional();
const TextMatchSchema = z.enum(['contains', 'exact', 'regex']).default('contains');
const ValueFieldSchema = z.enum(['text', 'value']).default('text');

/**
 * Declarative browser verification DSL. Every criterion must contain at least
 * one assertion step; actions alone never prove business correctness.
 */
const AcceptanceStepSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('click'), target: AcceptanceTargetSchema, timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('fill'), target: AcceptanceTargetSchema, value: z.string().max(2_000), timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('press'), target: AcceptanceTargetSchema, value: z.string().min(1).max(40), timeoutMs: TIMEOUT }),
  z.object({
    action: z.literal('holdKey'),
    target: AcceptanceTargetSchema.optional(),
    value: z.string().min(1).max(40),
    durationMs: z.number().int().min(50).max(1_500).default(250),
    timeoutMs: TIMEOUT,
  }),
  z.object({ action: z.literal('wait'), durationMs: z.number().int().min(50).max(2_000) }),
  z.object({ action: z.literal('select'), target: AcceptanceTargetSchema, value: z.string().max(500), timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('check'), target: AcceptanceTargetSchema, checked: z.boolean().default(true), timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('reload'), timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('expectVisible'), target: AcceptanceTargetSchema, timeoutMs: TIMEOUT }),
  z.object({ action: z.literal('expectHidden'), target: AcceptanceTargetSchema, timeoutMs: TIMEOUT }),
  z.object({
    action: z.literal('expectText'),
    target: AcceptanceTargetSchema,
    value: z.string().max(500),
    match: TextMatchSchema,
    timeoutMs: TIMEOUT,
  }),
  z.object({
    action: z.literal('expectValue'),
    target: AcceptanceTargetSchema,
    value: z.string().max(500),
    match: TextMatchSchema,
    timeoutMs: TIMEOUT,
  }),
  z.object({ action: z.literal('expectCount'), target: AcceptanceTargetSchema, value: z.number().int().min(0).max(200), timeoutMs: TIMEOUT }),
  z.object({
    action: z.literal('expectEqual'),
    target: AcceptanceTargetSchema,
    value: z.string().max(500),
    field: ValueFieldSchema,
    timeoutMs: TIMEOUT,
  }),
  z.object({
    action: z.literal('expectNumber'),
    target: AcceptanceTargetSchema,
    value: z.number().finite(),
    tolerance: z.number().min(0).max(1_000_000_000).default(0),
    field: ValueFieldSchema,
    timeoutMs: TIMEOUT,
  }),
  z.object({
    action: z.literal('expectAttribute'),
    target: AcceptanceTargetSchema,
    attribute: z.string().min(1).max(80).regex(/^[a-zA-Z][a-zA-Z0-9:_-]*$/),
    value: z.string().max(500),
    match: TextMatchSchema,
    timeoutMs: TIMEOUT,
  }),
]);
export type AcceptanceStep = z.infer<typeof AcceptanceStepSchema>;

export const ASSERTION_ACTIONS = [
  'expectVisible',
  'expectHidden',
  'expectText',
  'expectValue',
  'expectCount',
  'expectEqual',
  'expectNumber',
  'expectAttribute',
] as const;

export const AcceptanceCriterionSchema = z.object({
  id: z.string().regex(/^[A-Z][A-Z0-9]{1,15}-\d{2,4}$/),
  statement: z.string().min(1).max(400),
  requirementRefs: z.array(z.string().regex(/^REQ-[A-Z0-9-]{1,32}$/)).min(1).max(12),
  severity: z.enum(['blocker', 'major', 'minor', 'note']),
  verification: z.object({ kind: z.literal('browser'), steps: z.array(AcceptanceStepSchema).min(1).max(18) }),
  tolerance: z.string().max(80).optional(),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

export const AcceptanceCriteriaSchema = z.object({
  schemaVersion: z.literal(2),
  jobId: z.uuid(),
  requirementSha256: z.string().regex(/^[a-f0-9]{64}$/),
  criteria: z.array(AcceptanceCriterionSchema).min(1).max(40),
}).superRefine((value, context) => {
  const ids = new Set<string>();
  value.criteria.forEach((criterion, index) => {
    if (ids.has(criterion.id)) {
      context.addIssue({ code: 'custom', path: ['criteria', index, 'id'], message: 'Acceptance criterion ids must be unique' });
    }
    ids.add(criterion.id);

    const steps = criterion.verification.steps;
    const assertionCount = steps.filter((step) =>
      (ASSERTION_ACTIONS as readonly string[]).includes(step.action)
    ).length;
    if (assertionCount === 0) {
      context.addIssue({
        code: 'custom',
        path: ['criteria', index, 'verification', 'steps'],
        message:
          'Acceptance criterion must contain at least one assertion step (expectVisible/expectHidden/expectText/expectValue/expectCount/expectEqual/expectNumber/expectAttribute)',
      });
    }
    steps.forEach((step, stepIndex) => {
      if (
        (step.action === 'expectText' || step.action === 'expectValue' || step.action === 'expectAttribute') &&
        step.match === 'regex'
      ) {
        try {
          new RegExp(step.value);
        } catch {
          context.addIssue({
            code: 'custom',
            path: ['criteria', index, 'verification', 'steps', stepIndex, 'value'],
            message: 'Regex assertion value is not a valid regular expression',
          });
        }
      }
    });
    if (steps.filter((step) => step.action === 'reload').length > 2) {
      context.addIssue({
        code: 'custom',
        path: ['criteria', index, 'verification', 'steps'],
        message: 'At most two reload steps are allowed per criterion',
      });
    }
  });
});
export type AcceptanceCriteria = z.infer<typeof AcceptanceCriteriaSchema>;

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
  totalTokens: number;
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

const BUILTIN_MODEL_ORIGINS = new Set([
  'https://api.deepseek.com',
  'https://dashscope.aliyuncs.com',
  'https://api.moonshot.cn',
  'https://open.bigmodel.cn',
]);

function isSafeRunnerModelBaseUrl(raw: string): boolean {
  let parsed: URL;
  try {
    parsed = new URL(raw);
  } catch {
    return false;
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) return false;
  const allowlist = (process.env.FACTORY_ALLOWED_MODEL_ORIGINS ?? '')
    .split(',')
    .map((v) => v.trim())
    .filter(Boolean)
    .flatMap((v) => {
      try { return [new URL(v).origin]; } catch { return []; }
    });
  if (BUILTIN_MODEL_ORIGINS.has(parsed.origin) || allowlist.includes(parsed.origin)) {
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  }
  if (parsed.protocol !== 'https:') return false;
  const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '').replace(/\.+$/, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    return false;
  }
  const ipVer = net.isIP(host);
  if (ipVer === 0) return host.includes('.');
  if (ipVer === 4) {
    const [a, b] = host.split('.').map(Number) as [number, number];
    if (a === 0 || a === 10 || a === 127 || a >= 224) return false;
    if (a === 100 && b >= 64 && b <= 127) return false;
    if (a === 169 && b === 254) return false;
    if (a === 172 && b >= 16 && b <= 31) return false;
    if (a === 192 && b === 168) return false;
    return true;
  }
  if (host === '::' || host === '::1' || host.startsWith('::ffff:')) return false;
  const first = Number.parseInt(host.split(':')[0] || '0', 16);
  if ((first & 0xfe00) === 0xfc00 || (first & 0xffc0) === 0xfe80 || (first & 0xff00) === 0xff00) return false;
  return true;
}

const SafeModelBaseUrlSchema = z.string().trim().url().max(256).refine(isSafeRunnerModelBaseUrl, {
  message: 'Unsupported or unsafe model baseUrl',
});
const RunnerModelIdSchema = z.string().min(1).max(120).regex(/^[a-zA-Z0-9][a-zA-Z0-9._:/-]*$/);
const RunnerApiKeySchema = z.string().min(8).max(512).regex(/^[!-~]+$/);

export const RunnerVisualConnectionSchema = z.object({
  connectionId: z.string().min(1).max(160).optional(),
  baseUrl: SafeModelBaseUrlSchema,
  model: RunnerModelIdSchema,
  apiKey: RunnerApiKeySchema,
}).strict();

export const RunnerModelConnectionSchema = z.object({
  connectionId: z.string().min(1).max(160).optional(),
  baseUrl: SafeModelBaseUrlSchema,
  model: RunnerModelIdSchema,
  visualModel: RunnerModelIdSchema,
  reasoningModel: RunnerModelIdSchema.optional(),
  apiKey: RunnerApiKeySchema,
  visualConnection: RunnerVisualConnectionSchema.optional(),
}).strict();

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
    priorRefinements: z.array(z.object({
      version: z.string().min(5).max(40),
      feedback: z.string().min(1).max(2000),
    })).max(50).optional(),
    effectiveRequirement: z.string().min(1).max(16000).optional(),
    baseVersionId: z.string().uuid().nullable(),
    baseSourcePath: z.string().max(400).nullable(),
    baseAcceptanceCriteriaPath: z.string().max(400).nullable().optional(),
    workspacePath: z.string().min(1).max(400),
    dshHome: z.string().min(1).max(400),
    artifactRoot: z.string().min(1).max(400),
    templateRoot: z.string().min(1).max(400),
    distributionRoot: z.string().min(1).max(400),
    skillsRoot: z.string().min(1).max(400),
    hiddenTestRoot: z.string().min(1).max(400),
    officialOrigin: z.string().url(),
    previewOrigin: z.string().url(),
    resume: z.boolean().optional(),
    leaseEpoch: z.number().int().min(0).optional(),
    allowProviderMigration: z.boolean().optional(),
    previousUsage: z.object({
      modelCalls: z.number().int().min(0),
      inputTokens: z.number().int().min(0),
      outputTokens: z.number().int().min(0),
      totalTokens: z.number().int().min(0).default(0),
      subagents: z.number().int().min(0),
    }).optional(),
    budget: z.object({
      maxModelCalls: z.number().int().min(0),
      maxTokens: z.number().int().min(0),
      maxSubagents: z.number().int().min(0),
      deadlineAt: z.string().datetime().nullable(),
      softTokens: z.number().int().min(0).optional(),
      onBudgetExceeded: z.enum(['pause_for_approval', 'fail']).optional(),
    }),
    requirementSha256: z.string().regex(/^[a-f0-9]{64}$/),
    templateSha256: z.string().regex(/^[a-f0-9]{64}$/),
  }),
  token: z.string().min(24).max(256),
  callbackBaseUrl: z.string().url(),
  modelConnection: RunnerModelConnectionSchema.optional(),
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
      totalTokens: z.number().int().min(0),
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
