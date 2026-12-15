import { z } from 'zod';
import { AppIdSchema, SafeRelativeRouteSchema } from './app.js';

/**
 * P1-03: Unified Business Todo Provider contracts (ADR-012).
 *
 * Clear domain boundary vs Notification:
 * - Notification = immutable event message (read/unread, dismissible).
 * - Todo = live projection of actionable business state owned by the source business system
 *   (e.g. Production Management approvals, review assignments). System ONLY aggregates, filters,
 *   displays, and deep-links — it never owns or mutates business workflow state directly.
 */
export const TodoStatusSchema = z.enum(['pending', 'in_progress', 'completed', 'cancelled']);
export type TodoStatus = z.infer<typeof TodoStatusSchema>;

export const TodoPrioritySchema = z.enum(['low', 'normal', 'high', 'urgent']);
export type TodoPriority = z.infer<typeof TodoPrioritySchema>;

export const TodoItemSchema = z.object({
  id: z.string().min(1).max(128),
  providerId: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  appId: AppIdSchema,
  externalId: z.string().min(1).max(128),
  title: z.string().trim().min(1).max(120),
  summary: z.string().trim().max(240).optional(),
  status: TodoStatusSchema,
  priority: TodoPrioritySchema.default('normal'),
  dueAt: z.string().datetime().nullable().default(null),
  sourceLabel: z.string().trim().min(1).max(60),
  deepLink: z.object({
    appId: AppIdSchema,
    route: SafeRelativeRouteSchema,
  }),
  updatedAt: z.string().datetime(),
});
export type TodoItem = z.infer<typeof TodoItemSchema>;

export const TodoProviderDescriptorSchema = z.object({
  id: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
  appId: AppIdSchema,
  label: z.string().trim().min(1).max(60),
  status: z.enum(['ok', 'degraded']),
  errorMessage: z.string().max(160).optional(),
});
export type TodoProviderDescriptor = z.infer<typeof TodoProviderDescriptorSchema>;

export const TodoListQuerySchema = z.object({
  status: z.enum(['open', 'all']).default('open'),
  appId: AppIdSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});
export type TodoListQuery = z.infer<typeof TodoListQuerySchema>;

export const TodoListResponseSchema = z.object({
  items: z.array(TodoItemSchema),
  providers: z.array(TodoProviderDescriptorSchema),
  fetchedAt: z.string().datetime(),
});
export type TodoListResponse = z.infer<typeof TodoListResponseSchema>;
