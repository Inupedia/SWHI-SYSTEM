import { z } from 'zod';

/** Dedicated 10-minute timeout for interactive `client.files.pick()` RPC calls. */
export const FILES_PICK_TIMEOUT_MS = 600_000 as const;

/** Hard maximum number of files selectable in a single `client.files.pick()` session. */
export const FILES_PICK_MAX_ITEMS = 20 as const;

export const FileRevisionSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('latest'),
  }),
  z.object({
    mode: z.literal('pinned'),
    versionId: z.string().uuid(),
  }),
]);
export type FileRevision = z.infer<typeof FileRevisionSchema>;

export const FileRefSchema = z.object({
  v: z.literal(1),
  resourceId: z.string().uuid(),
  revision: FileRevisionSchema,
});
export type FileRef = z.infer<typeof FileRefSchema>;

export const PinnedFileRefSchema = z.object({
  v: z.literal(1),
  resourceId: z.string().uuid(),
  revision: z.object({
    mode: z.literal('pinned'),
    versionId: z.string().uuid(),
  }),
});
export type PinnedFileRef = z.infer<typeof PinnedFileRefSchema>;

export const FilesPickPurposeSchema = z.enum(['reference', 'submission']);
export type FilesPickPurpose = z.infer<typeof FilesPickPurposeSchema>;

export const ProjectFileCategorySchema = z.enum([
  'approval',
  'contract',
  'planning',
  'basic_data',
  'design',
  'submission',
  'review',
  'delivery',
  'archive',
]);
export type ProjectFileCategory = z.infer<typeof ProjectFileCategorySchema>;

export const FilesSubmissionHoldItemSchema = z.object({
  ref: PinnedFileRefSchema,
  holdId: z.string().uuid(),
  holdExpiresAt: z.string().trim().min(1).max(64).optional(),
});
export type FilesSubmissionHoldItem = z.infer<typeof FilesSubmissionHoldItemSchema>;

export const FilesPickInputSchema = z.object({
  purpose: FilesPickPurposeSchema,
  accept: z.array(z.string().trim().min(1).max(120)).max(32).optional(),
  multiple: z.boolean().optional(),
  projectId: z.string().trim().min(1).max(128).optional(),
  category: ProjectFileCategorySchema.optional(),
});
export type FilesPickInput = z.infer<typeof FilesPickInputSchema>;

export const FilesPickResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('cancelled'),
  }),
  z.object({
    status: z.literal('selected'),
    refs: z
      .tuple([FileRefSchema])
      .rest(FileRefSchema)
      .refine((refs) => refs.length <= FILES_PICK_MAX_ITEMS, {
        message: `At most ${FILES_PICK_MAX_ITEMS} files may be selected`,
      }),
  }),
]);
export type FilesPickResult = z.infer<typeof FilesPickResultSchema>;

export const FilesPickSubmissionResultSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('cancelled'),
  }),
  z.object({
    status: z.literal('selected'),
    refs: z
      .tuple([PinnedFileRefSchema])
      .rest(PinnedFileRefSchema)
      .refine((refs) => refs.length <= FILES_PICK_MAX_ITEMS, {
        message: `At most ${FILES_PICK_MAX_ITEMS} files may be selected`,
      }),
    holds: z.array(FilesSubmissionHoldItemSchema).max(FILES_PICK_MAX_ITEMS).optional(),
  }),
]);
export type FilesPickSubmissionResult = z.infer<typeof FilesPickSubmissionResultSchema>;

export const FilesOpenPayloadSchema = z.object({
  ref: FileRefSchema,
});
export type FilesOpenPayload = z.infer<typeof FilesOpenPayloadSchema>;

export const FilesPreviewPayloadSchema = z.object({
  ref: FileRefSchema,
});
export type FilesPreviewPayload = z.infer<typeof FilesPreviewPayloadSchema>;

export const FilesRevealPayloadSchema = z.object({
  ref: FileRefSchema,
});
export type FilesRevealPayload = z.infer<typeof FilesRevealPayloadSchema>;

export const FilesIntentResolvePayloadSchema = z.object({
  intentSessionId: z.string().trim().min(1).max(128),
  refs: z.array(FileRefSchema).min(1).max(FILES_PICK_MAX_ITEMS),
  holds: z.array(FilesSubmissionHoldItemSchema).max(FILES_PICK_MAX_ITEMS).optional(),
});
export type FilesIntentResolvePayload = z.infer<typeof FilesIntentResolvePayloadSchema>;

export const FilesIntentCancelPayloadSchema = z.object({
  intentSessionId: z.string().trim().min(1).max(128),
  reason: z.string().trim().max(240).optional(),
});
export type FilesIntentCancelPayload = z.infer<typeof FilesIntentCancelPayloadSchema>;
