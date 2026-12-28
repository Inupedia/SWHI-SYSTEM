import { z } from 'zod';
import { AppAiToolDeclarationSchema, isAppAiToolId } from './ai-tool-primitives.js';
import { AppAppearanceCapabilitySchema } from './theme.js';
import {
  AppWidgetRendererKindSchema,
  WidgetConfigFieldSchema,
  WidgetSizeSchema,
  WidgetSizeViewsSchema,
} from './widget-primitives.js';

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
  'context:read',
  'navigation:receive',
  'navigation:open-app',
  'session:summary',
  'files:pick',
  'files:open',
  'files:preview',
  'files:reveal',
  'ai:invoke',
  'ai:assist',
]);
export type AppCapability = z.infer<typeof AppCapabilitySchema>;

/** Dual-point allowFileActions whitelist (contracts + EmbeddedAppHost must share this). */
export const ALLOWED_FILE_ACTION_APP_IDS = new Set<string>(['files.workspace']);

export function isAllowedFileActionAppId(appId: string): boolean {
  return ALLOWED_FILE_ACTION_APP_IDS.has(appId);
}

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

export const AppTrustModeSchema = z.enum([
  'trusted_internal',
  'restricted_external',
  'external_link',
]);
export type AppTrustMode = z.infer<typeof AppTrustModeSchema>;

export const MAX_WIDGET_ID_LENGTH = 129;
export const WidgetIdSchema = z.string().max(MAX_WIDGET_ID_LENGTH).regex(/^[a-z][a-z0-9._-]+$/);

export const AppWidgetDeclarationSchema = z
  .object({
    id: WidgetIdSchema,
    title: z.string().trim().min(1).max(60),
    description: z.string().trim().max(160).default(''),
    rendererKind: AppWidgetRendererKindSchema,
    allowedSizes: z.array(WidgetSizeSchema).min(1).max(3),
    defaultSize: WidgetSizeSchema,
    dataProviderKey: z.string().regex(/^[a-z][a-z0-9._-]{1,63}$/),
    refreshIntervalMs: z.number().int().min(15_000).max(3_600_000).default(60_000),
    allowMultiple: z.boolean().optional(),
    views: WidgetSizeViewsSchema.optional(),
    configFields: z.array(WidgetConfigFieldSchema).max(8).optional(),
  })
  .superRefine((decl, ctx) => {
    if (!decl.allowedSizes.includes(decl.defaultSize)) {
      ctx.addIssue({
        code: 'custom',
        path: ['defaultSize'],
        message: 'Widget defaultSize must be included in allowedSizes',
      });
    }
  });
export type AppWidgetDeclaration = z.infer<typeof AppWidgetDeclarationSchema>;

export function isAppWidgetId(appId: string, widgetId: string): boolean {
  if (appId === 'system' || !widgetId.startsWith(`${appId}.`)) return false;
  return /^[a-z0-9_-]{1,64}$/.test(widgetId.slice(appId.length + 1));
}

export const PermissionCodeSchema = z.string().trim().min(1).max(100);
export type PermissionCode = z.infer<typeof PermissionCodeSchema>;

/**
 * Unified permission matcher shared by Host, SDK frontend UI guards, and business BFFs.
 * Supports exact match (`production:tasks:dispatch`), wildcard (`*`, `*:*:*`), and prefix wildcard (`production:*`).
 */
export function hasPermission(granted: readonly string[], required: string): boolean {
  const target = required.trim();
  if (!target) return false;
  for (const raw of granted) {
    const perm = raw.trim();
    if (!perm) continue;
    if (perm === '*' || perm === '*:*:*' || perm === target) return true;
    if (perm.endsWith(':*') && target.startsWith(perm.slice(0, -1))) return true;
  }
  return false;
}

export const SpotlightCommandIdSchema = z.string().trim().min(1).max(64);
export type SpotlightCommandId = z.infer<typeof SpotlightCommandIdSchema>;

export const SpotlightParamFieldSchema = z.object({
  type: z.enum(['string', 'number', 'boolean', 'enum']).default('string'),
  description: z.string().trim().max(160).optional(),
  required: z.boolean().optional(),
  enumValues: z.array(z.string().trim().min(1).max(64)).max(20).optional(),
});
export type SpotlightParamField = z.infer<typeof SpotlightParamFieldSchema>;

export const SpotlightParamsSchemaSpec = z.record(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  SpotlightParamFieldSchema
);
export type SpotlightParamsSchema = z.infer<typeof SpotlightParamsSchemaSpec>;

export const SpotlightParamValuesSchema = z.record(
  z.string().regex(/^[a-zA-Z][a-zA-Z0-9_]{0,39}$/),
  z.union([z.string().max(1000), z.number().finite(), z.boolean()])
);
export type SpotlightParamValues = z.infer<typeof SpotlightParamValuesSchema>;

export const SpotlightStaticInputSpecSchema = z.object({
  placeholder: z.string().trim().min(1).max(120).optional(),
  submitLabel: z.string().trim().min(1).max(32).optional(),
  maxLength: z.number().int().min(1).max(2000).optional(),
  required: z.boolean().optional(),
});

export const AppSpotlightCommandDeclarationSchema = z.object({
  id: SpotlightCommandIdSchema,
  title: z.string().trim().min(1).max(80),
  subtitle: z.string().trim().max(120).optional(),
  description: z.string().trim().max(240).optional(),
  group: z.string().trim().min(1).max(40).optional(),
  keywords: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  mode: z.enum(['navigate', 'draft']).optional(),
  route: SafeRelativeRouteSchema,
  input: SpotlightStaticInputSpecSchema.optional(),
  paramsSchema: SpotlightParamsSchemaSpec.optional(),
  requiredPermission: PermissionCodeSchema.optional(),
  requiredCapability: AppCapabilitySchema.optional(),
});
export type AppSpotlightCommandDeclaration = z.infer<typeof AppSpotlightCommandDeclarationSchema>;

