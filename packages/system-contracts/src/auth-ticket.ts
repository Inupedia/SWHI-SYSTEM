import { z } from 'zod';
import { AppCapabilitySchema, AppIdSchema, PermissionCodeSchema, SafeOriginSchema } from './app.js';
import { UserAvatarSpecSchema } from './avatar.js';

/**
 * P0-02: Server-to-server single-use Launch Assertion Ticket contracts (ADR-011).
 *
 * Security invariants:
 * - Business backends MUST NEVER trust SDK `session.getUserSummary()` as auth proof.
 * - Platform Session cookies/tokens MUST NEVER be forwarded to iframes.
 * - Tickets are single-use, short-lived (<= 30s), bound to (userId, sessionId, appId, audienceOrigin),
 *   and redeemable ONLY server-to-server by the backend credential for that app and origin.
 */
export const CreateLaunchTicketResponseSchema = z.object({
  ticket: z.string().min(32).max(128),
  appId: AppIdSchema,
  audienceOrigin: SafeOriginSchema,
  expiresAt: z.string().datetime(),
});
export type CreateLaunchTicketResponse = z.infer<typeof CreateLaunchTicketResponseSchema>;

export const RedeemLaunchTicketRequestSchema = z.object({
  ticket: z.string().min(32).max(128),
  appId: AppIdSchema,
  audienceOrigin: SafeOriginSchema,
});
export type RedeemLaunchTicketRequest = z.infer<typeof RedeemLaunchTicketRequestSchema>;

export const RedeemLaunchTicketResponseSchema = z.object({
  verified: z.literal(true),
  user: z.object({
    id: z.string().uuid(),
    login: z.string().min(1).max(64),
    enterpriseLogin: z.string().trim().min(1).max(128).optional(),
    displayName: z.string().min(1).max(80),
    roles: z.array(z.string()),
    enterpriseRoles: z.array(z.string().trim().min(1).max(120)).max(64).optional(),
    deptId: z.string().trim().min(1).max(128).nullable().optional(),
    deptName: z.string().trim().min(1).max(160).nullable().optional(),
    avatar: UserAvatarSpecSchema.nullable().optional(),
    avatarRevision: z.number().int().nonnegative().optional(),
  }),
  appId: AppIdSchema,
  audienceOrigin: SafeOriginSchema,
  grantedCapabilities: z.array(AppCapabilitySchema),
  grantedPermissions: z.array(PermissionCodeSchema).optional(),
  businessSessionId: z.string().uuid(),
  sessionExpiresAt: z.string().datetime(),
});
export type RedeemLaunchTicketResponse = z.infer<typeof RedeemLaunchTicketResponseSchema>;

export const BusinessSessionStatusRequestSchema = z.object({
  businessSessionId: z.string().uuid(),
});
export type BusinessSessionStatusRequest = z.infer<typeof BusinessSessionStatusRequestSchema>;

export const BusinessSessionStatusResponseSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('active'), expiresAt: z.string().datetime() }),
  z.object({ status: z.literal('locked'), expiresAt: z.string().datetime() }),
  z.object({ status: z.literal('inactive') }),
]);
export type BusinessSessionStatusResponse = z.infer<typeof BusinessSessionStatusResponseSchema>;

export const BusinessSessionUpstreamTokenRequestSchema = z.object({
  businessSessionId: z.string().uuid(),
});
export type BusinessSessionUpstreamTokenRequest = z.infer<
  typeof BusinessSessionUpstreamTokenRequestSchema
>;

export const UserUpstreamTokenRequestSchema = z.object({
  userId: z.string().uuid(),
});
export type UserUpstreamTokenRequest = z.infer<typeof UserUpstreamTokenRequestSchema>;

export const BusinessSessionUpstreamTokenResponseSchema = z.object({
  accessToken: z.string().min(1).max(16384),
  expiresAt: z.string().datetime(),
  enterpriseRealm: z.string().min(1).max(256),
});
export type BusinessSessionUpstreamTokenResponse = z.infer<
  typeof BusinessSessionUpstreamTokenResponseSchema
>;
