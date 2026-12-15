import {
  ApiErrorEnvelopeSchema,
  FileListResponseSchema,
  FileNodeSchema,
  FileTagSchema,
  StorageLocationSchema,
  StorageLocationsResponseSchema,
  WidgetMetricDataSchema,
} from '@swhi/system-contracts';
import { z } from 'zod';

export {
  ApiErrorEnvelopeSchema,
  FileListResponseSchema,
  FileNodeSchema,
  FileTagSchema,
  StorageLocationSchema,
  StorageLocationsResponseSchema,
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

// ---------------------------------------------------------------------------
// File Versions & Tags
// ---------------------------------------------------------------------------

export const FileVersionSummarySchema = z.object({
  version: z.number().int().positive(),
  sizeBytes: z.number().int().nonnegative(),
  authorLogin: z.string().min(1).max(80),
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
// Resumable Chunked Uploads
// ---------------------------------------------------------------------------

export const UploadIdParamsSchema = z.object({
  id: z.uuid(),
});

export const CreateResumableUploadBodySchema = z.object({
  locationId: z.string().min(1).max(80),
  parentId: z.uuid().nullable(),
  replaceId: z.uuid().optional(),
  name: z.string().min(1).max(200),
  mime: z.string().max(160),
  sizeBytes: z.number().int().positive(),
});

export const CreateResumableUploadResponseSchema = z.object({
  id: z.uuid(),
  offset: z.number().int().nonnegative(),
});

export const GetResumableUploadResponseSchema = z.object({
  id: z.uuid(),
  offset: z.number().int().nonnegative(),
  nodeId: z.uuid().nullable(),
});

export const UploadChunkQuerySchema = z.object({
  offset: z.coerce.number().int().nonnegative(),
});

export const UploadChunkResponseSchema = z.object({
  offset: z.number().int().nonnegative(),
});

export const CompleteResumableUploadBodySchema = z
  .object({
    conflict: ConflictPolicySchema.default('fail'),
  })
  .optional();

export const CompleteResumableUploadResponseSchema = z.object({
  nodeId: z.uuid(),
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
});
