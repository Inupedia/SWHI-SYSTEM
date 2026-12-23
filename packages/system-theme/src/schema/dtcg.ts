import { z } from 'zod';
import {
  AccentColorIdSchema,
  AppearanceSupportLevelSchema,
  ControlDensitySchema,
  CustomAccentHexSchema,
  FontScaleSchema,
  ResolvedThemeTokensSchema,
  SemanticTokenTierSchema,
  SurfaceMaterialSchema,
  THEME_TOKEN_VERSION,
  ThemeIdSchema,
  ThemeImmersionPreferencesSchema,
} from '@swhi/system-contracts';

/**
 * DTCG (Design Tokens Community Group 2025.10) compatible token leaf schema.
 */
export const DtcgTokenTypeSchema = z.enum([
  'color',
  'gradient',
  'shadow',
  'dimension',
  'fontFamily',
  'fontWeight',
  'duration',
  'cubicBezier',
  'number',
  'string',
]);
export type DtcgTokenType = z.infer<typeof DtcgTokenTypeSchema>;

export const DtcgTokenLeafSchema = z.object({
  $value: z.string().min(1).max(320),
  $type: DtcgTokenTypeSchema,
  $description: z.string().max(200).optional(),
  $extensions: z
    .object({
      swhi: z
        .object({
          tier: SemanticTokenTierSchema,
          cssVar: z.string().regex(/^--swhi-[a-z0-9-]+$/),
          locked: z.boolean().optional(),
        })
        .optional(),
    })
    .optional(),
});
export type DtcgTokenLeaf = z.infer<typeof DtcgTokenLeafSchema>;

export interface DtcgTokenGroup {
  [key: string]: DtcgTokenLeaf | DtcgTokenGroup;
}

export const ThemeWorldMetaSchema = z.object({
  /** True for the skinless native macOS 26 `default` theme (no mascots, custom cursors, or themed emojis). */
  isNative: z.boolean().optional(),
  mascotName: z.string().min(1).max(24),
  sceneName: z.string().min(1).max(40),
  defaultMode: z.enum(['light', 'dark']).optional(),
  /** Calibrated MenuBar top-edge tone for day/night interactive scene wallpapers. */
  topTone: z.object({
    light: z.enum(['light', 'dark']),
    dark: z.enum(['light', 'dark']),
  }),
  accentGlow: z.string().min(1).max(64),
  particleColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
});
export type ThemeWorldMeta = z.infer<typeof ThemeWorldMetaSchema>;

export const ThemeDefaultsSchema = z.object({
  material: SurfaceMaterialSchema,
  density: ControlDensitySchema,
  accentColor: z.enum(['theme', 'blue', 'emerald', 'violet', 'amber', 'crimson']).default('theme'),
});
export type ThemeDefaults = z.infer<typeof ThemeDefaultsSchema>;

export const ThemeConstraintsSchema = z.object({
  supportedModes: z.array(z.enum(['light', 'dark'])).min(1).default(['light', 'dark']),
});
export type ThemeConstraints = z.infer<typeof ThemeConstraintsSchema>;

export const ThemePackageManifestSchema = z.object({
  schemaVersion: z.literal(THEME_TOKEN_VERSION),
  id: ThemeIdSchema,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: z.string().min(1).max(40),
  badge: z.string().min(1).max(24),
  tagline: z.string().min(1).max(60),
  description: z.string().max(160).default(''),
  world: ThemeWorldMetaSchema,
  defaults: ThemeDefaultsSchema,
  constraints: ThemeConstraintsSchema.default({ supportedModes: ['light', 'dark'] }),
  /** Visual DNA preview hints used by Settings theme gallery cards. */
  previewMeta: z.object({
    radiusLabel: z.string().max(16),
    fontLabel: z.string().max(24),
    motionLabel: z.string().max(16),
    sampleRadiusPx: z.number().int().min(0).max(28),
  }),
  swatches: z.object({
    primary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    secondary: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    canvasLight: z.string().regex(/^#[0-9a-fA-F]{6}$/),
    canvasDark: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  }),
});
export type ThemePackageManifest = z.infer<typeof ThemePackageManifestSchema>;

export interface ThemePackage {
  manifest: ThemePackageManifest;
  modes: {
    light: DtcgTokenGroup;
    dark: DtcgTokenGroup;
  };
}

export const ThemeResolutionInputSchema = z.object({
  resolvedTheme: z.enum(['light', 'dark']),
  themeId: ThemeIdSchema.default('default'),
  accentColor: AccentColorIdSchema.default('theme'),
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  material: SurfaceMaterialSchema.default('liquid-glass'),
  density: ControlDensitySchema.default('regular'),
  fontScale: FontScaleSchema.default('default'),
  immersion: ThemeImmersionPreferencesSchema.prefault({}),
  reducedMotion: z.boolean().default(false),
  reducedTransparency: z.boolean().default(false),
  highContrast: z.boolean().default(false),
});
export type ThemeResolutionInput = z.input<typeof ThemeResolutionInputSchema>;

export const ResolvedThemeSnapshotSchema = z.object({
  tokenVersion: z.number().int().min(1),
  revision: z.number().int().min(1),
  resolvedTheme: z.enum(['light', 'dark']),
  themeId: ThemeIdSchema,
  accentColor: AccentColorIdSchema,
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  material: SurfaceMaterialSchema,
  density: ControlDensitySchema,
  fontScale: FontScaleSchema,
  immersion: ThemeImmersionPreferencesSchema,
  reducedMotion: z.boolean(),
  reducedTransparency: z.boolean(),
  highContrast: z.boolean(),
  supportLevel: AppearanceSupportLevelSchema,
  tokens: ResolvedThemeTokensSchema,
});
export type ResolvedThemeSnapshot = z.infer<typeof ResolvedThemeSnapshotSchema>;

export function isDtcgTokenLeaf(node: DtcgTokenLeaf | DtcgTokenGroup): node is DtcgTokenLeaf {
  return (
    typeof node === 'object' &&
    node !== null &&
    '$value' in node &&
    typeof (node as DtcgTokenLeaf).$value === 'string' &&
    '$type' in node
  );
}
