import { describe, expect, it } from 'vitest';
import {
  BUILTIN_THEME_PACKAGES,
  PROTECTED_BASE_TOKENS,
  ThemeEngine,
  ThemeRegistry,
  getContrastRatio,
  isSafeTokenValue,
  sanitizeThemeTokens,
  validateThemePackage,
} from './index.js';

describe('@swhi/system-theme engine', () => {
  it('emits widget shell tokens on every built-in theme without recoloring protected semantics', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      for (const mode of ['light', 'dark'] as const) {
        const snap = engine.resolve({ resolvedTheme: mode, themeId: pkg.manifest.id });
        expect(snap.tokens['--swhi-shell-widget-bg'], `${pkg.manifest.id}/${mode} widget bg`).toBeTruthy();
        expect(snap.tokens['--swhi-shell-widget-border'], `${pkg.manifest.id}/${mode} widget border`).toBeTruthy();
        expect(snap.tokens['--swhi-shell-widget-blur']).toBe('26px');
        expect(snap.tokens['--swhi-shell-widget-shadow']).toContain('rgba');
        expect(snap.tokens['--swhi-color-status-danger']).toBe(
          PROTECTED_BASE_TOKENS[mode]['--swhi-color-status-danger']
        );
        expect(snap.tokens['--swhi-color-domain-flood-warning']).toBe(
          PROTECTED_BASE_TOKENS[mode]['--swhi-color-domain-flood-warning']
        );
      }
    }
  });

  it('accepts widget blur and shadow token values and still rejects CSS injection', () => {
    expect(isSafeTokenValue('26px')).toBe(true);
    expect(
      isSafeTokenValue(
        '0 1px 2px rgba(15, 23, 42, 0.05), inset 0 1px 0 rgba(255, 255, 255, 0.58)'
      )
    ).toBe(true);
    expect(isSafeTokenValue('0 8px 24px url(https://evil.example/x)')).toBe(false);
    expect(isSafeTokenValue('26px; background: url(https://evil.example)')).toBe(false);
  });

  it('emits unified macOS 26 material tokens (transparent menubar, solid windowSurface, clear/regular/frosted glass, dock shadow)', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      for (const mode of ['light', 'dark'] as const) {
        const snap = engine.resolve({ resolvedTheme: mode, themeId: pkg.manifest.id });
        expect(snap.tokens['--swhi-shell-menubar-bg'], `${pkg.manifest.id}/${mode} menubar`).toBe('transparent');
        expect(snap.tokens['--swhi-shell-window-surface'], `${pkg.manifest.id}/${mode} solid window surface`).toMatch(
          /^#[0-9a-fA-F]{6}$/
        );
        expect(snap.tokens['--swhi-shell-glass-regular']).toBeTruthy();
        expect(snap.tokens['--swhi-shell-glass-clear']).toBeTruthy();
        expect(snap.tokens['--swhi-shell-glass-frosted']).toBeTruthy();
        expect(snap.tokens['--swhi-shell-dock-shadow']).toContain('rgba');
      }
    }
    const hcLight = engine.resolve({ resolvedTheme: 'light', themeId: 'default', highContrast: true });
    expect(hcLight.tokens['--swhi-shell-menubar-bg']).toBe('#ffffff');
    const hcDark = engine.resolve({ resolvedTheme: 'dark', themeId: 'default', highContrast: true });
    expect(hcDark.tokens['--swhi-shell-menubar-bg']).toBe('#0c0c0e');
  });

  it('never emits static top hairline bars or header sheen washes on built-in themes or custom accents', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      expect(pkg.manifest.atmosphere?.effect).toBeTruthy();
      for (const mode of ['light', 'dark'] as const) {
        const snap = engine.resolve({
          resolvedTheme: mode,
          themeId: pkg.manifest.id,
          accentColor: 'crimson',
        });
        expect(
          snap.tokens['--swhi-shell-skin-hairline'],
          `${pkg.manifest.id}/${mode} skinHairline must stay transparent`
        ).toBe('transparent');
        expect(
          snap.tokens['--swhi-shell-header-sheen'],
          `${pkg.manifest.id}/${mode} headerSheen must stay none`
        ).toBe('none');
      }
    }
  });

  it('validates all built-in DTCG theme packages cleanly', () => {
    expect(BUILTIN_THEME_PACKAGES.length).toBeGreaterThanOrEqual(9);
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      const res = validateThemePackage(pkg);
      expect(res.valid, `${pkg.manifest.id}: ${res.errors.join(', ')}`).toBe(true);
    }
  });

  it('guarantees WCAG AA (>= 4.5:1) contrast for body text and primary action labels across all themes and modes', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    for (const pkg of BUILTIN_THEME_PACKAGES) {
      for (const mode of ['light', 'dark'] as const) {
        const snap = engine.resolve({
          resolvedTheme: mode,
          themeId: pkg.manifest.id,
        });
        const textContrast = getContrastRatio(
          snap.tokens['--swhi-color-text-primary']!,
          snap.tokens['--swhi-color-surface-card']!
        );
        expect(textContrast, `${pkg.manifest.id}/${mode} body contrast`).toBeGreaterThanOrEqual(4.5);

        const canvasTextContrast = getContrastRatio(
          snap.tokens['--swhi-color-text-primary']!,
          snap.tokens['--swhi-color-surface-canvas']!
        );
        expect(canvasTextContrast, `${pkg.manifest.id}/${mode} canvas contrast`).toBeGreaterThanOrEqual(4.5);

        const actionContrast = getContrastRatio(
          snap.tokens['--swhi-color-action-on-primary']!,
          snap.tokens['--swhi-color-action-primary']!
        );
        expect(actionContrast, `${pkg.manifest.id}/${mode} action contrast`).toBeGreaterThanOrEqual(4.5);

        const accentContrast = getContrastRatio(
          snap.tokens['--swhi-color-accent-foreground']!,
          snap.tokens['--swhi-color-accent-soft']!
        );
        expect(accentContrast, `${pkg.manifest.id}/${mode} accent soft contrast`).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it('implements Option A surface hierarchy (pure white light canvas + macOS neutral sidebar, separated dark charcoal surfaces)', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const light = engine.resolve({ resolvedTheme: 'light', themeId: 'default' });
    expect(light.tokens['--swhi-color-surface-canvas']).toBe('#ffffff');
    expect(light.tokens['--swhi-color-sidebar-bg']).toBe('#f5f5f7');
    expect(light.tokens['--swhi-color-surface-canvas']).not.toBe(light.tokens['--swhi-color-sidebar-bg']);

    const dark = engine.resolve({ resolvedTheme: 'dark', themeId: 'default' });
    expect(dark.tokens['--swhi-color-surface-canvas']).toBe('#1c1c1e');
    expect(dark.tokens['--swhi-color-sidebar-bg']).toBe('#232325');
    expect(dark.tokens['--swhi-color-surface-canvas']).not.toBe(dark.tokens['--swhi-color-sidebar-bg']);
  });

  it('protects status.* and domain.* semantic tokens even under crimson/spring-festival themes and custom accents', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const springLight = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'spring-festival',
      accentColor: 'custom',
      customAccentHex: '#ff0033',
    });

    expect(springLight.tokens['--swhi-color-status-danger']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-status-danger']
    );
    expect(springLight.tokens['--swhi-color-status-warning']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-status-warning']
    );
    expect(springLight.tokens['--swhi-color-status-success']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-status-success']
    );
    expect(springLight.tokens['--swhi-color-domain-flood-emergency']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-domain-flood-emergency']
    );
    expect(springLight.tokens['--swhi-color-domain-water']).toBe(
      PROTECTED_BASE_TOKENS.light['--swhi-color-domain-water']
    );

    // Custom accent must still achieve >= 4.5:1 contrast with action label
    const btnContrast = getContrastRatio(
      springLight.tokens['--swhi-color-action-on-primary']!,
      springLight.tokens['--swhi-color-action-primary']!
    );
    expect(btnContrast).toBeGreaterThanOrEqual(4.5);
  });

  it('blocks CSS injection attempts and protected tier overrides in sanitizeThemeTokens', () => {
    const clean = sanitizeThemeTokens({
      '--swhi-color-action-primary': '#0a5fd6',
      '--swhi-color-surface-card': 'url(javascript:alert(1))',
      '--swhi-color-border-default': '#fff; } body { display: none }',
      '--swhi-color-status-danger': '#00ff00',
      '--swhi-color-domain-water': '#ff00ff',
      '--evil-var': '#000000',
    });

    expect(clean).toEqual({
      '--swhi-color-action-primary': '#0a5fd6',
    });
  });

  it('caches identical resolutions without incrementing revision and bumps on change', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const a = engine.resolve({ resolvedTheme: 'dark', themeId: 'default' });
    const b = engine.resolve({ resolvedTheme: 'dark', themeId: 'default' });
    expect(a).toBe(b);
    expect(a.revision).toBe(1);

    const c = engine.resolve({ resolvedTheme: 'dark', themeId: 'warm' });
    expect(c.revision).toBe(2);
    expect(c.themeId).toBe('warm');
  });

  it('migrates legacy skinId payloads transparently when themeId is omitted', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      skinId: 'spring-festival',
    });
    expect(snap.themeId).toBe('spring-festival');
    expect(snap.skinId).toBe('spring-festival');
    expect(snap.tokens['--swhi-color-action-primary']).toBe('#be123c');
  });

  it('filters SDK payloads by App Manifest appearance support level (full/color/mode/none)', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'qing-shan',
      fontScale: 'large',
    });

    const fullPayload = engine.toSdkPayload(snap, { support: 'full' });
    expect(Object.keys(fullPayload.tokens ?? {}).length).toBeGreaterThan(25);

    const colorPayload = engine.toSdkPayload(snap, { support: 'color' });
    expect(colorPayload.tokens?.['--swhi-color-action-primary']).toBeDefined();
    expect(colorPayload.tokens?.['--swhi-color-surface-canvas']).toBeUndefined();

    const modePayload = engine.toSdkPayload(snap, { support: 'mode' });
    expect(modePayload.resolvedTheme).toBe('dark');
    expect(modePayload.tokens).toEqual({});

    const nonePayload = engine.toSdkPayload(snap, { support: 'none', supportedModes: ['light'] });
    expect(nonePayload.resolvedTheme).toBe('light');
    expect(nonePayload.tokens).toEqual({});
  });
});
