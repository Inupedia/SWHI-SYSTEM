import { z } from 'zod';
import {
  FileAccessDeniedBySchema,
  FileAccessTierSchema,
  FileGrantSourceTypeSchema,
} from './file-permissions.js';
import {
  FileRefSchema,
  FilesPickPurposeSchema,
  type FileRef,
  type FilesPickPurpose,
  type ProjectFileCategory,
} from './files-intent.js';
import {
  AdminNasLocationSchema,
  ManagedBackendRuntimeInfoSchema,
  ManagedStorageBackendConfigSchema,
  ManagedStorageBackendKindSchema,
  RegisteredStorageBackendSummarySchema,
  RoutedSubtreeSummarySchema,
  StorageBlobMetricsSchema,
} from './storage-admin.js';

export const PROJECT_FILE_CATEGORY_LABELS: Record<ProjectFileCategory, string> = {
  approval: '项目批复',
  contract: '委托合同',
  planning: '项目策划',
  basic_data: '基础资料',
  design: '专业设计',
  submission: '专业提资',
  review: '校审成果',
  delivery: '正式交付',
  archive: '归档资料',
};

export const ProjectFileSpaceStatusSchema = z.enum(['active', 'archived']);
export type ProjectFileSpaceStatus = z.infer<typeof ProjectFileSpaceStatusSchema>;

export const ProjectFileSpaceSchema = z.object({
  projectId: z.string().trim().min(1).max(128),
  projectCode: z.string().trim().max(128).nullable().optional(),
  projectName: z.string().trim().min(1).max(240),
  locationId: z.string().trim().min(1).max(128),
  rootNodeId: z.string().uuid(),
  targetNodeId: z.string().uuid().optional(),
  categoryNodes: z.record(z.string(), z.string().uuid()),
  status: ProjectFileSpaceStatusSchema,
  createdAt: z.string(),
  updatedAt: z.string(),
});
export type ProjectFileSpace = z.infer<typeof ProjectFileSpaceSchema>;

export const EnterpriseFileSyncStatusSchema = z.enum([
  'pending',
  'synced',
  'local_only',
  'failed',
]);
export type EnterpriseFileSyncStatus = z.infer<typeof EnterpriseFileSyncStatusSchema>;

export const EnterpriseFileBindingSchema = z.object({
  resourceId: z.string().uuid(),
  versionId: z.string().uuid(),
  enterpriseOssId: z.string().trim().min(1).max(128),
  syncStatus: EnterpriseFileSyncStatusSchema,
});
export type EnterpriseFileBinding = z.infer<typeof EnterpriseFileBindingSchema>;

export const FileAttachmentRetentionStateSchema = z.enum([
  'standard',
  'pending_submission',
  'pinned_submission',
  'archived',
]);
export type FileAttachmentRetentionState = z.infer<typeof FileAttachmentRetentionStateSchema>;

export const FileAttachmentActionSchema = z.enum([
  'open',
  'preview',
  'download',
  'reveal',
  'versions',
  'copy',
  'share',
]);
export type FileAttachmentAction = z.infer<typeof FileAttachmentActionSchema>;

export const FileAttachmentItemSchema = z.object({
  key: z.string().trim().min(1).max(220),
  ref: FileRefSchema.optional(),
  holdId: z.string().uuid().optional(),
  holdExpiresAt: z.string().optional(),
  ossId: z.string().trim().min(1).max(128).optional(),
  syncStatus: EnterpriseFileSyncStatusSchema.optional(),
  name: z.string().trim().min(1).max(255),
  mimeType: z.string().trim().max(255).optional(),
  extension: z.string().trim().max(32).optional(),
  sizeBytes: z.number().int().nonnegative().optional(),
  version: z.number().int().positive().optional(),
  versionId: z.string().uuid().nullable().optional(),
  retentionState: FileAttachmentRetentionStateSchema.nullable().optional(),
  accessibleViaRetention: z.boolean().optional(),
  status: z.enum(['available', 'unavailable', 'legacy_oss']).default('available'),
  unavailableReason: z.string().optional(),
  deniedBy: FileAccessDeniedBySchema.optional(),
  downloadUrl: z.string().optional(),
  createdByName: z.string().optional(),
  updatedAt: z.string().optional(),
  actions: z.array(FileAttachmentActionSchema).optional(),
  accessTier: FileAccessTierSchema.optional(),
  watermark: z.boolean().optional(),
  watermarkText: z.string().max(240).optional(),
  grantSourceType: FileGrantSourceTypeSchema.optional(),
});
export type FileAttachmentItem = z.infer<typeof FileAttachmentItemSchema>;

