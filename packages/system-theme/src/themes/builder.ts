import type {
  AccentColorId,
  ControlDensity,
  SurfaceMaterial,
} from '@swhi/system-contracts';
import type { DtcgTokenGroup, DtcgTokenLeaf, DtcgTokenType } from '../schema/dtcg.js';

export const SYSTEM_SANS_STACK =
  '-apple-system, BlinkMacSystemFont, "SF Pro Text", "Segoe UI", "PingFang SC", "Hiragino Sans GB", "Microsoft YaHei", "Helvetica Neue", sans-serif';

export const SYSTEM_MONO_STACK =
  '"SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export const XUANZHI_SERIF_STACK =
  '"SWHI Noto Serif SC", "Songti SC", "STSong", "Noto Serif CJK SC", "SimSun", Georgia, serif';

export const JETBRAINS_MONO_STACK =
  '"SWHI JetBrains Mono", "SF Mono", ui-monospace, SFMono-Regular, Menlo, Consolas, monospace';

export function uiToken(
  cssVar: string,
  value: string,
  type: DtcgTokenType = 'color',
  description?: string
): DtcgTokenLeaf {
  return {
    $value: value,
    $type: type,
    ...(description ? { $description: description } : {}),
    $extensions: { swhi: { tier: 'ui', cssVar } },
  };
}

export function shellToken(
  cssVar: string,
  value: string,
  type: DtcgTokenType = 'color'
): DtcgTokenLeaf {
  return {
    $value: value,
    $type: type,
    $extensions: { swhi: { tier: 'shell', cssVar } },
  };
}

/**
 * Mode-aware protected status & domain tokens.
 * Owned exclusively by the Theme Engine so safety/warning semantics (reservoir flood warning,
 * critical alarms, approval status) can NEVER be visually confused with theme or festive colors.
 */
export const PROTECTED_BASE_TOKENS: Readonly<Record<'light' | 'dark', Readonly<Record<string, string>>>> = {
  light: {
    '--swhi-color-status-success': '#156f3d',
    '--swhi-color-status-success-soft': '#eaf7ef',
    '--swhi-color-status-warning': '#9a5400',
    '--swhi-color-status-warning-soft': '#fff5e3',
    '--swhi-color-status-danger': '#c61a2c',
    '--swhi-color-status-danger-soft': '#fff0f2',
    '--swhi-color-status-destructive': '#c61a2c',
    '--swhi-color-status-on-destructive': '#ffffff',
    '--swhi-color-status-info': '#0854bf',
    '--swhi-color-status-info-soft': '#ecf3ff',
    '--swhi-color-status-neutral': '#58585e',
    '--swhi-color-status-neutral-soft': '#f0f0f2',
    '--swhi-color-domain-water': '#0284c7',
    '--swhi-color-domain-hydro-normal': '#15803d',
    '--swhi-color-domain-flood-watch': '#ca8a04',
    '--swhi-color-domain-flood-warning': '#ea580c',
    '--swhi-color-domain-flood-emergency': '#dc2626',
    '--swhi-color-domain-gis-selected': '#0284c7',
  },
  dark: {
    '--swhi-color-status-success': '#4ade80',
    '--swhi-color-status-success-soft': 'rgba(34, 197, 94, 0.14)',
    '--swhi-color-status-warning': '#fbbf24',
    '--swhi-color-status-warning-soft': 'rgba(245, 158, 11, 0.15)',
    '--swhi-color-status-danger': '#f87171',
    '--swhi-color-status-danger-soft': 'rgba(239, 68, 68, 0.16)',
    '--swhi-color-status-destructive': '#ef4444',
    '--swhi-color-status-on-destructive': '#ffffff',
    '--swhi-color-status-info': '#60a5fa',
    '--swhi-color-status-info-soft': 'rgba(59, 130, 246, 0.16)',
    '--swhi-color-status-neutral': '#a1a1a6',
    '--swhi-color-status-neutral-soft': 'rgba(161, 161, 166, 0.16)',
    '--swhi-color-domain-water': '#38bdf8',
    '--swhi-color-domain-hydro-normal': '#4ade80',
    '--swhi-color-domain-flood-watch': '#facc15',
    '--swhi-color-domain-flood-warning': '#fb923c',
    '--swhi-color-domain-flood-emergency': '#f87171',
    '--swhi-color-domain-gis-selected': '#38bdf8',
  },
};

