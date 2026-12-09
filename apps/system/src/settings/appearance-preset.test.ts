import { UserPreferencesSchema } from '@swhi/system-contracts';
import { BUILTIN_THEME_PRESETS } from '@swhi/system-theme';
import { describe, expect, it } from 'vitest';
import { applyPresetPreferences, effectiveMaterial, isPresetMatched } from './appearance-preset';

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
});