export const AppSandboxPolicySchema = z.object({
  // P0-03: Default true because `trusted_internal` independent-origin iframes MUST retain
  // their real origin (SOP-isolated from Host) to complete exact-origin MessageChannel handshake.
  allowSameOrigin: z.boolean().default(true),
  allowForms: z.boolean().default(true),
  allowFileActions: z.boolean().optional(),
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
    trustMode: AppTrustModeSchema.default('trusted_internal'),
    entry: SafeEntryUrlSchema,
    allowedOrigins: z.array(SafeOriginSchema).min(1).max(8),
    defaultRoute: SafeRelativeRouteSchema.default('/'),
    window: AppWindowConfigSchema.prefault({}),
    sandbox: AppSandboxPolicySchema.prefault({}),
    appearance: AppAppearanceCapabilitySchema.prefault({}),
    capabilities: z.array(AppCapabilitySchema).max(20).default([]),
    widgets: z.array(AppWidgetDeclarationSchema).max(6).default([]),
    spotlightCommands: z.array(AppSpotlightCommandDeclarationSchema).max(16).optional(),
    aiTools: z.array(AppAiToolDeclarationSchema).max(24).optional(),
    sdkVersion: z
      .object({
        min: z.number().int().min(1).max(1),
        max: z.number().int().min(1).max(1),
      })
      .refine((v) => v.min <= v.max, 'sdkVersion.min must be <= sdkVersion.max'),
  })
  .superRefine((manifest, ctx) => {
    try {
      const entryOrigin = new URL(manifest.entry).origin;
      if (!manifest.allowedOrigins.includes(entryOrigin)) {
        ctx.addIssue({
          code: 'custom',
          message: 'Manifest entry origin must be included in allowedOrigins',
          path: ['allowedOrigins'],
        });
      }
    } catch {
      ctx.addIssue({
        code: 'custom',
        message: 'Invalid entry URL',
        path: ['entry'],
      });
    }

    if (
      manifest.sandbox.allowFileActions &&
      (manifest.trustMode !== 'trusted_internal' || !isAllowedFileActionAppId(manifest.id))
    ) {
      ctx.addIssue({
        code: 'custom',
        message: 'Files downloads and printing require the trusted Files app',
        path: ['sandbox', 'allowFileActions'],
      });
    }

    // P0-03: Reject contradictory trustMode / sandbox / capabilities combinations
    if (manifest.trustMode === 'trusted_internal' && !manifest.sandbox.allowSameOrigin) {
      ctx.addIssue({
        code: 'custom',
        message:
          'trusted_internal apps require sandbox.allowSameOrigin=true so independent-origin iframes have a non-opaque origin for exact-origin MessageChannel handshake',
        path: ['sandbox', 'allowSameOrigin'],
      });
    }

    if (manifest.trustMode === 'restricted_external') {
      if (manifest.sandbox.allowSameOrigin) {
        ctx.addIssue({
          code: 'custom',
          message: 'restricted_external apps must enforce sandbox.allowSameOrigin=false',
          path: ['sandbox', 'allowSameOrigin'],
        });
      }
      if (manifest.capabilities.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'restricted_external apps cannot declare SDK capabilities',
          path: ['capabilities'],
        });
      }
      if (manifest.spotlightCommands && manifest.spotlightCommands.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'restricted_external apps cannot declare Spotlight commands',
          path: ['spotlightCommands'],
        });
      }
      if (manifest.aiTools && manifest.aiTools.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'restricted_external apps cannot declare AI tools',
          path: ['aiTools'],
        });
      }
    }

    if (manifest.trustMode === 'external_link') {
      if (manifest.capabilities.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'external_link apps open outside iframe host and cannot declare SDK capabilities',
          path: ['capabilities'],
        });
      }
      if (manifest.spotlightCommands && manifest.spotlightCommands.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'external_link apps cannot declare Spotlight commands',
          path: ['spotlightCommands'],
        });
      }
      if (manifest.aiTools && manifest.aiTools.length > 0) {
        ctx.addIssue({
          code: 'custom',
          message: 'external_link apps cannot declare AI tools',
          path: ['aiTools'],
        });
      }
    }

    if (manifest.aiTools && manifest.aiTools.length > 0) {
      const seenTools = new Set<string>();
      manifest.aiTools.forEach((tool, index) => {
        if (!isAppAiToolId(manifest.id, tool.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `AI tool "${tool.id}" must be namespaced under "${manifest.id}.<tool_name>"`,
            path: ['aiTools', index, 'id'],
          });
        }
        if (seenTools.has(tool.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate AI tool id "${tool.id}"`,
            path: ['aiTools', index, 'id'],
          });
        }
        seenTools.add(tool.id);
      });
    }

    if (manifest.spotlightCommands && manifest.spotlightCommands.length > 0) {
      const seenIds = new Set<string>();
      manifest.spotlightCommands.forEach((cmd, index) => {
        if (seenIds.has(cmd.id)) {
          ctx.addIssue({
            code: 'custom',
            message: `Duplicate static Spotlight command id "${cmd.id}"`,
            path: ['spotlightCommands', index, 'id'],
          });
        }
        seenIds.add(cmd.id);
      });
    }
  });

export type AppManifest = z.infer<typeof AppManifestSchema>;

export const GrantedAppSchema = z.object({
  manifest: AppManifestSchema,
  grantedCapabilities: z.array(AppCapabilitySchema),
  grantedPermissions: z.array(PermissionCodeSchema).optional(),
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
