import {
  DEFAULT_THEME_IMMERSION,
  THEME_TOKEN_VERSION,
  type AccentColorId,
  type AppearanceSupportLevel,
  type ControlDensity,
  type CustomAccentHex,
  type FontScale,
  type SurfaceMaterial,
  type ThemeId,
  type ThemeImmersionPreferences,
} from '@swhi/system-contracts';
import { DEFAULT_THEME_ID, defaultThemeEngine, type ResolvedThemeSnapshot } from '@swhi/system-theme';
import {
  normalizeSdkThemeToSnapshot,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';

export type SystemFontScale = FontScale;

export interface SystemAppearanceState {
  resolvedTheme: 'light' | 'dark';
  themeId?: ThemeId;
  accentColor?: AccentColorId;
  customAccentHex?: CustomAccentHex | null;
  material?: SurfaceMaterial;
  density?: ControlDensity;
  immersion?: ThemeImmersionPreferences;
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  highContrast?: boolean;
  fontScale?: SystemFontScale;
  tokens?: Record<string, string>;
  revision?: number;
  tokenVersion?: number;
  supportLevel?: AppearanceSupportLevel;
}

let rootShadcnAdapter: ReturnType<typeof shadcnAdapter> | null = null;

function getRootShadcnAdapter() {
  if (!rootShadcnAdapter) {
    rootShadcnAdapter = shadcnAdapter();
  }
  return rootShadcnAdapter;
}

/**
 * Unified DOM appearance applier for InupediaOS (System Shell + embedded apps).
 * Writes canonical `--swhi-*` visual-language tokens, immersion flags, and hardware cursors.
 */
export function applySystemAppearance(state: SystemAppearanceState): ResolvedThemeSnapshot {
  const immersion = state.immersion ?? DEFAULT_THEME_IMMERSION;
  const snapshot = state.tokens
    ? normalizeSdkThemeToSnapshot({
        tokenVersion: state.tokenVersion ?? THEME_TOKEN_VERSION,
        revision: state.revision ?? 1,
        resolvedTheme: state.resolvedTheme,
        themeId: state.themeId ?? DEFAULT_THEME_ID,
        accentColor: state.accentColor ?? 'theme',
        customAccentHex: state.customAccentHex ?? null,
        material: state.material ?? (state.reducedTransparency ? 'solid' : 'liquid-glass'),
        density: state.density ?? 'regular',
        immersion,
        reducedMotion: state.reducedMotion ?? false,
        reducedTransparency: state.reducedTransparency ?? false,
        highContrast: state.highContrast ?? false,
        fontScale: state.fontScale ?? 'default',
        supportLevel: state.supportLevel ?? 'full',
        tokens: state.tokens,
      })
    : defaultThemeEngine.resolve({
        resolvedTheme: state.resolvedTheme,
        themeId: state.themeId ?? DEFAULT_THEME_ID,
        accentColor: state.accentColor ?? 'theme',
        customAccentHex: state.customAccentHex ?? null,
        material: state.material ?? (state.reducedTransparency ? 'solid' : 'liquid-glass'),
        density: state.density ?? 'regular',
        immersion,
        reducedMotion: state.reducedMotion ?? false,
        reducedTransparency: state.reducedTransparency ?? false,
        highContrast: state.highContrast ?? false,
        fontScale: state.fontScale ?? 'default',
      });

  getRootShadcnAdapter().apply(snapshot);
  return snapshot;
}
