import type { SkinId } from '@swhi/system-contracts';
import { SAFE_SKIN_CSS_VARS, sanitizeSkinTokens } from './skins';

export type SystemFontScale = 'compact' | 'default' | 'large';
export type SystemSkinId = SkinId;

export interface SystemAppearanceState {
  resolvedTheme: 'light' | 'dark';
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  fontScale?: SystemFontScale;
  skinId?: SystemSkinId;
  skinTokens?: Record<string, string>;
}

/**
 * Unified DOM appearance applier for InupediaOS (System Shell + all embedded apps).
 * Controls dark mode, root rem-based fontScale, holiday/seasonal skin, reduced motion,
 * Liquid Glass transparency, and optional safe server-pushed CSS token overrides.
 */
export function applySystemAppearance(state: SystemAppearanceState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isHosted = typeof window !== 'undefined' && Boolean(window.parent && window.parent !== window);
  root.setAttribute('data-hosted', String(isHosted));
  root.classList.toggle('dark', state.resolvedTheme === 'dark');
  root.style.colorScheme = state.resolvedTheme;
  root.setAttribute('data-font-scale', state.fontScale ?? 'default');
  root.setAttribute('data-skin', state.skinId ?? 'default');

  // Reset any previously applied remote skin tokens before applying fresh sanitized overrides
  for (const key of SAFE_SKIN_CSS_VARS) {
    root.style.removeProperty(key);
  }
  const cleanTokens = sanitizeSkinTokens(state.skinTokens);
  for (const [key, value] of Object.entries(cleanTokens)) {
    root.style.setProperty(key, value);
  }

  if (typeof state.reducedMotion === 'boolean') {
    root.setAttribute('data-reduce-motion', String(state.reducedMotion));
    root.classList.toggle('swhi-reduce-motion', state.reducedMotion);
  }
  if (typeof state.reducedTransparency === 'boolean') {
    root.setAttribute('data-reduce-transparency', String(state.reducedTransparency));
    root.classList.toggle('swhi-reduce-transparency', state.reducedTransparency);
  }
}
