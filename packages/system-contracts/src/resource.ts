import { z } from 'zod';
import { AppIdSchema } from './app.js';
import {
  FileAccessTierSchema,
  FileAclActionSchema,
  FileGrantSourceTypeSchema,
  FileSensitivityLevelSchema,
  type FileAclAction,
} from './file-permissions.js';

export { FileAclActionSchema, type FileAclAction };

export const ResourceKindSchema = z.enum(['file', 'folder', 'business_object']);
export type ResourceKind = z.infer<typeof ResourceKindSchema>;

export const ResourceRefSchema = z.object({
  resourceId: z.string().min(1).max(160),
  kind: ResourceKindSchema,
  appId: AppIdSchema,
  locationId: z.string().min(1).max(80),
  name: z.string().min(1).max(255),
  mimeType: z.string().max(160).optional(),
  sizeBytes: z.number().int().min(0).optional(),
  etag: z.string().max(128).optional(),
  version: z.number().int().min(1).optional(),
  route: z.string().max(512).optional(),
});
export type ResourceRef = z.infer<typeof ResourceRefSchema>;

export const StorageModeSchema = z.enum(['managed', 'external_ro', 'local_browser']);
export type StorageMode = z.infer<typeof StorageModeSchema>;

export const SpaceCategorySchema = z.enum([
  'personal',
  'department',
  'project',
  'datahub',
  'knowledge',
  'chat',
  'location',
]);
export type SpaceCategory = z.infer<typeof SpaceCategorySchema>;

export const StorageLocationSchema = z.object({
  id: z.string().min(1).max(80),
  name: z.string().min(1).max(80),
  category: SpaceCategorySchema,
  mode: StorageModeSchema,
  readOnly: z.boolean(),
  canCreate: z.boolean(),
  status: z.enum(['online', 'degraded', 'offline']),
  description: z.string().max(240),
  itemCount: z.number().int().min(0).optional(),
  usedBytes: z.number().int().min(0).optional(),
  backing: z.enum(['directory', 'mount', 'smb', 'synology', 's3', 'wg_oss']).optional(),
  authMode: z.enum(['none', 'per_user']).optional(),
  connectionStatus: z.enum(['connected', 'needs_credentials', 'auth_failed', 'offline']).optional(),
  connectedAccount: z.string().max(120).nullable().optional(),
  credentialPersistence: z.enum(['persistent', 'session']).optional(),
  capacityBytes: z.number().int().min(0).optional(),
  availableBytes: z.number().int().min(0).optional(),
  lastIndexedAt: z.iso.datetime().nullable().optional(),
  scan: z.object({
    phase: z.enum(['queued', 'scanning', 'indexing', 'complete', 'failed']),
    scanned: z.number().int().nonnegative(),
    indexed: z.number().int().nonnegative(),
    missing: z.number().int().nonnegative(),
    errorCode: z.string().nullable(),
  }).optional(),
});
export type StorageLocation = z.infer<typeof StorageLocationSchema>;

export const FileNodeStatusSchema = z.enum(['active', 'trashed', 'missing']);
export type FileNodeStatus = z.infer<typeof FileNodeStatusSchema>;

export const NodeActionSchema = z.enum([
  'open', 'preview', 'download', 'favorite', 'copy', 'rename',
  'move', 'relocate', 'createChild', 'trash', 'restore', 'purge', 'share', 'tag', 'version',
  'checkout', 'submit', 'archive', 'manageAcl',
]);
export type NodeAction = z.infer<typeof NodeActionSchema>;

export const FileEditLockSummarySchema = z.object({
  holderUserId: z.uuid(),
  holderLogin: z.string().min(1).max(80),
  holderDisplayName: z.string().max(120),
  clientApp: z.string().min(1).max(80),
  clientHost: z.string().max(120).nullable().optional(),
  baseVersionId: z.uuid().nullable().optional(),
  reason: z.string().max(240).optional(),
  acquiredAt: z.string().datetime(),
  renewedAt: z.string().datetime(),
  expiresAt: z.string().datetime(),
  ownedByMe: z.boolean(),
});
export type FileEditLockSummary = z.infer<typeof FileEditLockSummarySchema>;

export const FileTagSchema = z.object({
  name: z.string().trim().min(1).max(40),
  color: z.enum(['gray', 'red', 'orange', 'yellow', 'green', 'blue', 'purple']),
});
export type FileTag = z.infer<typeof FileTagSchema>;

export const FileShareDirectionSchema = z.enum(['received', 'sent', 'both']);
export type FileShareDirection = z.infer<typeof FileShareDirectionSchema>;

export const FileSharedUserFacetSchema = z.object({
  id: z.string().min(1).max(128),
  login: z.string().max(120),
  displayName: z.string().min(1).max(120),
  count: z.number().int().min(1),
});
export type FileSharedUserFacet = z.infer<typeof FileSharedUserFacetSchema>;