export const DENSITY_TOKENS: Readonly<Record<ControlDensity, Readonly<Record<string, string>>>> = {
  compact: {
    '--swhi-control-height-xs': '1.75rem',
    '--swhi-control-height-sm': '2rem',
    '--swhi-control-height': '2.25rem',
    '--swhi-table-row-height': '2.25rem',
    '--swhi-table-head-height': '2rem',
    '--swhi-space-card-pad': '1rem',
  },
  regular: {
    '--swhi-control-height-xs': '2rem',
    '--swhi-control-height-sm': '2.25rem',
    '--swhi-control-height': '2.5rem',
    '--swhi-table-row-height': '2.75rem',
    '--swhi-table-head-height': '2.5rem',
    '--swhi-space-card-pad': '1.5rem',
  },
  comfortable: {
    '--swhi-control-height-xs': '2.25rem',
    '--swhi-control-height-sm': '2.5rem',
    '--swhi-control-height': '2.75rem',
    '--swhi-table-row-height': '3.125rem',
    '--swhi-table-head-height': '2.75rem',
    '--swhi-space-card-pad': '1.75rem',
  },
};

export interface ThemePaletteSpec {
  canvas: string;
  base: string;
  surfaceSecondary: string;
  card: string;
  popover: string;
  muted: string;
  textPrimary: string;
  textSecondary: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  onPrimary: string;
  secondary: string;
  onSecondary: string;
  accentSoft: string;
  accentFg: string;
  border: string;
  input: string;
  ring: string;
  motionHighlight: string;
  sidebarBg: string;
  sidebarFg: string;
  sidebarPrimary: string;
  sidebarOnPrimary: string;
  sidebarAccent: string;
  sidebarAccentFg: string;
  sidebarBorder: string;
  sidebarRing: string;
  chart1: string;
  chart2: string;
  chart3: string;
  chart4: string;
  chart5: string;
  chartGrid: string;
  shellGlass: string;
  shellGlassStrong: string;
  shellGlassRegular: string;
  shellGlassClear: string;
  shellGlassFrosted: string;
  shellGlassBorder: string;
  shellGlassClearBorder: string;
  shellGlassOutline: string;
  menubarBg: string;
  menubarFg: string;
  dockBg: string;
  dockBorder: string;
  dockShadow: string;
  windowChrome: string;
  windowChromeInactive: string;
  windowSurface: string;
  windowShadow: string;
  windowShadowInactive: string;
  widgetBg: string;
  widgetBorder: string;
  widgetShadow: string;
  widgetBlur: string;
}

export interface ThemeVisualLanguageSpec {
  radius: {
    xs: string;
    sm: string;
    md: string;
    lg: string;
    xl: string;
    '2xl': string;
    '3xl': string;
    window: string;
    dock: string;
  };
  borderWidth: string;
  typography: {
    sans: string;
    display: string;
    mono: string;
    headingWeight: string;
    displayTracking: string;
    headingTracking: string;
    bodyLineHeight: string;
  };
  shadows: {
    light: { soft: string; card: string; float: string; modal: string };
    dark: { soft: string; card: string; float: string; modal: string };
  };
  motion: {
    press: string;
    feedback: string;
    enter: string;
    dismiss: string;
    ease: string;
  };
}

