import type { UserPreferences } from '@swhi/system-contracts';

/**
 * Returns true only when preference fields that affect resolved theme tokens,
 * CSS custom properties, or immersion chrome actually changed.
 */
export function didAppearancePreferencesChange(
  prev: UserPreferences,
  next: UserPreferences
): boolean {
  return (
    prev.theme !== next.theme ||
    prev.themeId !== next.themeId ||
    prev.accentColor !== next.accentColor ||
    (prev.customAccentHex ?? null) !== (next.customAccentHex ?? null) ||
    prev.material !== next.material ||
    prev.density !== next.density ||
    prev.fontScale !== next.fontScale ||
    prev.immersion.frameMascotEnabled !== next.immersion.frameMascotEnabled ||
    prev.immersion.cursorEnabled !== next.immersion.cursorEnabled ||
    prev.immersion.themedEmojiEnabled !== next.immersion.themedEmojiEnabled ||
    prev.accessibility.reduceMotion !== next.accessibility.reduceMotion ||
    prev.accessibility.reduceTransparency !== next.accessibility.reduceTransparency ||
    prev.accessibility.highContrast !== next.accessibility.highContrast
  );
}

/**
 * Returns true only when Dock geometry preferences that affect desktop workArea
 * dimensions actually changed (pinnedAppIds / magnification / minimizeEffect do not).
 */
export function didDockViewportPreferencesChange(
  prev: UserPreferences,
  next: UserPreferences
): boolean {
  return (
    prev.dock.position !== next.dock.position ||
    prev.dock.iconSize !== next.dock.iconSize ||
    prev.dock.autoHide !== next.dock.autoHide ||
    (prev.windows?.tileGap ?? true) !== (next.windows?.tileGap ?? true)
  );
}
