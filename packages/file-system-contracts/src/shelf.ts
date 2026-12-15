import { z } from 'zod';
import { ResourceRefSchema } from '@swhi/system-contracts';
import { ContentFingerprintSchema } from './entries.js';

export const ShelfSourceKindSchema = z.enum(['enterprise', 'local_browser', 'local_native']);
export type ShelfSourceKind = z.infer<typeof ShelfSourceKindSchema>;

export const ShelfItemStatusSchema = z.enum(['ok', 'missing', 'forbidden']);
export type ShelfItemStatus = z.infer<typeof ShelfItemStatusSchema>;

export const ShelfItemSchema = z.object({
  bindingId: z.string().min(1).max(128),
  sourceKind: ShelfSourceKindSchema,
  ref: ResourceRefSchema.optional(),
  fingerprint: ContentFingerprintSchema.optional(),
  addedAt: z.string().datetime(),
  status: ShelfItemStatusSchema.default('ok'),
  displayName: z.string().min(1).max(255).optional(),
});
export type ShelfItem = z.infer<typeof ShelfItemSchema>;

export const SHELF_MAX_ITEMS = 2000;
