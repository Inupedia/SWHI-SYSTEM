import { z } from 'zod';

export const ManagedStorageBackendKindSchema = z.enum(['wg_oss', 's3', 'posix']);
export type ManagedStorageBackendKind = z.infer<typeof ManagedStorageBackendKindSchema>;

export const ManagedS3ProfileSchema = z.enum(['primary', 'custom']);
export type ManagedS3Profile = z.infer<typeof ManagedS3ProfileSchema>;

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
  activeS3Profile: ManagedS3ProfileSchema.optional(),
  primaryS3Configured: z.boolean().optional(),
  primaryS3EndpointHost: z.string().nullable().optional(),
  primaryS3Bucket: z.string().nullable().optional(),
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
  s3Profile: ManagedS3ProfileSchema.optional(),
  backendId: z.string().uuid().optional(),
  s3: S3BackendSettingsInputSchema.optional(),
});
export type UpdateManagedStorageBackendInput = z.infer<
  typeof UpdateManagedStorageBackendInputSchema
>;

export const TestManagedStorageBackendInputSchema = UpdateManagedStorageBackendInputSchema;
export type TestManagedStorageBackendInput = z.infer<typeof TestManagedStorageBackendInputSchema>;

export const ManagedBackendRuntimeInfoSchema = z.object({
  status: z.enum(['online', 'degraded', 'offline']),
  backing: z.enum(['directory', 'mount', 's3', 'wg_oss']),
  capacityBytes: z.number().nonnegative().optional(),
  usedBytes: z.number().nonnegative().optional(),
  availableBytes: z.number().nonnegative().optional(),
  usagePercent: z.number().min(0).max(100).optional(),
  serverVersion: z.string().nullable().optional(),
  backendType: z.string().nullable().optional(),
  onlineDisks: z.number().int().nonnegative().optional(),
  offlineDisks: z.number().int().nonnegative().optional(),
  totalBuckets: z.number().int().nonnegative().optional(),
  totalObjects: z.number().int().nonnegative().optional(),
  clusterObjectBytes: z.number().nonnegative().optional(),
});
export type ManagedBackendRuntimeInfo = z.infer<typeof ManagedBackendRuntimeInfoSchema>;

