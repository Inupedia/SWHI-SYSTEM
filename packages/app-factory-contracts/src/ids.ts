import { z } from 'zod';

/** First-party SWHI application that hosts App Factory. */
export const FACTORY_APP_ID = 'factory.workspace' as const;

/** Stable namespace owned by the trusted publisher. Users can never choose an id. */
export const GENERATED_APP_ID_PREFIX = 'factory.generated.' as const;
export const PREVIEW_APP_ID_PREFIX = 'factory.preview.' as const;

export const FactoryAppIdSchema = z.literal(FACTORY_APP_ID);

export const GeneratedAppIdSchema = z
  .string()
  .min(20)
  .max(64)
  .regex(
    /^factory\.generated\.[a-z0-9][a-z0-9._-]{2,40}$/,
    'Generated app ids must live in the factory.generated.* namespace'
  );

export const PreviewAppIdSchema = z
  .string()
  .min(20)
  .max(64)
  .regex(
    /^factory\.preview\.[a-z0-9]{8,40}$/,
    'Preview app ids must live in the factory.preview.* namespace'
  );

export const CreationIdSchema = z.uuid();
export const JobIdSchema = z.uuid();
export const ArtifactIdSchema = z.uuid();
export const VersionIdSchema = z.uuid();
export const ReleaseIdSchema = z.uuid();
export const OperationIdSchema = z.uuid();
export const PreviewIdSchema = z.uuid();
export const EvidenceIdSchema = z.uuid();

export type CreationId = z.infer<typeof CreationIdSchema>;
export type JobId = z.infer<typeof JobIdSchema>;
export type ArtifactId = z.infer<typeof ArtifactIdSchema>;
export type VersionId = z.infer<typeof VersionIdSchema>;
export type ReleaseId = z.infer<typeof ReleaseIdSchema>;
export type OperationId = z.infer<typeof OperationIdSchema>;
export type PreviewId = z.infer<typeof PreviewIdSchema>;

export const Sha256Schema = z.string().regex(/^[a-f0-9]{64}$/);
export type Sha256 = z.infer<typeof Sha256Schema>;

export const IdempotencyKeySchema = z
  .string()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/, 'Idempotency keys are opaque ASCII tokens');

export const SemverSchema = z
  .string()
  .regex(/^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/, 'Version must be semver');

/** Stable per-app official origin. Never shared between apps. */
export const AppOriginSchema = z
  .string()
  .max(256)
  .refine((value) => {
    try {
      const url = new URL(value);
      return (
        (url.protocol === 'http:' || url.protocol === 'https:') &&
        url.origin === value &&
        url.pathname === '/' &&
        url.search === '' &&
        url.hash === ''
      );
    } catch {
      return false;
    }
  }, 'Must be a canonical http(s) origin');
