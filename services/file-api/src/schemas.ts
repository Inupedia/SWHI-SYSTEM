import {
  ApiErrorEnvelopeSchema,
  FileAclActionSchema,
  FileEditLockSummarySchema,
  FileListResponseSchema,
  FileNodeSchema,
  FileRefSchema,
  FileRevisionSchema,
  FileTagSchema,
  StorageLocationSchema,
  StorageLocationsResponseSchema,
  WidgetFileListDataSchema,
  WidgetInstanceConfigSchema,
  WidgetMetricDataSchema,
} from '@swhi/system-contracts';
import { z } from 'zod';

export {
  ApiErrorEnvelopeSchema,
  FileAclActionSchema,
  FileEditLockSummarySchema,
  FileListResponseSchema,
  FileNodeSchema,
  FileRefSchema,
  FileRevisionSchema,
  FileTagSchema,
  StorageLocationSchema,
  StorageLocationsResponseSchema,
  WidgetFileListDataSchema,
  WidgetInstanceConfigSchema,
  WidgetMetricDataSchema,
};

// ---------------------------------------------------------------------------
// Health
// ---------------------------------------------------------------------------

export const HealthLiveResponseSchema = z.object({
  status: z.literal('ok'),
  service: z.literal('@swhi/file-api'),
  timestamp: z.string().datetime(),
});

export const HealthDegradedResponseSchema = z.object({
  status: z.literal('degraded'),
  error: z.literal('database_unavailable'),
});

// ---------------------------------------------------------------------------
// Common & Auth
// ---------------------------------------------------------------------------

export const OkResponseSchema = z.object({
  ok: z.literal(true),
});

export const ConflictPolicySchema = z.enum(['fail', 'keepBoth']);

export const FileUserSchema = z.object({
  id: z.uuid(),
  login: z.string().min(1).max(64),
  displayName: z.string().min(1).max(80),
  roles: z.array(z.string()),
});

export const RedeemTicketBodySchema = z.object({
  ticket: z.string().min(32).max(128),
});

export const AuthSessionAuthenticatedResponseSchema = z.object({
  authenticated: z.literal(true),
  user: FileUserSchema,
  businessSessionId: z.uuid(),
  grantedCapabilities: z.array(z.string()),
  sessionExpiresAt: z.string().datetime(),
  csrfToken: z.string().min(16),
});

export const AuthSessionUnauthenticatedResponseSchema = z.object({
  authenticated: z.literal(false),
  user: z.null(),
});

export const AuthMeResponseSchema = z.discriminatedUnion('authenticated', [
  AuthSessionAuthenticatedResponseSchema,
  AuthSessionUnauthenticatedResponseSchema,
]);

// ---------------------------------------------------------------------------
// Locations & Remote NAS Connectors
// ---------------------------------------------------------------------------

export const LocationIdParamsSchema = z.object({
  locationId: z.string().trim().min(1).max(80),
});

export const SyncLocationResponseSchema = z.object({
  accepted: z.literal(true),
});

export const ConnectNasBodySchema = z.object({
  username: z.string().trim().min(1).max(120),
  password: z.string().min(1).max(256),
  domain: z.string().trim().max(120).optional(),
  persistence: z.enum(['persistent', 'session']).default('persistent'),
});

export const StorageLocationResponseSchema = z.object({
  location: StorageLocationSchema,
});

export const DisconnectLocationResponseSchema = z.object({
  disconnected: z.literal(true),
});

// ---------------------------------------------------------------------------
// Nodes, Folders, Copy, Relocate
// ---------------------------------------------------------------------------

export const NodeIdParamsSchema = z.object({
  id: z.uuid(),
});