export const FileVersionSummarySchema = z.object({
  versionId: z.string().uuid(),
  version: z.number().int().positive(),
  sizeBytes: z.number().int().nonnegative(),
  mimeType: z.string(),
  etag: z.string().nullable().optional(),
  retentionState: FileAttachmentRetentionStateSchema,
  authorLogin: z.string().optional(),
  createdAt: z.string(),
});
export type FileVersionSummary = z.infer<typeof FileVersionSummarySchema>;

export const FileBusinessLinkSummarySchema = z.object({
  id: z.string().uuid(),
  nodeId: z.string().uuid(),
  versionId: z.string().uuid().nullable(),
  targetType: z.string(),
  targetId: z.string(),
  projectId: z.string().nullable(),
  purpose: FilesPickPurposeSchema,
  createdByUserId: z.string().uuid(),
  createdAt: z.string(),
});
export type FileBusinessLinkSummary = z.infer<typeof FileBusinessLinkSummarySchema>;

export const FilesBridgeUploadResponseSchema = z.object({
  item: FileAttachmentItemSchema,
  projectSpace: ProjectFileSpaceSchema.optional(),
});
export type FilesBridgeUploadResponse = z.infer<typeof FilesBridgeUploadResponseSchema>;

export const FilesBridgeResolveResponseSchema = z.object({
  items: z.array(FileAttachmentItemSchema),
});
export type FilesBridgeResolveResponse = z.infer<typeof FilesBridgeResolveResponseSchema>;

export const FilesBridgeVersionsResponseSchema = z.object({
  versions: z.array(FileVersionSummarySchema),
});
export type FilesBridgeVersionsResponse = z.infer<typeof FilesBridgeVersionsResponseSchema>;

export const FilesBridgeLinksResponseSchema = z.object({
  links: z.array(FileBusinessLinkSummarySchema),
});
export type FilesBridgeLinksResponse = z.infer<typeof FilesBridgeLinksResponseSchema>;

export const FilesBridgeImportOssResponseSchema = z.object({
  item: FileAttachmentItemSchema,
});
export type FilesBridgeImportOssResponse = z.infer<typeof FilesBridgeImportOssResponseSchema>;

export const FilesBridgeOkResponseSchema = z.object({
  ok: z.boolean(),
});
export type FilesBridgeOkResponse = z.infer<typeof FilesBridgeOkResponseSchema>;

export const AttachmentCommitStatusSchema = z.enum([
  'pending',
  'committed',
  'failed',
  'deleting',
]);
export type AttachmentCommitStatus = z.infer<typeof AttachmentCommitStatusSchema>;

export const CommitBusinessAttachmentEntrySchema = z.object({
  ref: FileRefSchema,
  holdId: z.string().uuid().optional(),
  ossId: z.string().trim().min(1).max(128).optional(),
  purpose: FilesPickPurposeSchema.optional(),
});
export type CommitBusinessAttachmentEntry = z.infer<typeof CommitBusinessAttachmentEntrySchema>;

export const CommitBusinessFileLinksInputSchema = z.object({
  businessType: z.string().trim().min(1).max(120),
  businessId: z.string().trim().min(1).max(160),
  projectId: z.string().trim().min(1).max(128).optional(),
  projectName: z.string().trim().min(1).max(240).optional(),
  projectCode: z.string().trim().max(128).optional(),
  purpose: FilesPickPurposeSchema.default('reference'),
  attachments: z.array(CommitBusinessAttachmentEntrySchema).max(50),
  syncEnterpriseOss: z.boolean().optional(),
  idempotencyKey: z.string().trim().min(1).max(160).optional(),
});
export type CommitBusinessFileLinksInput = z.infer<typeof CommitBusinessFileLinksInputSchema>;

export const CommitBusinessFileLinksResultSchema = z.object({
  businessType: z.string(),
  businessId: z.string(),
  items: z.array(FileAttachmentItemSchema),
  ossIds: z.array(z.string()),
  commitStatus: AttachmentCommitStatusSchema.optional(),
});
export type CommitBusinessFileLinksResult = z.infer<typeof CommitBusinessFileLinksResultSchema>;

