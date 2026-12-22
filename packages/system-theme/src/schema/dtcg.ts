import { z } from 'zod';
import {
  AccentColorIdSchema,
  AppearanceSupportLevelSchema,
  ControlDensitySchema,
  CustomAccentHexSchema,
  FestiveIdSchema,
  FestiveOverlayPreferenceSchema,
  FontScaleSchema,
  ResolvedThemeTokensSchema,
  SemanticTokenTierSchema,
  SurfaceMaterialSchema,
  THEME_TOKEN_VERSION,
  ThemeIdSchema,
  WallpaperIdSchema,
} from '@swhi/system-contracts';

/**
 * DTCG (Design Tokens Community Group 2025.10) compatible token leaf schema.
 * Each token carries `$value`, `$type`, optional `$description`, and `$extensions.swhi.tier`
 * enforcing permission boundaries across `ui`, `shell`, `status`, and `domain`.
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

export const ThemeAtmosphereEffectSchema = z.enum([
  'none',
  'ink-mist',
  'mist-jade',
  'brushed-metal',
  'telemetry-grid',
  'fireworks',
  'osmanthus-moon',
  'bamboo-rain',
  'dawn-celebration',
  'snow-aurora',
]);
export type ThemeAtmosphereEffect = z.infer<typeof ThemeAtmosphereEffectSchema>;

export const ThemeAtmosphereSchema = z.object({
  effect: ThemeAtmosphereEffectSchema.default('none'),
  /** Short display label describing the theme's desktop & perimeter ambient layer. */
  label: z.string().max(24).optional(),
});
export type ThemeAtmosphere = z.infer<typeof ThemeAtmosphereSchema>;

export const ThemeDefaultsSchema = z.object({
  material: SurfaceMaterialSchema,
  wallpaperId: WallpaperIdSchema,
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
  atmosphere: ThemeAtmosphereSchema.optional(),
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
  /** Mode-specific DTCG token trees (`light` and `dark`). Dark-only themes mirror dark tokens on light as a safe fallback. */
  modes: {
    light: DtcgTokenGroup;
    dark: DtcgTokenGroup;
  };
}

export const ThemeResolutionInputSchema = z.object({
  resolvedTheme: z.enum(['light', 'dark']),
  themeId: ThemeIdSchema.default('jingwei'),
  accentColor: AccentColorIdSchema.default('theme'),
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  material: SurfaceMaterialSchema.default('liquid-glass'),
  density: ControlDensitySchema.default('regular'),
  fontScale: FontScaleSchema.default('default'),
  festiveOverlay: FestiveOverlayPreferenceSchema.optional(),
  /** Optional explicit festival ID (used by SDK clients mirroring Host snapshot). */
  festiveId: FestiveIdSchema.nullable().optional(),
  /** Optional evaluation timestamp for deterministic festival calendar resolution. */
  now: z.date().optional(),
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
  festiveId: FestiveIdSchema.nullable(),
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
