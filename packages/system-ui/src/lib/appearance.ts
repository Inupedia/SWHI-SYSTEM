import type {
  AccentColorId,
  AppearanceSupportLevel,
  CustomAccentHex,
  FontScale,
  SkinId,
  SurfaceMaterial,
  ThemeId,
  ThemePresetId,
} from '@swhi/system-contracts';
import { defaultThemeEngine, type ResolvedThemeSnapshot } from '@swhi/system-theme';
import {
  normalizeSdkThemeToSnapshot,
  shadcnAdapter,
} from '@swhi/system-theme-adapters';

export type SystemFontScale = FontScale;
export type SystemSkinId = SkinId;

export interface SystemAppearanceState {
  resolvedTheme: 'light' | 'dark';
  themeId?: ThemeId;
  presetId?: ThemePresetId | null;
  accentColor?: AccentColorId;
  customAccentHex?: CustomAccentHex | null;
  material?: SurfaceMaterial;
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  highContrast?: boolean;
  fontScale?: SystemFontScale;
  skinId?: SystemSkinId;
  skinTokens?: Record<string, string>;
  tokens?: Record<string, string>;
  revision?: number;
  tokenVersion?: number;
  supportLevel?: AppearanceSupportLevel;
}

const rootShadcnAdapter = shadcnAdapter();

/**
 * Unified DOM appearance applier for InupediaOS (System Shell + embedded apps).
 * Powered by `@swhi/system-theme` and `@swhi/system-theme-adapters`:
 * writes canonical `--swhi-*` semantic tokens and `data-*` attributes in a single batch.
 */
export function applySystemAppearance(state: SystemAppearanceState): ResolvedThemeSnapshot {
  const snapshot = state.tokens
    ? normalizeSdkThemeToSnapshot({
        tokenVersion: state.tokenVersion ?? 1,
        revision: state.revision ?? 1,
        resolvedTheme: state.resolvedTheme,
        themeId: state.themeId ?? 'default',
        presetId: state.presetId ?? null,
        accentColor: state.accentColor ?? 'theme',
        customAccentHex: state.customAccentHex ?? null,
        material: state.material ?? (state.reducedTransparency ? 'solid' : 'liquid-glass'),
        reducedMotion: state.reducedMotion ?? false,
        reducedTransparency: state.reducedTransparency ?? false,
        highContrast: state.highContrast ?? false,
        fontScale: state.fontScale ?? 'default',
        skinId: state.skinId ?? 'default',
        supportLevel: state.supportLevel ?? 'full',
        tokens: state.tokens,
        skinTokens: state.skinTokens,
      })
    : defaultThemeEngine.resolve({
        resolvedTheme: state.resolvedTheme,
        themeId: state.themeId ?? 'default',
        presetId: state.presetId ?? null,
        accentColor: state.accentColor ?? 'theme',
        customAccentHex: state.customAccentHex ?? null,
        material: state.material ?? (state.reducedTransparency ? 'solid' : 'liquid-glass'),
        reducedMotion: state.reducedMotion ?? false,
        reducedTransparency: state.reducedTransparency ?? false,
        highContrast: state.highContrast ?? false,
        fontScale: state.fontScale ?? 'default',
        skinId: state.skinId,
        skinTokens: state.skinTokens,
      });

  rootShadcnAdapter.apply(snapshot);
  return snapshot;
}
