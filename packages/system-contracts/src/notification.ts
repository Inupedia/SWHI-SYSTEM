import { z } from 'zod';
import { AppIdSchema, SafeRelativeRouteSchema } from './app.js';

export const NotificationSourceTypeSchema = z.enum(['system', 'app', 'user']);
export type NotificationSourceType = z.infer<typeof NotificationSourceTypeSchema>;

export const NotificationActionSchema = z.object({
  kind: z.literal('open-app'),
  appId: AppIdSchema,
  route: SafeRelativeRouteSchema.default('/'),
  label: z.string().trim().min(1).max(32).default('打开'),
});
export type NotificationAction = z.infer<typeof NotificationActionSchema>;

export const NotificationItemSchema = z.object({
  id: z.string().uuid(),
  sourceType: NotificationSourceTypeSchema,
  sourceAppId: AppIdSchema.nullable(),
  sourceLabel: z.string().min(1).max(64),
  title: z.string().min(1).max(80),
  body: z.string().min(1).max(280),
  action: NotificationActionSchema.nullable(),
  createdAt: z.string().datetime(),
  readAt: z.string().datetime().nullable(),
});
export type NotificationItem = z.infer<typeof NotificationItemSchema>;

export const CreateNotificationRequestSchema = z.object({
  sourceAppId: AppIdSchema.optional(),
  title: z.string().trim().min(1).max(80),
  body: z.string().trim().min(1).max(280),
  action: NotificationActionSchema.optional(),
});
export type CreateNotificationRequest = z.infer<typeof CreateNotificationRequestSchema>;

export const PatchNotificationRequestSchema = z.object({
  read: z.boolean(),
});
export type PatchNotificationRequest = z.infer<typeof PatchNotificationRequestSchema>;

export const NotificationsListResponseSchema = z.object({
  items: z.array(NotificationItemSchema),
  unreadCount: z.number().int().min(0),
  nextCursor: z.string().nullable(),
});
export type NotificationsListResponse = z.infer<typeof NotificationsListResponseSchema>;
