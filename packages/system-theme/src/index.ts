export {
  DtcgTokenLeafSchema,
  DtcgTokenTypeSchema,
  ResolvedThemeSnapshotSchema,
  ThemeConstraintsSchema,
  ThemeDefaultsSchema,
  ThemePackageManifestSchema,
  ThemeResolutionInputSchema,
  ThemeWorldMetaSchema,
  isDtcgTokenLeaf,
  type DtcgTokenGroup,
  type DtcgTokenLeaf,
  type DtcgTokenType,
  type ResolvedThemeSnapshot,
  type ThemeConstraints,
  type ThemeDefaults,
  type ThemePackage,
  type ThemePackageManifest,
  type ThemeResolutionInput,
  type ThemeWorldMeta,
} from './schema/dtcg.js';

export {
  BUILTIN_THEME_CURSORS,
  getBuiltinThemeCursors,
  type ThemeHardwareCursorSet,
} from './cursors/builtin-cursors.js';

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
  SAFE_SWHI_TOKEN_NAMES,
  SWHI_TOKEN_TIERS,
  flattenDtcgGroup,
  isSafeTokenValue,
  sanitizeThemeTokens,
  validateThemePackage,
  type ThemeValidationResult,
} from './validation/validator.js';

export {
  LEGACY_THEME_ID_MAP,
  migrateLegacyPreferencesInput,
  migrateLegacyThemeIdentity,
  normalizeThemeResolutionInput,
  type MigratedThemeIdentity,
} from './migration/legacy.js';

export {
  ACCENT_COLOR_PRESETS,
  BUILTIN_THEME_PACKAGES,
  CONTROL_DENSITY_OPTIONS,
  DENSITY_TOKENS,
  DISPLAY_SERIF_STACK,
  JETBRAINS_MONO_STACK,
  PROTECTED_BASE_TOKENS,
  SURFACE_MATERIAL_OPTIONS,
  SYSTEM_MONO_STACK,
  SYSTEM_SANS_STACK,
  buildThemeModeGroup,
  getAccentHex,
  type AccentColorPreset,
  type DensityOption,
  type MaterialOption,
  type ThemePaletteSpec,
  type ThemeVisualLanguageSpec,
} from './themes/builtin.js';

export { DEFAULT_THEME_ID, ThemeRegistry, defaultThemeRegistry } from './registry/theme-registry.js';
export { ThemeEngine, defaultThemeEngine } from './resolver/theme-engine.js';
