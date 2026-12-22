import {
  LEGACY_SEASONAL_TO_FESTIVE_MAP,
  LEGACY_THEME_ID_MAP,
  LEGACY_WALLPAPER_ID_MAP,
  migrateLegacyPreferencesInput,
  migrateLegacyThemeIdentity,
  migrateLegacyWallpaperId,
  type MigratedThemeIdentity,
} from '@swhi/system-contracts';
import type { ThemeResolutionInput } from '../schema/dtcg.js';

export {
  LEGACY_SEASONAL_TO_FESTIVE_MAP,
  LEGACY_THEME_ID_MAP,
  LEGACY_WALLPAPER_ID_MAP,
  migrateLegacyPreferencesInput,
  migrateLegacyThemeIdentity,
  migrateLegacyWallpaperId,
  type MigratedThemeIdentity,
};

/**
 * Normalizes a ThemeResolutionInput, applying one-time migration for any legacy v1 themeId.
 */
export function normalizeThemeResolutionInput(
  input: ThemeResolutionInput & { skinId?: string | null }
): ThemeResolutionInput {
  const { themeId, festiveId } = migrateLegacyThemeIdentity({
    themeId: input.themeId,
    skinId: input.skinId,
  });

  const nextFestiveOverlay =
    input.festiveOverlay ??
    (festiveId ? { mode: 'manual' as const, festivalId: festiveId } : undefined);

  return {
    resolvedTheme: input.resolvedTheme,
    themeId,
    accentColor: input.accentColor,
    customAccentHex: input.customAccentHex,
    material: input.material,
    density: input.density,
    fontScale: input.fontScale,
    festiveOverlay: nextFestiveOverlay,
    festiveId: input.festiveId ?? null,
    now: input.now,
    reducedMotion: input.reducedMotion,
    reducedTransparency: input.reducedTransparency,
    highContrast: input.highContrast,
  };
}
