import { z } from 'zod';

export const JournalEventKindSchema = z.enum([
  'Changed',
  'CaughtUp',
  'Lost',
  'Disconnected',
]);
export type JournalEventKind = z.infer<typeof JournalEventKindSchema>;

export const JournalChangedEventSchema = z.object({
  kind: z.literal('Changed'),
  journalSeq: z.number().int().min(0),
  spaceId: z.string().min(1).max(80),
  parentId: z.string().min(1).max(160).nullable().optional(),
  nodeIds: z.array(z.string().min(1).max(160)).max(2000).default([]),
  opKind: z.string().min(1).max(40).optional(),
});

export const JournalCaughtUpEventSchema = z.object({
  kind: z.literal('CaughtUp'),
  journalSeq: z.number().int().min(0),
});

export const JournalLostEventSchema = z.object({
  kind: z.literal('Lost'),
  reason: z.string().max(200).optional(),
});

export const JournalDisconnectedEventSchema = z.object({
  kind: z.literal('Disconnected'),
  reason: z.string().max(200).optional(),
});

export const JournalEventSchema = z.discriminatedUnion('kind', [
  JournalChangedEventSchema,
  JournalCaughtUpEventSchema,
  JournalLostEventSchema,
  JournalDisconnectedEventSchema,
]);
export type JournalEvent = z.infer<typeof JournalEventSchema>;