export const StorageConnectionTestResultSchema = z.object({
  ok: z.boolean(),
  status: z.enum(['online', 'degraded', 'offline']),
  message: z.string(),
  capacityBytes: z.number().nonnegative().optional(),
  usedBytes: z.number().nonnegative().optional(),
  availableBytes: z.number().nonnegative().optional(),
  usagePercent: z.number().min(0).max(100).optional(),
  onlineDisks: z.number().int().nonnegative().optional(),
  offlineDisks: z.number().int().nonnegative().optional(),
  serverVersion: z.string().nullable().optional(),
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

export const RegisteredStorageBackendSummarySchema = z.object({
  id: z.string().uuid(),
  kind: ManagedStorageBackendKindSchema,
  label: z.string(),
  identityKey: z.string(),
  state: z.enum(['active', 'readonly', 'retired']),
  isDefault: z.boolean().optional(),
  endpointHost: z.string().nullable().optional(),
  bucket: z.string().nullable().optional(),
  activeBlobCount: z.number().int().nonnegative(),
  activeBlobBytes: z.number().nonnegative(),
  orphanedBlobCount: z.number().int().nonnegative(),
});
export type RegisteredStorageBackendSummary = z.infer<
  typeof RegisteredStorageBackendSummarySchema
>;

export const RegisterDomainS3BackendInputSchema = z.object({
  bucket: z
    .string()
    .trim()
    .min(3)
    .max(63)
    .regex(/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/, 'Bucket name must follow S3 naming rules'),
  label: z.string().trim().min(1).max(120).optional(),
  usePrimaryCredentials: z.boolean().default(true),
  createBucketIfMissing: z.boolean().default(true),
  applyLifecycleRule: z.boolean().default(true),
  setAsDefault: z.boolean().default(false),
  s3: S3BackendSettingsInputSchema.omit({ bucket: true }).optional(),
});
export type RegisterDomainS3BackendInput = z.infer<typeof RegisterDomainS3BackendInputSchema>;

export const UpdateLocationStoragePolicyInputSchema = z.object({
  storageBackendId: z.string().uuid().nullable(),
  quotaBytes: z.number().int().positive().nullable().optional(),
});
export type UpdateLocationStoragePolicyInput = z.infer<
  typeof UpdateLocationStoragePolicyInputSchema
>;

export const NodeStoragePolicySchema = z.object({
  explicitBackendId: z.string().uuid().nullable(),
  explicitQuotaBytes: z.number().int().positive().nullable(),
  effectiveBackendId: z.string().uuid().nullable(),
  effectiveBackendLabel: z.string().nullable(),
  effectiveBucket: z.string().nullable(),
  effectiveQuotaBytes: z.number().int().positive().nullable(),
  subtreeUsedBytes: z.number().nonnegative().optional(),
});
export type NodeStoragePolicy = z.infer<typeof NodeStoragePolicySchema>;

export const UpdateNodeStoragePolicyInputSchema = z.object({
  storageBackendId: z.string().uuid().nullable().optional(),
  quotaBytes: z.number().int().positive().nullable().optional(),
});
export type UpdateNodeStoragePolicyInput = z.infer<typeof UpdateNodeStoragePolicyInputSchema>;

export const RoutedSubtreeSummarySchema = z.object({
  nodeId: z.string().uuid(),
  locationId: z.string(),
  name: z.string(),
  virtualPath: z.string(),
  storageBackendId: z.string().uuid().nullable(),
  storageBackendLabel: z.string().nullable(),
  storageBucket: z.string().nullable(),
  quotaBytes: z.number().int().positive().nullable(),
  activeFileCount: z.number().int().nonnegative(),
  usedBytes: z.number().nonnegative(),
});
export type RoutedSubtreeSummary = z.infer<typeof RoutedSubtreeSummarySchema>;

export const StorageBlobMetricsSchema = z.object({
  activeBlobs: z.number().int().nonnegative(),
  activeBlobBytes: z.number().nonnegative(),
  orphanedBlobs: z.number().int().nonnegative(),
  orphanedBlobBytes: z.number().nonnegative(),
  unlocatedBlobs: z.number().int().nonnegative(),
  unhashedBlobs: z.number().int().nonnegative(),
  destroyedBlobs: z.number().int().nonnegative(),
  detachedNodes: z.number().int().nonnegative(),
});
export type StorageBlobMetrics = z.infer<typeof StorageBlobMetricsSchema>;

export const AdminBlobLookupQuerySchema = z.object({
  query: z.string().trim().min(2).max(200),
});
export type AdminBlobLookupQuery = z.infer<typeof AdminBlobLookupQuerySchema>;

export const AdminBlobLookupItemSchema = z.object({
  blobId: z.string().uuid(),
  state: z.enum(['active', 'orphaned', 'deleting', 'deleted', 'destroyed']),
  backendLabel: z.string().nullable(),
  sizeBytes: z.number().nonnegative(),
  sha256: z.string().nullable(),
  versionCount: z.number().int().nonnegative(),
  protectedVersionCount: z.number().int().nonnegative(),
  sampleFileNames: z.array(z.string()),
});
export type AdminBlobLookupItem = z.infer<typeof AdminBlobLookupItemSchema>;

export const AdminBlobLookupResponseSchema = z.object({
  items: z.array(AdminBlobLookupItemSchema),
});
export type AdminBlobLookupResponse = z.infer<typeof AdminBlobLookupResponseSchema>;

export const AdminDestroyBlobInputSchema = z.object({
  reason: z.string().trim().min(2).max(500),
  confirmDestroy: z.literal(true),
  overrideRetention: z.boolean().default(false),
});
export type AdminDestroyBlobInput = z.infer<typeof AdminDestroyBlobInputSchema>;

export const AdminDestroyBlobResultSchema = z.object({
  blobId: z.string().uuid(),
  state: z.literal('destroyed'),
  physicalDeleted: z.boolean(),
  queuedForRetry: z.boolean(),
  affectedVersions: z.number().int().nonnegative(),
  externalRefs: z.array(
    z.object({
      system: z.string(),
      externalId: z.string(),
      upstreamDeleted: z.boolean(),
    })
  ),
});
export type AdminDestroyBlobResult = z.infer<typeof AdminDestroyBlobResultSchema>;

export const AdminLocateBlobsCursorSchema = z.object({
  afterCreatedAt: z.string(),
  afterId: z.string().uuid(),
});
export type AdminLocateBlobsCursor = z.infer<typeof AdminLocateBlobsCursorSchema>;

export const AdminLocateBlobsInputSchema = z.object({
  limit: z.number().int().min(1).max(2000).default(200),
  dryRun: z.boolean().default(false),
  cursor: AdminLocateBlobsCursorSchema.nullable().optional(),
});
export type AdminLocateBlobsInput = z.infer<typeof AdminLocateBlobsInputSchema>;

export const AdminLocateBlobsResultSchema = z.object({
  dryRun: z.boolean(),
  scannedCount: z.number().int().nonnegative(),
  locatedCount: z.number().int().nonnegative(),
  ambiguousCount: z.number().int().nonnegative(),
  missingCount: z.number().int().nonnegative(),
  ambiguousKeys: z.array(z.string()),
  missingKeys: z.array(z.string()),
  nextCursor: AdminLocateBlobsCursorSchema.nullable(),
});
export type AdminLocateBlobsResult = z.infer<typeof AdminLocateBlobsResultSchema>;

export const AdminReconcileOrphansInputSchema = z.object({
  dryRun: z.boolean().default(true),
  minAgeMs: z.number().int().nonnegative().optional(),
  backendIdentityKey: z.string().trim().min(1).max(320).optional(),
  maxDeletes: z.number().int().min(1).max(5000).optional(),
});
export type AdminReconcileOrphansInput = z.infer<typeof AdminReconcileOrphansInputSchema>;

export const AdminReconciledBackendReportSchema = z.object({
  backendId: z.string().uuid(),
  identityKey: z.string(),
  kind: z.enum(['posix', 's3']),
  totalPhysicalObjects: z.number().int().nonnegative(),
  recentSkippedCount: z.number().int().nonnegative(),
  inflightSkippedCount: z.number().int().nonnegative(),
  orphanKeys: z.array(z.string()),
  deletedCount: z.number().int().nonnegative(),
  failedKeys: z.array(z.string()),
});
export type AdminReconciledBackendReport = z.infer<typeof AdminReconciledBackendReportSchema>;

export const AdminReconcileOrphansResultSchema = z.object({
  dryRun: z.boolean(),
  minAgeMs: z.number().int().nonnegative(),
  backends: z.array(AdminReconciledBackendReportSchema),
  totalOrphansFound: z.number().int().nonnegative(),
  totalDeleted: z.number().int().nonnegative(),
});
export type AdminReconcileOrphansResult = z.infer<typeof AdminReconcileOrphansResultSchema>;