export function buildThemeModeGroup(
  p: ThemePaletteSpec,
  v: ThemeVisualLanguageSpec,
  mode: 'light' | 'dark'
): DtcgTokenGroup {
  const sh = v.shadows[mode];
  return {
    ui: {
      surface: {
        canvas: uiToken('--swhi-color-surface-canvas', p.canvas),
        base: uiToken('--swhi-color-surface-base', p.base),
        secondary: uiToken('--swhi-color-surface-secondary', p.surfaceSecondary),
        card: uiToken('--swhi-color-surface-card', p.card),
        popover: uiToken('--swhi-color-surface-popover', p.popover),
        muted: uiToken('--swhi-color-surface-muted', p.muted),
      },
      text: {
        primary: uiToken('--swhi-color-text-primary', p.textPrimary),
        secondary: uiToken('--swhi-color-text-secondary', p.textSecondary),
        muted: uiToken('--swhi-color-text-muted', p.textMuted),
      },
      action: {
        primary: uiToken('--swhi-color-action-primary', p.primary),
        primaryHover: uiToken('--swhi-color-action-primary-hover', p.primaryHover),
        onPrimary: uiToken('--swhi-color-action-on-primary', p.onPrimary),
        secondary: uiToken('--swhi-color-action-secondary', p.secondary),
        onSecondary: uiToken('--swhi-color-action-on-secondary', p.onSecondary),
        accentSoft: uiToken('--swhi-color-accent-soft', p.accentSoft),
        accentFg: uiToken('--swhi-color-accent-foreground', p.accentFg),
        motionHighlight: uiToken('--swhi-color-motion-highlight', p.motionHighlight),
      },
      border: {
        default: uiToken('--swhi-color-border-default', p.border),
        input: uiToken('--swhi-color-border-input', p.input),
        ring: uiToken('--swhi-color-focus-ring', p.ring),
        width: uiToken('--swhi-border-width', v.borderWidth, 'dimension'),
      },
      sidebar: {
        bg: uiToken('--swhi-color-sidebar-bg', p.sidebarBg),
        fg: uiToken('--swhi-color-sidebar-fg', p.sidebarFg),
        primary: uiToken('--swhi-color-sidebar-primary', p.sidebarPrimary),
        onPrimary: uiToken('--swhi-color-sidebar-on-primary', p.sidebarOnPrimary),
        accent: uiToken('--swhi-color-sidebar-accent', p.sidebarAccent),
        accentFg: uiToken('--swhi-color-sidebar-accent-fg', p.sidebarAccentFg),
        border: uiToken('--swhi-color-sidebar-border', p.sidebarBorder),
        ring: uiToken('--swhi-color-sidebar-ring', p.sidebarRing),
      },
      chart: {
        c1: uiToken('--swhi-color-chart-1', p.chart1),
        c2: uiToken('--swhi-color-chart-2', p.chart2),
        c3: uiToken('--swhi-color-chart-3', p.chart3),
        c4: uiToken('--swhi-color-chart-4', p.chart4),
        c5: uiToken('--swhi-color-chart-5', p.chart5),
        grid: uiToken('--swhi-color-chart-grid', p.chartGrid),
      },
      radius: {
        xs: uiToken('--swhi-radius-xs', v.radius.xs, 'dimension'),
        sm: uiToken('--swhi-radius-sm', v.radius.sm, 'dimension'),
        md: uiToken('--swhi-radius-md', v.radius.md, 'dimension'),
        lg: uiToken('--swhi-radius-lg', v.radius.lg, 'dimension'),
        xl: uiToken('--swhi-radius-xl', v.radius.xl, 'dimension'),
        '2xl': uiToken('--swhi-radius-2xl', v.radius['2xl'], 'dimension'),
        '3xl': uiToken('--swhi-radius-3xl', v.radius['3xl'], 'dimension'),
      },
      typography: {
        sans: uiToken('--swhi-font-sans', v.typography.sans, 'fontFamily'),
        display: uiToken('--swhi-font-display', v.typography.display, 'fontFamily'),
        mono: uiToken('--swhi-font-mono', v.typography.mono, 'fontFamily'),
        headingWeight: uiToken('--swhi-font-weight-heading', v.typography.headingWeight, 'fontWeight'),
        displayTracking: uiToken('--swhi-tracking-display', v.typography.displayTracking, 'dimension'),
        headingTracking: uiToken('--swhi-tracking-heading', v.typography.headingTracking, 'dimension'),
        bodyLineHeight: uiToken('--swhi-line-height-body', v.typography.bodyLineHeight, 'number'),
      },
      shadow: {
        soft: uiToken('--swhi-shadow-soft', sh.soft, 'shadow'),
        card: uiToken('--swhi-shadow-card', sh.card, 'shadow'),
        float: uiToken('--swhi-shadow-float', sh.float, 'shadow'),
        modal: uiToken('--swhi-shadow-modal', sh.modal, 'shadow'),
      },
      motion: {
        press: uiToken('--swhi-motion-press', v.motion.press, 'duration'),
        feedback: uiToken('--swhi-motion-feedback', v.motion.feedback, 'duration'),
        enter: uiToken('--swhi-motion-enter', v.motion.enter, 'duration'),
        dismiss: uiToken('--swhi-motion-dismiss', v.motion.dismiss, 'duration'),
        ease: uiToken('--swhi-motion-ease', v.motion.ease, 'cubicBezier'),
      },
    },
    shell: {
      glass: shellToken('--swhi-shell-glass', p.shellGlass),
      glassStrong: shellToken('--swhi-shell-glass-strong', p.shellGlassStrong),
      glassRegular: shellToken('--swhi-shell-glass-regular', p.shellGlassRegular),
      glassClear: shellToken('--swhi-shell-glass-clear', p.shellGlassClear),
      glassFrosted: shellToken('--swhi-shell-glass-frosted', p.shellGlassFrosted),
      glassBorder: shellToken('--swhi-shell-glass-border', p.shellGlassBorder),
      glassClearBorder: shellToken('--swhi-shell-glass-clear-border', p.shellGlassClearBorder),
      glassOutline: shellToken('--swhi-shell-glass-outline', p.shellGlassOutline),
      menubarBg: shellToken('--swhi-shell-menubar-bg', p.menubarBg),
      menubarFg: shellToken('--swhi-shell-menubar-fg', p.menubarFg),
      dockBg: shellToken('--swhi-shell-dock-bg', p.dockBg),
      dockBorder: shellToken('--swhi-shell-dock-border', p.dockBorder),
      dockShadow: shellToken('--swhi-shell-dock-shadow', p.dockShadow, 'shadow'),
      windowChrome: shellToken('--swhi-shell-window-chrome', p.windowChrome),
      windowChromeInactive: shellToken('--swhi-shell-window-chrome-inactive', p.windowChromeInactive),
      windowSurface: shellToken('--swhi-shell-window-surface', p.windowSurface),
      windowShadow: shellToken('--swhi-shell-window-shadow', p.windowShadow, 'shadow'),
      windowShadowInactive: shellToken('--swhi-shell-window-shadow-inactive', p.windowShadowInactive, 'shadow'),
      widgetBg: shellToken('--swhi-shell-widget-bg', p.widgetBg),
      widgetBorder: shellToken('--swhi-shell-widget-border', p.widgetBorder),
      widgetShadow: shellToken('--swhi-shell-widget-shadow', p.widgetShadow, 'shadow'),
      widgetBlur: shellToken('--swhi-shell-widget-blur', p.widgetBlur, 'dimension'),
      skinHairline: shellToken('--swhi-shell-skin-hairline', 'transparent'),
      sidebarGlow: shellToken('--swhi-shell-sidebar-glow', 'none'),
      headerSheen: shellToken('--swhi-shell-header-sheen', 'none'),
      radiusWindow: shellToken('--swhi-radius-window', v.radius.window, 'dimension'),
      radiusDock: shellToken('--swhi-radius-dock', v.radius.dock, 'dimension'),
    },
  };
}

