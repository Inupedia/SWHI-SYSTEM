import type { SurfaceMaterial, UserPreferences } from '@swhi/system-contracts';
import type { ThemePackage } from '@swhi/system-theme';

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
 * Applies a Theme System v2 visual-language bundle:
 * resets theme-owned defaults (material, wallpaper, density, accentColor) while preserving
 * user accessibility flags and enforcing hard mode constraints (e.g., dark-only Command).
 */
export function applyThemeBundle(prefs: UserPreferences, pkg: ThemePackage): UserPreferences {
  const { defaults, constraints } = pkg.manifest;
  const darkOnly =
    constraints.supportedModes.length === 1 && constraints.supportedModes[0] === 'dark';

  return {
    ...prefs,
    theme: darkOnly ? 'dark' : prefs.theme,
    themeId: pkg.manifest.id,
    material: defaults.material,
    wallpaperId: defaults.wallpaperId,
    density: defaults.density,
    accentColor: defaults.accentColor,
    customAccentHex: null,
    accessibility: {
      ...prefs.accessibility,
      reduceTransparency: defaults.material === 'solid',
    },
  };
}

/**
 * Returns true when the user has overridden any of the active theme's recommended defaults
 * (material, wallpaper, density, or accent color).
 */
export function isThemeCustomized(prefs: UserPreferences, pkg: ThemePackage): boolean {
  const { defaults } = pkg.manifest;
  return (
    prefs.themeId === pkg.manifest.id &&
    (effectiveMaterial(prefs) !== defaults.material ||
      prefs.wallpaperId !== defaults.wallpaperId ||
      prefs.density !== defaults.density ||
      prefs.accentColor !== defaults.accentColor)
  );
}
