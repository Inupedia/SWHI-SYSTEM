import { z } from 'zod';
import { AppCapabilitySchema, AppIdSchema, AppManifestSchema, GrantedAppSchema, isAppWidgetId } from './app.js';
import { UserAvatarSpecSchema } from './avatar.js';
import { UserRoleSchema, UserStatusSchema, UserSummarySchema } from './session.js';

export const ApiErrorEnvelopeSchema = z.object({
  error: z.object({
    code: z.string().min(1).max(64),
    message: z.string().min(1).max(400),
    requestId: z.string().min(1).max(128),
    retryable: z.boolean().optional(),
    fieldErrors: z.record(z.string(), z.array(z.string())).optional(),
  }),
});
export type ApiErrorEnvelope = z.infer<typeof ApiErrorEnvelopeSchema>;

export const HealthResponseSchema = z.object({
  status: z.enum(['ok', 'degraded', 'error']),
  timestamp: z.string().datetime(),
});
export type HealthResponse = z.infer<typeof HealthResponseSchema>;

export const MyAppsResponseSchema = z.object({
  apps: z.array(GrantedAppSchema),
});
export type MyAppsResponse = z.infer<typeof MyAppsResponseSchema>;

export const AdminCreateUserRequestSchema = z.object({
  login: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^[a-z][a-z0-9._-]{2,63}$/, 'Login must be 3-64 chars [a-z0-9._-] starting with letter'),
  displayName: z.string().trim().min(1).max(80),
  password: z.string().min(12).max(256),
  roles: z.array(UserRoleSchema).min(1).default(['employee']),
});
export type AdminCreateUserRequest = z.infer<typeof AdminCreateUserRequestSchema>;

export const AdminUpdateUserRequestSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  status: UserStatusSchema.optional(),
  password: z.string().min(12).max(256).optional(),
  roles: z.array(UserRoleSchema).min(1).optional(),
});
export type AdminUpdateUserRequest = z.infer<typeof AdminUpdateUserRequestSchema>;

export const AdminUpsertAppRequestSchema = z.object({
  manifest: AppManifestSchema,
  enabled: z.boolean().default(true),
}).superRefine(({ manifest }, ctx) => {
  const ids = new Set<string>();
  manifest.widgets.forEach((widget, index) => {
    if (!isAppWidgetId(manifest.id, widget.id) || ids.has(widget.id)) {
      ctx.addIssue({
        code: 'custom',
        path: ['manifest', 'widgets', index, 'id'],
        message: 'Widget ID must be unique and use <appId>.<name> with a dot-free local name',
      });
    }
    ids.add(widget.id);
  });
});
export type AdminUpsertAppRequest = z.infer<typeof AdminUpsertAppRequestSchema>;

export const AdminGrantAppRequestSchema = z.object({
  userId: z.string().uuid(),
  appId: AppIdSchema,
  allowedCapabilities: z.array(AppCapabilitySchema).default([]),
});
export type AdminGrantAppRequest = z.infer<typeof AdminGrantAppRequestSchema>;

export const AdminRevokeAppRequestSchema = z.object({
  userId: z.string().uuid(),
  appId: AppIdSchema,
});
export type AdminRevokeAppRequest = z.infer<typeof AdminRevokeAppRequestSchema>;

export const AdminUsersListResponseSchema = z.object({
  users: z.array(UserSummarySchema),
});

export const UpdateMyAvatarRequestSchema = z.object({
  avatar: UserAvatarSpecSchema,
});
export type UpdateMyAvatarRequest = z.infer<typeof UpdateMyAvatarRequestSchema>;

export const UpdateMyAvatarResponseSchema = z.object({
  user: UserSummarySchema,
});

export const AvatarLookupRequestSchema = z.object({
  login: z.string().trim().min(1).max(128),
});
export type AvatarLookupRequest = z.infer<typeof AvatarLookupRequestSchema>;

export const AvatarLookupResponseSchema = z.object({
  avatar: UserAvatarSpecSchema.nullable(),
});
export type AvatarLookupResponse = z.infer<typeof AvatarLookupResponseSchema>;
export type UpdateMyAvatarResponse = z.infer<typeof UpdateMyAvatarResponseSchema>;
