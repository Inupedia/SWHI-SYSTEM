export {
  DtcgTokenLeafSchema,
  DtcgTokenTypeSchema,
  ResolvedThemeSnapshotSchema,
  ThemeAtmosphereEffectSchema,
  ThemeAtmosphereSchema,
  ThemeCategorySchema,
  ThemePackageManifestSchema,
  ThemePresetSchema,
  ThemeResolutionInputSchema,
  isDtcgTokenLeaf,
  type DtcgTokenGroup,
  type DtcgTokenLeaf,
  type DtcgTokenType,
  type ResolvedThemeSnapshot,
  type ThemeAtmosphere,
  type ThemeAtmosphereEffect,
  type ThemeCategory,
  type ThemePackage,
  type ThemePackageManifest,
  type ThemePreset,
  type ThemeResolutionInput,
} from './schema/dtcg.js';

export {
  deriveAccentTokens,
  ensureMinContrast,
  getContrastRatio,
  getRelativeLuminance,
  hexToRgba,
  hslToRgb,
  mixHex,
  parseHex,
  rgbToHex,
  rgbToHsl,
  type DerivedAccentTokens,
  type HslColor,
  type RgbColor,
} from './palette/color-utils.js';

export {
  SAFE_LEGACY_SKIN_VARS,
  SAFE_SWHI_TOKEN_NAMES,
  SWHI_TOKEN_TIERS,
  flattenDtcgGroup,
  isSafeTokenValue,
  sanitizeLegacySkinTokens,
  sanitizeThemeTokens,
  validateThemePackage,
  type ThemeValidationResult,
} from './validation/validator.js';

export {
  migrateLegacySkinTokens,
  normalizeLegacyInput,
  resolveEffectiveThemeId,
  toLegacySkinId,
} from './migration/legacy.js';

export {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  BUILTIN_THEME_PRESETS,
  PROTECTED_BASE_TOKENS,
  SURFACE_MATERIAL_OPTIONS,
  getAccentHex,
  getPresetById,
  type AccentColorPreset,
  type MaterialOption,
  type ThemePaletteSpec,
} from './themes/builtin.js';

export { ThemeRegistry, defaultThemeRegistry } from './registry/theme-registry.js';
export { ThemeEngine, defaultThemeEngine } from './resolver/theme-engine.js';
