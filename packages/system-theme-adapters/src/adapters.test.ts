import { describe, expect, it } from 'vitest';
import { DEFAULT_THEME_IMMERSION, type SdkThemeState } from '@swhi/system-contracts';
import { ThemeEngine, ThemeRegistry } from '@swhi/system-theme';
import {
  antDesignAdapter,
  bindWorkspaceTheme,
  cssVarsAdapter,
  customAdapter,
  elementPlusAdapter,
  shadcnAdapter,
  type AntDesignThemeConfig,
  type CustomThemeVisualPayload,
  type ThemeClientLike,
} from './index.js';

function createFakeRoot() {
  const attrs = new Map<string, string>();
  const styles = new Map<string, string>();
  const classes = new Set<string>();
  const root = {
    style: {
      colorScheme: '',
      setProperty(k: string, v: string) {
        styles.set(k, v);
      },
      removeProperty(k: string) {
        styles.delete(k);
        return '';
      },
      getPropertyValue(k: string) {
        return styles.get(k) ?? '';
      },
    },
    classList: {
      toggle(name: string, force?: boolean) {
        if (force === undefined) {
          if (classes.has(name)) {
            classes.delete(name);
            return false;
          }
          classes.add(name);
          return true;
        }
        if (force) classes.add(name);
        else classes.delete(name);
        return force;
      },
      contains(name: string) {
        return classes.has(name);
      },
    },
    setAttribute(k: string, v: string) {
      attrs.set(k, v);
    },
    getAttribute(k: string) {
      return attrs.get(k) ?? null;
    },
  };
  return { root: root as unknown as HTMLElement, attrs, styles, classes };
}

