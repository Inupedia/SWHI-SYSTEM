import { z } from 'zod';

export const OpTaskKindSchema = z.enum([
  'copy',
  'move',
  'upload',
  'download',
  'trash',
  'restore',
  'purge',
  'rename',
  'mkdir',
  'archive',
  'extract',
  'unbind',
  'local_delete',
]);
export type OpTaskKind = z.infer<typeof OpTaskKindSchema>;

export const OpTaskWeightSchema = z.enum(['Light', 'Heavy', 'Sized']);
export type OpTaskWeight = z.infer<typeof OpTaskWeightSchema>;

export const OpTaskStatusSchema = z.enum([
  'queued',
  'running',
  'paused',
  'completed',
  'failed',
  'cancelled',
]);
export type OpTaskStatus = z.infer<typeof OpTaskStatusSchema>;

export const ConflictDecisionSchema = z.enum(['KeepBoth', 'Replace', 'Skip']);
export type ConflictDecision = z.infer<typeof ConflictDecisionSchema>;

export const OpTaskSchema = z.object({
  id: z.string().min(1).max(128),
  kind: OpTaskKindSchema,
  weight: OpTaskWeightSchema.default('Light'),
  status: OpTaskStatusSchema.default('queued'),
  progress: z.number().min(0).max(1).default(0),
  errorCode: z.string().max(80).optional(),
  conflictDecision: ConflictDecisionSchema.optional(),
});
export type OpTask = z.infer<typeof OpTaskSchema>;
