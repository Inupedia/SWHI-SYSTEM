import {
  AdminCreateUserRequestSchema,
  AdminGrantAppRequestSchema,
  AdminRevokeAppRequestSchema,
  AdminUpdateUserRequestSchema,
  AdminUpsertAppRequestSchema,
  AdminUsersListResponseSchema,
  ApiErrorEnvelopeSchema,
  AppIdSchema,
  AppManifestSchema,
  AvatarLookupRequestSchema,
  AvatarLookupResponseSchema,
  BusinessSessionStatusRequestSchema,
  BusinessSessionStatusResponseSchema,
  BusinessSessionUpstreamTokenRequestSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  CreateLaunchTicketResponseSchema,
  CreateNotificationRequestSchema,
  HealthResponseSchema,
  LoginRequestSchema,
  MyAppsResponseSchema,
  NotificationItemSchema,
  NotificationsListResponseSchema,
  PatchNotificationRequestSchema,
  RedeemLaunchTicketRequestSchema,
  RedeemLaunchTicketResponseSchema,
  SessionInfoSchema,
  TodoListQuerySchema,
  TodoListResponseSchema,
  UnlockRequestSchema,
  UpdateMyAvatarRequestSchema,
  UpdateMyAvatarResponseSchema,
  UpdatePreferencesRequestSchema,
  UserPreferencesEnvelopeSchema,
  UserSummarySchema,
  WidgetCatalogResponseSchema,
  WidgetDataQuerySchema,
  WidgetDataSchema,
  WidgetIdSchema,
} from '@swhi/system-contracts';
import { z } from 'zod';
import {
  FactoryAccessTicketResponseSchema,
  FactoryGeneratedAppIdSchema,
  FactoryOperationIdSchema,
  FactoryPreviewDescriptorSchema,
  FactoryPublishRequestSchema,
  FactoryUnpublishRequestSchema,
} from './app-factory/factory-schemas.js';

export {
  AdminCreateUserRequestSchema,
  AdminGrantAppRequestSchema,
  AdminRevokeAppRequestSchema,
  AdminUpdateUserRequestSchema,
  AdminUpsertAppRequestSchema,
  AdminUsersListResponseSchema,
  ApiErrorEnvelopeSchema,
  AppIdSchema,
  AppManifestSchema,
  AvatarLookupRequestSchema,
  AvatarLookupResponseSchema,
  BusinessSessionStatusRequestSchema,
  BusinessSessionStatusResponseSchema,
  BusinessSessionUpstreamTokenRequestSchema,
  BusinessSessionUpstreamTokenResponseSchema,
  CreateLaunchTicketResponseSchema,
  CreateNotificationRequestSchema,
  FactoryAccessTicketResponseSchema,
  FactoryGeneratedAppIdSchema,
  FactoryOperationIdSchema,
  FactoryPreviewDescriptorSchema,
  FactoryPublishRequestSchema,
  FactoryUnpublishRequestSchema,
  HealthResponseSchema,
  LoginRequestSchema,
  MyAppsResponseSchema,
  NotificationItemSchema,
  NotificationsListResponseSchema,
  PatchNotificationRequestSchema,
  RedeemLaunchTicketRequestSchema,
  RedeemLaunchTicketResponseSchema,
  SessionInfoSchema,
  TodoListQuerySchema,
  TodoListResponseSchema,
  UnlockRequestSchema,
  UpdateMyAvatarRequestSchema,
  UpdateMyAvatarResponseSchema,
  UpdatePreferencesRequestSchema,
  UserPreferencesEnvelopeSchema,
  UserSummarySchema,
  WidgetCatalogResponseSchema,
  WidgetDataQuerySchema,
  WidgetDataSchema,
  WidgetIdSchema,
};

export const OkResponseSchema = z.object({
  ok: z.literal(true),
});

export const ChangePasswordRequestSchema = z
  .object({
    currentPassword: z.string().min(1, '请填写当前密码').max(256),
    newPassword: z
      .string()
      .min(8, '新密码长度需在 8 至 128 位之间')
      .max(128, '新密码长度需在 8 至 128 位之间'),
  })
  .superRefine((data, ctx) => {
    if (data.newPassword === data.currentPassword) {
      ctx.addIssue({
        code: 'custom',
        path: ['newPassword'],
        message: '新密码不能与当前密码相同',
      });
    }
  });

export const AppIdParamsSchema = z.object({
  appId: AppIdSchema,
});

export const UuidIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export const WidgetIdParamsSchema = z.object({
  widgetId: WidgetIdSchema,
});

export const PreviewIdParamsSchema = z.object({
  previewId: z.string().uuid(),
});

export const FactoryGeneratedAppIdParamsSchema = z.object({
  appId: FactoryGeneratedAppIdSchema,
});

export const MyAppsQuerySchema = z.object({
  refresh: z.enum(['0', '1']).optional(),
});

export const AdminAppSummarySchema = z.object({
  id: AppIdSchema,
  manifest: AppManifestSchema,
  enabled: z.boolean(),
  revision: z.number().int().min(1),
  updatedAt: z.string().datetime(),
});

export const AdminAppsListResponseSchema = z.object({
  apps: z.array(AdminAppSummarySchema),
});

export const AdminUpsertAppResponseSchema = z.object({
  id: AppIdSchema,
  manifest: AppManifestSchema,
  enabled: z.boolean(),
  revision: z.number().int().min(1),
});

export const RevisionConflictErrorSchema = ApiErrorEnvelopeSchema.extend({
  currentRevision: z.number().int().min(0),
});

export const NotificationsListQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.string().datetime().optional(),
  unreadOnly: z.enum(['true', 'false']).optional(),
});

export const PatchNotificationResponseSchema = z.object({
  id: z.string().uuid(),
  readAt: z.string().datetime().nullable(),
});

export const MarkAllNotificationsReadResponseSchema = z.object({
  updatedCount: z.number().int().min(0),
});

export const DeleteNotificationResponseSchema = z.object({
  id: z.string().uuid(),
  deleted: z.literal(true),
});

export const WidgetDataTypedResponseSchema = z.object({
  widgetId: WidgetIdSchema,
  source: z.union([z.literal('system'), AppIdSchema]),
  data: WidgetDataSchema,
});

export const FactoryPublishResultSchema = z.object({
  appId: FactoryGeneratedAppIdSchema,
  revision: z.number().int().min(1),
  operationId: FactoryOperationIdSchema,
  idempotent: z.boolean(),
});

export const FactoryUnpublishResultSchema = FactoryPublishResultSchema.extend({
  enabled: z.literal(false),
});

export const FactoryPublishConflictErrorSchema = ApiErrorEnvelopeSchema.extend({
  currentRevision: z.number().int().min(0).optional(),
});

export const FactoryOperationLookupParamsSchema = z.object({
  operationId: FactoryOperationIdSchema,
});

export const FactoryOperationLookupQuerySchema = z.object({
  appId: z.string().trim().min(1).max(64).optional(),
});

export const FactoryOperationLookupResponseSchema = z.object({
  found: z.boolean(),
  operation: z
    .object({
      operationId: FactoryOperationIdSchema,
      action: z.enum(['publish', 'unpublish']),
      appId: z.string().min(1).max(64),
      userId: z.string().uuid(),
      revision: z.number().int().min(1),
    })
    .nullable(),
  app: z
    .object({
      appId: z.string().min(1).max(64),
      enabled: z.boolean(),
      revision: z.number().int().min(1),
    })
    .nullable(),
});
