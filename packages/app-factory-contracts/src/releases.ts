import { z } from 'zod';
import {
  CreationIdSchema,
  IdempotencyKeySchema,
  JobIdSchema,
  OperationIdSchema,
  SemverSchema,
  VersionIdSchema,
} from './ids.js';
import { QaReportSchema, ReleaseReportSchema, VisualReportSchema } from './evidence.js';

export const OPERATION_KINDS = ['install', 'update', 'rollback', 'uninstall'] as const;
export const OperationKindSchema = z.enum(OPERATION_KINDS);
export type OperationKind = z.infer<typeof OperationKindSchema>;

export const OPERATION_STATUSES = [
  'pending',
  'preparing',
  'checking',
  'activating',
  'completed',
  'failed',
  'blocked',
] as const;
export const OperationStatusSchema = z.enum(OPERATION_STATUSES);
export type OperationStatus = z.infer<typeof OperationStatusSchema>;

export const OperationErrorSchema = z.object({
  code: z.enum([
    'version_not_found',
    'version_not_approved',
    'evidence_incomplete',
    'revision_conflict',
    'already_installed',
    'not_installed',
    'invalid_transition',
    'health_check_failed',
    'catalog_unavailable',
    'rollback_target_incompatible',
    'cancelled',
    'internal',
  ]),
  message: z.string().max(600),
  retryable: z.boolean().default(false),
});
export type OperationError = z.infer<typeof OperationErrorSchema>;

export const ReleaseOperationSchema = z.object({
  id: OperationIdSchema,
  creationId: CreationIdSchema,
  jobId: JobIdSchema.nullable().default(null),
  kind: OperationKindSchema,
  status: OperationStatusSchema,
  version: SemverSchema.nullable().default(null),
  targetVersionId: VersionIdSchema.nullable().default(null),
  expectedRevision: z.number().int().min(0).nullable().default(null),
  catalogRevision: z.number().int().min(0).nullable().default(null),
  message: z.string().max(280).default(''),
  error: OperationErrorSchema.nullable().default(null),
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
});
export type ReleaseOperation = z.infer<typeof ReleaseOperationSchema>;

export const InstallVersionRequestSchema = z
  .object({
    /** 0 is the pre-install Catalog revision; the publisher CAS expects it. */
    expectedRevision: z.number().int().min(0),
    idempotencyKey: IdempotencyKeySchema,
  })
  .strict();
export type InstallVersionRequest = z.infer<typeof InstallVersionRequestSchema>;

export const RollbackRequestSchema = z
  .object({
    versionId: VersionIdSchema,
    expectedRevision: z.number().int().min(0),
    idempotencyKey: IdempotencyKeySchema,
  })
  .strict();
export type RollbackRequest = z.infer<typeof RollbackRequestSchema>;

export const UninstallRequestSchema = z
  .object({
    expectedRevision: z.number().int().min(0),
    idempotencyKey: IdempotencyKeySchema,
  })
  .strict();
export type UninstallRequest = z.infer<typeof UninstallRequestSchema>;

export const OperationAcceptedResponseSchema = z.object({
  operationId: OperationIdSchema,
});
export type OperationAcceptedResponse = z.infer<typeof OperationAcceptedResponseSchema>;

export const VersionReportResponseSchema = z
  .object({
    release: ReleaseReportSchema,
    designReview: z.record(z.string(), z.unknown()).optional(),
    codeReview: z.record(z.string(), z.unknown()).optional(),
    buildReport: z.record(z.string(), z.unknown()).optional(),
    qaReports: z.array(z.record(z.string(), z.unknown())).default([]),
    visualReport: z.record(z.string(), z.unknown()).optional(),
  })
  .strict();
export type VersionReportResponse = z.infer<typeof VersionReportResponseSchema>;

export const VersionAcceptanceSchema = z.object({
  release: ReleaseReportSchema.pick({ gates: true }).nullable(),
  qaReports: z.array(QaReportSchema.pick({ engine: true, passed: true, failed: true, skipped: true })),
  visualReport: VisualReportSchema.pick({ verdict: true, notes: true, findings: true }).nullable(),
});
export type VersionAcceptance = z.infer<typeof VersionAcceptanceSchema>;
