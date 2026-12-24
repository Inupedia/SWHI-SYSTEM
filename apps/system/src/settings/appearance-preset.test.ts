import { UserPreferencesSchema } from '@swhi/system-contracts';
import { BUILTIN_THEME_PACKAGES } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import {
  applyThemeBundle,
  effectiveMaterial,
  isFocusModeActive,
  isReduceTransparencyActive,
  isThemeCustomized,
  toggleFocusModePreferences,
  toggleReduceTransparencyPreferences,
} from './appearance-preset';

const nativeDefault = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'default')!;
const panda = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'panda')!;
const tianyuan = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'tianyuan')!;
const cyberCat = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'cyber-cat')!;

describe('Theme System v3 appearance bundles', () => {
  it('defaults to skinless macOS 26 default theme and disables immersion decorations when applied', () => {
    const base = UserPreferencesSchema.parse({});
    expect(base.themeId).toBe('default');

    const appliedDefault = applyThemeBundle(base, nativeDefault);
    expect(appliedDefault.themeId).toBe('default');
    expect(appliedDefault.material).toBe('liquid-glass');
    expect(appliedDefault.density).toBe('regular');
    expect(appliedDefault.immersion).toEqual({
      frameMascotEnabled: false,
      cursorEnabled: false,
      themedEmojiEnabled: false,
    });
    expect(isThemeCustomized(appliedDefault, nativeDefault)).toBe(false);
  });

  it('applies an optional themed bundle defaults and detects user overrides as customized', () => {
    const base = UserPreferencesSchema.parse({});
    const applied = applyThemeBundle(base, tianyuan);

    expect(applied.themeId).toBe('tianyuan');
    expect(applied.material).toBe('liquid-glass');
    expect(applied.density).toBe('regular');
    expect(applied.accentColor).toBe('theme');
    expect(applied.immersion).toEqual({
      frameMascotEnabled: true,
      cursorEnabled: true,
      themedEmojiEnabled: true,
    });
    expect(isThemeCustomized(applied, tianyuan)).toBe(false);

    // Unified 40/48px scale retires density overrides; legacy density drift does not mark customized.
    const legacyDensity = { ...applied, density: 'compact' as const };
    expect(isThemeCustomized(legacyDensity, tianyuan)).toBe(false);

    const customAccent = { ...applied, accentColor: 'crimson' as const };
    expect(isThemeCustomized(customAccent, tianyuan)).toBe(true);

    const cursorPaused = {
      ...applied,
      immersion: { ...applied.immersion, cursorEnabled: false },
    };
    expect(isThemeCustomized(cursorPaused, tianyuan)).toBe(true);
  });

  it('defaults Cyber-Cat to dark mode and frosted while keeping unified regular density and preserving accessibility', () => {
    const base = UserPreferencesSchema.parse({
      theme: 'light',
      accentColor: 'crimson',
      accessibility: { reduceMotion: true, reduceTransparency: false, highContrast: true },
    });

    const appliedCyber = applyThemeBundle(base, cyberCat);
    expect(appliedCyber.theme).toBe('dark');
    expect(appliedCyber.themeId).toBe('cyber-cat');
    expect(appliedCyber.material).toBe('frosted');
    expect(appliedCyber.density).toBe('regular');
    expect(appliedCyber.accessibility.reduceMotion).toBe(true);
    expect(appliedCyber.accessibility.highContrast).toBe(true);
    expect(isThemeCustomized(appliedCyber, cyberCat)).toBe(false);

    const appliedPanda = applyThemeBundle(base, panda);
    expect(appliedPanda.theme).toBe('light');
    expect(appliedPanda.themeId).toBe('panda');
  });

  it('toggles one-click Focus Mode cleanly while preserving themed emoji preference', () => {
    const base = applyThemeBundle(UserPreferencesSchema.parse({}), panda);
    expect(isFocusModeActive(base)).toBe(false);

    const focused = toggleFocusModePreferences(base, true);
    expect(isFocusModeActive(focused)).toBe(true);
    expect(focused.immersion.frameMascotEnabled).toBe(false);
    expect(focused.immersion.cursorEnabled).toBe(false);
    expect(focused.immersion.themedEmojiEnabled).toBe(true);

    const restored = toggleFocusModePreferences(focused, false);
    expect(isFocusModeActive(restored)).toBe(false);
    expect(restored.immersion.frameMascotEnabled).toBe(true);
    expect(restored.immersion.cursorEnabled).toBe(true);
  });

  it('toggles reduceTransparency non-destructively without overwriting frosted material', () => {
    const frosted = UserPreferencesSchema.parse({
      material: 'frosted',
      accessibility: { reduceMotion: false, reduceTransparency: false, highContrast: false },
    });

    const enabled = toggleReduceTransparencyPreferences(frosted, true);
    expect(enabled.accessibility.reduceTransparency).toBe(true);
    expect(enabled.material).toBe('frosted');
    expect(effectiveMaterial(enabled)).toBe('solid');
    expect(isReduceTransparencyActive(enabled)).toBe(true);

    const disabled = toggleReduceTransparencyPreferences(enabled, false);
    expect(disabled.accessibility.reduceTransparency).toBe(false);
    expect(disabled.material).toBe('frosted');
    expect(effectiveMaterial(disabled)).toBe('frosted');
    expect(isReduceTransparencyActive(disabled)).toBe(false);
  });

  it('leaves solid material only when disabling reduceTransparency while material is solid', () => {
    const solid = UserPreferencesSchema.parse({
      material: 'solid',
      accessibility: { reduceMotion: false, reduceTransparency: false, highContrast: false },
    });
    expect(isReduceTransparencyActive(solid)).toBe(true);

    const disabled = toggleReduceTransparencyPreferences(solid, false);
    expect(disabled.material).toBe('liquid-glass');
    expect(disabled.accessibility.reduceTransparency).toBe(false);
    expect(isReduceTransparencyActive(disabled)).toBe(false);
  });
});
