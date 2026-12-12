import { z } from 'zod';
import { JobIdSchema, SemverSchema, Sha256Schema } from './ids.js';
import { JobStageSchema } from './jobs.js';

export const GateStatusSchema = z.enum(['pass', 'fail', 'blocked', 'not_run']);
export type GateStatus = z.infer<typeof GateStatusSchema>;

export const GateResultSchema = z.object({
  id: z.string().min(3).max(64),
  status: GateStatusSchema,
  detail: z.string().max(600).default(''),
  evidence: z.array(z.string().max(200)).max(12).default([]),
});
export type GateResult = z.infer<typeof GateResultSchema>;

export const ArtifactKindSchema = z.enum([
  'source_snapshot',
  'design_plan',
  'acceptance_criteria',
  'app_manifest',
  'build_report',
  'code_review',
  'design_review',
  'qa_report',
  'visual_report',
  'release_report',
  'dist',
  'screenshots',
  'job_log',
]);
export type ArtifactKind = z.infer<typeof ArtifactKindSchema>;

export const ArtifactRefSchema = z.object({
  kind: ArtifactKindSchema,
  /** Immutable content address; the same kind may exist per job/version. */
  sha256: Sha256Schema,
  size: z.number().int().min(0),
  /** Repository-relative or artifact-root-relative path; never sent to browsers. */
  relativePath: z.string().min(1).max(400),
  mediaType: z.string().max(120).default('application/octet-stream'),
});
export type ArtifactRef = z.infer<typeof ArtifactRefSchema>;

export const EvidenceProducerSchema = z.enum([
  'factory-service',
  'dsh-agent',
  'dsh-reviewer',
  'trusted-verifier',
  'visual-reviewer',
]);
export type EvidenceProducer = z.infer<typeof EvidenceProducerSchema>;

export const EvidenceEnvelopeSchema = z.object({
  schemaVersion: z.literal(1),
  jobId: JobIdSchema,
  stage: JobStageSchema,
  attempt: z.number().int().min(1),
  producer: EvidenceProducerSchema,
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  inputs: z.object({
    requirementSha256: Sha256Schema,
    templateSha256: Sha256Schema.nullable().default(null),
    sourceSha256: Sha256Schema.nullable().default(null),
    manifestSha256: Sha256Schema.nullable().default(null),
    artifactSha256: Sha256Schema.nullable().default(null),
  }),
  gates: z.array(GateResultSchema).min(1),
  decision: GateStatusSchema,
  artifacts: z.array(ArtifactRefSchema).default([]),
});
export type EvidenceEnvelope = z.infer<typeof EvidenceEnvelopeSchema>;

export const DesignReviewReportSchema = EvidenceEnvelopeSchema.extend({
  reviewer: z.object({
    kind: z.literal('design'),
    sessionId: z.string().min(8).max(128),
    parentSessionId: z.string().min(8).max(128).nullable().default(null),
    independent: z.literal(true),
    model: z.string().max(120),
  }),
  findings: z
    .array(
      z.object({
        id: z.string().min(2).max(50),
        severity: z.enum(['blocker', 'major', 'minor', 'note']),
        summary: z.string().max(400),
        evidenceRef: z.string().max(200).optional(),
      })
    )
    .default([]),
  supplementalCriteria: z.array(z.unknown()).max(40).default([]),
});
export type DesignReviewReport = z.infer<typeof DesignReviewReportSchema>;

export const CodeReviewReportSchema = EvidenceEnvelopeSchema.extend({
  reviewer: z.object({
    kind: z.literal('code'),
    sessionId: z.string().min(8).max(128),
    parentSessionId: z.string().min(8).max(128).nullable().default(null),
    independent: z.literal(true),
    model: z.string().max(120),
  }),
  findings: z
    .array(
      z.object({
        id: z.string().min(2).max(50),
        severity: z.enum(['blocker', 'major', 'minor', 'note']),
        summary: z.string().max(400),
        file: z.string().max(200).optional(),
      })
    )
    .default([]),
});
export type CodeReviewReport = z.infer<typeof CodeReviewReportSchema>;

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
  verification: z.object({
    kind: z.literal('browser'),
    steps: z.array(AcceptanceStepSchema).min(1).max(18),
  }),
  tolerance: z.string().max(80).optional(),
});
export type AcceptanceCriterion = z.infer<typeof AcceptanceCriterionSchema>;

