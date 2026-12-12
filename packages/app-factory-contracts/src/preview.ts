import { z } from 'zod';
import {
  AppOriginSchema,
  CreationIdSchema,
  PreviewAppIdSchema,
  PreviewIdSchema,
  SemverSchema,
  Sha256Schema,
  VersionIdSchema,
} from './ids.js';
import { AppCapabilitySchema, AppWindowConfigSchema } from '@swhi/system-contracts';

export const PREVIEW_STAGES = ['prototype', 'release'] as const;
export const PreviewStageSchema = z.enum(PREVIEW_STAGES);
export type PreviewStage = z.infer<typeof PreviewStageSchema>;

export const PREVIEW_STATUSES = ['ready', 'expired', 'revoked'] as const;
export const PreviewStatusSchema = z.enum(PREVIEW_STATUSES);
export type PreviewStatus = z.infer<typeof PreviewStatusSchema>;

/**
 * A trusted deployment descriptor for one preview candidate. The browser only
 * receives opaque ids; this shape is minted server-side and delivered through
 * the authenticated Host path.
 */
export const PreviewDescriptorSchema = z.object({
  previewId: PreviewIdSchema,
  creationId: CreationIdSchema,
  versionId: VersionIdSchema,
  appId: PreviewAppIdSchema,
  title: z.string().min(1).max(80),
  version: SemverSchema,
  status: PreviewStatusSchema,
  origin: AppOriginSchema,
  /** Access-granted bootstrap URL. The one-time grant lives in the fragment. */
  entry: z.string().max(2048),
  capabilities: z.array(AppCapabilitySchema).max(4),
  window: AppWindowConfigSchema,
  trustMode: z.literal('trusted_internal'),
  artifactSha256: Sha256Schema,
  stage: PreviewStageSchema.optional(),
  expiresAt: z.iso.datetime(),
});
export type PreviewDescriptor = z.infer<typeof PreviewDescriptorSchema>;

/** Server-to-server payload from Platform API to the Factory BFF. */
export const InternalPreviewDescriptorRequestSchema = z
  .object({
    userId: z.string().min(1).max(64),
    userLogin: z.string().min(1).max(120),
  })
  .strict();
export type InternalPreviewDescriptorRequest = z.infer<
  typeof InternalPreviewDescriptorRequestSchema
>;

export const PreviewResponseSchema = z.object({
  previewId: PreviewIdSchema,
  versionId: VersionIdSchema,
  status: PreviewStatusSchema,
  stage: PreviewStageSchema.optional(),
  expiresAt: z.iso.datetime(),
});
export type PreviewResponse = z.infer<typeof PreviewResponseSchema>;

/**
 * Signed access ticket consumed by the static artifact gateway. The wire form is
 * `base64url(payload).base64url(hmac)`, exchanged for a host-only gateway Cookie.
 */
export const GatewayTicketPayloadSchema = z.object({
  v: z.literal(1),
  mode: z.enum(['release', 'preview']),
  appId: z.string().min(2).max(64),
  origin: AppOriginSchema,
  version: SemverSchema,
  userId: z.string().min(1).max(64),
  /** Absolute expiry, epoch milliseconds. */
  exp: z.number().int().positive(),
  nonce: z.string().min(16).max(64),
});
export type GatewayTicketPayload = z.infer<typeof GatewayTicketPayloadSchema>;

export const GatewayAccessRequestSchema = z
  .object({ ticket: z.string().min(40).max(4096) })
  .strict();
export type GatewayAccessRequest = z.infer<typeof GatewayAccessRequestSchema>;

export const GatewayActivationResultSchema = z.object({
  ok: z.boolean(),
  redirect: z.string().max(1024).optional(),
});
export type GatewayActivationResult = z.infer<typeof GatewayActivationResultSchema>;
