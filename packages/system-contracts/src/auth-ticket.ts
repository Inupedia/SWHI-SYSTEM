import { z } from 'zod';
import { AppCapabilitySchema, AppIdSchema, SafeOriginSchema } from './app.js';

/**
 * P0-02: Server-to-server single-use Launch Assertion Ticket contracts (ADR-011).
 *
 * Security invariants:
 * - Business backends MUST NEVER trust SDK `session.getUserSummary()` as auth proof.
 * - Platform Session cookies/tokens MUST NEVER be forwarded to iframes.
 * - Tickets are single-use, short-lived (<= 30s), bound to (userId, sessionId, appId, audienceOrigin),
 *   and redeemable ONLY server-to-server by the target business backend with an internal service secret.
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
    displayName: z.string().min(1).max(80),
    roles: z.array(z.string()),
  }),
  appId: AppIdSchema,
  audienceOrigin: SafeOriginSchema,
  grantedCapabilities: z.array(AppCapabilitySchema),
  sessionExpiresAt: z.string().datetime(),
});
export type RedeemLaunchTicketResponse = z.infer<typeof RedeemLaunchTicketResponseSchema>;
