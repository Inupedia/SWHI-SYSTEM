import { z } from 'zod';
import { AppIdSchema } from './app.js';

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
  status: z.enum(['online', 'degraded', 'offline']),
  description: z.string().max(240),
  itemCount: z.number().int().min(0).optional(),
  usedBytes: z.number().int().min(0).optional(),
});
export type StorageLocation = z.infer<typeof StorageLocationSchema>;

export const FileNodeStatusSchema = z.enum(['active', 'trashed', 'missing']);
export type FileNodeStatus = z.infer<typeof FileNodeStatusSchema>;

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
  ownerLogin: z.string().min(1).max(80),
  isFavorite: z.boolean(),
  readOnly: z.boolean(),
  status: FileNodeStatusSchema,
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime(),
  trashedAt: z.string().datetime().nullable(),
  sharedBy: z.string().max(80).optional(),
  sharePermission: z.enum(['read', 'write']).optional(),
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
  page: z.number().int().min(1),
  pageSize: z.number().int().min(1),
});
export type FileListResponse = z.infer<typeof FileListResponseSchema>;
