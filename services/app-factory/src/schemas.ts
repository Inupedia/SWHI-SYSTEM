import {
  BudgetSettingsResponseSchema,
  CancelJobRequestSchema,
  CancelJobResponseSchema,
  CreateCreationRequestSchema,
  CreateCreationResponseSchema,
  CreateRefinementRequestSchema,
  CreationDetailSchema,
  CreationIdSchema,
  DiscoverModelsRequestSchema,
  DiscoverModelsResponseSchema,
  ExchangeTicketRequestSchema,
  InstallVersionRequestSchema,
  InternalPreviewDescriptorRequestSchema,
  JobEventPageSchema,
  JobIdSchema,
  JobSnapshotSchema,
  ListCreationsQuerySchema,
  ListCreationsResponseSchema,
  ModelSettingsResponseSchema,
  OperationAcceptedResponseSchema,
  OperationIdSchema,
  PreviewDescriptorSchema,
  PreviewIdSchema,
  PreviewRequestSchema,
  PreviewResponseSchema,
  ReleaseOperationSchema,
  ResumeJobRequestSchema,
  RollbackRequestSchema,
  RunnerCompleteRequestSchema,
  RunnerEventNotificationSchema,
  RunnerPrototypePreviewRequestSchema,
  SaveBudgetSettingsSchema,
  SaveModelSettingsSchema,
  SemverSchema,
  SessionResponseSchema,
  UninstallRequestSchema,
  UpdateCreationRequestSchema,
  VersionAcceptanceSchema,
  VersionIdSchema,
} from '@swhi/app-factory-contracts';
import { ApiErrorEnvelopeSchema } from '@swhi/system-contracts';
import { z } from 'zod';

export {
  ApiErrorEnvelopeSchema,
  BudgetSettingsResponseSchema,
  CancelJobRequestSchema,
  CancelJobResponseSchema,
  CreateCreationRequestSchema,
  CreateCreationResponseSchema,
  CreateRefinementRequestSchema,
  CreationDetailSchema,
  CreationIdSchema,
  DiscoverModelsRequestSchema,
  DiscoverModelsResponseSchema,
  ExchangeTicketRequestSchema,
  InstallVersionRequestSchema,
  InternalPreviewDescriptorRequestSchema,
  JobEventPageSchema,
  JobIdSchema,
  JobSnapshotSchema,
  ListCreationsQuerySchema,
  ListCreationsResponseSchema,
  ModelSettingsResponseSchema,
  OperationAcceptedResponseSchema,
  OperationIdSchema,
  PreviewDescriptorSchema,
  PreviewIdSchema,
  PreviewRequestSchema,
  PreviewResponseSchema,
  ReleaseOperationSchema,
  ResumeJobRequestSchema,
  RollbackRequestSchema,
  RunnerCompleteRequestSchema,
  RunnerEventNotificationSchema,
  RunnerPrototypePreviewRequestSchema,
  SaveBudgetSettingsSchema,
  SaveModelSettingsSchema,
  SemverSchema,
  SessionResponseSchema,
  UninstallRequestSchema,
  UpdateCreationRequestSchema,
  VersionAcceptanceSchema,
  VersionIdSchema,
};

export const HealthLiveResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('@swhi/app-factory-service'),
  timestamp: z.iso.datetime(),
});

export const HealthReadyResponseSchema = z.object({
  status: z.enum(['ok', 'degraded']),
  service: z.literal('@swhi/app-factory-service'),
  runner: z.string(),
  enabled: z.boolean(),
  timestamp: z.iso.datetime(),
});

export const HealthUnavailableResponseSchema = z.object({
  status: z.literal('degraded'),
  error: z.literal('database_unavailable'),
});

export const OkResponseSchema = z.object({
  ok: z.literal(true),
});

export const CreationIdParamsSchema = z.object({
  id: CreationIdSchema,
});

export const JobIdParamsSchema = z.object({
  id: JobIdSchema,
});

export const OperationIdParamsSchema = z.object({
  id: OperationIdSchema,
});

export const CreationVersionParamsSchema = z.object({
  id: CreationIdSchema,
  versionId: VersionIdSchema,
});

export const CreationReleaseParamsSchema = z.object({
  id: CreationIdSchema,
  version: SemverSchema,
});

export const JobEventsQuerySchema = z.object({
  after: z.coerce.number().int().min(0).default(0),
  limit: z.coerce.number().int().min(1).max(200).default(100),
});

export const RenameCreationResponseSchema = z.object({
  id: CreationIdSchema,
  title: z.string().min(1).max(80),
  updatedAt: z.iso.datetime(),
});

export const DeleteCreationResponseSchema = z.object({
  deleted: z.literal(true),
});

export const JobAcceptedResponseSchema = z.object({
  jobId: JobIdSchema,
});

export const PreviewIdParamsSchema = z.object({
  previewId: PreviewIdSchema,
});

export const GatewayRedeemRequestSchema = z
  .object({
    ticket: z.string().min(20).max(8192),
    appId: z.string().min(2).max(64),
    origin: z.string().url().max(256),
  })
  .strict();

export const GatewayRedeemResponseSchema = z.object({
  mode: z.enum(['release', 'preview']),
  appId: z.string().min(2).max(64),
  origin: z.string().max(256),
  version: SemverSchema,
  userId: z.string().min(1).max(64),
  expiresAt: z.number().int().positive(),
});

export const AccessTicketRequestSchema = z
  .object({
    appId: z.string().min(2).max(64),
    userId: z.string().min(1).max(64),
    userLogin: z.string().min(1).max(120),
  })
  .strict();

export const AccessTicketResponseSchema = z.object({
  ticket: z.string().min(1),
  entry: z.string().min(1),
});

export const RunnerCompleteResponseSchema = z.object({
  accepted: z.boolean(),
  status: z.string().min(1),
});
