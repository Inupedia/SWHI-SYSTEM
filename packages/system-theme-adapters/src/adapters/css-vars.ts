import {
  SAFE_SWHI_TOKEN_NAMES,
  getBuiltinThemeCursors,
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

const CURSOR_VAR_KEYS = [
  '--swhi-cursor-default',
  '--swhi-cursor-pointer',
  '--swhi-cursor-grab',
  '--swhi-cursor-grabbing',
] as const;

const CURSOR_STYLE_ELEMENT_ID = 'swhi-theme-cursor-rules';

const CURSOR_ADAPTER_CSS = `
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) body,
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) .cursor-default {
  cursor: var(--swhi-cursor-default, auto);
}
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) a,
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) button:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) summary,
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) select:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) input[type="checkbox"]:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) input[type="radio"]:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) input[type="button"]:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) input[type="submit"]:not(:disabled),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="button"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="tab"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="option"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="menuitem"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="menuitemcheckbox"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="menuitemradio"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) [role="treeitem"]:not([aria-disabled="true"]):not([data-disabled]),
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) .cursor-pointer {
  cursor: var(--swhi-cursor-pointer, pointer);
}
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) .cursor-grab {
  cursor: var(--swhi-cursor-grab, grab);
}
html[data-swhi-cursor="on"]:not([data-high-contrast="true"]) .cursor-grabbing {
  cursor: var(--swhi-cursor-grabbing, grabbing);
}
html[data-swhi-cursor="on"] input:not([type="checkbox"]):not([type="radio"]):not([type="button"]):not([type="submit"]),
html[data-swhi-cursor="on"] textarea,
html[data-swhi-cursor="on"] [contenteditable="true"] {
  cursor: text;
}
`.trim();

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

function ensureCursorRulesInjected(root: HTMLElement): void {
  const doc = root.ownerDocument;
  if (!doc || !doc.head || doc.getElementById(CURSOR_STYLE_ELEMENT_ID)) return;
  const styleEl = doc.createElement('style');
  styleEl.id = CURSOR_STYLE_ELEMENT_ID;
  styleEl.textContent = CURSOR_ADAPTER_CSS;
  doc.head.appendChild(styleEl);
}

/**
 * Universal native HTML / CSS Custom Properties adapter.
 * Writes sanitized `--swhi-*` tokens, `data-swhi-*` immersion flags, and trusted built-in
 * hardware SVG cursor CSS variables (never sourced from untrusted postMessage tokens).
 */
export function cssVarsAdapter(options: CssVarsAdapterOptions = {}): ThemeAdapter {
  const appliedKeys = new Set<string>();
  let lastRoot: HTMLElement | null = null;

  const clearCursors = (root: HTMLElement) => {
    for (const key of CURSOR_VAR_KEYS) {
      root.style.removeProperty(key);
    }
  };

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
        clearCursors(root);
        root.setAttribute('data-theme-support', 'none');
        root.setAttribute('data-swhi-cursor', 'off');
        root.setAttribute('data-swhi-emoji', 'off');
        root.setAttribute('data-swhi-frame-mascot', 'off');
        return;
      }

      const isHosted = detectHosted(context);
      const isNativeTheme = snapshot.themeId === 'default';
      const cursorActive =
        !isNativeTheme &&
        snapshot.immersion.cursorEnabled &&
        !snapshot.highContrast &&
        snapshot.supportLevel !== 'mode';

      root.setAttribute('data-hosted', String(isHosted));
      root.setAttribute('data-theme-support', snapshot.supportLevel);
      root.setAttribute('data-theme', snapshot.resolvedTheme);
      root.setAttribute('data-theme-id', snapshot.themeId);
      root.setAttribute('data-swhi-theme', snapshot.themeId);
      root.setAttribute('data-theme-revision', String(snapshot.revision));
      root.setAttribute('data-material', snapshot.material);
      root.setAttribute('data-density', snapshot.density);
      root.setAttribute('data-font-scale', snapshot.fontScale);
      root.setAttribute('data-swhi-cursor', cursorActive ? 'on' : 'off');
      root.setAttribute(
        'data-swhi-emoji',
        !isNativeTheme && snapshot.immersion.themedEmojiEnabled ? 'on' : 'off'
      );
      root.setAttribute(
        'data-swhi-frame-mascot',
        !isNativeTheme && snapshot.immersion.frameMascotEnabled && !snapshot.highContrast
          ? 'on'
          : 'off'
      );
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

      const safeTokens = sanitizeThemeTokens(snapshot.tokens, { allowProtectedTiers: true });
      const nextKeys = new Set<string>(Object.keys(safeTokens));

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

      if (cursorActive) {
        const cursors = getBuiltinThemeCursors(snapshot.themeId);
        root.style.setProperty('--swhi-cursor-default', cursors.default);
        root.style.setProperty('--swhi-cursor-pointer', cursors.pointer);
        root.style.setProperty('--swhi-cursor-grab', cursors.grab);
        root.style.setProperty('--swhi-cursor-grabbing', cursors.grabbing);
        ensureCursorRulesInjected(root);
      } else {
        clearCursors(root);
      }
    },
    dispose() {
      if (!lastRoot) return;
      for (const key of appliedKeys) {
        lastRoot.style.removeProperty(key);
      }
      appliedKeys.clear();
      clearCursors(lastRoot);
      lastRoot = null;
    },
  };
}
