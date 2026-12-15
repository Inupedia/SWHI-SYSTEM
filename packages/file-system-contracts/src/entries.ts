import { z } from 'zod';
import { ResourceRefSchema } from '@swhi/system-contracts';

export const FsEntryKindSchema = z.enum(['file', 'folder']);
export type FsEntryKind = z.infer<typeof FsEntryKindSchema>;

export const FsEntrySchema = z.object({
  id: z.string().min(1).max(160),
  name: z.string().min(1).max(255),
  kind: FsEntryKindSchema,
  parentId: z.string().min(1).max(160).nullable(),
  sizeBytes: z.number().int().min(0).optional(),
  mimeType: z.string().max(160).optional(),
  modifiedAt: z.string().datetime().optional(),
  resourceRef: ResourceRefSchema.optional(),
  sourceKind: z.enum(['enterprise', 'local_browser', 'local_native']).optional(),
});
export type FsEntry = z.infer<typeof FsEntrySchema>;

export const DirDeltaSchema = z.object({
  locationKey: z.string().min(1).max(200),
  generation: z.number().int().min(0),
  added: z.array(FsEntrySchema).max(5000).default([]),
  updated: z.array(FsEntrySchema).max(5000).default([]),
  removedIds: z.array(z.string().min(1).max(160)).max(5000).default([]),
});
export type DirDelta = z.infer<typeof DirDeltaSchema>;

export const ContentFingerprintSchema = z.object({
  sizeBytes: z.number().int().min(0),
  digest: z.string().min(8).max(128),
  algorithm: z.enum(['sha256-head-tail', 'sha256-full']).default('sha256-head-tail'),
});
export type ContentFingerprint = z.infer<typeof ContentFingerprintSchema>;
