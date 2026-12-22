import { z } from 'zod';

export const THEME_TOKEN_VERSION = 3 as const;

export const BUILTIN_THEME_IDS = [
  'panda',
  'shiba',
  'jiangtun',
  'cyber-cat',
  'koi',
] as const;

export const BuiltinThemeIdSchema = z.enum(BUILTIN_THEME_IDS);
export type BuiltinThemeId = z.infer<typeof BuiltinThemeIdSchema>;

export const ThemeIdSchema = z
  .string()
  .regex(/^[a-z][a-z0-9-]{1,47}$/, 'ThemeId must be lowercase kebab-case (2-48 chars)');
export type ThemeId = z.infer<typeof ThemeIdSchema>;

export const ControlDensitySchema = z.enum(['compact', 'regular', 'comfortable']);
export type ControlDensity = z.infer<typeof ControlDensitySchema>;

export const ThemeImmersionPreferencesSchema = z.object({
  petEnabled: z.boolean().default(true),
  frameMascotEnabled: z.boolean().default(true),
  cursorEnabled: z.boolean().default(true),
  themedEmojiEnabled: z.boolean().default(true),
});
export type ThemeImmersionPreferences = z.infer<typeof ThemeImmersionPreferencesSchema>;

export const DEFAULT_THEME_IMMERSION: ThemeImmersionPreferences =
  ThemeImmersionPreferencesSchema.parse({});

export const AccentColorIdSchema = z.enum([
  'theme',
  'blue',
  'emerald',
  'violet',
  'amber',
  'crimson',
  'custom',
]);
export type AccentColorId = z.infer<typeof AccentColorIdSchema>;

export const CustomAccentHexSchema = z
  .string()
  .regex(/^#[0-9a-fA-F]{6}$/, 'Custom accent must be a 6-digit hex color (e.g. #0a5fd6)');
export type CustomAccentHex = z.infer<typeof CustomAccentHexSchema>;

export const SurfaceMaterialSchema = z.enum(['liquid-glass', 'frosted', 'solid']);
export type SurfaceMaterial = z.infer<typeof SurfaceMaterialSchema>;

export const AppearanceSupportLevelSchema = z.enum(['full', 'color', 'mode', 'none']);
export type AppearanceSupportLevel = z.infer<typeof AppearanceSupportLevelSchema>;

export const AppAppearanceCapabilitySchema = z.object({
  support: AppearanceSupportLevelSchema.default('full'),
  tokenVersion: z.number().int().min(1).default(THEME_TOKEN_VERSION),
  supportedModes: z.array(z.enum(['light', 'dark'])).min(1).default(['light', 'dark']),
  supportsDensity: z.boolean().default(true),
});
export type AppAppearanceCapability = z.infer<typeof AppAppearanceCapabilitySchema>;

export const SemanticTokenTierSchema = z.enum(['ui', 'shell', 'status', 'domain']);
export type SemanticTokenTier = z.infer<typeof SemanticTokenTierSchema>;

export const ResolvedThemeTokensSchema = z.record(
  z.string().regex(/^--swhi-[a-z0-9-]+$/),
  z.string().min(1).max(320)
);
export type ResolvedThemeTokens = z.infer<typeof ResolvedThemeTokensSchema>;
