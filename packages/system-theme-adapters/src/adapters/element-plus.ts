import { mixHex, type ResolvedThemeSnapshot } from '@swhi/system-theme';
import type { ThemeAdapter, ThemeAdapterContext } from '../types.js';
import { cssVarsAdapter, type CssVarsAdapterOptions } from './css-vars.js';

export interface ElementPlusAdapterOptions extends CssVarsAdapterOptions {
  /** Also write `--swhi-*` CSS custom properties alongside `--el-*` (default true). */
  applySwhiVars?: boolean;
}

const ELEMENT_PLUS_VARS = [
  '--el-color-primary',
  '--el-color-primary-light-3',
  '--el-color-primary-light-5',
  '--el-color-primary-light-7',
  '--el-color-primary-light-8',
  '--el-color-primary-light-9',
  '--el-color-primary-dark-2',
  '--el-bg-color',
  '--el-bg-color-page',
  '--el-bg-color-overlay',
  '--el-text-color-primary',
  '--el-text-color-regular',
  '--el-text-color-secondary',
  '--el-border-color',
  '--el-border-color-light',
  '--el-fill-color-blank',
  '--el-fill-color-light',
  '--el-color-success',
  '--el-color-warning',
  '--el-color-danger',
  '--el-color-error',
  '--el-color-info',
  '--el-border-radius-base',
  '--el-border-radius-small',
  '--el-font-family',
  '--el-component-size',
  '--el-component-size-small',
] as const;

/**
 * Vue 3 + Element Plus runtime CSS variable adapter.
 * Translates SWHI visual-language tokens (colors, radii, fonts, control density) into Element Plus
 * `--el-*` variables and `html.dark` with zero runtime dependency on Vue or Element Plus.
 */
export function elementPlusAdapter(options: ElementPlusAdapterOptions = {}): ThemeAdapter {
  const base = options.applySwhiVars !== false ? cssVarsAdapter(options) : null;
  let lastRoot: HTMLElement | null = null;

  return {
    name: 'element-plus',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      base?.apply(snapshot, context);
      const root =
        context?.root ??
        options.root ??
        (typeof document !== 'undefined' ? document.documentElement : null);
      if (!root) return;
      lastRoot = root;

      if (snapshot.supportLevel === 'none') {
        for (const v of ELEMENT_PLUS_VARS) root.style.removeProperty(v);
        return;
      }

      if (!base && options.manageColorScheme !== false) {
        root.classList.toggle('dark', snapshot.resolvedTheme === 'dark');
        root.style.colorScheme = snapshot.resolvedTheme;
      }

      const t = snapshot.tokens;
      const isDark = snapshot.resolvedTheme === 'dark';
      const primary = t['--swhi-color-action-primary'];
      const surfaceMixTarget = isDark ? (t['--swhi-color-surface-card'] ?? '#242426') : '#ffffff';
      const darkMixTarget = isDark ? '#ffffff' : '#1d1d1f';

      const mapping: Record<string, string | undefined> = {
        '--el-color-primary': primary,
        '--el-color-primary-light-3': primary ? mixHex(primary, surfaceMixTarget, 0.3) : undefined,
        '--el-color-primary-light-5': primary ? mixHex(primary, surfaceMixTarget, 0.5) : undefined,
        '--el-color-primary-light-7': primary ? mixHex(primary, surfaceMixTarget, 0.7) : undefined,
        '--el-color-primary-light-8': primary ? mixHex(primary, surfaceMixTarget, 0.8) : undefined,
        '--el-color-primary-light-9': primary ? mixHex(primary, surfaceMixTarget, 0.9) : undefined,
        '--el-color-primary-dark-2': primary ? mixHex(primary, darkMixTarget, 0.2) : undefined,
        '--el-bg-color': t['--swhi-color-surface-card'],
        '--el-bg-color-page': t['--swhi-color-surface-canvas'],
        '--el-bg-color-overlay': t['--swhi-color-surface-popover'],
        '--el-text-color-primary': t['--swhi-color-text-primary'],
        '--el-text-color-regular': t['--swhi-color-text-secondary'],
        '--el-text-color-secondary': t['--swhi-color-text-muted'],
        '--el-border-color': t['--swhi-color-border-default'],
        '--el-border-color-light': t['--swhi-color-sidebar-border'],
        '--el-fill-color-blank': t['--swhi-color-surface-card'],
        '--el-fill-color-light': t['--swhi-color-surface-muted'],
        '--el-color-success': t['--swhi-color-status-success'],
        '--el-color-warning': t['--swhi-color-status-warning'],
        '--el-color-danger': t['--swhi-color-status-danger'],
        '--el-color-error': t['--swhi-color-status-danger'],
        '--el-color-info': t['--swhi-color-status-info'],
        '--el-border-radius-base': t['--swhi-radius-md'],
        '--el-border-radius-small': t['--swhi-radius-sm'],
        '--el-font-family': t['--swhi-font-sans'],
        '--el-component-size': t['--swhi-control-height'],
        '--el-component-size-small': t['--swhi-control-height-sm'],
      };

      for (const [key, val] of Object.entries(mapping)) {
        if (val) {
          root.style.setProperty(key, val);
        } else {
          root.style.removeProperty(key);
        }
      }
    },
    dispose() {
      base?.dispose?.();
      if (lastRoot) {
        for (const v of ELEMENT_PLUS_VARS) {
          lastRoot.style.removeProperty(v);
        }
        lastRoot = null;
      }
    },
  };
}
