import { z } from 'zod';
import type { FileRef } from './files-intent.js';
import { SafeRelativeRouteSchema } from './app.js';

export const STANDARD_BUSINESS_RESOURCE_TYPES = [
  'user',
  'agent',
  'department',
  'project',
  'discipline',
  'engineering_object',
  'task',
  'file',
  'drawing',
  'model',
  'message',
  'conversation',
  'submission',
  'review',
  'app',
] as const;

export const StandardBusinessResourceTypeSchema = z.enum(STANDARD_BUSINESS_RESOURCE_TYPES);
export type StandardBusinessResourceType = z.infer<typeof StandardBusinessResourceTypeSchema>;

export const CustomBusinessResourceTypeSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_.-]{1,63}$/, 'Custom business resource type must be lowercase dot/underscore/hyphen identifier');

export const BusinessResourceTypeSchema = z.union([
  StandardBusinessResourceTypeSchema,
  CustomBusinessResourceTypeSchema,
]);
export type BusinessResourceType = z.infer<typeof BusinessResourceTypeSchema>;

export const BusinessResourceProviderIdSchema = z
  .string()
  .trim()
  .regex(/^[a-z][a-z0-9_.-]{1,79}$/, 'Provider ID must be a lowercase namespaced identifier');
export type BusinessResourceProviderId = z.infer<typeof BusinessResourceProviderIdSchema>;

export const BusinessResourceRefSchema = z.object({
  v: z.literal(1).default(1),
  type: BusinessResourceTypeSchema,
  id: z.string().trim().min(1).max(160),
  provider: BusinessResourceProviderIdSchema,
  projectId: z.string().trim().min(1).max(128).optional(),
  versionId: z.string().trim().min(1).max(160).optional(),
  label: z.string().trim().min(1).max(240).optional(),
  route: SafeRelativeRouteSchema.optional(),
});
export type BusinessResourceRef = z.infer<typeof BusinessResourceRefSchema>;

export const BusinessResourceActionKindSchema = z.enum([
  'open',
  'preview',
  'download',
  'reveal',
  'mention',
  'inspect',
  'custom',
]);
export type BusinessResourceActionKind = z.infer<typeof BusinessResourceActionKindSchema>;

export const BusinessResourceActionSchema = z.object({
  id: z.string().trim().min(1).max(64),
  label: z.string().trim().min(1).max(80),
  kind: BusinessResourceActionKindSchema,
  disabled: z.boolean().optional(),
});
export type BusinessResourceAction = z.infer<typeof BusinessResourceActionSchema>;

export const BusinessResourceResolutionStatusSchema = z.enum([
  'available',
  'forbidden',
  'not_found',
  'unavailable',
]);
export type BusinessResourceResolutionStatus = z.infer<typeof BusinessResourceResolutionStatusSchema>;

export const ResolvedBusinessResourceSchema = z.object({
  ref: BusinessResourceRefSchema,
  title: z.string().trim().min(1).max(255),
  subtitle: z.string().trim().max(255).optional(),
  status: BusinessResourceResolutionStatusSchema.default('available'),
  icon: z.string().trim().max(80).optional(),
  mimeType: z.string().trim().max(160).optional(),
  updatedAt: z.string().datetime().optional(),
  actions: z.array(BusinessResourceActionSchema).default([]),
  metadata: z.record(z.string(), z.unknown()).optional(),
});
export type ResolvedBusinessResource = z.infer<typeof ResolvedBusinessResourceSchema>;

export const BusinessResourceSearchQuerySchema = z.object({
  query: z.string().trim().max(200).default(''),
  types: z.array(BusinessResourceTypeSchema).max(20).optional(),
  projectId: z.string().trim().min(1).max(128).optional(),
  limit: z.number().int().min(1).max(50).default(20),
  cursor: z.string().trim().max(256).optional(),
});
export type BusinessResourceSearchQuery = z.infer<typeof BusinessResourceSearchQuerySchema>;

export const BusinessResourceSearchResultSchema = z.object({
  items: z.array(ResolvedBusinessResourceSchema),
  nextCursor: z.string().nullable().optional(),
  total: z.number().int().nonnegative().optional(),
  partial: z.boolean().optional(),
  failedProviders: z.array(z.string()).optional(),
});
export type BusinessResourceSearchResult = z.infer<typeof BusinessResourceSearchResultSchema>;

/**
 * Pure contract interface implemented by each domain provider (Files, Production Management,
 * Platform Identity, Message, etc.) without centralizing domain data into a super-database.
 */
export interface BusinessResourceProvider {
  readonly providerId: BusinessResourceProviderId;
  readonly supportedTypes: readonly BusinessResourceType[];
  resolve(refs: readonly BusinessResourceRef[]): Promise<ResolvedBusinessResource[]>;
  search(query: BusinessResourceSearchQuery): Promise<BusinessResourceSearchResult>;
  preview?(ref: BusinessResourceRef): Promise<ResolvedBusinessResource | null>;
  open?(ref: BusinessResourceRef): Promise<void>;
  getActions?(ref: BusinessResourceRef): Promise<BusinessResourceAction[]>;
}

/** Deterministic composite key for deduplicating `BusinessResourceRef` items. */
export function buildBusinessResourceKey(
  ref: Pick<BusinessResourceRef, 'provider' | 'type' | 'id' | 'versionId'>
): string {
  return ref.versionId
    ? `${ref.provider}:${ref.type}:${ref.id}@${ref.versionId}`
    : `${ref.provider}:${ref.type}:${ref.id}`;
}

/** Bridges a versioned Files `FileRef` into the platform-wide `BusinessResourceRef`. */
export function fileRefToBusinessResourceRef(
  ref: FileRef,
  context?: {
    provider?: BusinessResourceProviderId;
    projectId?: string;
    label?: string;
  }
): BusinessResourceRef {
  return {
    v: 1,
    type: 'file',
    id: ref.resourceId,
    provider: context?.provider ?? 'system.files',
    ...(context?.projectId ? { projectId: context.projectId } : {}),
    ...(ref.revision.mode === 'pinned' ? { versionId: ref.revision.versionId } : {}),
    ...(context?.label ? { label: context.label } : {}),
  };
}
