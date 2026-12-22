import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_PACKAGES,
  DENSITY_TOKENS,
  PROTECTED_BASE_TOKENS,
  ThemeEngine,
  ThemeRegistry,
  getActiveCalendarFestival,
  getContrastRatio,
  isSafeTokenValue,
  migrateLegacyPreferencesInput,
  sanitizeThemeTokens,
  validateThemePackage,
} from './index.js';

describe('@swhi/system-theme v2 engine', () => {
  it('validates all 5 built-in visual-language DTCG theme packages cleanly', () => {
    expect(BUILTIN_THEME_PACKAGES.map((p) => p.manifest.id)).toEqual([
      'jingwei',
      'xuanzhi',
      'graphite',
      'qingshan',
      'command',
    ]);
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      const res = validateThemePackage(pkg);
      expect(res.valid, `${pkg.manifest.id}: ${res.errors.join(', ')}`).toBe(true);
    }
  });

  it('differentiates shape, typography, shadow, density, and motion across all 5 themes', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const jingwei = engine.resolve({ resolvedTheme: 'light', themeId: 'jingwei', density: 'regular' });
    const xuanzhi = engine.resolve({ resolvedTheme: 'light', themeId: 'xuanzhi', density: 'regular' });
    const graphite = engine.resolve({ resolvedTheme: 'dark', themeId: 'graphite', density: 'compact' });
    const qingshan = engine.resolve({ resolvedTheme: 'light', themeId: 'qingshan', density: 'comfortable' });
    const command = engine.resolve({ resolvedTheme: 'light', themeId: 'command', density: 'compact' });

    // Radius personalities diverge cleanly
    expect(jingwei.tokens['--swhi-radius-md']).toBe('10px');
    expect(xuanzhi.tokens['--swhi-radius-md']).toBe('6px');
    expect(graphite.tokens['--swhi-radius-md']).toBe('3px');
    expect(qingshan.tokens['--swhi-radius-md']).toBe('14px');
    expect(command.tokens['--swhi-radius-md']).toBe('3px');

    // Typography personalities diverge (Noto Serif SC for Xuanzhi, JetBrains Mono for Graphite/Command)
    expect(xuanzhi.tokens['--swhi-font-display']).toContain('SWHI Noto Serif SC');
    expect(graphite.tokens['--swhi-font-mono']).toContain('SWHI JetBrains Mono');
    expect(command.tokens['--swhi-font-mono']).toContain('SWHI JetBrains Mono');

    // Control heights follow density tiers (compact 28/32/36, regular 32/36/40, comfortable 36/40/44)
    expect(graphite.tokens['--swhi-control-height']).toBe(DENSITY_TOKENS.compact['--swhi-control-height']);
    expect(jingwei.tokens['--swhi-control-height']).toBe(DENSITY_TOKENS.regular['--swhi-control-height']);
    expect(qingshan.tokens['--swhi-control-height']).toBe(DENSITY_TOKENS.comfortable['--swhi-control-height']);

    // Motion physics differ per theme
    expect(graphite.tokens['--swhi-motion-press']).toBe('60ms');
    expect(xuanzhi.tokens['--swhi-motion-press']).toBe('140ms');

    // Command theme enforces dark-only constraint even when light mode is requested
    expect(command.resolvedTheme).toBe('dark');
    expect(command.tokens['--swhi-color-surface-canvas']).toBe('#070d16');
  });

  it('guarantees WCAG AA (>= 4.5:1) contrast for text, primary action, and accent soft pairs across all themes and modes', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      for (const mode of pkg.manifest.constraints.supportedModes) {
        const snap = engine.resolve({ resolvedTheme: mode, themeId: pkg.manifest.id });

        expect(
          getContrastRatio(snap.tokens['--swhi-color-text-primary']!, snap.tokens['--swhi-color-surface-card']!),
          `${pkg.manifest.id}/${mode} body card contrast`
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          getContrastRatio(snap.tokens['--swhi-color-text-primary']!, snap.tokens['--swhi-color-surface-canvas']!),
          `${pkg.manifest.id}/${mode} body canvas contrast`
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          getContrastRatio(snap.tokens['--swhi-color-text-muted']!, snap.tokens['--swhi-color-surface-card']!),
          `${pkg.manifest.id}/${mode} muted text contrast`
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          getContrastRatio(snap.tokens['--swhi-color-action-on-primary']!, snap.tokens['--swhi-color-action-primary']!),
          `${pkg.manifest.id}/${mode} primary CTA contrast`
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          getContrastRatio(snap.tokens['--swhi-color-accent-foreground']!, snap.tokens['--swhi-color-accent-soft']!),
          `${pkg.manifest.id}/${mode} accent soft contrast`
        ).toBeGreaterThanOrEqual(4.5);

        expect(
          getContrastRatio(snap.tokens['--swhi-color-sidebar-accent-fg']!, snap.tokens['--swhi-color-sidebar-accent']!),
          `${pkg.manifest.id}/${mode} sidebar accent contrast`
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('protects status.* and domain.* semantic tokens even under festive overlays and custom accents', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'xuanzhi',
      accentColor: 'custom',
      customAccentHex: '#ff0033',
      festiveOverlay: { mode: 'manual', festivalId: 'spring-festival' },
    });

    expect(snap.festiveId).toBe('spring-festival');
    expect(snap.tokens['--swhi-color-status-danger']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-status-danger']
    );
    expect(snap.tokens['--swhi-color-domain-flood-emergency']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-domain-flood-emergency']
    );
    expect(snap.tokens['--swhi-color-domain-water']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-domain-water']
    );
    expect(
      getContrastRatio(snap.tokens['--swhi-color-action-on-primary']!, snap.tokens['--swhi-color-action-primary']!)
    ).toBeGreaterThanOrEqual(4.5);
  });

  it('activates festive overlays automatically inside lunar/solar windows and suppresses them in Command or Reduced Motion', () => {
    // 2026 Lunar New Year is Feb 17
    expect(getActiveCalendarFestival(new Date('2026-02-17T12:00:00+08:00'))?.id).toBe('spring-festival');
    // 2026 Dragon Boat is Jun 19
    expect(getActiveCalendarFestival(new Date('2026-06-19T12:00:00+08:00'))?.id).toBe('dragon-boat');
    // 2026 Mid-Autumn is Sep 25
    expect(getActiveCalendarFestival(new Date('2026-09-25T12:00:00+08:00'))?.id).toBe('mid-autumn');
    // National Day Oct 1
    expect(getActiveCalendarFestival(new Date('2026-10-01T12:00:00+08:00'))?.id).toBe('national-day');
    // New Year Dec 31
    expect(getActiveCalendarFestival(new Date('2026-12-31T12:00:00+08:00'))?.id).toBe('new-year');
    // Ordinary weekday
    expect(getActiveCalendarFestival(new Date('2026-04-15T12:00:00+08:00'))).toBeNull();

    const engine = new ThemeEngine(new ThemeRegistry());
    const springDate = new Date('2026-02-17T12:00:00+08:00');
    const jingweiSpring = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'jingwei',
      festiveOverlay: { mode: 'auto', festivalId: null },
      now: springDate,
    });
    expect(jingweiSpring.festiveId).toBe('spring-festival');

    // Command theme suppresses auto festive overlay by default
    const commandSpring = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'command',
      festiveOverlay: { mode: 'auto', festivalId: null },
      now: springDate,
    });
    expect(commandSpring.festiveId).toBeNull();

    // Reduced motion suppresses even manual festive overlay
    const reducedSpring = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'jingwei',
      festiveOverlay: { mode: 'manual', festivalId: 'spring-festival' },
      reducedMotion: true,
    });
    expect(reducedSpring.festiveId).toBeNull();
  });

  it('migrates legacy v1 theme IDs, seasonal skins, and wallpaper IDs cleanly without data loss', () => {
    const migratedWarm = migrateLegacyPreferencesInput({
      themeId: 'warm',
      wallpaperId: 'swhi-dusk',
      skinId: 'default',
      presetId: null,
      fontScale: 'large',
    }) as Record<string, unknown>;
    expect(migratedWarm.themeId).toBe('xuanzhi');
    expect(migratedWarm.wallpaperId).toBe('wp-xuanzhi');
    expect(migratedWarm.fontScale).toBe('large');
    expect('skinId' in migratedWarm).toBe(false);
    expect('presetId' in migratedWarm).toBe(false);

    const migratedSeasonal = migrateLegacyPreferencesInput({
      themeId: 'spring-festival',
      wallpaperId: 'swhi-spring-lantern',
    }) as Record<string, unknown>;
    expect(migratedSeasonal.themeId).toBe('jingwei');
    expect(migratedSeasonal.wallpaperId).toBe('wp-jingwei');
    expect(migratedSeasonal.festiveOverlay).toEqual({
      mode: 'manual',
      festivalId: 'spring-festival',
    });

    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({ resolvedTheme: 'light', themeId: 'qing-shan' });
    expect(snap.themeId).toBe('qingshan');
  });

  it('accepts v2 shape/font/motion/shadow tokens and blocks CSS injection in sanitizeThemeTokens', () => {
    expect(isSafeTokenValue('10px', '--swhi-radius-md')).toBe(true);
    expect(isSafeTokenValue('-0.02em', '--swhi-tracking-display')).toBe(true);
    expect(isSafeTokenValue('160ms', '--swhi-motion-feedback')).toBe(true);
    expect(isSafeTokenValue('cubic-bezier(0.22, 1, 0.36, 1)', '--swhi-motion-ease')).toBe(true);
    expect(isSafeTokenValue('"SWHI Noto Serif SC", Georgia, serif', '--swhi-font-display')).toBe(true);
    expect(isSafeTokenValue('url(https://evil.example/font.woff2)', '--swhi-font-display')).toBe(false);
    expect(isSafeTokenValue('26px; background: url(https://evil.example)')).toBe(false);

    const clean = sanitizeThemeTokens({
      '--swhi-color-action-primary': '#0a5fd6',
      '--swhi-radius-md': '6px',
      '--swhi-color-surface-card': 'url(javascript:alert(1))',
      '--swhi-color-status-danger': '#00ff00',
      '--swhi-color-domain-water': '#ff00ff',
      '--evil-var': '#000000',
    });
    expect(clean).toEqual({
      '--swhi-color-action-primary': '#0a5fd6',
      '--swhi-radius-md': '6px',
    });
  });

  it('filters SDK payloads by App Manifest appearance support and supportsDensity', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'qingshan',
      density: 'comfortable',
      fontScale: 'large',
    });

    const fullPayload = engine.toSdkPayload(snap, { support: 'full' });
    expect(Object.keys(fullPayload.tokens ?? {}).length).toBeGreaterThan(50);
    expect(fullPayload.density).toBe('comfortable');

    const fixedDensity = engine.toSdkPayload(snap, { support: 'full', supportsDensity: false });
    expect(fixedDensity.density).toBe('regular');
    expect(fixedDensity.tokens?.['--swhi-control-height']).toBe('2.5rem');

    const colorPayload = engine.toSdkPayload(snap, { support: 'color' });
    expect(colorPayload.tokens?.['--swhi-color-action-primary']).toBeDefined();
    expect(colorPayload.tokens?.['--swhi-radius-md']).toBeUndefined();

    const modePayload = engine.toSdkPayload(snap, { support: 'mode' });
    expect(modePayload.tokens).toEqual({});

    const nonePayload = engine.toSdkPayload(snap, { support: 'none', supportedModes: ['light'] });
    expect(nonePayload.resolvedTheme).toBe('light');
    expect(nonePayload.tokens).toEqual({});
  });
});