export const AcceptanceCriteriaSchema = z.object({
  schemaVersion: z.literal(2),
  jobId: JobIdSchema,
  requirementSha256: Sha256Schema,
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

export const BuildReportSchema = z.object({
  schemaVersion: z.literal(1),
  success: z.boolean(),
  toolchain: z.object({
    node: z.string().max(40),
    vite: z.string().max(40),
    packageManager: z.string().max(40),
  }),
  sourceSha256: Sha256Schema,
  distSha256: Sha256Schema.nullable().default(null),
  manifestSha256: Sha256Schema.nullable().default(null),
  files: z.number().int().min(0),
  bytes: z.number().int().min(0),
  durationMs: z.number().int().min(0),
  commands: z.array(z.string().max(200)).max(20),
  /** Artifact-root-relative directory containing the built SPA files. */
  distRelativePath: z.string().max(400).optional(),
  logsRelativePath: z.string().max(300).optional(),
  error: z.string().max(1000).optional(),
});
export type BuildReport = z.infer<typeof BuildReportSchema>;

export const TestCaseResultSchema = z.object({
  id: z.string().min(2).max(32),
  title: z.string().max(160),
  status: z.enum(['pass', 'fail', 'skip']),
  durationMs: z.number().int().min(0),
  detail: z.string().max(800).default(''),
  screenshot: z.string().max(300).optional(),
});
export type TestCaseResult = z.infer<typeof TestCaseResultSchema>;

export const QaReportSchema = z.object({
  schemaVersion: z.literal(1),
  engine: z.enum(['chromium', 'webkit']),
  browserVersion: z.string().max(60),
  viewport: z.object({
    width: z.number().int().min(320).max(3840),
    height: z.number().int().min(240).max(2160),
    deviceScaleFactor: z.number().min(1).max(4),
  }),
  origin: z.string().max(256),
  version: SemverSchema,
  artifactSha256: Sha256Schema,
  startedAt: z.iso.datetime(),
  finishedAt: z.iso.datetime(),
  // Up to 40 dynamic criteria plus 8 fixed system/CSP/SDK cases.
  results: z.array(TestCaseResultSchema).min(1).max(48),
  passed: z.number().int().min(0),
  failed: z.number().int().min(0),
  skipped: z.number().int().min(0),
  screenshots: z.array(z.string().max(300)).max(60).default([]),
});
export type QaReport = z.infer<typeof QaReportSchema>;

export const VisualScreenshotSchema = z.object({
  id: z.string().min(2).max(64),
  relativePath: z.string().min(1).max(400),
  sha256: Sha256Schema,
  theme: z.enum(['light', 'dark']),
  viewport: z.string().max(40),
  scale: z.string().max(40),
});
export type VisualScreenshot = z.infer<typeof VisualScreenshotSchema>;

export const VisualReportSchema = z.object({
  schemaVersion: z.literal(1),
  reviewer: z.object({
    provider: z.string().max(80),
    model: z.string().max(120),
    independent: z.literal(true),
    /** The reviewer must name each screenshot it actually consumed. */
    viewedScreenshots: z.array(z.string().min(1).max(80)).min(1),
  }),
  verdict: z.enum(['pass', 'fail']),
  notes: z.string().max(2000),
  findings: z
    .array(
      z.object({
        id: z.string().min(1).max(50),
        severity: z.enum(['blocker', 'major', 'minor', 'note']),
        summary: z.string().max(500),
      })
    )
    .default([]),
  screenshots: z.array(VisualScreenshotSchema).min(1),
});
export type VisualReport = z.infer<typeof VisualReportSchema>;

export const ReleaseGateSummarySchema = z.object({
  design: z.array(GateResultSchema),
  build: z.array(GateResultSchema),
  ship: z.array(GateResultSchema),
});
export type ReleaseGateSummary = z.infer<typeof ReleaseGateSummarySchema>;

export const ReleaseReportSchema = z.object({
  schemaVersion: z.literal(1),
  appId: z.string().max(64),
  version: SemverSchema,
  origin: z.string().max(256),
  manifestSha256: Sha256Schema,
  sourceSha256: Sha256Schema,
  artifactSha256: Sha256Schema,
  gates: ReleaseGateSummarySchema,
  decision: z.enum(['approved', 'rejected', 'blocked']),
  generatedAt: z.iso.datetime(),
});
export type ReleaseReport = z.infer<typeof ReleaseReportSchema>;
