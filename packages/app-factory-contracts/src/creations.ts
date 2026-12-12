import { z } from 'zod';
import {
  CreationIdSchema,
  Sha256Schema,
  VersionIdSchema,
  AppOriginSchema,
  SemverSchema,
} from './ids.js';
import { JobSnapshotSchema } from './jobs.js';
import { GateStatusSchema } from './evidence.js';
import { ReleaseOperationSchema } from './releases.js';

export const VERSION_STATUSES = [
  'candidate',
  'approved',
  'installed',
  'superseded',
  'revoked',
  'failed',
] as const;
export const VersionStatusSchema = z.enum(VERSION_STATUSES);
export type VersionStatus = z.infer<typeof VersionStatusSchema>;

export const CreationStateSchema = z.enum(['active', 'uninstalled']);
export type CreationState = z.infer<typeof CreationStateSchema>;

export const VersionGateSummarySchema = z.object({
  design: GateStatusSchema,
  build: GateStatusSchema,
  ship: GateStatusSchema,
});
export type VersionGateSummary = z.infer<typeof VersionGateSummarySchema>;

export const VersionSummarySchema = z.object({
  id: VersionIdSchema,
  version: SemverSchema,
  status: VersionStatusSchema,
  sourceSha256: Sha256Schema.nullable().default(null),
  artifactSha256: Sha256Schema.nullable().default(null),
  origin: AppOriginSchema.nullable().default(null),
  gates: VersionGateSummarySchema.nullable().default(null),
  createdAt: z.iso.datetime(),
  approvedAt: z.iso.datetime().nullable().default(null),
  installedAt: z.iso.datetime().nullable().default(null),
  /** Older versions with complete evidence remain rollback targets. */
  rollbackEligible: z.boolean().default(false),
});
export type VersionSummary = z.infer<typeof VersionSummarySchema>;

export const CreationSummarySchema = z.object({
  id: CreationIdSchema,
  appId: z.string().min(2).max(64),
  title: z.string().min(1).max(80),
  state: CreationStateSchema,
  createdAt: z.iso.datetime(),
  updatedAt: z.iso.datetime(),
  installedVersion: SemverSchema.nullable().default(null),
  latestVersion: VersionSummarySchema.nullable().default(null),
  versionCount: z.number().int().min(0),
  activeJob: JobSnapshotSchema.nullable().default(null),
  /** Current trusted Catalog revision observed for this app (0 before first install). */
  catalogRevision: z.number().int().min(0).default(0),
});
export type CreationSummary = z.infer<typeof CreationSummarySchema>;

export const CreationDetailSchema = CreationSummarySchema.extend({
  requirement: z.string().min(1).max(4000),
  latestJob: JobSnapshotSchema.nullable().default(null),
  latestOperation: ReleaseOperationSchema.nullable().default(null),
  refinementHistory: z.array(JobSnapshotSchema.pick({
    id: true, feedback: true, status: true, baseVersionId: true, createdAt: true,
  })).max(20).default([]),
  versions: z.array(VersionSummarySchema).max(100),
});
export type CreationDetail = z.infer<typeof CreationDetailSchema>;

export const ListCreationsQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});
export type ListCreationsQuery = z.infer<typeof ListCreationsQuerySchema>;

export const ListCreationsResponseSchema = z.object({
  creations: z.array(CreationSummarySchema).max(50),
  nextCursor: z.string().max(200).nullable().default(null),
});
export type ListCreationsResponse = z.infer<typeof ListCreationsResponseSchema>;

export const SessionResponseSchema = z.object({
  authenticated: z.boolean(),
  user: z
    .object({
      id: z.string().min(1).max(64),
      login: z.string().min(1).max(120),
      displayName: z.string().min(1).max(120),
      roles: z.array(z.string().max(60)).max(12).default([]),
    })
    .nullable()
    .default(null),
  businessSessionId: z.string().max(64).nullable().default(null),
  grantedCapabilities: z.array(z.string().max(60)).max(16).default([]),
  sessionExpiresAt: z.iso.datetime().nullable().default(null),
  csrfToken: z.string().min(16).max(128).optional(),
  enabled: z.boolean().default(true),
});
export type SessionResponse = z.infer<typeof SessionResponseSchema>;

export const UpdateCreationRequestSchema = z
  .object({
    title: z.string().trim().min(1, '请输入应用名称').max(80, '应用名称不能超过 80 个字符'),
  })
  .strict();
export type UpdateCreationRequest = z.infer<typeof UpdateCreationRequestSchema>;

export const ExchangeTicketRequestSchema = z
  .object({ ticket: z.string().min(32).max(128) })
  .strict();
export type ExchangeTicketRequest = z.infer<typeof ExchangeTicketRequestSchema>;