export const NodesQuerySchema = z
  .object({
    locationId: z.string().max(80).optional(),
    parentId: z.uuid().optional(),
    focusId: z.uuid().optional(),
    imageStep: z.enum(['previous', 'next']).optional(),
    foldersOnly: z.literal('1').optional(),
    view: z.enum(['browse', 'search', 'recent', 'favorites', 'shared', 'trash']).default('browse'),
    search: z.string().max(120).optional(),
    sort: z.enum(['name', 'updated', 'size', 'relevance']).optional(),
    extension: z
      .string()
      .trim()
      .regex(/^[a-z0-9]{1,24}$/i)
      .optional(),
    kind: z.enum(['file', 'folder']).optional(),
    modifiedFrom: z.iso.date().optional(),
    modifiedTo: z.iso.date().optional(),
    minSize: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    maxSize: z.coerce.number().int().min(0).max(Number.MAX_SAFE_INTEGER).optional(),
    owner: z.string().trim().max(80).optional(),
    tag: z.string().trim().max(40).optional(),
    cursor: z.string().min(1).max(512).optional(),
    limit: z.coerce.number().int().min(1).max(200).optional(),
    page: z.coerce.number().int().min(1).default(1),
    pageSize: z.coerce.number().int().min(1).max(200).default(50),
  })
  .refine((query) => !query.imageStep || Boolean(query.focusId), {
    message: 'focusId is required when imageStep is specified',
    path: ['focusId'],
  });

export const NodeResponseSchema = z.object({
  node: FileNodeSchema,
});

export const CreateFolderBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable().optional(),
  name: z.string().min(1).max(200),
  reuse: z.boolean().default(false),
});

export const PatchNodeBodySchema = z.object({
  name: z.string().min(1).max(200).optional(),
  parentId: z.uuid().nullable().optional(),
  isFavorite: z.boolean().optional(),
  conflict: ConflictPolicySchema.default('fail'),
});

export const DeleteNodeQuerySchema = z.object({
  permanent: z.enum(['0', '1']).optional(),
});

export const DeleteNodeResponseSchema = z.union([
  z.object({ ok: z.literal(true), trashed: z.literal(true) }),
  z.object({ ok: z.literal(true), purged: z.literal(true) }),
]);

export const RestoreNodeResponseSchema = z.object({
  ok: z.literal(true),
  restored: z.literal(true),
});

export const CopyNodeBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  conflict: ConflictPolicySchema.default('fail'),
});

export const RelocateNodeBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  conflict: ConflictPolicySchema.default('fail'),
});

export const NodeMutationResultSchema = z.object({
  nodeId: z.uuid(),
  name: z.string().min(1).max(255),
});

// ---------------------------------------------------------------------------
// File Upload, Content Streaming, Preview
// ---------------------------------------------------------------------------

export const UploadFileQuerySchema = z.object({
  locationId: z.string().min(1).max(80).default('space.personal'),
  parentId: z.uuid().optional(),
  conflict: ConflictPolicySchema.default('fail'),
  replaceId: z.uuid().optional(),
});

export const FileContentQuerySchema = z.object({
  version: z.coerce.number().int().positive().optional(),
  download: z.string().max(16).optional(),
  transfer: z.uuid().optional(),
  recordRecent: z.literal('0').optional(),
});

export const FilePreviewParamsSchema = z.object({
  id: z.uuid(),
  representation: z.enum(['office', 'drawing', 'worksheet']),
});

export const FileVersionContentParamsSchema = z.object({
  id: z.uuid(),
  versionId: z.uuid(),
});

export const FileVersionContentQuerySchema = z.object({
  download: z.string().max(16).optional(),
  recordRecent: z.literal('0').optional(),
});

export const FileVersionPreviewParamsSchema = z.object({
  id: z.uuid(),
  versionId: z.uuid(),
  representation: z.enum(['office', 'drawing', 'worksheet']),
});

// ---------------------------------------------------------------------------
// File Versions & Tags
// ---------------------------------------------------------------------------

export const VersionRetentionStateSchema = z.enum([
  'standard',
  'pending_submission',
  'pinned_submission',
  'archived',
]);

