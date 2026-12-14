import type { SurfaceMaterial, UserPreferences } from '@swhi/system-contracts';
import { toLegacySkinId, type ThemePreset } from '@swhi/system-theme';

/** Material the user actually sees. Reduce Transparency forces the solid surface. */
export function effectiveMaterial(prefs: UserPreferences): SurfaceMaterial {
  return prefs.accessibility.reduceTransparency ? 'solid' : prefs.material;
}

/** Whether reduced transparency is currently active (explicit toggle or solid material). */
export function isReduceTransparencyActive(prefs: UserPreferences): boolean {
  return prefs.accessibility.reduceTransparency || prefs.material === 'solid';
}

/**
 * Non-destructive toggle for `accessibility.reduceTransparency` shared by
 * SettingsWindow and ControlCenterPanel: enabling preserves the user's selected
 * material (e.g. `frosted`), and disabling only leaves `solid` when `solid` was
 * the reason the switch read as enabled.
 */
export function toggleReduceTransparencyPreferences(
  prefs: UserPreferences,
  checked: boolean
): UserPreferences {
  return {
    ...prefs,
    material: !checked && prefs.material === 'solid' ? 'liquid-glass' : prefs.material,
    accessibility: {
      ...prefs.accessibility,
      reduceTransparency: checked,
    },
  };
}

/**
 * A preset is active only when every bundled axis still matches.
 * Changing theme, wallpaper, accent, or material enters the customized state.
 */
export function isPresetMatched(prefs: UserPreferences, preset: ThemePreset): boolean {
  return (
    prefs.presetId === preset.id &&
    prefs.themeId === preset.themeId &&
    prefs.wallpaperId === preset.recommendedWallpaperId &&
    prefs.accentColor === preset.recommendedAccent &&
    effectiveMaterial(prefs) === preset.recommendedMaterial
  );
}

export function applyPresetPreferences(prefs: UserPreferences, preset: ThemePreset): UserPreferences {
  return {
    ...prefs,
    presetId: preset.id,
    themeId: preset.themeId,
    skinId: toLegacySkinId(preset.themeId),
    wallpaperId: preset.recommendedWallpaperId,
    accentColor: preset.recommendedAccent,
    material: preset.recommendedMaterial,
    accessibility: {
      ...prefs.accessibility,
      reduceTransparency: preset.recommendedMaterial === 'solid',
    },
  };
}
