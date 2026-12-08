export type SystemFontScale = 'compact' | 'default' | 'large';

export interface SystemAppearanceState {
  resolvedTheme: 'light' | 'dark';
  reducedMotion?: boolean;
  reducedTransparency?: boolean;
  fontScale?: SystemFontScale;
}

/**
 * Unified DOM appearance applier for InupediaOS (System Shell + all embedded apps).
 * Controls dark mode, root rem-based fontScale, reduced motion, and Liquid Glass transparency.
 */
export function applySystemAppearance(state: SystemAppearanceState): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isHosted = typeof window !== 'undefined' && Boolean(window.parent && window.parent !== window);
  root.setAttribute('data-hosted', String(isHosted));
  root.classList.toggle('dark', state.resolvedTheme === 'dark');
  root.style.colorScheme = state.resolvedTheme;
  root.setAttribute('data-font-scale', state.fontScale ?? 'default');
  if (typeof state.reducedMotion === 'boolean') {
    root.setAttribute('data-reduce-motion', String(state.reducedMotion));
    root.classList.toggle('swhi-reduce-motion', state.reducedMotion);
  }
  if (typeof state.reducedTransparency === 'boolean') {
    root.setAttribute('data-reduce-transparency', String(state.reducedTransparency));
    root.classList.toggle('swhi-reduce-transparency', state.reducedTransparency);
  }
}