export const FileVersionSummarySchema = z.object({
  versionId: z.uuid(),
  version: z.number().int().positive(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().max(64).nullable(),
  authorLogin: z.string().min(1).max(80),
  retentionState: VersionRetentionStateSchema,
  createdAt: z.string().datetime(),
});

export const NodeVersionsResponseSchema = z.object({
  versions: z.array(FileVersionSummarySchema),
});

export const NodeVersionParamsSchema = z.object({
  id: z.uuid(),
  version: z.coerce.number().int().positive(),
});

export const RestoreNodeVersionResponseSchema = z.object({
  version: z.number().int().positive(),
  versionId: z.uuid().optional(),
});

export const ReplaceNodeTagsBodySchema = z.object({
  tags: z.array(FileTagSchema).max(20),
});

export const NodeTagsResponseSchema = z.object({
  tags: z.array(FileTagSchema),
});

// ---------------------------------------------------------------------------
// Shares
// ---------------------------------------------------------------------------

export const ShareDirectoryQuerySchema = z.object({
  q: z.string().trim().max(80).default(''),
});

export const ShareDirectoryUserSchema = z.object({
  id: z.string().min(1).max(128),
  login: z.string().min(1).max(80),
  displayName: z.string().min(1).max(120),
});

export const ShareGrantSchema = z.object({
  id: z.uuid(),
  login: z.string().min(1).max(80),
  sharedBy: z.string().min(1).max(80),
  createdAt: z.string().datetime(),
  active: z.boolean(),
});

export const NodeSharesResponseSchema = z.object({
  recipients: z.array(ShareDirectoryUserSchema),
  grants: z.array(ShareGrantSchema),
});

export const GrantNodeShareBodySchema = z.object({
  recipientId: z.uuid(),
  permission: z.literal('read').default('read'),
});

export const NodeShareGrantParamsSchema = z.object({
  id: z.uuid(),
  grantId: z.uuid(),
});

// ---------------------------------------------------------------------------
// Folder Shortcuts
// ---------------------------------------------------------------------------

export const FolderShortcutSchema = z.object({
  id: z.uuid(),
  name: z.string().min(1).max(255),
  locationId: z.string().min(1).max(80),
  virtualPath: z.string().min(1).max(1024),
});

export const FolderShortcutsResponseSchema = z.object({
  shortcuts: z.array(FolderShortcutSchema),
});

// ---------------------------------------------------------------------------
// Tracked Downloads
// ---------------------------------------------------------------------------

export const DownloadTargetBodySchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('file'),
    id: z.uuid(),
    version: z.number().int().positive().optional(),
  }),
  z.object({
    kind: z.literal('archive'),
    ids: z.array(z.uuid()).min(1).max(100),
  }),
]);

export const DownloadStateSchema = z.enum([
  'waiting',
  'downloading',
  'complete',
  'canceled',
  'failed',
]);

export const DownloadIdParamsSchema = z.object({
  id: z.uuid(),
});

export const CreateDownloadResponseSchema = z.object({
  id: z.uuid(),
  url: z.string().min(1),
});

export const DownloadTaskStatusResponseSchema = z.object({
  status: DownloadStateSchema,
  transferred: z.number().int().nonnegative(),
  total: z.number().int().nonnegative().nullable(),
  failure: z.number().int().optional(),
});

export const CancelDownloadResponseSchema = z.object({
  status: DownloadStateSchema,
});

// ---------------------------------------------------------------------------
// Archives & ZIP Extraction
// Note: `.transform()` schemas below are strictly for request input validation;
// never reuse them in response schemas.
// ---------------------------------------------------------------------------

export const ArchiveIdsInputSchema = z
  .array(z.uuid())
  .min(1)
  .max(100)
  .transform((ids) => [...new Set(ids)]);

export const ArchiveDownloadQuerySchema = z.object({
  ids: z
    .string()
    .min(1)
    .max(3800)
    .transform((ids) => ids.split(','))
    .pipe(ArchiveIdsInputSchema),
  transfer: z.uuid().optional(),
});

export const CreateArchiveBodySchema = z.object({
  ids: ArchiveIdsInputSchema,
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  name: z.string().max(200).regex(/\.zip$/i),
  conflict: ConflictPolicySchema.default('fail'),
});

export const CreateArchiveResponseSchema = z.object({
  nodeId: z.uuid(),
});

export const ExtractZipBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  name: z.string().min(1).max(200),
  conflict: ConflictPolicySchema.default('fail'),
});

export const ExtractZipResponseSchema = z.object({
  nodeId: z.uuid(),
  entries: z.number().int().nonnegative(),
});

// ---------------------------------------------------------------------------
// Resumable & Parallel Multipart Uploads
// ---------------------------------------------------------------------------

export const UploadModeSchema = z.enum(['sequential', 'multipart']);
export const UploadConflictPolicySchema = z.enum(['ask', 'keepBoth', 'skip', 'replace']);

export const UploadIdParamsSchema = z.object({
  id: z.uuid(),
});

