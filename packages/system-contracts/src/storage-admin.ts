import { z } from 'zod';

export const ManagedStorageBackendKindSchema = z.enum(['wg_oss', 's3', 'posix']);
export type ManagedStorageBackendKind = z.infer<typeof ManagedStorageBackendKindSchema>;

export const AdminNasLocationProtocolSchema = z.enum(['synology', 'smb']);
export type AdminNasLocationProtocol = z.infer<typeof AdminNasLocationProtocolSchema>;

export const AdminNasAuthModeSchema = z.enum(['per_user', 'guest']);
export type AdminNasAuthMode = z.infer<typeof AdminNasAuthModeSchema>;

export const AdminNasLocationSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1).max(80),
  description: z.string().max(240).default(''),
  protocol: AdminNasLocationProtocolSchema,
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(50),
  baseUrl: z.string().nullable().optional(),
  host: z.string().nullable().optional(),
  port: z.number().int().min(1).max(65535).nullable().optional(),
  share: z.string().nullable().optional(),
  basePath: z.string().max(512).default(''),
  authMode: AdminNasAuthModeSchema.default('per_user'),
  defaultDomain: z.string().max(120).default(''),
  status: z.enum(['online', 'degraded', 'offline']).optional(),
  connectedUsers: z.number().int().nonnegative().optional(),
  updatedAt: z.string().optional(),
});
export type AdminNasLocation = z.infer<typeof AdminNasLocationSchema>;

export const UpsertSynologyNasLocationInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  protocol: z.literal('synology'),
  baseUrl: z.string().trim().url().max(512),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(50),
});

export const UpsertSmbNasLocationInputSchema = z.object({
  id: z.string().trim().min(1).max(80).optional(),
  name: z.string().trim().min(1).max(80),
  description: z.string().trim().max(240).default(''),
  protocol: z.literal('smb'),
  host: z.string().trim().min(1).max(255),
  port: z.number().int().min(1).max(65535).default(445),
  share: z.string().trim().min(1).max(120),
  basePath: z.string().trim().max(512).default(''),
  authMode: AdminNasAuthModeSchema.default('per_user'),
  defaultDomain: z.string().trim().max(120).default(''),
  enabled: z.boolean().default(true),
  sortOrder: z.number().int().min(0).max(9999).default(50),
});

export const UpsertAdminNasLocationInputSchema = z.discriminatedUnion('protocol', [
  UpsertSynologyNasLocationInputSchema,
  UpsertSmbNasLocationInputSchema,
]);
export type UpsertAdminNasLocationInput = z.infer<typeof UpsertAdminNasLocationInputSchema>;

export const TestAdminNasCredentialsSchema = z.object({
  username: z.string().trim().min(1).max(128),
  password: z.string().min(1).max(256),
  domain: z.string().trim().max(120).optional(),
});

export const TestAdminNasLocationInputSchema = z.object({
  location: UpsertAdminNasLocationInputSchema,
  credentials: TestAdminNasCredentialsSchema.optional(),
});
export type TestAdminNasLocationInput = z.infer<typeof TestAdminNasLocationInputSchema>;

export const ManagedStorageBackendConfigSchema = z.object({
  activeBackend: ManagedStorageBackendKindSchema,
  wgOssConfigured: z.boolean(),
  wgOssEndpointHost: z.string().nullable(),
  s3Configured: z.boolean(),
  s3Endpoint: z.string().nullable(),
  s3Bucket: z.string().nullable(),
  s3Region: z.string().nullable(),
  s3AccessKeyId: z.string().nullable(),
  s3HasSecretAccessKey: z.boolean(),
  s3ForcePathStyle: z.boolean(),
});
export type ManagedStorageBackendConfig = z.infer<typeof ManagedStorageBackendConfigSchema>;

export const S3BackendSettingsInputSchema = z.object({
  endpoint: z.string().trim().url().max(512),
  bucket: z.string().trim().min(1).max(128),
  region: z.string().trim().min(1).max(64).default('us-east-1'),
  accessKeyId: z.string().trim().min(1).max(256),
  secretAccessKey: z.string().min(1).max(512).optional(),
  forcePathStyle: z.boolean().default(true),
});
export type S3BackendSettingsInput = z.infer<typeof S3BackendSettingsInputSchema>;

export const UpdateManagedStorageBackendInputSchema = z.object({
  activeBackend: ManagedStorageBackendKindSchema,
  s3: S3BackendSettingsInputSchema.optional(),
});
export type UpdateManagedStorageBackendInput = z.infer<
  typeof UpdateManagedStorageBackendInputSchema
>;

export const TestManagedStorageBackendInputSchema = UpdateManagedStorageBackendInputSchema;
export type TestManagedStorageBackendInput = z.infer<typeof TestManagedStorageBackendInputSchema>;

export const StorageConnectionTestResultSchema = z.object({
  ok: z.boolean(),
  status: z.enum(['online', 'degraded', 'offline']),
  message: z.string(),
  capacityBytes: z.number().nonnegative().optional(),
  availableBytes: z.number().nonnegative().optional(),
});
export type StorageConnectionTestResult = z.infer<typeof StorageConnectionTestResultSchema>;

export const AdminNasLocationMutationResponseSchema = z.object({
  location: AdminNasLocationSchema,
});
export type AdminNasLocationMutationResponse = z.infer<
  typeof AdminNasLocationMutationResponseSchema
>;

export const DeleteAdminNasLocationResponseSchema = z.object({
  deleted: z.boolean(),
});
export type DeleteAdminNasLocationResponse = z.infer<typeof DeleteAdminNasLocationResponseSchema>;
