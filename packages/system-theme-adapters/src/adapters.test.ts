import { describe, expect, it } from 'vitest';
import type { SdkThemeState } from '@swhi/system-contracts';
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

describe('@swhi/system-theme-adapters', () => {
  it('applies --swhi-* CSS variables cleanly for native HTML (cssVarsAdapter)', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'warm',
      material: 'frosted',
      fontScale: 'large',
    });
    const fake = createFakeRoot();
    const adapter = cssVarsAdapter({ root: fake.root });

    adapter.apply(snap, { isHosted: true });

    expect(fake.attrs.get('data-theme')).toBe('dark');
    expect(fake.attrs.get('data-theme-id')).toBe('warm');
    expect(fake.attrs.get('data-material')).toBe('frosted');
    expect(fake.attrs.get('data-font-scale')).toBe('large');
    expect(fake.classes.has('dark')).toBe(true);
    expect(fake.styles.get('--swhi-color-action-primary')).toBe('#b45309');
    expect(fake.styles.get('--swhi-color-surface-canvas')).toBe('#181613');

    adapter.dispose?.();
    expect(fake.styles.size).toBe(0);
  });

  it('maps Element Plus --el-* runtime CSS variables for Vue 3 apps', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'qing-shan',
    });
    const fake = createFakeRoot();
    const adapter = elementPlusAdapter({ root: fake.root });

    adapter.apply(snap);

    expect(fake.styles.get('--el-color-primary')).toBe('#0d6e66');
    expect(fake.styles.get('--el-color-primary-light-3')).toMatch(/^#[0-9a-f]{6}$/);
    expect(fake.styles.get('--el-bg-color-page')).toBe('#f1f6f5');
    expect(fake.styles.get('--el-color-danger')).toBe('#c61a2c');
    expect(fake.classes.has('dark')).toBe(false);
  });

  it('emits Ant Design v5 ConfigProvider token config without importing antd', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'dark',
      themeId: 'spring-festival',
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
    expect(received!.token.colorPrimary).toBe('#be123c');
    expect(received!.token.colorError).toBe('#f87171');
    expect(received!.token.fontSize).toBe(13);
  });

  it('delivers protected hydrological domain & chart palettes via customAdapter', () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const snap = engine.resolve({
      resolvedTheme: 'light',
      themeId: 'spring-festival',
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
    expect(payload!.chartPalette).toHaveLength(5);
    expect(payload!.domainColors.water).toBe('#0284c7');
    expect(payload!.domainColors.floodEmergency).toBe('#dc2626');
    expect(payload!.statusColors.danger).toBe('#c61a2c');
  });

  it('binds WorkspaceClient with initial load, live subscription, legacy compatibility, and revision dedup', async () => {
    const engine = new ThemeEngine(new ThemeRegistry());
    const listeners = new Set<(next: SdkThemeState) => void>();

    // Simulate legacy initial payload without `tokens`
    const initialLegacy: SdkThemeState = {
      tokenVersion: 1,
      revision: 1,
      resolvedTheme: 'light',
      themeId: 'default',
      accentColor: 'theme',
      material: 'liquid-glass',
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      fontScale: 'default',
      skinId: 'spring-festival',
      supportLevel: 'full',
    };

    const client: ThemeClientLike = {
      theme: {
        get: async () => initialLegacy,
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
    expect(fake.attrs.get('data-theme-id')).toBe('spring-festival');
    expect(fake.styles.get('--swhi-color-action-primary')).toBe('#be123c');

    // Push modern Host snapshot (rev 2)
    const rev2 = engine.toSdkPayload(
      engine.resolve({ resolvedTheme: 'dark', themeId: 'graphite', accentColor: 'emerald' })
    );
    const rev2WithNum: SdkThemeState = { ...rev2, revision: 2 };
    listeners.forEach((fn) => fn(rev2WithNum));
    // Duplicate push of rev 2 should be deduplicated
    listeners.forEach((fn) => fn(rev2WithNum));

    expect(fake.attrs.get('data-theme')).toBe('dark');
    expect(fake.attrs.get('data-theme-id')).toBe('graphite');
    expect(appliedRevisions.length).toBe(2);

    dispose();
    expect(listeners.size).toBe(0);
  });
});