export const UploadPartParamsSchema = z.object({
  id: z.uuid(),
  partIndex: z.coerce.number().int().min(0),
});

export const CreateResumableUploadBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  replaceId: z.uuid().optional(),
  name: z.string().min(1).max(200),
  mime: z.string().max(160),
  sizeBytes: z.number().int().min(0),
  mode: UploadModeSchema.optional(),
  partSize: z
    .number()
    .int()
    .min(1024 * 1024)
    .max(16 * 1024 * 1024)
    .optional(),
  conflictPolicy: UploadConflictPolicySchema.optional(),
  ifMatch: z.string().max(256).optional(),
});

export const CreateResumableUploadResponseSchema = z.object({
  id: z.uuid(),
  offset: z.number().int().nonnegative(),
  mode: UploadModeSchema,
  partSize: z.number().int().positive(),
  maxConcurrency: z.number().int().positive(),
  expiresAt: z.string().datetime(),
  resumable: z.boolean(),
});

export const UploadedPartSummarySchema = z.object({
  partIndex: z.number().int().min(0),
  sizeBytes: z.number().int().nonnegative(),
  etag: z.string().nullable(),
});

export const GetResumableUploadResponseSchema = z.object({
  id: z.uuid(),
  offset: z.number().int().nonnegative(),
  nodeId: z.uuid().nullable(),
  mode: UploadModeSchema,
  partSize: z.number().int().positive(),
  maxConcurrency: z.number().int().positive(),
  expiresAt: z.string().datetime(),
  resumable: z.boolean(),
  restartRequired: z.boolean(),
  acknowledgedBytes: z.number().int().nonnegative(),
  uploadedParts: z.array(UploadedPartSummarySchema),
});

export const UploadChunkQuerySchema = z.object({
  offset: z.coerce.number().int().nonnegative(),
});

export const UploadChunkResponseSchema = z.object({
  offset: z.number().int().nonnegative(),
});

export const UploadPartResponseSchema = z.object({
  partIndex: z.number().int().min(0),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().length(64),
  etag: z.string().min(1),
});

export const DeleteResumableUploadResponseSchema = z.object({
  ok: z.literal(true),
  canceled: z.literal(true),
});

export const CompleteResumableUploadBodySchema = z
  .object({
    conflict: z.enum(['fail', 'ask', 'keepBoth', 'skip', 'replace']).default('fail'),
  })
  .optional();

export const CompleteResumableUploadResponseSchema = z.object({
  nodeId: z.uuid(),
});

// ---------------------------------------------------------------------------
// SSE Directory Change Events
// ---------------------------------------------------------------------------

export const FileEventsQuerySchema = z.object({
  locationId: z.string().trim().min(1).max(80).optional(),
});

// ---------------------------------------------------------------------------
// Internal ADR-012 Provider (hidden from public OpenAPI spec)
// ---------------------------------------------------------------------------

export const ProviderWidgetSummaryBodySchema = z.object({
  appId: z.string().max(64).optional(),
  providerId: z.string().max(64).optional(),
  widgetId: z.string().max(128).optional(),
  userId: z.string().max(128).optional(),
  userLogin: z.string().max(64).optional(),
  userRoles: z.array(z.string().max(64)).optional(),
  config: WidgetInstanceConfigSchema.optional(),
});

// ---------------------------------------------------------------------------
// References & Business Resource Links (Route A M1 + ADR-024 3-stage lifecycle)
// ---------------------------------------------------------------------------

export const CreateReferenceBodySchema = z.object({
  nodeId: z.uuid(),
  mode: z.enum(['latest', 'pinned']).default('latest'),
  purpose: z.enum(['reference', 'submission']).default('reference'),
  versionId: z.uuid().optional(),
  expectedEtag: z.string().trim().min(1).max(256).optional(),
  intentSessionId: z.string().trim().min(1).max(128).optional(),
  allowHistoricalVersion: z.boolean().default(false),
  holdTtlMinutes: z.number().int().min(1).max(240).optional(),
});

export const CreateReferenceResponseSchema = z.object({
  ref: FileRefSchema,
  retentionState: VersionRetentionStateSchema.optional(),
  holdId: z.uuid().optional(),
  holdExpiresAt: z.string().datetime().optional(),
  version: z.number().int().positive().optional(),
  etag: z.string().max(128).nullable().optional(),
});

