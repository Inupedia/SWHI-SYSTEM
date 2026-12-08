import {
  SAFE_SWHI_TOKEN_NAMES,
  sanitizeThemeTokens,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import type { ThemeAdapter, ThemeAdapterContext } from '../types.js';

export interface CssVarsAdapterOptions {
  /** Override target element (defaults to `document.documentElement`). */
  root?: HTMLElement | null;
  /** Whether to manage `.dark` class and `color-scheme` (default true). */
  manageColorScheme?: boolean;
}

function resolveRoot(
  optionsRoot?: HTMLElement | null,
  contextRoot?: HTMLElement | null
): HTMLElement | null {
  if (contextRoot) return contextRoot;
  if (optionsRoot) return optionsRoot;
  if (typeof document !== 'undefined') return document.documentElement;
  return null;
}

function detectHosted(context?: ThemeAdapterContext): boolean {
  if (typeof context?.isHosted === 'boolean') return context.isHosted;
  return typeof window !== 'undefined' && Boolean(window.parent && window.parent !== window);
}

/**
 * Universal native HTML / CSS Custom Properties adapter.
 * Writes sanitized `--swhi-*` tokens and canonical `data-*` attributes to `:root`
 * in a single synchronous batch (no React re-render, no full-page `transition: all`).
 */
export function cssVarsAdapter(options: CssVarsAdapterOptions = {}): ThemeAdapter {
  const appliedKeys = new Set<string>();
  let lastRoot: HTMLElement | null = null;

  return {
    name: 'css-vars',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      const root = resolveRoot(options.root, context?.root);
      if (!root) return;
      lastRoot = root;

      if (snapshot.supportLevel === 'none') {
        for (const prevKey of appliedKeys) {
          root.style.removeProperty(prevKey);
        }
        appliedKeys.clear();
        root.setAttribute('data-theme-support', 'none');
        return;
      }

      const isHosted = detectHosted(context);
      root.setAttribute('data-hosted', String(isHosted));
      root.setAttribute('data-theme-support', snapshot.supportLevel);
      root.setAttribute('data-theme', snapshot.resolvedTheme);
      root.setAttribute('data-theme-id', snapshot.themeId);
      root.setAttribute('data-theme-revision', String(snapshot.revision));
      root.setAttribute('data-material', snapshot.material);
      root.setAttribute('data-font-scale', snapshot.fontScale);
      root.setAttribute('data-reduce-motion', String(snapshot.reducedMotion));
      root.setAttribute('data-reduce-transparency', String(snapshot.reducedTransparency));
      root.setAttribute('data-high-contrast', String(snapshot.highContrast));

      if (options.manageColorScheme !== false) {
        root.classList.toggle('dark', snapshot.resolvedTheme === 'dark');
        root.style.colorScheme = snapshot.resolvedTheme;
      }

      root.classList.toggle('swhi-reduce-motion', snapshot.reducedMotion);
      root.classList.toggle('swhi-reduce-transparency', snapshot.reducedTransparency);
      root.classList.toggle('swhi-high-contrast', snapshot.highContrast);

      // Sanitize incoming tokens (allow protected status/domain tiers only because Host ThemeEngine emitted them)
      const safeTokens = sanitizeThemeTokens(snapshot.tokens, { allowProtectedTiers: true });
      const nextKeys = new Set<string>(Object.keys(safeTokens));

      // Remove stale tokens that are no longer part of the current snapshot (e.g., support level narrowed)
      for (const prevKey of appliedKeys) {
        if (!nextKeys.has(prevKey)) {
          root.style.removeProperty(prevKey);
          appliedKeys.delete(prevKey);
        }
      }

      for (const [key, value] of Object.entries(safeTokens)) {
        if (!SAFE_SWHI_TOKEN_NAMES.has(key)) continue;
        root.style.setProperty(key, value);
        appliedKeys.add(key);
      }
    },
    dispose() {
      if (!lastRoot) return;
      for (const key of appliedKeys) {
        lastRoot.style.removeProperty(key);
      }
      appliedKeys.clear();
      lastRoot = null;
    },
  };
}
