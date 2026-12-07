import { z } from 'zod';

const SAFE_ID_REGEX = /^[a-z][a-z0-9._-]{1,63}$/;
const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;

export const AppIdSchema = z
  .string()
  .regex(SAFE_ID_REGEX, 'AppId must start with lowercase letter and contain only [a-z0-9._-], 2-64 chars');

export type AppId = z.infer<typeof AppIdSchema>;

export const InstanceIdSchema = z.string().min(4).max(128);
export type InstanceId = z.infer<typeof InstanceIdSchema>;

export const AppCapabilitySchema = z.enum([
  'window:title',
  'window:control',
  'theme:read',
  'notification:create',
  'context:write',
  'navigation:receive',
  'session:summary',
]);
export type AppCapability = z.infer<typeof AppCapabilitySchema>;

export const AppCategorySchema = z.enum([
  'productivity',
  'engineering',
  'operations',
  'analytics',
  'communication',
  'utilities',
  'testing',
]);
export type AppCategory = z.infer<typeof AppCategorySchema>;

export const SafeRelativeRouteSchema = z
  .string()
  .min(1)
  .max(512)
  .refine((val) => val.startsWith('/'), 'Route must start with /')
  .refine((val) => !val.startsWith('//'), 'Protocol-relative routes are forbidden')
  .refine((val) => !val.includes('..'), 'Path traversal in route is forbidden')
  .refine((val) => !/[\r\n\0]/.test(val), 'Control characters in route are forbidden')
  .refine((val) => !/javascript:|data:|vbscript:/i.test(val), 'Unsafe scheme in route is forbidden');

export const SafeOriginSchema = z
  .string()
  .max(256)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return (
        (parsed.protocol === 'https:' || parsed.protocol === 'http:') &&
        parsed.origin === val &&
        parsed.pathname === '/' &&
        parsed.search === '' &&
        parsed.hash === ''
      );
    } catch {
      return false;
    }
  }, 'Must be a canonical http(s) origin without trailing slash or path');

export const SafeEntryUrlSchema = z
  .string()
  .max(1024)
  .refine((val) => {
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Entry URL must be a valid http(s) URL');

export const SafeIconSchema = z
  .string()
  .min(1)
  .max(256)
  .refine((val) => {
    if (val.startsWith('icon:')) return /^icon:[a-z0-9-]+$/.test(val);
    if (val.startsWith('/')) {
      return !val.startsWith('//') && !val.includes('..') && !/[\r\n\0]/.test(val);
    }
    try {
      const parsed = new URL(val);
      return parsed.protocol === 'https:' || parsed.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Icon must be a built-in icon token (icon:<name>), relative asset path, or http(s) URL');

export const AppWindowConfigSchema = z.object({
  defaultMode: z.enum(['normal', 'maximized']).default('normal'),
  defaultWidth: z.number().int().min(320).max(3840).default(960),
  defaultHeight: z.number().int().min(240).max(2160).default(640),
  minWidth: z.number().int().min(320).max(1920).default(480),
  minHeight: z.number().int().min(240).max(1200).default(320),
  singleton: z.boolean().default(true),
  resizable: z.boolean().default(true),
  maximizable: z.boolean().default(true),
});
export type AppWindowConfig = z.infer<typeof AppWindowConfigSchema>;

export const AppSandboxPolicySchema = z.object({
  allowSameOrigin: z.boolean().default(false),
  allowForms: z.boolean().default(true),
});
export type AppSandboxPolicy = z.infer<typeof AppSandboxPolicySchema>;

export const AppManifestSchema = z
  .object({
    schemaVersion: z.literal(1),
    id: AppIdSchema,
    version: z.string().regex(SEMVER_REGEX, 'Version must be semver (e.g. 1.0.0)'),
    name: z.string().trim().min(1).max(80),
    description: z.string().trim().max(300).default(''),
    aliases: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
    icon: SafeIconSchema,
    accentColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(),
    category: AppCategorySchema.default('productivity'),
    entry: SafeEntryUrlSchema,
    allowedOrigins: z.array(SafeOriginSchema).min(1).max(8),
    defaultRoute: SafeRelativeRouteSchema.default('/'),
    window: AppWindowConfigSchema.prefault({}),
    sandbox: AppSandboxPolicySchema.prefault({}),
    capabilities: z.array(AppCapabilitySchema).max(16).default([]),
    sdkVersion: z
      .object({
        min: z.number().int().min(1).max(1),
        max: z.number().int().min(1).max(1),
      })
      .refine((v) => v.min <= v.max, 'sdkVersion.min must be <= sdkVersion.max'),
  })
  .refine(
    (manifest) => {
      try {
        const entryOrigin = new URL(manifest.entry).origin;
        return manifest.allowedOrigins.includes(entryOrigin);
      } catch {
        return false;
      }
    },
    { message: 'Manifest entry origin must be included in allowedOrigins', path: ['allowedOrigins'] }
  );

export type AppManifest = z.infer<typeof AppManifestSchema>;

export const GrantedAppSchema = z.object({
  manifest: AppManifestSchema,
  grantedCapabilities: z.array(AppCapabilitySchema),
  enabled: z.boolean(),
  revision: z.number().int().min(1),
});
export type GrantedApp = z.infer<typeof GrantedAppSchema>;

export const AppInstanceStatusSchema = z.enum(['starting', 'running', 'stopping', 'failed']);
export type AppInstanceStatus = z.infer<typeof AppInstanceStatusSchema>;

export const AppInstanceSchema = z.object({
  id: InstanceIdSchema,
  appId: AppIdSchema,
  status: AppInstanceStatusSchema,
  startedAt: z.number().int(),
  errorCode: z.string().optional(),
  errorMessage: z.string().optional(),
});
export type AppInstance = z.infer<typeof AppInstanceSchema>;
