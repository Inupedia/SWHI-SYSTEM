import {
  PROTECTED_BASE_TOKENS,
  SYSTEM_MONO_STACK,
  SYSTEM_SANS_STACK,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import type {
  CustomThemeVisualPayload,
  ThemeAdapter,
  ThemeAdapterContext,
} from '../types.js';
import { cssVarsAdapter, type CssVarsAdapterOptions } from './css-vars.js';

export interface CustomAdapterOptions extends CssVarsAdapterOptions {
  /** Called on every theme change with normalized tokens, typography, chart palette, and protected domain/status colors. */
  onThemeChanged: (payload: CustomThemeVisualPayload) => void;
  /** Also apply `--swhi-*` CSS custom properties to document root (default true). */
  applyCssVars?: boolean;
}

export function toCustomThemePayload(snapshot: ResolvedThemeSnapshot): CustomThemeVisualPayload {
  const t = snapshot.tokens;
  const fallbackProtected = PROTECTED_BASE_TOKENS[snapshot.resolvedTheme];
  const isDark = snapshot.resolvedTheme === 'dark';

  const chartPalette = [
    t['--swhi-color-chart-1'] ?? (isDark ? '#4d97ff' : '#0a5fd6'),
    t['--swhi-color-chart-2'] ?? (isDark ? '#2dd4bf' : '#0f766e'),
    t['--swhi-color-chart-3'] ?? (isDark ? '#818cf8' : '#4f56a6'),
    t['--swhi-color-chart-4'] ?? (isDark ? '#fbbf24' : '#a15c07'),
    t['--swhi-color-chart-5'] ?? (isDark ? '#fb7185' : '#b03a5b'),
  ];

  return {
    revision: snapshot.revision,
    resolvedTheme: snapshot.resolvedTheme,
    themeId: snapshot.themeId,
    material: snapshot.material,
    density: snapshot.density,
    fontScale: snapshot.fontScale,
    festiveId: snapshot.festiveId,
    reducedMotion: snapshot.reducedMotion,
    highContrast: snapshot.highContrast,
    tokens: { ...t },
    typography: {
      sans: t['--swhi-font-sans'] ?? SYSTEM_SANS_STACK,
      display: t['--swhi-font-display'] ?? SYSTEM_SANS_STACK,
      mono: t['--swhi-font-mono'] ?? SYSTEM_MONO_STACK,
    },
    chartPalette,
    statusColors: {
      success: t['--swhi-color-status-success'] ?? fallbackProtected['--swhi-color-status-success']!,
      warning: t['--swhi-color-status-warning'] ?? fallbackProtected['--swhi-color-status-warning']!,
      danger: t['--swhi-color-status-danger'] ?? fallbackProtected['--swhi-color-status-danger']!,
      info: t['--swhi-color-status-info'] ?? fallbackProtected['--swhi-color-status-info']!,
      neutral: t['--swhi-color-status-neutral'] ?? fallbackProtected['--swhi-color-status-neutral']!,
    },
    domainColors: {
      water: t['--swhi-color-domain-water'] ?? fallbackProtected['--swhi-color-domain-water']!,
      hydroNormal:
        t['--swhi-color-domain-hydro-normal'] ?? fallbackProtected['--swhi-color-domain-hydro-normal']!,
      floodWatch:
        t['--swhi-color-domain-flood-watch'] ?? fallbackProtected['--swhi-color-domain-flood-watch']!,
      floodWarning:
        t['--swhi-color-domain-flood-warning'] ?? fallbackProtected['--swhi-color-domain-flood-warning']!,
      floodEmergency:
        t['--swhi-color-domain-flood-emergency'] ??
        fallbackProtected['--swhi-color-domain-flood-emergency']!,
      gisSelected:
        t['--swhi-color-domain-gis-selected'] ?? fallbackProtected['--swhi-color-domain-gis-selected']!,
    },
  };
}

/**
 * Specialized adapter for ECharts, Cesium, OpenLayers, GIS canvases, and custom rendering engines.
 * Keeps protected hydrological/domain & status colors cleanly separated from theme-driven UI palettes.
 */
export function customAdapter(options: CustomAdapterOptions): ThemeAdapter {
  const base = options.applyCssVars !== false ? cssVarsAdapter(options) : null;

  return {
    name: 'custom',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      base?.apply(snapshot, context);
      if (snapshot.supportLevel === 'none') return;
      options.onThemeChanged(toCustomThemePayload(snapshot));
    },
    dispose() {
      base?.dispose?.();
    },
  };
}