export interface AccentColorPreset {
  id: Exclude<AccentColorId, 'custom'>;
  name: string;
  swatch: string | null;
}

export const ACCENT_COLOR_PRESETS: readonly AccentColorPreset[] = [
  { id: 'theme', name: '跟随主题', swatch: null },
  { id: 'blue', name: '工程蓝', swatch: '#0a5fd6' },
  { id: 'emerald', name: '青翠绿', swatch: '#0f766e' },
  { id: 'violet', name: '星曜紫', swatch: '#6d28d9' },
  { id: 'amber', name: '琥珀金', swatch: '#b45309' },
  { id: 'crimson', name: '朱砂红', swatch: '#be123c' },
];

export function getAccentHex(accentColor: AccentColorId, customHex?: string | null): string | null {
  if (accentColor === 'theme') return null;
  if (accentColor === 'custom') {
    return customHex && /^#[0-9a-fA-F]{6}$/.test(customHex) ? customHex : null;
  }
  return ACCENT_COLOR_PRESETS.find((item) => item.id === accentColor)?.swatch ?? null;
}

export interface MaterialOption {
  id: SurfaceMaterial;
  name: string;
}

export const SURFACE_MATERIAL_OPTIONS: readonly MaterialOption[] = [
  { id: 'liquid-glass', name: 'Liquid Glass' },
  { id: 'frosted', name: '磨砂' },
  { id: 'solid', name: '纯色' },
];

export interface DensityOption {
  id: ControlDensity;
  name: string;
  spec: string;
}

export const CONTROL_DENSITY_OPTIONS: readonly DensityOption[] = [
  { id: 'compact', name: '紧凑', spec: '28 / 32 / 36px' },
  { id: 'regular', name: '标准', spec: '32 / 36 / 40px' },
  { id: 'comfortable', name: '宽松', spec: '36 / 40 / 44px' },
];
