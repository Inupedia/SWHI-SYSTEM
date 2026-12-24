import {
  LEGACY_THEME_ID_MAP,
  migrateLegacyPreferencesInput,
  migrateLegacyThemeIdentity,
  type MigratedThemeIdentity,
} from '@swhi/system-contracts';
import type { ThemeResolutionInput } from '../schema/dtcg.js';

export {
  LEGACY_THEME_ID_MAP,
  migrateLegacyPreferencesInput,
  migrateLegacyThemeIdentity,
  type MigratedThemeIdentity,
};

/**
 * Normalizes a ThemeResolutionInput, applying one-time migration for any legacy v1/v2 themeId.
 */
export function normalizeThemeResolutionInput(
  input: ThemeResolutionInput & { skinId?: string | null }
): ThemeResolutionInput {
  const { themeId } = migrateLegacyThemeIdentity({
    themeId: input.themeId,
    skinId: input.skinId,
  });

  return {
    resolvedTheme: input.resolvedTheme,
    themeId,
    accentColor: input.accentColor,
    customAccentHex: input.customAccentHex,
    material: input.material,
    // Legacy compact/comfortable preferences normalize to the unified 40/48px scale.
    density: 'regular',
    fontScale: input.fontScale,
    immersion: input.immersion,
    reducedMotion: input.reducedMotion,
    reducedTransparency: input.reducedTransparency,
    highContrast: input.highContrast,
  };
}
