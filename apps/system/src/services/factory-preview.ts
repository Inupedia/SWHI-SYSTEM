import { z } from 'zod';
import {
  AppCapabilitySchema,
  AppIdSchema,
  AppManifestSchema,
  AppWindowConfigSchema,
  GrantedAppSchema,
  SafeOriginSchema,
  type GrantedApp,
} from '@swhi/system-contracts';

const PREVIEW_ENTRY_MAX = 2048;
const SEMVER_REGEX = /^\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?$/;
const PREVIEW_CAPABILITIES = new Set(['theme:read', 'window:title']);

const FactoryPreviewEntrySchema = z
  .string()
  .min(1)
  .max(PREVIEW_ENTRY_MAX)
  .refine((value) => {
    try {
      const url = new URL(value);
      return url.protocol === 'https:' || url.protocol === 'http:';
    } catch {
      return false;
    }
  }, 'Preview entry must be an http(s) URL');

/**
 * Local mirror of the trusted Platform API descriptor. The Host deliberately does
 * not import @swhi/app-factory-contracts (boundary rule), so this schema re-checks
 * every security-relevant field before a transient window is created.
 */
const FactoryPreviewDescriptorSchema = z
  .object({
    previewId: z.string().uuid(),
    creationId: z.string().uuid(),
    versionId: z.string().uuid(),
    appId: AppIdSchema.refine(
      (value) => value.startsWith('factory.preview.'),
      'Preview app ids must live in the factory.preview.* namespace'
    ),
    title: z.string().min(1).max(80),
    version: z.string().regex(SEMVER_REGEX, 'Version must be semver'),
    stage: z.enum(['prototype', 'release']).optional(),
    status: z.enum(['ready', 'expired', 'revoked']),
    origin: SafeOriginSchema,
    entry: FactoryPreviewEntrySchema,
    capabilities: z.array(AppCapabilitySchema).max(4),
    window: AppWindowConfigSchema,
    trustMode: z.literal('trusted_internal'),
    artifactSha256: z.string().regex(/^[a-f0-9]{64}$/),
    expiresAt: z.iso.datetime(),
  })
  .strict();

export type FactoryPreviewDescriptor = z.infer<typeof FactoryPreviewDescriptorSchema>;

function nullableUrl(value: string): URL | null {
  try {
    return new URL(value);
  } catch {
    return null;
  }
}

export function parseFactoryPreviewDescriptor(
  input: unknown,
  now = Date.now()
): FactoryPreviewDescriptor {
  const parsed = FactoryPreviewDescriptorSchema.safeParse(input);
  if (!parsed.success) {
    throw new Error('应用预览描述符格式无效，已拒绝打开');
  }
  const descriptor = parsed.data;
  if (descriptor.status !== 'ready') {
    throw new Error('应用预览当前不可用，请重新生成预览');
  }
  if (new Date(descriptor.expiresAt).getTime() <= now) {
    throw new Error('应用预览已过期，请重新生成预览');
  }
  const entryUrl = nullableUrl(descriptor.entry);
  if (!entryUrl || entryUrl.origin !== descriptor.origin) {
    throw new Error('应用预览入口与受信任 Origin 不一致，已拒绝打开');
  }
  if (!descriptor.capabilities.every((capability) => PREVIEW_CAPABILITIES.has(capability))) {
    throw new Error('应用预览申请了未许可的能力，已拒绝打开');
  }
  return descriptor;
}

/**
 * Builds the ephemeral GrantedApp consumed by the window host. The descriptor's
 * one-time gateway fragment stays in `entry`; the manifest origin is the exact
 * descriptor origin. Nothing here is persisted or registered in the catalog.
 */
export function buildTransientPreviewApp(descriptor: FactoryPreviewDescriptor): GrantedApp {
  const manifest = AppManifestSchema.parse({
    schemaVersion: 1,
    id: descriptor.appId,
    version: descriptor.version,
    name: descriptor.title,
    description: '',
    aliases: [],
    icon: 'icon:tools',
    category: 'utilities',
    trustMode: 'trusted_internal',
    entry: descriptor.entry,
    allowedOrigins: [descriptor.origin],
    defaultRoute: '/',
    window: descriptor.window,
    sandbox: { allowSameOrigin: true, allowForms: true },
    capabilities: descriptor.capabilities,
    sdkVersion: { min: 1, max: 1 },
  });
  return GrantedAppSchema.parse({
    manifest,
    grantedCapabilities: descriptor.capabilities,
    enabled: true,
    revision: 1,
  });
}

/**
 * Verifies a server-issued access entry against the app's registered exact
 * origin. Browser-provided URLs are never used for this check.
 */
export function parseAppAccessEntry(
  entry: string,
  allowedOrigins: readonly string[]
): string {
  const url = nullableUrl(entry);
  if (!url || (url.protocol !== 'https:' && url.protocol !== 'http:')) {
    throw new Error('应用访问入口无效');
  }
  if (!allowedOrigins.includes(url.origin)) {
    throw new Error('应用访问入口 Origin 不受信任，已拒绝打开');
  }
  return entry;
}