export const FileNodeSchema = z.object({
  id: z.string().min(1).max(160),
  resourceRef: ResourceRefSchema,
  locationId: z.string().min(1).max(80),
  parentId: z.string().min(1).max(160).nullable(),
  kind: z.enum(['file', 'folder']),
  name: z.string().min(1).max(255),
  virtualPath: z.string().min(1).max(1024),
  mimeType: z.string().max(160),
  extension: z.string().max(32),
  sizeBytes: z.number().int().min(0),
  sha256: z.string().max(64).nullable(),
  etag: z.string().max(128).nullable(),
  version: z.number().int().min(1),
  currentVersionId: z.uuid().nullable().optional(),
  editLock: FileEditLockSummarySchema.nullable().optional(),
  ownerLogin: z.string().min(1).max(80),
  ownerDisplayName: z.string().max(120).optional(),
  isFavorite: z.boolean(),
  capabilities: z.array(NodeActionSchema),
  canBrowseLocation: z.boolean(),
  tags: z.array(FileTagSchema).default([]),
  readOnly: z.boolean(),
  status: FileNodeStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  trashedAt: z.string().datetime().nullable(),
  sharedBy: z.string().max(80).optional(),
  sharedByDisplayName: z.string().max(120).optional(),
  shareDirection: FileShareDirectionSchema.optional(),
  shareSourceCount: z.number().int().min(1).optional(),
  shareTargetLabel: z.string().max(160).optional(),
  sharePermission: z.enum(['read', 'write']).optional(),
  grantSourceType: FileGrantSourceTypeSchema.optional(),
  grantSourceId: z.string().max(192).optional(),
  pinnedVersionId: z.uuid().nullable().optional(),
  accessTier: FileAccessTierSchema.optional(),
  watermark: z.boolean().optional(),
  watermarkText: z.string().max(240).optional(),
  sensitivityLevel: FileSensitivityLevelSchema.optional(),
  noExternalShare: z.boolean().optional(),
  maxAccessTier: FileAccessTierSchema.optional(),
  storageBucket: z.string().max(128).nullable().optional(),
  quotaBytes: z.number().int().positive().nullable().optional(),
});
export type FileNode = z.infer<typeof FileNodeSchema>;

export const FileCapabilitySchema = z.enum(['preview', 'open', 'edit', 'print']);
export type FileCapability = z.infer<typeof FileCapabilitySchema>;

export const FileHandlerSchema = z.object({
  id: z.string().min(1).max(80),
  appId: AppIdSchema,
  label: z.string().min(1).max(80),
  extensions: z.array(z.string().min(1).max(24)).max(40),
  mimeTypes: z.array(z.string().min(1).max(120)).max(40),
  capabilities: z.array(FileCapabilitySchema).min(1),
  priority: z.number().int().min(0).max(1000).default(100),
});
export type FileHandler = z.infer<typeof FileHandlerSchema>;

export const StorageLocationsResponseSchema = z.object({
  locations: z.array(StorageLocationSchema),
});
export type StorageLocationsResponse = z.infer<typeof StorageLocationsResponseSchema>;

export const FileListResponseSchema = z.object({
  items: z.array(FileNodeSchema),
  breadcrumbs: z.array(
    z.object({
      id: z.string().nullable(),
      name: z.string(),
    })
  ),
  total: z.number().int().min(0),
  canCreate: z.boolean(),
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
  nextCursor: z.string().nullable().optional(),
  adjacentImageId: z.uuid().nullable().optional(),
  facets: z
    .object({
      users: z.array(FileSharedUserFacetSchema).default([]),
    })
    .optional(),
});
export type FileListResponse = z.infer<typeof FileListResponseSchema>;

export const FileNodeSourceLocationSchema = z.object({
  nodeId: z.uuid(),
  locationId: z.string().min(1).max(80),
  locationName: z.string().min(1).max(120),
  locationCategory: SpaceCategorySchema,
  parentId: z.string().min(1).max(160).nullable(),
  virtualPath: z.string().min(1).max(1024),
  ownerLogin: z.string().min(1).max(80),
  ownerDisplayName: z.string().max(120),
  canBrowseLocation: z.boolean(),
  isCurrentNode: z.boolean(),
  updatedAt: z.string().datetime(),
});
export type FileNodeSourceLocation = z.infer<typeof FileNodeSourceLocationSchema>;

export const FileNodeShareOriginSchema = z.object({
  grantId: z.uuid(),
  nodeId: z.uuid(),
  direction: z.enum(['received', 'sent']),
  sourceType: FileGrantSourceTypeSchema,
  sourceId: z.string().min(1).max(192),
  sourceSeq: z.number().int().nonnegative().nullable().optional(),
  conversationId: z.string().max(192).nullable().optional(),
  conversationTitle: z.string().max(160).nullable().optional(),
  conversationKind: z.string().max(32).nullable().optional(),
  subjectType: z.enum(['user', 'role', 'org_role', 'dept', 'dept_lead', 'project_role', 'conversation']),
  subjectId: z.string().min(1).max(192),
  subjectLabel: z.string().max(160),
  grantedByUserId: z.uuid(),
  grantedByLogin: z.string().min(1).max(120),
  grantedByDisplayName: z.string().max(120),
  accessTier: FileAccessTierSchema,
  watermark: z.boolean(),
  versionNumber: z.number().int().positive().nullable().optional(),
  grantedAt: z.string().datetime(),
  expiresAt: z.string().datetime().nullable().optional(),
  canJumpToMessage: z.boolean(),
  canRevoke: z.boolean(),
});
export type FileNodeShareOrigin = z.infer<typeof FileNodeShareOriginSchema>;

export const FileNodeSourcesResponseSchema = z.object({
  node: z.object({
    id: z.uuid(),
    name: z.string().min(1).max(255),
    kind: z.enum(['file', 'folder']),
    sizeBytes: z.number().int().min(0),
    sha256: z.string().max(64).nullable(),
    version: z.number().int().min(1),
    ownerLogin: z.string().min(1).max(80),
    ownerDisplayName: z.string().max(120),
  }),
  locations: z.array(FileNodeSourceLocationSchema),
  shares: z.array(FileNodeShareOriginSchema),
});
export type FileNodeSourcesResponse = z.infer<typeof FileNodeSourcesResponseSchema>;
