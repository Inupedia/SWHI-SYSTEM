import { z } from 'zod';

const CONTEXT_TYPE_REGEX = /^[a-z][a-z0-9._-]{2,63}$/;

export const WorkspaceContextRefSchema = z.object({
  type: z.string().regex(CONTEXT_TYPE_REGEX, 'Context type must match [a-z][a-z0-9._-]{2,63}'),
  id: z.string().trim().min(1).max(128),
  label: z.string().trim().max(120).optional(),
  attributes: z
    .record(z.string().max(40), z.union([z.string().max(160), z.number().finite(), z.boolean()]))
    .refine((obj) => Object.keys(obj).length <= 12, 'At most 12 scalar attributes allowed')
    .optional(),
});
export type WorkspaceContextRef = z.infer<typeof WorkspaceContextRefSchema>;