export const SubmissionHoldParamsSchema = z.object({
  holdId: z.uuid(),
});

export const ReleaseSubmissionHoldResponseSchema = z.object({
  ok: z.literal(true),
  holdId: z.uuid(),
  status: z.enum(['released', 'expired']),
  retentionState: VersionRetentionStateSchema,
});

export const ResolveReferenceBodySchema = z.object({
  ref: FileRefSchema,
});

export const ResolvedReferenceActionSchema = z.enum([
  'open',
  'preview',
  'download',
  'reveal',
  'versions',
  'copy',
  'share',
]);

export const ResolvedReferenceMetadataSchema = z.object({
  id: z.uuid(),
  locationId: z.string().min(1).max(80),
  name: z.string().min(1).max(255),
  mimeType: z.string().max(160),
  extension: z.string().max(32),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().max(64).nullable(),
  etag: z.string().max(128).nullable(),
  version: z.number().int().positive(),
  versionId: z.uuid().nullable(),
  retentionState: VersionRetentionStateSchema.nullable(),
  sourceNodeStatus: z.enum(['active', 'trashed', 'missing']).optional(),
  accessibleViaRetention: z.boolean().optional(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  contentUrl: z.string().min(1),
  previewRepresentation: z.enum(['office', 'drawing', 'worksheet']).nullable(),
  previewUrl: z.string().min(1).nullable(),
});

export const ResolveReferenceResponseSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('available'),
    ref: FileRefSchema,
    resolvedRevision: FileRevisionSchema,
    metadata: ResolvedReferenceMetadataSchema,
    actions: z.array(ResolvedReferenceActionSchema),
  }),
  z.object({
    status: z.literal('unavailable'),
    ref: FileRefSchema,
    reason: z.enum(['FORBIDDEN', 'NOT_FOUND', 'VERSION_GONE']),
    message: z.string().min(1).max(400),
    actions: z.array(ResolvedReferenceActionSchema),
  }),
]);

export const ResourceLinkSchema = z.object({
  id: z.uuid(),
  nodeId: z.uuid(),
  versionId: z.uuid().nullable(),
  targetType: z.string().min(1).max(80),
  targetId: z.string().min(1).max(160),
  projectId: z.string().max(128).nullable(),
  purpose: z.enum(['reference', 'submission']),
  createdByUserId: z.uuid(),
  createdAt: z.string().datetime(),
});

export const ResourceLinksParamsSchema = z.object({
  resourceId: z.uuid(),
});

export const ResourceLinksQuerySchema = z.object({
  userId: z.uuid().optional(),
  userLogin: z.string().trim().min(1).max(80).optional(),
  projectId: z.string().trim().min(1).max(128).optional(),
});

export const ResourceLinksResponseSchema = z.object({
  links: z.array(ResourceLinkSchema),
});

export const CreateInternalLinkBodySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().min(1).max(80).optional(),
  ref: FileRefSchema,
  targetType: z.string().trim().min(1).max(80),
  targetId: z.string().trim().min(1).max(160),
  projectId: z.string().trim().min(1).max(128).optional(),
  purpose: z.enum(['reference', 'submission']).default('reference'),
  holdId: z.uuid().optional(),
  authorizedUserIds: z.array(z.uuid()).max(200).optional(),
  authorizedRoles: z.array(z.string().trim().min(1).max(80)).max(50).optional(),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export const CreateInternalLinkResponseSchema = z.object({
  link: ResourceLinkSchema,
  created: z.boolean(),
  retentionState: VersionRetentionStateSchema.optional(),
});

export const DeleteInternalLinkParamsSchema = z.object({
  id: z.uuid(),
});

export const DeleteInternalLinkQuerySchema = z.object({
  actorUserId: z.uuid(),
  actorLogin: z.string().trim().min(1).max(80).optional(),
  releaseRetention: z.enum(['0', '1']).optional(),
});

export const DeleteInternalLinkResponseSchema = z.object({
  ok: z.literal(true),
  deleted: z.literal(true),
  retentionState: VersionRetentionStateSchema.optional(),
});

export const ReleaseInternalSubmissionHoldBodySchema = z.object({
  holdId: z.uuid(),
  actorUserId: z.uuid(),
});

