import {
  DEFAULT_THEME_IMMERSION,
  type SurfaceMaterial,
  type UserPreferences,
} from '@swhi/system-contracts';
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
 * SettingsWindow and ControlCenterPanel.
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

/** True when all dynamic shell decorations (pet, frame mascots, custom cursor) are paused for focus. */
export function isFocusModeActive(prefs: UserPreferences): boolean {
  return (
    !prefs.immersion.petEnabled &&
    !prefs.immersion.frameMascotEnabled &&
    !prefs.immersion.cursorEnabled
  );
}

/** One-click Focus Mode switch in Control Center / Settings (pauses or restores full dynamic immersion). */
export function toggleFocusModePreferences(
  prefs: UserPreferences,
  focusEnabled: boolean
): UserPreferences {
  return {
    ...prefs,
    immersion: focusEnabled
      ? {
          petEnabled: false,
          frameMascotEnabled: false,
          cursorEnabled: false,
          themedEmojiEnabled: prefs.immersion.themedEmojiEnabled,
        }
      : { ...DEFAULT_THEME_IMMERSION },
  };
}

/**
 * Applies a Theme System v3 full-dimensional dynamic theme bundle:
 * switches to the theme's recommended mode (when specified, e.g. Cyber-Cat dark default),
 * resets material/density/accent defaults, and activates full immersion switches.
 */
export function applyThemeBundle(prefs: UserPreferences, pkg: ThemePackage): UserPreferences {
  const { defaults, world } = pkg.manifest;
  const nextThemeMode = world.defaultMode ?? prefs.theme;

  return {
    ...prefs,
    theme: nextThemeMode,
    themeId: pkg.manifest.id,
    material: defaults.material,
    density: defaults.density,
    accentColor: defaults.accentColor,
    customAccentHex: null,
    immersion: { ...DEFAULT_THEME_IMMERSION },
    accessibility: {
      ...prefs.accessibility,
      reduceTransparency: defaults.material === 'solid',
    },
  };
}

/**
 * Returns true when the user has overridden any of the active theme's recommended defaults.
 */
export function isThemeCustomized(prefs: UserPreferences, pkg: ThemePackage): boolean {
  const { defaults } = pkg.manifest;
  const immersionChanged =
    !prefs.immersion.petEnabled ||
    !prefs.immersion.frameMascotEnabled ||
    !prefs.immersion.cursorEnabled ||
    !prefs.immersion.themedEmojiEnabled;
  return (
    prefs.themeId === pkg.manifest.id &&
    (effectiveMaterial(prefs) !== defaults.material ||
      prefs.density !== defaults.density ||
      prefs.accentColor !== defaults.accentColor ||
      immersionChanged)
  );
}
