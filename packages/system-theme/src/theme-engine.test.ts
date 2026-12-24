import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_PACKAGES,
  DENSITY_TOKENS,
  PROTECTED_BASE_TOKENS,
  ThemeEngine,
  ThemeRegistry,
  getBuiltinThemeCursors,
  getContrastRatio,
  isSafeTokenValue,
  migrateLegacyPreferencesInput,
  sanitizeThemeTokens,
  validateThemePackage,
} from './index.js';

describe('@swhi/system-theme v3 engine', () => {
  it('validates native macOS 26 default and all 5 optional themed DTCG packages cleanly', () => {
    expect(BUILTIN_THEME_PACKAGES.map((p) => p.manifest.id)).toEqual([
      'default',
      'panda',
      'tianyuan',
      'jiangtun',
      'cyber-cat',
      'red-panda',
    ]);
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      const res = validateThemePackage(pkg);
      expect(res.valid, `${pkg.manifest.id}: ${res.errors.join(', ')}`).toBe(true);
    }
  });

  it('differentiates shape, typography, density, motion, and hardware cursors across themes', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const nativeDefault = engine.resolve({ resolvedTheme: 'light', themeId: 'default', density: 'regular' });
    const panda = engine.resolve({ resolvedTheme: 'light', themeId: 'panda', density: 'regular' });
    const tianyuan = engine.resolve({ resolvedTheme: 'light', themeId: 'tianyuan', density: 'comfortable' });
    const jiangtun = engine.resolve({ resolvedTheme: 'light', themeId: 'jiangtun', density: 'regular' });
    const cyberCat = engine.resolve({ resolvedTheme: 'dark', themeId: 'cyber-cat', density: 'compact' });
    const redPanda = engine.resolve({ resolvedTheme: 'light', themeId: 'red-panda', density: 'regular' });

    expect(nativeDefault.tokens['--swhi-radius-md']).toBe('10px');
    expect(nativeDefault.immersion).toEqual({
      frameMascotEnabled: false,
      cursorEnabled: false,
      themedEmojiEnabled: false,
    });
    expect(panda.tokens['--swhi-radius-md']).toBe('12px');
    expect(tianyuan.tokens['--swhi-radius-md']).toBe('14px');
    expect(jiangtun.tokens['--swhi-radius-md']).toBe('14px');
    expect(cyberCat.tokens['--swhi-radius-md']).toBe('6px');
    expect(redPanda.tokens['--swhi-radius-md']).toBe('10px');

    expect(redPanda.tokens['--swhi-font-display']).toContain('SWHI Noto Serif SC');
    expect(cyberCat.tokens['--swhi-font-mono']).toContain('SWHI JetBrains Mono');

    expect(cyberCat.density).toBe('regular');
    expect(tianyuan.density).toBe('regular');
    expect(cyberCat.tokens['--swhi-control-height']).toBe('2.5rem');
    expect(cyberCat.tokens['--swhi-control-height-lg']).toBe('3rem');
    expect(panda.tokens['--swhi-control-height']).toBe(DENSITY_TOKENS.regular['--swhi-control-height']);
    expect(tianyuan.tokens['--swhi-control-height']).toBe(DENSITY_TOKENS.regular['--swhi-control-height']);

    expect(cyberCat.tokens['--swhi-motion-press']).toBe('65ms');
    expect(redPanda.tokens['--swhi-motion-press']).toBe('130ms');

    // All themes support both light and dark modes (including Cyber-Cat light holo mode)
    const cyberLight = engine.resolve({ resolvedTheme: 'light', themeId: 'cyber-cat' });
    expect(cyberLight.resolvedTheme).toBe('light');

    expect(getBuiltinThemeCursors('default')).toEqual({
      default: 'auto',
      pointer: 'pointer',
      grab: 'grab',
      grabbing: 'grabbing',
    });

    for (const pkg of BUILTIN_THEME_PACKAGES) {
      if (pkg.manifest.id === 'default') continue;
      const cursors = getBuiltinThemeCursors(pkg.manifest.id);
      expect(cursors.default).toContain('data:image/svg+xml,');
      expect(cursors.pointer).toContain('data:image/svg+xml,');
      expect(cursors.grab).toContain('data:image/svg+xml,');
      expect(cursors.grabbing).toContain('data:image/svg+xml,');
      expect(cursors.default).not.toContain('data:image/png;base64,');
    }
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

  it('protects status.* and domain.* semantic tokens and disables decorative immersion under highContrast', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'red-panda',
      accentColor: 'custom',
      customAccentHex: '#ff0033',
      highContrast: true,
    });

    expect(snap.immersion.frameMascotEnabled).toBe(false);
    expect(snap.immersion.cursorEnabled).toBe(false);
    expect(snap.tokens['--swhi-color-status-danger']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-status-danger']
    );
    expect(snap.tokens['--swhi-color-domain-flood-emergency']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-domain-flood-emergency']
    );
  });

  it('migrates legacy v1 and v2 theme IDs cleanly and strips obsolete wallpaper/festive/pet fields', () => {
    const migratedV2 = migrateLegacyPreferencesInput({
      themeId: 'command',
      wallpaperId: 'wp-command',
      festiveOverlay: { mode: 'auto', festivalId: null },
      immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
      fontScale: 'large',
    }) as Record<string, unknown>;
    expect(migratedV2.themeId).toBe('cyber-cat');
    expect(migratedV2.fontScale).toBe('large');
    expect('wallpaperId' in migratedV2).toBe(false);
    expect('festiveOverlay' in migratedV2).toBe(false);
    expect('petEnabled' in (migratedV2.immersion as Record<string, unknown>)).toBe(false);

    const migratedV1 = migrateLegacyPreferencesInput({
      themeId: 'warm',
      skinId: 'default',
      presetId: null,
    }) as Record<string, unknown>;
    expect(migratedV1.themeId).toBe('tianyuan');
    expect('skinId' in migratedV1).toBe(false);
    expect('presetId' in migratedV1).toBe(false);

    const engine = new ThemeEngine(new ThemeRegistry());
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'default' }).themeId).toBe('default');
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'jingwei' }).themeId).toBe('default');
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'qingshan' }).themeId).toBe('jiangtun');
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'xuanzhi' }).themeId).toBe('red-panda');
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'koi' }).themeId).toBe('red-panda');
    expect(engine.resolve({ resolvedTheme: 'light', themeId: 'shiba' }).themeId).toBe('tianyuan');
  });

  it('blocks CSS url() injection in sanitizeThemeTokens', () => {
    expect(isSafeTokenValue('10px', '--swhi-radius-md')).toBe(true);
    expect(isSafeTokenValue('url(https://evil.example/cursor.svg)', '--swhi-font-display')).toBe(false);
    expect(isSafeTokenValue('26px; background: url(https://evil.example)')).toBe(false);

    const clean = sanitizeThemeTokens({
      '--swhi-color-action-primary': '#157347',
      '--swhi-radius-md': '12px',
      '--swhi-color-surface-card': 'url(javascript:alert(1))',
      '--swhi-color-status-danger': '#00ff00',
      '--swhi-color-domain-water': '#ff00ff',
      '--evil-var': '#000000',
    });
    expect(clean).toEqual({
      '--swhi-color-action-primary': '#157347',
      '--swhi-radius-md': '12px',
    });
  });

  it('filters SDK payloads by App Manifest appearance support and propagates immersion flags', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'tianyuan',
      density: 'comfortable',
      fontScale: 'large',
      immersion: { frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: false },
    });

    const fullPayload = engine.toSdkPayload(snap, { support: 'full' });
    expect(Object.keys(fullPayload.tokens ?? {}).length).toBeGreaterThan(50);
    expect(fullPayload.immersion.cursorEnabled).toBe(true);
    expect(fullPayload.immersion.themedEmojiEnabled).toBe(false);

    const modePayload = engine.toSdkPayload(snap, { support: 'mode' });
    expect(modePayload.tokens).toEqual({});
    expect(modePayload.immersion.cursorEnabled).toBe(false);

    const nonePayload = engine.toSdkPayload(snap, { support: 'none', supportedModes: ['light'] });
    expect(nonePayload.resolvedTheme).toBe('light');
    expect(nonePayload.tokens).toEqual({});
  });
});