// ---------------------------------------------------------------------------
// Directory-level ACL & Permission Inheritance (ADR-024)
// ---------------------------------------------------------------------------

export const NodeAclEntryInputSchema = z.object({
  principalType: z.enum(['user', 'role']),
  principalId: z.string().trim().min(1).max(128),
  effect: z.enum(['allow', 'deny']),
  actions: z.array(FileAclActionSchema).min(1).max(16),
  inherit: z.boolean().default(true),
});

export const NodeAclEntrySchema = NodeAclEntryInputSchema.extend({
  id: z.uuid(),
  nodeId: z.uuid(),
  createdByUserId: z.uuid(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const GetNodeAclResponseSchema = z.object({
  nodeId: z.uuid(),
  aclInherit: z.boolean(),
  effectiveActions: z.array(FileAclActionSchema),
  entries: z.array(NodeAclEntrySchema),
});

export const PutNodeAclBodySchema = z.object({
  aclInherit: z.boolean().optional(),
  entries: z.array(NodeAclEntryInputSchema).max(100),
});

// ---------------------------------------------------------------------------
// CAD/WPS Collaborative Edit Locks (ADR-024)
// ---------------------------------------------------------------------------

export const CheckoutLockBodySchema = z
  .object({
    clientApp: z.string().trim().min(1).max(80).default('files.workspace'),
    clientHost: z.string().trim().min(1).max(120).optional(),
    reason: z.string().trim().max(240).default(''),
    ttlSeconds: z.number().int().min(60).max(86_400).optional(),
    expectedEtag: z.string().trim().min(1).max(256).optional(),
  })
  .optional();

export const CheckoutLockResponseSchema = z.object({
  lock: FileEditLockSummarySchema,
  lockToken: z.uuid(),
});

export const RenewLockBodySchema = z
  .object({
    lockToken: z.uuid().optional(),
    ttlSeconds: z.number().int().min(60).max(86_400).optional(),
  })
  .optional();

export const RenewLockResponseSchema = z.object({
  lock: FileEditLockSummarySchema,
});

export const CheckinLockBodySchema = z
  .object({
    lockToken: z.uuid().optional(),
    newVersionId: z.uuid().optional(),
    expectedEtag: z.string().trim().min(1).max(256).optional(),
    changeNote: z.string().trim().max(400).optional(),
  })
  .optional();

export const CheckinLockResponseSchema = z.object({
  ok: z.literal(true),
  checkedIn: z.literal(true),
  nodeId: z.uuid(),
  version: z.number().int().positive(),
  versionId: z.uuid().nullable(),
});

export const ReleaseLockBodySchema = z
  .object({
    lockToken: z.uuid().optional(),
    force: z.boolean().default(false),
  })
  .optional();

export const ReleaseLockResponseSchema = z.object({
  ok: z.literal(true),
  released: z.boolean(),
});

export const GetLockStatusResponseSchema = z.object({
  locked: z.boolean(),
  lock: FileEditLockSummarySchema.nullable(),
  lockToken: z.uuid().optional(),
});

// ---------------------------------------------------------------------------
// Engineering Version Dependencies & Upstream Change Impact (ADR-024)
// ---------------------------------------------------------------------------

export const DependencyRelationTypeSchema = z.enum([
  'design_input',
  'reference',
  'derived_from',
  'supersedes',
]);

export const DependencyReviewStatusSchema = z.enum([
  'current',
  'review_needed',
  'verified_valid',
  'updated',
]);

export const CreateDependencyBodySchema = z.object({
  upstreamNodeId: z.uuid(),
  upstreamVersionId: z.uuid(),
  downstreamVersionId: z.uuid().optional(),
  relationType: DependencyRelationTypeSchema.default('design_input'),
  downstreamDiscipline: z.string().trim().min(1).max(80).optional(),
  projectId: z.string().trim().min(1).max(128).optional(),
  reviewRequired: z.boolean().default(true),
  note: z.string().trim().max(400).default(''),
});

export const VersionDependencySchema = z.object({
  id: z.uuid(),
  upstreamNodeId: z.uuid(),
  upstreamVersionId: z.uuid(),
  downstreamNodeId: z.uuid(),
  downstreamVersionId: z.uuid().nullable(),
  relationType: DependencyRelationTypeSchema,
  downstreamDiscipline: z.string().max(80).nullable(),
  ownerUserId: z.uuid(),
  ownerLogin: z.string().min(1).max(80),
  projectId: z.string().max(128).nullable(),
  reviewRequired: z.boolean(),
  reviewStatus: DependencyReviewStatusSchema,
  note: z.string().max(400),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
});

export const CreateDependencyResponseSchema = z.object({
  dependency: VersionDependencySchema,
  created: z.boolean(),
});

export const NodeDependenciesResponseSchema = z.object({
  nodeId: z.uuid(),
  upstream: z.array(VersionDependencySchema),
  downstream: z.array(VersionDependencySchema),
});

export const UpstreamImpactQuerySchema = z.object({
  fromVersionId: z.uuid().optional(),
});

export const UpstreamImpactItemSchema = z.object({
  dependencyId: z.uuid(),
  downstreamNodeId: z.uuid(),
  downstreamName: z.string().min(1).max(255),
  downstreamLocationId: z.string().min(1).max(80),
  downstreamVersionId: z.uuid().nullable(),
  downstreamDiscipline: z.string().max(80).nullable(),
  ownerUserId: z.uuid(),
  ownerLogin: z.string().min(1).max(80),
  projectId: z.string().max(128).nullable(),
  relationType: DependencyRelationTypeSchema,
  pinnedUpstreamVersionId: z.uuid(),
  pinnedUpstreamVersion: z.number().int().positive(),
  upstreamBasisRetained: z.boolean(),
  reviewRequired: z.boolean(),
  reviewStatus: DependencyReviewStatusSchema,
  outdated: z.boolean(),
  note: z.string().max(400),
  updatedAt: z.string().datetime(),
});

export const UpstreamImpactReportSchema = z.object({
  upstreamNodeId: z.uuid(),
  upstreamName: z.string().min(1).max(255),
  latestVersion: z.number().int().positive(),
  latestVersionId: z.uuid().nullable(),
  impactedCount: z.number().int().nonnegative(),
  reviewNeededCount: z.number().int().nonnegative(),
  impactedDisciplines: z.array(z.string()),
  impactedOwners: z.array(z.string()),
  items: z.array(UpstreamImpactItemSchema),
});

export const PatchDependencyParamsSchema = z.object({
  dependencyId: z.uuid(),
});

export const PatchDependencyBodySchema = z.object({
  reviewStatus: DependencyReviewStatusSchema,
  upstreamVersionId: z.uuid().optional(),
  downstreamVersionId: z.uuid().optional(),
  note: z.string().trim().max(400).optional(),
});

export const PatchDependencyResponseSchema = z.object({
  dependency: VersionDependencySchema,
});

// ---------------------------------------------------------------------------
// Internal Transactional Outbox Pull / Ack (hidden from public OpenAPI)
// ---------------------------------------------------------------------------

export const InternalOutboxQuerySchema = z.object({
  consumerId: z.string().trim().min(1).max(120).optional(),
  afterSeq: z.coerce.number().int().min(0).optional(),
  eventTypes: z.string().trim().max(400).optional(),
  locationId: z.string().trim().min(1).max(80).optional(),
  limit: z.coerce.number().int().min(1).max(500).default(100),
});

export const OutboxEventItemSchema = z.object({
  seq: z.number().int().positive(),
  eventId: z.uuid(),
  eventType: z.string().min(1).max(80),
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  nodeId: z.uuid().nullable(),
  versionId: z.uuid().nullable(),
  action: z.string().min(1).max(80),
  actorUserId: z.uuid().nullable(),
  payload: z.record(z.string(), z.unknown()),
  createdAt: z.string().datetime(),
});

export const InternalOutboxEventsResponseSchema = z.object({
  events: z.array(OutboxEventItemSchema),
  cursorSeq: z.number().int().min(0),
});

export const InternalOutboxAckBodySchema = z.object({
  consumerId: z.string().trim().min(1).max(120),
  lastSeq: z.number().int().min(0),
});

export const InternalOutboxAckResponseSchema = z.object({
  ok: z.literal(true),
  consumerId: z.string().min(1).max(120),
  lastSeq: z.number().int().min(0),
});
