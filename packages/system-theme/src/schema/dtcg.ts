import { z } from 'zod';
import {
  AccentColorIdSchema,
  AppearanceSupportLevelSchema,
  CustomAccentHexSchema,
  FontScaleSchema,
  ResolvedThemeTokensSchema,
  SemanticTokenTierSchema,
  SkinIdSchema,
  SurfaceMaterialSchema,
  THEME_TOKEN_VERSION,
  ThemeIdSchema,
  ThemePresetIdSchema,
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
  'number',
  'string',
]);
export type DtcgTokenType = z.infer<typeof DtcgTokenTypeSchema>;

export const DtcgTokenLeafSchema = z.object({
  $value: z.string().min(1).max(240),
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

export const ThemeCategorySchema = z.enum(['workspace', 'seasonal']);
export type ThemeCategory = z.infer<typeof ThemeCategorySchema>;

export const ThemeAtmosphereEffectSchema = z.enum([
  'none',
  'paper-grain',
  'mist-jade',
  'brushed-metal',
  'fireworks',
  'osmanthus-moon',
  'bamboo-rain',
  'dawn-celebration',
  'snow-aurora',
]);
export type ThemeAtmosphereEffect = z.infer<typeof ThemeAtmosphereEffectSchema>;

export const ThemeAtmosphereSchema = z.object({
  effect: ThemeAtmosphereEffectSchema.default('none'),
  /** Short display label describing the skin's dynamic border/ambient treatment. */
  label: z.string().max(24).optional(),
});
export type ThemeAtmosphere = z.infer<typeof ThemeAtmosphereSchema>;

export const ThemePackageManifestSchema = z.object({
  schemaVersion: z.literal(THEME_TOKEN_VERSION),
  id: ThemeIdSchema,
  version: z.string().regex(/^\d+\.\d+\.\d+$/),
  name: z.string().min(1).max(40),
  badge: z.string().min(1).max(24),
  category: ThemeCategorySchema,
  description: z.string().max(160).default(''),
  /** Dynamic border/edge and desktop atmosphere treatment for this skin. */
  atmosphere: ThemeAtmosphereSchema.optional(),
  /** Legacy SkinId equivalent when applicable (used only for backward-compatible SDK consumers). */
  legacySkinId: SkinIdSchema.optional(),
  /** Swatches derived directly from this package's light/dark tokens for UI pickers. */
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
  /** Mode-specific DTCG token trees (`light` and `dark`). */
  modes: {
    light: DtcgTokenGroup;
    dark: DtcgTokenGroup;
  };
}

export const ThemePresetSchema = z.object({
  id: ThemePresetIdSchema,
  name: z.string().min(1).max(40),
  badge: z.string().min(1).max(24),
  themeId: ThemeIdSchema,
  recommendedWallpaperId: WallpaperIdSchema,
  recommendedAccent: AccentColorIdSchema.default('theme'),
  recommendedMaterial: SurfaceMaterialSchema.default('liquid-glass'),
});
export type ThemePreset = z.infer<typeof ThemePresetSchema>;

export const ThemeResolutionInputSchema = z.object({
  resolvedTheme: z.enum(['light', 'dark']),
  themeId: ThemeIdSchema.default('default'),
  presetId: ThemePresetIdSchema.nullable().optional(),
  accentColor: AccentColorIdSchema.default('theme'),
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  material: SurfaceMaterialSchema.default('liquid-glass'),
  fontScale: FontScaleSchema.default('default'),
  reducedMotion: z.boolean().default(false),
  reducedTransparency: z.boolean().default(false),
  highContrast: z.boolean().default(false),
  /** Optional legacy fields accepted for transparent migration. */
  skinId: SkinIdSchema.optional(),
  skinTokens: z.record(z.string(), z.string()).optional(),
});
export type ThemeResolutionInput = z.input<typeof ThemeResolutionInputSchema>;

export const ResolvedThemeSnapshotSchema = z.object({
  tokenVersion: z.number().int().min(1),
  revision: z.number().int().min(1),
  resolvedTheme: z.enum(['light', 'dark']),
  themeId: ThemeIdSchema,
  presetId: ThemePresetIdSchema.nullable().optional(),
  accentColor: AccentColorIdSchema,
  customAccentHex: CustomAccentHexSchema.nullable().optional(),
  material: SurfaceMaterialSchema,
  fontScale: FontScaleSchema,
  reducedMotion: z.boolean(),
  reducedTransparency: z.boolean(),
  highContrast: z.boolean(),
  skinId: SkinIdSchema,
  supportLevel: AppearanceSupportLevelSchema,
  tokens: ResolvedThemeTokensSchema,
  skinTokens: z.record(z.string(), z.string()).optional(),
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
