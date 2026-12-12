import { z } from 'zod';
import {
  AppCapabilitySchema,
  AppManifestSchema,
  AppWindowConfigSchema,
  SafeOriginSchema,
  type AppCapability,
  type AppManifest,
} from '@swhi/system-contracts';

/** Mirrors @swhi/app-factory-contracts GeneratedAppIdSchema without importing Factory contracts. */
export const FactoryGeneratedAppIdSchema = z
  .string()
  .min(20)
  .max(64)
  .regex(
    /^factory\.generated\.[a-z0-9][a-z0-9._-]{2,40}$/,
    'Generated app ids must live in the factory.generated.* namespace'
  );
export type FactoryGeneratedAppId = z.infer<typeof FactoryGeneratedAppIdSchema>;

export const FactoryPreviewAppIdSchema = z
  .string()
  .min(20)
  .max(64)
  .regex(
    /^factory\.preview\.[a-z0-9]{8,40}$/,
    'Preview app ids must live in the factory.preview.* namespace'
  );

export const FACTORY_PREVIEW_CAPABILITIES = new Set<AppCapability>(['theme:read', 'window:title']);

export const FactoryOperationIdSchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/, 'operationId must be an opaque ASCII token');

export const FactoryPublishRequestSchema = z
  .object({
    appId: FactoryGeneratedAppIdSchema,
    manifest: AppManifestSchema,
    enabled: z.boolean(),
    userId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    operationId: FactoryOperationIdSchema,
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.manifest.id !== value.appId) {
      ctx.addIssue({
        code: 'custom',
        path: ['manifest', 'id'],
        message: 'appId must match manifest.id',
      });
    }
  });
export type FactoryPublishRequest = z.infer<typeof FactoryPublishRequestSchema>;

export const FactoryUnpublishRequestSchema = z
  .object({
    appId: FactoryGeneratedAppIdSchema,
    userId: z.string().uuid(),
    expectedRevision: z.number().int().min(0),
    operationId: FactoryOperationIdSchema,
  })
  .strict();
export type FactoryUnpublishRequest = z.infer<typeof FactoryUnpublishRequestSchema>;

const FactoryEntrySchema = z
  .string()
  .min(1)
  .max(2048)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Entry must be an http(s) URL');

/**
 * Minimal local mirror of the Factory PreviewDescriptor wire shape. Platform API
 * must not import @swhi/app-factory-contracts; every field the Host relies on is
 * validated again here and by the Host's own local schema.
 */
export const FactoryPreviewDescriptorSchema = z
  .object({
    previewId: z.string().uuid(),
    creationId: z.string().uuid(),
    versionId: z.string().uuid(),
    appId: FactoryPreviewAppIdSchema,
    title: z.string().min(1).max(80),
    version: z.string().regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/),
    stage: z.enum(['prototype', 'release']).optional(),
    status: z.enum(['ready', 'expired', 'revoked']),
    origin: SafeOriginSchema,
    entry: FactoryEntrySchema,
    capabilities: z.array(AppCapabilitySchema).max(4),
    window: AppWindowConfigSchema,
    trustMode: z.literal('trusted_internal'),
    artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.iso.datetime(),
  })
  .strict();
export type FactoryPreviewDescriptor = z.infer<typeof FactoryPreviewDescriptorSchema>;

export const FactoryAccessTicketResponseSchema = z
  .object({
    ticket: z.string().min(32).max(4096),
    entry: FactoryEntrySchema,
  })
  .strict();
export type FactoryAccessTicketResponse = z.infer<typeof FactoryAccessTicketResponseSchema>;

export interface FactoryManifestValidation {
  ok: boolean;
  code: string;
  message: string;
}

/**
 * Trusted-publisher semantic checks beyond AppManifestSchema: Factory namespace,
 * minimal capabilities, a single pre-allocated origin, and no testing apps.
 */
export function validateFactoryManifest(
  appId: string,
  manifest: AppManifest,
  allowedAppOrigins: readonly string[]
): FactoryManifestValidation {
  if (manifest.id !== appId) {
    return { ok: false, code: 'ID_MISMATCH', message: 'Path appId must match manifest.id' };
  }
  if (manifest.trustMode !== 'trusted_internal') {
    return {
      ok: false,
      code: 'UNSUPPORTED_TRUST_MODE',
      message: 'Generated apps must use trustMode "trusted_internal"',
    };
  }
  if (manifest.category === 'testing') {
    return {
      ok: false,
      code: 'TESTING_APP_FORBIDDEN',
      message: 'Generated apps cannot be registered with category "testing"',
    };
  }
  const disallowedCapability = manifest.capabilities.find(
    (capability) => !FACTORY_PREVIEW_CAPABILITIES.has(capability)
  );
  if (disallowedCapability) {
    return {
      ok: false,
      code: 'CAPABILITY_NOT_ALLOWED',
      message: `Capability "${disallowedCapability}" is not allowed for generated apps`,
    };
  }
  if (manifest.allowedOrigins.length !== 1) {
    return {
      ok: false,
      code: 'ORIGIN_POLICY_VIOLATION',
      message: 'Generated app manifests must declare exactly one assigned origin',
    };
  }
  const assignedOrigin = manifest.allowedOrigins[0]!;
  try {
    if (new URL(manifest.entry).origin !== assignedOrigin) {
      return {
        ok: false,
        code: 'ORIGIN_POLICY_VIOLATION',
        message: 'Manifest entry origin must equal the single assigned origin',
      };
    }
  } catch {
    return { ok: false, code: 'ORIGIN_POLICY_VIOLATION', message: 'Manifest entry URL is invalid' };
  }
  if (allowedAppOrigins.length > 0 && !allowedAppOrigins.includes(assignedOrigin)) {
    return {
      ok: false,
      code: 'ORIGIN_NOT_ALLOWLISTED',
      message: 'Assigned origin is not in platform ALLOWED_APP_ORIGINS',
    };
  }
  return { ok: true, code: 'OK', message: 'ok' };
}

export type PreviewDescriptorAssessment = 'ok' | 'unavailable' | 'invalid';

/**
 * Classifies a BFF preview descriptor: structurally wrong responses map to 502,
 * while a known-but-expired/revoked preview maps to 404 (no existence leak).
 */
export function assessPreviewDescriptor(
  descriptor: FactoryPreviewDescriptor,
  previewId: string,
  now = Date.now()
): PreviewDescriptorAssessment {
  if (descriptor.previewId !== previewId) return 'invalid';
  try {
    if (new URL(descriptor.entry).origin !== descriptor.origin) return 'invalid';
  } catch {
    return 'invalid';
  }
  if (
    !descriptor.capabilities.every((capability) =>
      FACTORY_PREVIEW_CAPABILITIES.has(capability)
    )
  ) {
    return 'invalid';
  }
  if (descriptor.status !== 'ready' || new Date(descriptor.expiresAt).getTime() <= now) {
    return 'unavailable';
  }
  return 'ok';
}