describe('@swhi/system-theme-adapters v3', () => {
  it('applies --swhi-* tokens, immersion flags, and trusted built-in hardware cursors (cssVarsAdapter)', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'red-panda',
      material: 'frosted',
      density: 'regular',
      fontScale: 'large',
    });
    const fake = createFakeRoot();
    const adapter = cssVarsAdapter({ root: fake.root });

    adapter.apply(snap, { isHosted: true });

    expect(fake.attrs.get('data-theme')).toBe('dark');
    expect(fake.attrs.get('data-theme-id')).toBe('red-panda');
    expect(fake.attrs.get('data-swhi-theme')).toBe('red-panda');
    expect(fake.attrs.get('data-swhi-cursor')).toBe('on');
    expect(fake.attrs.get('data-swhi-emoji')).toBe('on');
    expect(fake.attrs.get('data-material')).toBe('frosted');
    expect(fake.attrs.get('data-density')).toBe('regular');
    expect(fake.attrs.get('data-font-scale')).toBe('large');
    expect(fake.classes.has('dark')).toBe(true);
    expect(fake.styles.get('--swhi-radius-md')).toBe('10px');
    expect(fake.styles.get('--swhi-font-display')).toContain('SWHI Noto Serif SC');
    expect(fake.styles.get('--swhi-cursor-default')).toContain('data:image/svg+xml,');

    // Native macOS 26 `default` clears custom cursor/emoji/frame-mascot skin flags
    const nativeSnap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'default',
      material: 'liquid-glass',
    });
    adapter.apply(nativeSnap, { isHosted: true });
    expect(fake.attrs.get('data-swhi-theme')).toBe('default');
    expect(fake.attrs.get('data-swhi-cursor')).toBe('off');
    expect(fake.attrs.get('data-swhi-emoji')).toBe('off');
    expect(fake.attrs.get('data-swhi-frame-mascot')).toBe('off');
    expect(fake.styles.has('--swhi-cursor-default')).toBe(false);

    adapter.dispose?.();
    expect(fake.styles.size).toBe(0);
  });

  it('injects cursor CSS rules covering .cursor-default and interactive controls so embedded apps keep themed cursors', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'panda',
      material: 'liquid-glass',
    });

    const injectedStyles = new Map<string, { id: string; textContent: string }>();
    const fakeDoc = {
      head: {
        appendChild(el: { id: string; textContent: string }) {
          injectedStyles.set(el.id, el);
        },
      },
      getElementById(id: string) {
        return injectedStyles.get(id) ?? null;
      },
      createElement() {
        return { id: '', textContent: '' };
      },
    };
    const fake = createFakeRoot();
    (fake.root as unknown as { ownerDocument: unknown }).ownerDocument = fakeDoc;

    const adapter = cssVarsAdapter({ root: fake.root });
    adapter.apply(snap, { isHosted: true });

    const styleEl = injectedStyles.get('swhi-theme-cursor-rules');
    expect(styleEl).toBeTruthy();
    expect(styleEl!.textContent).toContain('.cursor-default');
    expect(styleEl!.textContent).toContain('[role="tab"]:not([aria-disabled="true"]):not([data-disabled])');
    expect(styleEl!.textContent).toContain('[role="option"]:not([aria-disabled="true"]):not([data-disabled])');
    expect(styleEl!.textContent).toContain('[role="menuitem"]:not([aria-disabled="true"]):not([data-disabled])');
    expect(styleEl!.textContent).toContain('[role="menuitemcheckbox"]:not([aria-disabled="true"]):not([data-disabled])');
    expect(styleEl!.textContent).toContain('select:not(:disabled)');
    expect(styleEl!.textContent).toContain('summary');
  });

  it('maps Element Plus colors, radii, fonts, and component size tokens for Vue 3 apps', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'jiangtun',
      density: 'comfortable',
    });
    const fake = createFakeRoot();
    const adapter = elementPlusAdapter({ root: fake.root });

    adapter.apply(snap);

    expect(fake.styles.get('--el-color-primary')).toBe('#0369a1');
    expect(fake.styles.get('--el-border-radius-base')).toBe('14px');
    expect(fake.styles.get('--el-component-size')).toBe('2.75rem');
    expect(fake.styles.get('--el-color-danger')).toBe('#c61a2c');
    expect(fake.classes.has('dark')).toBe(false);
  });

  it('emits Ant Design v5 ConfigProvider tokens including radius, fontFamily, and controlHeight', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'cyber-cat',
      density: 'compact',
      fontScale: 'compact',
    });
    let received: AntDesignThemeConfig | null = null;
    const fake = createFakeRoot();
    const adapter = antDesignAdapter({
      root: fake.root,
      onConfigChange: (cfg) => {
        received = cfg;
      },
    });

    adapter.apply(snap);

    expect(received).not.toBeNull();
    expect(received!.algorithm).toBe('dark');
    expect(received!.token.borderRadius).toBe(6);
    expect(received!.token.controlHeight).toBe(36);
    expect(received!.token.controlHeightSM).toBe(32);
    expect(received!.token.colorError).toBe('#f87171');
    expect(received!.token.fontSize).toBe(13);
  });

  it('delivers protected hydrological domain, typography, immersion & chart palettes via customAdapter', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'cyber-cat',
      density: 'compact',
    });
    let payload: CustomThemeVisualPayload | null = null;
    const adapter = customAdapter({
      applyCssVars: false,
      onThemeChanged: (p) => {
        payload = p;
      },
    });

    adapter.apply(snap);

    expect(payload).not.toBeNull();
    expect(payload!.density).toBe('compact');
    expect(payload!.immersion.cursorEnabled).toBe(true);
    expect(payload!.typography.mono).toContain('SWHI JetBrains Mono');
    expect(payload!.chartPalette).toHaveLength(5);
    expect(payload!.domainColors.water).toBe('#38bdf8');
    expect(payload!.domainColors.floodEmergency).toBe('#f87171');
  });

  it('binds WorkspaceClient with initial load, live subscription, legacy migration, and revision dedup', async () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const listeners = new Set<(next: SdkThemeState) => void>();

    const initialPayload: SdkThemeState = {
      tokenVersion: 3,
      revision: 1,
      resolvedTheme: 'light',
      themeId: 'warm',
      accentColor: 'theme',
      material: 'frosted',
      density: 'regular',
      immersion: DEFAULT_THEME_IMMERSION,
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      fontScale: 'default',
      supportLevel: 'full',
    };

    const client: ThemeClientLike = {
      theme: {
        get: async () => initialPayload,
        subscribe: (fn) => {
          listeners.add(fn);
          return () => listeners.delete(fn);
        },
      },
    };

    const fake = createFakeRoot();
    const appliedRevisions: number[] = [];
    const dispose = bindWorkspaceTheme(client, {
      adapter: shadcnAdapter({ root: fake.root }),
      onApplied: (s) => appliedRevisions.push(s.revision),
    });

    await Promise.resolve();
    await Promise.resolve();
    expect(fake.attrs.get('data-swhi-theme')).toBe('tianyuan');
    expect(fake.styles.get('--swhi-radius-md')).toBe('14px');

    const rev2 = engine.toSdkPayload(
      engine.resolve({
        resolvedTheme: 'dark',
        themeId: 'panda',
        density: 'compact',
        accentColor: 'emerald',
        immersion: { ...DEFAULT_THEME_IMMERSION, cursorEnabled: false },
      })
    );
    const rev2WithNum: SdkThemeState = { ...rev2, revision: 2 };
    listeners.forEach((fn) => fn(rev2WithNum));
    listeners.forEach((fn) => fn(rev2WithNum));

    expect(fake.attrs.get('data-theme')).toBe('dark');
    expect(fake.attrs.get('data-swhi-theme')).toBe('panda');
    expect(fake.attrs.get('data-swhi-cursor')).toBe('off');
    expect(fake.attrs.get('data-density')).toBe('compact');
    expect(appliedRevisions.length).toBe(2);

    dispose();
    expect(listeners.size).toBe(0);
  });
});
