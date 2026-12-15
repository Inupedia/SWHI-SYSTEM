import { z } from 'zod';

export const SearchScopeSchema = z.enum(['current', 'subtree', 'all_authorized']);
export type SearchScope = z.infer<typeof SearchScopeSchema>;

export const SearchQueryAstSchema = z.object({
  freeText: z.string().max(200).default(''),
  type: z.array(z.string().min(1).max(40)).max(16).optional(),
  ext: z.array(z.string().min(1).max(20)).max(32).optional(),
  sizeMin: z.number().int().min(0).optional(),
  sizeMax: z.number().int().min(0).optional(),
  modifiedAfter: z.string().datetime().optional(),
  modifiedBefore: z.string().datetime().optional(),
  tag: z.array(z.string().min(1).max(40)).max(16).optional(),
  owner: z.string().max(80).optional(),
  content: z.string().max(200).optional(),
  exactName: z.string().max(255).optional(),
  scope: SearchScopeSchema.default('subtree'),
});
export type SearchQueryAst = z.infer<typeof SearchQueryAstSchema>;

/** Server-side content: search hard caps (FS-S3). */
export const CONTENT_SEARCH_LIMITS = {
  timeoutMs: 3_000,
  maxHits: 200,
  maxExtractBytes: 1_048_576,
  allowedMimePrefixes: ['text/', 'application/pdf', 'application/json'] as const,
} as const;
