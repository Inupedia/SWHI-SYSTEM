import { UserPreferencesSchema } from '@swhi/system-contracts';
import { BUILTIN_THEME_PACKAGES } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import {
  applyThemeBundle,
  effectiveMaterial,
  isReduceTransparencyActive,
  isThemeCustomized,
  toggleReduceTransparencyPreferences,
} from './appearance-preset';

const xuanzhi = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'xuanzhi')!;
const graphite = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'graphite')!;
const command = BUILTIN_THEME_PACKAGES.find((pkg) => pkg.manifest.id === 'command')!;

describe('Theme System v2 appearance bundles', () => {
  it('applies a theme bundle defaults and detects single-axis user overrides as customized', () => {
    const base = UserPreferencesSchema.parse({});
    const applied = applyThemeBundle(base, xuanzhi);

    expect(applied.themeId).toBe('xuanzhi');
    expect(applied.wallpaperId).toBe('wp-xuanzhi');
    expect(applied.material).toBe('frosted');
    expect(applied.density).toBe('regular');
    expect(applied.accentColor).toBe('theme');
    expect(isThemeCustomized(applied, xuanzhi)).toBe(false);

    const customDensity = { ...applied, density: 'compact' as const };
    expect(isThemeCustomized(customDensity, xuanzhi)).toBe(true);

    const customWallpaper = { ...applied, wallpaperId: 'wp-vector-horizon' as const };
    expect(isThemeCustomized(customWallpaper, xuanzhi)).toBe(true);
  });

  it('enforces dark-only constraints for Command and solid/compact defaults for Graphite while preserving accessibility', () => {
    const base = UserPreferencesSchema.parse({
      theme: 'light',
      accentColor: 'crimson',
      accessibility: { reduceMotion: true, reduceTransparency: false, highContrast: true },
    });

    const appliedGraphite = applyThemeBundle(base, graphite);
    expect(appliedGraphite.themeId).toBe('graphite');
    expect(appliedGraphite.material).toBe('solid');
    expect(appliedGraphite.density).toBe('compact');
    expect(appliedGraphite.accessibility.reduceTransparency).toBe(true);
    expect(appliedGraphite.accessibility.reduceMotion).toBe(true);
    expect(appliedGraphite.accessibility.highContrast).toBe(true);
    expect(isThemeCustomized(appliedGraphite, graphite)).toBe(false);

    const appliedCommand = applyThemeBundle(base, command);
    expect(appliedCommand.theme).toBe('dark');
    expect(appliedCommand.themeId).toBe('command');
    expect(appliedCommand.wallpaperId).toBe('wp-command');
    expect(appliedCommand.density).toBe('compact');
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