export const StorageLocationAdminStatusSchema = z.object({
  id: z.string(),
  name: z.string(),
  category: z.string(),
  mode: z.string(),
  adapterKind: z.string(),
  readOnly: z.boolean(),
  enabled: z.boolean(),
  status: z.enum(['online', 'degraded', 'offline']),
  backing: z.enum(['directory', 'mount', 's3', 'wg_oss']),
  capacityBytes: z.number().nonnegative().optional(),
  availableBytes: z.number().nonnegative().optional(),
  activeFileCount: z.number().int().nonnegative(),
  activeBytes: z.number().nonnegative(),
  storageBackendId: z.string().uuid().nullable().optional(),
  storageBackendLabel: z.string().nullable().optional(),
  storageBucket: z.string().nullable().optional(),
  quotaBytes: z.number().int().positive().nullable().optional(),
});
export type StorageLocationAdminStatus = z.infer<typeof StorageLocationAdminStatusSchema>;

export const StorageAdminOverviewSchema = z.object({
  serviceAvailable: z.boolean(),
  managedBackend: ManagedStorageBackendKindSchema,
  wgOssEndpointHost: z.string().nullable().optional(),
  s3EndpointHost: z.string().nullable().optional(),
  s3Bucket: z.string().nullable().optional(),
  backendConfig: ManagedStorageBackendConfigSchema.optional(),
  backendRuntime: ManagedBackendRuntimeInfoSchema.optional(),
  remoteLocations: z.array(AdminNasLocationSchema).default([]),
  maxUploadBytes: z.number().int().positive(),
  totalActiveFiles: z.number().int().nonnegative(),
  totalManagedBytes: z.number().nonnegative(),
  trashedFiles: z.number().int().nonnegative(),
  projectSpaceCount: z.number().int().nonnegative(),
  retentionCounts: z.object({
    standard: z.number().int().nonnegative(),
    pendingSubmission: z.number().int().nonnegative(),
    pinnedSubmission: z.number().int().nonnegative(),
    archived: z.number().int().nonnegative(),
  }),
  activeResourceLinks: z.number().int().nonnegative(),
  activeEditLocks: z.number().int().nonnegative(),
  registeredBackends: z.array(RegisteredStorageBackendSummarySchema).optional(),
  routedSubtrees: z.array(RoutedSubtreeSummarySchema).optional(),
  blobMetrics: StorageBlobMetricsSchema.optional(),
  locations: z.array(StorageLocationAdminStatusSchema),
  checkedAt: z.string(),
  errorMessage: z.string().nullable().optional(),
});
export type StorageAdminOverview = z.infer<typeof StorageAdminOverviewSchema>;

/** Deterministic key helper for deduplicating `FileAttachmentItem` lists in UI and stores. */
export function buildFileAttachmentKey(input: {
  ref?: FileRef;
  ossId?: string;
}): string {
  if (input.ref) {
    return input.ref.revision.mode === 'pinned'
      ? `ref:${input.ref.resourceId}:${input.ref.revision.versionId}`
      : `ref:${input.ref.resourceId}:latest`;
  }
  if (input.ossId) {
    return `oss:${input.ossId.trim()}`;
  }
  return `unknown:${Math.random().toString(36).slice(2, 10)}`;
}

/** Pure contract interface for injecting cross-app + BFF file actions into `@swhi/system-ui` `FileAttachmentField`. */
export interface FileAttachmentController {
  readonly canPickFromFiles?: boolean;
  readonly canPreviewInQuickLook?: boolean;
  readonly canRevealInFiles?: boolean;
  uploadFile: (input: {
    file: Blob;
    fileName: string;
    projectId?: string;
    projectName?: string;
    projectCode?: string;
    category?: ProjectFileCategory;
    purpose?: FilesPickPurpose;
    syncEnterpriseOss?: boolean;
    onProgress?: (percent: number) => void;
    signal?: AbortSignal;
  }) => Promise<FileAttachmentItem>;
  pickFromFiles?: (input: {
    purpose: FilesPickPurpose;
    projectId?: string;
    category?: ProjectFileCategory;
    multiple?: boolean;
    accept?: string[];
  }) => Promise<FileAttachmentItem[]>;
  resolveItems?: (input: {
    refs?: readonly FileRef[];
    ossIds?: readonly string[];
  }) => Promise<FileAttachmentItem[]>;
  previewItem?: (item: FileAttachmentItem) => Promise<void> | void;
  revealItem?: (item: FileAttachmentItem) => Promise<void> | void;
  downloadItem?: (item: FileAttachmentItem) => Promise<void> | void;
  listVersions?: (resourceId: string) => Promise<FileVersionSummary[]>;
  importLegacyOssItem?: (
    item: FileAttachmentItem,
    context?: {
      projectId?: string;
      projectName?: string;
      projectCode?: string;
      category?: ProjectFileCategory;
    }
  ) => Promise<FileAttachmentItem>;
  releaseHold?: (holdId: string) => Promise<void>;
}
