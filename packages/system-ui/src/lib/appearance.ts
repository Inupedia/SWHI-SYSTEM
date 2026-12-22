import {
  THEME_TOKEN_VERSION,
  type AccentColorId,
  type AppearanceSupportLevel,
  type ControlDensity,
  type CustomAccentHex,
  type FestiveId,
  type FestiveOverlayPreference,
  type FontScale,
  type SurfaceMaterial,
  type ThemeId,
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
  festiveId?: FestiveId | null;
  festiveOverlay?: FestiveOverlayPreference;
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  highContrast?: boolean;
  fontScale?: SystemFontScale;
  tokens?: Record<string, string>;
  revision?: number;
  tokenVersion?: number;
  supportLevel?: AppearanceSupportLevel;
}

const rootShadcnAdapter = shadcnAdapter();

/**
 * Unified DOM appearance applier for InupediaOS (System Shell + embedded apps).
 * Powered by `@swhi/system-theme` and `@swhi/system-theme-adapters`:
 * writes canonical `--swhi-*` visual-language tokens and `data-*` attributes in a single batch.
 */
export function applySystemAppearance(state: SystemAppearanceState): ResolvedThemeSnapshot {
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
        festiveId: state.festiveId ?? null,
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
        festiveId: state.festiveId ?? null,
        festiveOverlay: state.festiveOverlay,
        reducedMotion: state.reducedMotion ?? false,
        reducedTransparency: state.reducedTransparency ?? false,
        highContrast: state.highContrast ?? false,
        fontScale: state.fontScale ?? 'default',
      });

  rootShadcnAdapter.apply(snapshot);
  return snapshot;
}
