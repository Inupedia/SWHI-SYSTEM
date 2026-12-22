import type { ResolvedThemeSnapshot } from '@swhi/system-theme';
import type { ThemeAdapter, ThemeAdapterContext } from '../types.js';
import { cssVarsAdapter, type CssVarsAdapterOptions } from './css-vars.js';

/**
 * React + shadcn/ui + `@swhi/system-ui` adapter.
 * Applies canonical `--swhi-*` visual-language tokens and `data-swhi-theme` / `data-density`
 * attributes consumed by `@swhi/system-ui/theme.css` and signature component recipes.
 */
export function shadcnAdapter(options: CssVarsAdapterOptions = {}): ThemeAdapter {
  const base = cssVarsAdapter(options);

  return {
    name: 'shadcn',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      base.apply(snapshot, context);
    },
    dispose() {
      base.dispose?.();
    },
  };
}
