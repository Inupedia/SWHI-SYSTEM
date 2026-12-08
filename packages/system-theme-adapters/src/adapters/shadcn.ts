import {
  SAFE_LEGACY_SKIN_VARS,
  sanitizeLegacySkinTokens,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import type { ThemeAdapter, ThemeAdapterContext } from '../types.js';
import { cssVarsAdapter, type CssVarsAdapterOptions } from './css-vars.js';

/**
 * React + shadcn/ui + `@swhi/system-ui` adapter.
 * Applies canonical `--swhi-*` semantic tokens (which `theme.css` maps onto `--primary`,
 * `--background`, `--card`, `--sidebar`, etc.), while maintaining backward-compatible
 * `data-skin` and sanitized legacy `skinTokens` support.
 */
export function shadcnAdapter(options: CssVarsAdapterOptions = {}): ThemeAdapter {
  const base = cssVarsAdapter(options);
  let lastRoot: HTMLElement | null = null;

  return {
    name: 'shadcn',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      base.apply(snapshot, context);
      const root =
        context?.root ??
        options.root ??
        (typeof document !== 'undefined' ? document.documentElement : null);
      if (!root) return;
      lastRoot = root;

      if (snapshot.supportLevel === 'none') return;

      // Preserve backward-compatible `data-skin` attribute for older selectors
      root.setAttribute('data-skin', snapshot.skinId ?? 'default');

      // Reset & apply optional legacy skinTokens (sanitized)
      for (const key of SAFE_LEGACY_SKIN_VARS) {
        root.style.removeProperty(key);
      }
      const cleanLegacy = sanitizeLegacySkinTokens(snapshot.skinTokens);
      for (const [key, value] of Object.entries(cleanLegacy)) {
        root.style.setProperty(key, value);
      }
    },
    dispose() {
      base.dispose?.();
      if (lastRoot) {
        for (const key of SAFE_LEGACY_SKIN_VARS) {
          lastRoot.style.removeProperty(key);
        }
        lastRoot = null;
      }
    },
  };
}
