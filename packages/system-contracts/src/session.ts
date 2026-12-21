import { z } from 'zod';
import { UserAvatarSpecSchema } from './avatar.js';

export const UserRoleSchema = z.enum(['platform_admin', 'employee']);
export type UserRole = z.infer<typeof UserRoleSchema>;

export const UserStatusSchema = z.enum(['active', 'disabled']);
export type UserStatus = z.infer<typeof UserStatusSchema>;

export const UserSummarySchema = z.object({
  id: z.string().uuid(),
  enterpriseLogin: z.string().min(1).max(64).optional(),
  login: z.string().min(2).max(64),
  displayName: z.string().min(1).max(80),
  roles: z.array(UserRoleSchema),
  status: UserStatusSchema,
  avatar: UserAvatarSpecSchema.nullable().optional(),
  avatarRevision: z.number().int().nonnegative().optional(),
});
export type UserSummary = z.infer<typeof UserSummarySchema>;

export const SessionStatusSchema = z.enum(['authenticated', 'locked', 'unauthenticated']);
export type SessionStatus = z.infer<typeof SessionStatusSchema>;

export const SessionInfoSchema = z.object({
  status: SessionStatusSchema,
  user: UserSummarySchema.nullable(),
  expiresAt: z.string().datetime().nullable(),
  lockedAt: z.string().datetime().nullable(),
  csrfToken: z.string().min(16).nullable(),
  serverTime: z.string().datetime(),
  timezone: z.string().default('Asia/Shanghai'),
});
export type SessionInfo = z.infer<typeof SessionInfoSchema>;

export const LoginRequestSchema = z.object({
  login: z.string().trim().min(2).max(64),
  password: z.string().min(1).max(256),
});
export type LoginRequest = z.infer<typeof LoginRequestSchema>;

export const UnlockRequestSchema = z.object({
  password: z.string().min(1).max(256),
});
export type UnlockRequest = z.infer<typeof UnlockRequestSchema>;
