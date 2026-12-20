import { z } from 'zod';
import {
  BusinessResourceProviderIdSchema,
  BusinessResourceRefSchema,
} from './business-resource.js';

export const STANDARD_BUSINESS_EVENT_TYPES = [
  'file.node.changed',
  'file.version.created',
  'file.submission.held',
  'file.submission.committed',
  'file.submission.released',
  'file.dependency.upstream_changed',
  'file.lock.acquired',
  'file.lock.renewed',
  'file.lock.checked_in',
  'file.lock.released',
  'file.acl.updated',
  'task.created',
  'task.assigned',
  'task.completed',
  'message.sent',
  'project.member.added',
  'review.completed',
] as const;

export const StandardBusinessEventTypeSchema = z.enum(STANDARD_BUSINESS_EVENT_TYPES);
export type StandardBusinessEventType = z.infer<typeof StandardBusinessEventTypeSchema>;

export const CustomBusinessEventTypeSchema = z
  .string()
  .trim()
  .regex(
    /^[a-z][a-z0-9_-]{1,31}\.[a-z][a-z0-9_.-]{1,63}$/,
    'Business event type must follow <domain>.<entity>.<action> lowercase naming'
  );

export const BusinessEventTypeSchema = z.union([
  StandardBusinessEventTypeSchema,
  CustomBusinessEventTypeSchema,
]);
export type BusinessEventType = z.infer<typeof BusinessEventTypeSchema>;

/**
 * Unified cross-app business event envelope backed by PostgreSQL Transactional Outbox.
 * Consumers MUST deduplicate by `id` (or monotonic `seq` per source) for idempotent processing.
 */
export const BusinessEventSchema = z.object({
  v: z.literal(1).default(1),
  id: z.string().trim().min(1).max(128),
  type: BusinessEventTypeSchema,
  source: BusinessResourceProviderIdSchema,
  occurredAt: z.string().datetime(),
  actorId: z.string().trim().min(1).max(128),
  projectId: z.string().trim().min(1).max(128).optional(),
  resource: BusinessResourceRefSchema,
  payload: z.record(z.string(), z.unknown()).default({}),
  correlationId: z.string().trim().min(1).max(128).optional(),
  seq: z.number().int().nonnegative().optional(),
});
export type BusinessEvent = z.infer<typeof BusinessEventSchema>;

export const BusinessEventConsumerCursorSchema = z.object({
  consumerId: z.string().trim().min(1).max(128),
  lastSeq: z.number().int().nonnegative(),
  updatedAt: z.string().datetime().optional(),
});
export type BusinessEventConsumerCursor = z.infer<typeof BusinessEventConsumerCursorSchema>;

export const BusinessEventBatchResponseSchema = z.object({
  events: z.array(BusinessEventSchema),
  cursorSeq: z.number().int().nonnegative(),
});
export type BusinessEventBatchResponse = z.infer<typeof BusinessEventBatchResponseSchema>;
