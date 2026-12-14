import { UserPreferencesSchema } from '@swhi/system-contracts';
import { BUILTIN_THEME_PRESETS } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import {
  applyPresetPreferences,
  effectiveMaterial,
  isPresetMatched,
  isReduceTransparencyActive,
  toggleReduceTransparencyPreferences,
} from './appearance-preset';

const spring = BUILTIN_THEME_PRESETS.find((preset) => preset.id === 'spring-festival');

describe('appearance presets', () => {
  it('treats a fully applied preset as matched and a single axis change as customized', () => {
    expect(spring).toBeTruthy();
    const base = UserPreferencesSchema.parse({});
    const applied = applyPresetPreferences(base, spring!);
    expect(isPresetMatched(applied, spring!)).toBe(true);
    expect(applied.themeId).toBe('spring-festival');
    expect(applied.wallpaperId).toBe(spring!.recommendedWallpaperId);
    expect(applied.presetId).toBe('spring-festival');

    const customWallpaper = { ...applied, wallpaperId: 'swhi-ocean' as const };
    expect(isPresetMatched(customWallpaper, spring!)).toBe(false);
    expect(customWallpaper.presetId).toBe('spring-festival');
  });

  it('restores the preset bundle, including solid material when that is the recommendation', () => {
    const base = UserPreferencesSchema.parse({
      themeId: 'graphite',
      wallpaperId: 'swhi-slate',
      accentColor: 'crimson',
      material: 'frosted',
      accessibility: { reduceMotion: true, reduceTransparency: true, highContrast: true },
    });
    const restored = applyPresetPreferences(base, spring!);
    expect(isPresetMatched(restored, spring!)).toBe(true);
    expect(effectiveMaterial(restored)).toBe(spring!.recommendedMaterial);
    expect(restored.accessibility.reduceMotion).toBe(true);
    expect(restored.accessibility.highContrast).toBe(true);
    expect(restored.accessibility.reduceTransparency).toBe(false);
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
