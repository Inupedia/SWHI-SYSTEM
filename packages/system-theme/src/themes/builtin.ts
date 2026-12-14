import type {
  AccentColorId,
  SurfaceMaterial,
  ThemePresetId,
} from '@swhi/system-contracts';
import { THEME_TOKEN_VERSION } from '@swhi/system-contracts';
import type {
  DtcgTokenGroup,
  DtcgTokenLeaf,
  ThemePackage,
  ThemePreset,
} from '../schema/dtcg.js';

function uiColor(cssVar: string, value: string, description?: string): DtcgTokenLeaf {
  return {
    $value: value,
    $type: 'color',
    ...(description ? { $description: description } : {}),
    $extensions: { swhi: { tier: 'ui', cssVar } },
  };
}

function shellToken(
  cssVar: string,
  value: string,
  type: 'color' | 'gradient' | 'shadow' | 'dimension' = 'color'
): DtcgTokenLeaf {
  return {
    $value: value,
    $type: type,
    $extensions: { swhi: { tier: 'shell', cssVar } },
  };
}

/**
 * Mode-aware protected status & domain tokens.
 * These are owned exclusively by the Theme Engine so business safety/warning semantics
 * (e.g., reservoir flood warning levels, critical alarms, approval status) can NEVER be
 * visually confused with festive or custom brand colors.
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
    '--swhi-color-status-neutral': '#4f5665',
    '--swhi-color-status-neutral-soft': '#eef0f5',
    // Water conservancy & GIS domain semantics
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
    '--swhi-color-status-neutral': '#9ca3af',
    '--swhi-color-status-neutral-soft': 'rgba(148, 163, 184, 0.14)',
    // Water conservancy & GIS domain semantics (dark luminance tuned)
    '--swhi-color-domain-water': '#38bdf8',
    '--swhi-color-domain-hydro-normal': '#4ade80',
    '--swhi-color-domain-flood-watch': '#facc15',
    '--swhi-color-domain-flood-warning': '#fb923c',
    '--swhi-color-domain-flood-emergency': '#f87171',
    '--swhi-color-domain-gis-selected': '#38bdf8',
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
  windowChrome: string;
  windowChromeInactive: string;
  windowSurface: string;
  skinHairline: string;
  sidebarGlow: string;
  headerSheen: string;
}

const WIDGET_BLUR = '26px';
const WIDGET_SHADOW = {
  light:
    '0 1px 2px rgba(15, 23, 42, 0.05), 0 8px 24px -6px rgba(15, 23, 42, 0.14), inset 0 1px 0 rgba(255, 255, 255, 0.58)',
  dark:
    '0 2px 6px rgba(0, 0, 0, 0.22), 0 14px 30px -10px rgba(0, 0, 0, 0.4), inset 0 1px 0 rgba(255, 255, 255, 0.12)',
} as const;
const DOCK_SHADOW = {
  light:
    '0 12px 32px -10px rgba(15, 23, 42, 0.22), 0 2px 8px -2px rgba(15, 23, 42, 0.1), inset 0 1px 0 rgba(255, 255, 255, 0.56)',
  dark:
    '0 14px 36px -10px rgba(0, 0, 0, 0.44), 0 2px 8px -2px rgba(0, 0, 0, 0.22), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
} as const;

function channelLinear(hex: string, start: number): number {
  const value = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

/** Light text on a palette means the dark appearance mode. */
function paletteMode(palette: ThemePaletteSpec): 'light' | 'dark' {
  const hex = palette.textPrimary.trim();
  if (!/^#[0-9a-fA-F]{6}$/.test(hex)) return 'light';
  const luminance =
    0.2126 * channelLinear(hex, 1) + 0.7152 * channelLinear(hex, 3) + 0.0722 * channelLinear(hex, 5);
  return luminance > 0.5 ? 'dark' : 'light';
}

function buildModeGroup(p: ThemePaletteSpec): DtcgTokenGroup {
  const mode = paletteMode(p);
  return {
    color: {
      surface: {
        canvas: uiColor('--swhi-color-surface-canvas', p.canvas),
        base: uiColor('--swhi-color-surface-base', p.base),
        secondary: uiColor('--swhi-color-surface-secondary', p.surfaceSecondary),
        card: uiColor('--swhi-color-surface-card', p.card),
        popover: uiColor('--swhi-color-surface-popover', p.popover),
        muted: uiColor('--swhi-color-surface-muted', p.muted),
      },
      text: {
        primary: uiColor('--swhi-color-text-primary', p.textPrimary),
        secondary: uiColor('--swhi-color-text-secondary', p.textSecondary),
        muted: uiColor('--swhi-color-text-muted', p.textMuted),
      },
      action: {
        primary: uiColor('--swhi-color-action-primary', p.primary),
        primaryHover: uiColor('--swhi-color-action-primary-hover', p.primaryHover),
        onPrimary: uiColor('--swhi-color-action-on-primary', p.onPrimary),
        secondary: uiColor('--swhi-color-action-secondary', p.secondary),
        onSecondary: uiColor('--swhi-color-action-on-secondary', p.onSecondary),
      },
      accent: {
        soft: uiColor('--swhi-color-accent-soft', p.accentSoft),
        foreground: uiColor('--swhi-color-accent-foreground', p.accentFg),
      },
      border: {
        default: uiColor('--swhi-color-border-default', p.border),
        input: uiColor('--swhi-color-border-input', p.input),
      },
      focus: {
        ring: uiColor('--swhi-color-focus-ring', p.ring),
      },
      motion: {
        highlight: uiColor('--swhi-color-motion-highlight', p.motionHighlight),
      },
      sidebar: {
        bg: uiColor('--swhi-color-sidebar-bg', p.sidebarBg),
        fg: uiColor('--swhi-color-sidebar-fg', p.sidebarFg),
        primary: uiColor('--swhi-color-sidebar-primary', p.sidebarPrimary),
        onPrimary: uiColor('--swhi-color-sidebar-on-primary', p.sidebarOnPrimary),
        accent: uiColor('--swhi-color-sidebar-accent', p.sidebarAccent),
        accentFg: uiColor('--swhi-color-sidebar-accent-fg', p.sidebarAccentFg),
        border: uiColor('--swhi-color-sidebar-border', p.sidebarBorder),
        ring: uiColor('--swhi-color-sidebar-ring', p.sidebarRing),
      },
      chart: {
        s1: uiColor('--swhi-color-chart-1', p.chart1),
        s2: uiColor('--swhi-color-chart-2', p.chart2),
        s3: uiColor('--swhi-color-chart-3', p.chart3),
        s4: uiColor('--swhi-color-chart-4', p.chart4),
        s5: uiColor('--swhi-color-chart-5', p.chart5),
        grid: uiColor('--swhi-color-chart-grid', p.chartGrid),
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
      dockShadow: shellToken('--swhi-shell-dock-shadow', DOCK_SHADOW[mode], 'shadow'),
      windowChrome: shellToken('--swhi-shell-window-chrome', p.windowChrome),
      windowChromeInactive: shellToken('--swhi-shell-window-chrome-inactive', p.windowChromeInactive),
      windowSurface: shellToken('--swhi-shell-window-surface', p.windowSurface),
      widgetBg: shellToken('--swhi-shell-widget-bg', p.shellGlass),
      widgetBorder: shellToken('--swhi-shell-widget-border', p.shellGlassClearBorder),
      widgetShadow: shellToken('--swhi-shell-widget-shadow', WIDGET_SHADOW[mode], 'shadow'),
      widgetBlur: shellToken('--swhi-shell-widget-blur', WIDGET_BLUR, 'dimension'),
      skinHairline: shellToken('--swhi-shell-skin-hairline', p.skinHairline, 'gradient'),
      sidebarGlow: shellToken('--swhi-shell-sidebar-glow', p.sidebarGlow, 'gradient'),
      headerSheen: shellToken('--swhi-shell-header-sheen', p.headerSheen, 'gradient'),
    },
  };
}

const DEFAULT_LIGHT: ThemePaletteSpec = {
  canvas: '#f2f4f7',
  base: '#ffffff',
  surfaceSecondary: '#f8f9fc',
  card: '#ffffff',
  popover: '#ffffff',
  muted: '#eef0f5',
  textPrimary: '#111827',
  textSecondary: '#374151',
  textMuted: '#59606e',
  primary: '#0a5fd6',
  primaryHover: '#084fb3',
  onPrimary: '#ffffff',
  secondary: '#eef0f5',
  onSecondary: '#111827',
  accentSoft: '#ebf3ff',
  accentFg: '#084fb3',
  border: '#e3e6ee',
  input: '#cbd0dc',
  ring: '#0a5fd6',
  motionHighlight: '#7ec8ff',
  sidebarBg: '#f7f8fa',
  sidebarFg: '#111827',
  sidebarPrimary: '#0a5fd6',
  sidebarOnPrimary: '#ffffff',
  sidebarAccent: '#e8f1ff',
  sidebarAccentFg: '#0952b8',
  sidebarBorder: '#e4e7ee',
  sidebarRing: '#0a5fd6',
  chart1: '#0a5fd6',
  chart2: '#0f766e',
  chart3: '#4f56a6',
  chart4: '#a15c07',
  chart5: '#b03a5b',
  chartGrid: '#e6ebf2',
  shellGlass: 'rgba(255, 255, 255, 0.72)',
  shellGlassStrong: 'rgba(250, 252, 255, 0.76)',
  shellGlassRegular: 'rgba(250, 252, 255, 0.72)',
  shellGlassClear: 'rgba(248, 251, 255, 0.6)',
  shellGlassFrosted: 'rgba(247, 248, 250, 0.78)',
  shellGlassBorder: 'rgba(255, 255, 255, 0.56)',
  shellGlassClearBorder: 'rgba(255, 255, 255, 0.62)',
  shellGlassOutline: 'rgba(15, 23, 42, 0.08)',
  menubarBg: 'transparent',
  menubarFg: '#111827',
  dockBg: 'rgba(255, 255, 255, 0.36)',
  dockBorder: 'rgba(255, 255, 255, 0.52)',
  windowChrome: 'rgba(247, 248, 250, 0.78)',
  windowChromeInactive: 'rgba(241, 244, 248, 0.72)',
  windowSurface: '#f2f4f7',
  skinHairline: 'transparent',
  sidebarGlow: 'none',
  headerSheen: 'none',
};

const DEFAULT_DARK: ThemePaletteSpec = {
  canvas: '#12151d',
  base: '#181c26',
  surfaceSecondary: '#1e2330',
  card: '#181c26',
  popover: '#1b202c',
  muted: '#212735',
  textPrimary: '#eef2f8',
  textSecondary: '#cbd5e1',
  textMuted: '#96a0b5',
  primary: '#2563eb',
  primaryHover: '#3b82f6',
  onPrimary: '#ffffff',
  secondary: '#232938',
  onSecondary: '#e5eaf3',
  accentSoft: '#1c2d4a',
  accentFg: '#7db8ff',
  border: '#272e3f',
  input: '#343d52',
  ring: '#3b8bff',
  motionHighlight: '#4ea8ff',
  sidebarBg: '#151922',
  sidebarFg: '#e5eaf3',
  sidebarPrimary: '#3b8bff',
  sidebarOnPrimary: '#ffffff',
  sidebarAccent: '#1d2f4d',
  sidebarAccentFg: '#7cb7ff',
  sidebarBorder: '#262c3b',
  sidebarRing: '#3b8bff',
  chart1: '#4d97ff',
  chart2: '#2dd4bf',
  chart3: '#818cf8',
  chart4: '#fbbf24',
  chart5: '#fb7185',
  chartGrid: '#272e3f',
  shellGlass: 'rgba(24, 28, 38, 0.66)',
  shellGlassStrong: 'rgba(24, 29, 40, 0.72)',
  shellGlassRegular: 'rgba(24, 29, 40, 0.68)',
  shellGlassClear: 'rgba(20, 24, 34, 0.56)',
  shellGlassFrosted: 'rgba(21, 25, 34, 0.78)',
  shellGlassBorder: 'rgba(255, 255, 255, 0.14)',
  shellGlassClearBorder: 'rgba(255, 255, 255, 0.18)',
  shellGlassOutline: 'rgba(255, 255, 255, 0.1)',
  menubarBg: 'transparent',
  menubarFg: '#eef2f8',
  dockBg: 'rgba(24, 29, 40, 0.4)',
  dockBorder: 'rgba(255, 255, 255, 0.16)',
  windowChrome: 'rgba(21, 25, 34, 0.78)',
  windowChromeInactive: 'rgba(18, 21, 29, 0.7)',
  windowSurface: '#12151d',
  skinHairline: 'transparent',
  sidebarGlow: 'none',
  headerSheen: 'none',
};

function extendPalette(
  base: ThemePaletteSpec,
  overrides: Partial<ThemePaletteSpec>
): ThemePaletteSpec {
  return { ...base, ...overrides };
}

export const BUILTIN_THEME_PACKAGES: readonly ThemePackage[] = [
  // 1. 经纬蓝 (Default Workspace Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'default',
      version: '1.0.0',
      name: '经纬蓝',
      badge: '标准',
      category: 'workspace',
      description: '冷静克制的工程蓝与高可读性中性表面',
      legacySkinId: 'default',
      swatches: {
        primary: '#0a5fd6',
        secondary: '#60a5fa',
        canvasLight: '#f2f4f7',
        canvasDark: '#12151d',
      },
    },
    modes: {
      light: buildModeGroup(DEFAULT_LIGHT),
      dark: buildModeGroup(DEFAULT_DARK),
    },
  },

  // 2. 暖白宣纸 (Warm Paper Workspace Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'warm',
      version: '1.0.0',
      name: '暖白宣纸',
      badge: '护眼',
      category: 'workspace',
      description: '低蓝光暖纸质感，适合长时阅读与文档编审',
      swatches: {
        primary: '#9a4f1b',
        secondary: '#d97706',
        canvasLight: '#f6f3ec',
        canvasDark: '#181613',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          canvas: '#f6f3ec',
          base: '#fdfbf7',
          surfaceSecondary: '#f3efe6',
          card: '#fdfbf7',
          popover: '#fffdf9',
          muted: '#ede7dc',
          textPrimary: '#241e18',
          textSecondary: '#473d32',
          textMuted: '#6b6052',
          primary: '#9a4f1b',
          primaryHover: '#7f3f14',
          secondary: '#ede7dc',
          onSecondary: '#241e18',
          accentSoft: '#f9ede2',
          accentFg: '#854015',
          border: '#e5ddd0',
          input: '#cfc4b4',
          ring: '#9a4f1b',
          motionHighlight: '#f5b971',
          sidebarBg: '#f4efe6',
          sidebarFg: '#241e18',
          sidebarPrimary: '#9a4f1b',
          sidebarAccent: '#f5e7d8',
          sidebarAccentFg: '#854015',
          sidebarBorder: '#e2d9c9',
          sidebarRing: '#9a4f1b',
          chart1: '#9a4f1b',
          chart2: '#1f7a68',
          chart3: '#4f5d95',
          chart4: '#b45309',
          chart5: '#a43b57',
          chartGrid: '#e6dfd2',
          menubarBg: 'transparent',
          dockBg: 'rgba(250, 246, 238, 0.42)',
          windowChrome: 'rgba(246, 242, 234, 0.8)',
          windowSurface: '#f6f3ec',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          canvas: '#181613',
          base: '#201d19',
          surfaceSecondary: '#27231e',
          card: '#201d19',
          popover: '#25211c',
          muted: '#2b2620',
          textPrimary: '#f5efe6',
          textSecondary: '#d6ccc0',
          textMuted: '#a69a8b',
          primary: '#b45309',
          primaryHover: '#d97706',
          secondary: '#2d2822',
          onSecondary: '#f1e9de',
          accentSoft: '#352618',
          accentFg: '#fbbf24',
          border: '#352f27',
          input: '#484036',
          ring: '#f59e0b',
          motionHighlight: '#fbbf24',
          sidebarBg: '#1b1814',
          sidebarFg: '#f1e9de',
          sidebarPrimary: '#f59e0b',
          sidebarAccent: '#332518',
          sidebarAccentFg: '#fcd34d',
          sidebarBorder: '#312b24',
          sidebarRing: '#f59e0b',
          menubarBg: 'transparent',
          dockBg: 'rgba(32, 29, 25, 0.44)',
          windowChrome: 'rgba(28, 25, 21, 0.8)',
          windowSurface: '#181613',
        })
      ),
    },
  },

  // 3. 青山翠微 (Hydrological Emerald Workspace Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'qing-shan',
      version: '1.0.0',
      name: '青山翠微',
      badge: '清朗',
      category: 'workspace',
      description: '沉稳青黛与清透山岚，兼顾高密度数据浏览',
      swatches: {
        primary: '#0d6e66',
        secondary: '#2dd4bf',
        canvasLight: '#f1f6f5',
        canvasDark: '#101919',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          canvas: '#f1f6f5',
          surfaceSecondary: '#f6faf9',
          muted: '#e7f0ee',
          textPrimary: '#102020',
          textSecondary: '#2d4544',
          textMuted: '#4e6664',
          primary: '#0d6e66',
          primaryHover: '#0a5952',
          secondary: '#e7f0ee',
          onSecondary: '#102020',
          accentSoft: '#e2f5f2',
          accentFg: '#0a5952',
          border: '#dae6e4',
          input: '#bdd1ce',
          ring: '#0d6e66',
          motionHighlight: '#5eead4',
          sidebarBg: '#f3f8f7',
          sidebarFg: '#102020',
          sidebarPrimary: '#0d6e66',
          sidebarAccent: '#ddf2ef',
          sidebarAccentFg: '#0a5952',
          sidebarBorder: '#d7e5e3',
          sidebarRing: '#0d6e66',
          chart1: '#0d6e66',
          chart2: '#0a5fd6',
          chart3: '#4f56a6',
          chart4: '#a15c07',
          chart5: '#b03a5b',
          chartGrid: '#dce8e6',
          menubarBg: 'transparent',
          dockBg: 'rgba(242, 249, 247, 0.4)',
          windowChrome: 'rgba(242, 248, 247, 0.8)',
          windowSurface: '#f1f6f5',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          canvas: '#101919',
          base: '#162222',
          surfaceSecondary: '#1c2a2a',
          card: '#162222',
          popover: '#1a2727',
          muted: '#1f2f2f',
          textPrimary: '#ecf5f4',
          textSecondary: '#c3d6d4',
          textMuted: '#8ba6a3',
          primary: '#0f766e',
          primaryHover: '#14b8a6',
          secondary: '#1f2f2f',
          onSecondary: '#e5f2f0',
          accentSoft: '#133332',
          accentFg: '#5eead4',
          border: '#243737',
          input: '#324a4a',
          ring: '#2dd4bf',
          motionHighlight: '#2dd4bf',
          sidebarBg: '#121d1d',
          sidebarFg: '#e5f2f0',
          sidebarPrimary: '#14b8a6',
          sidebarAccent: '#163836',
          sidebarAccentFg: '#5eead4',
          sidebarBorder: '#213535',
          sidebarRing: '#2dd4bf',
          menubarBg: 'transparent',
          dockBg: 'rgba(22, 34, 34, 0.44)',
          windowChrome: 'rgba(18, 29, 29, 0.8)',
          windowSurface: '#101919',
        })
      ),
    },
  },

  // 4. 石墨中性 (Graphite Neutral Workspace Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'graphite',
      version: '1.0.0',
      name: '石墨中性',
      badge: '极简',
      category: 'workspace',
      description: '低饱和石墨灰阶，让图纸、地图与表格成为视觉中心',
      swatches: {
        primary: '#334155',
        secondary: '#64748b',
        canvasLight: '#f4f4f5',
        canvasDark: '#121316',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          canvas: '#f4f4f5',
          surfaceSecondary: '#f9f9fa',
          muted: '#ececee',
          textPrimary: '#18181b',
          textSecondary: '#3f3f46',
          textMuted: '#5e5e68',
          primary: '#334155',
          primaryHover: '#1e293b',
          secondary: '#ececee',
          onSecondary: '#18181b',
          accentSoft: '#e9ecf0',
          accentFg: '#1e293b',
          border: '#e2e2e7',
          input: '#c8c8d0',
          ring: '#334155',
          motionHighlight: '#94a3b8',
          sidebarBg: '#f6f6f8',
          sidebarFg: '#18181b',
          sidebarPrimary: '#334155',
          sidebarAccent: '#e6e8ed',
          sidebarAccentFg: '#1e293b',
          sidebarBorder: '#e2e2e7',
          sidebarRing: '#334155',
          chart1: '#334155',
          chart2: '#0f766e',
          chart3: '#4f56a6',
          chart4: '#a15c07',
          chart5: '#b03a5b',
          chartGrid: '#e5e7eb',
          menubarBg: 'transparent',
          dockBg: 'rgba(248, 248, 250, 0.4)',
          windowChrome: 'rgba(246, 246, 248, 0.8)',
          windowSurface: '#f4f4f5',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          canvas: '#121316',
          base: '#191a1f',
          surfaceSecondary: '#202228',
          card: '#191a1f',
          popover: '#1e2026',
          muted: '#24262d',
          textPrimary: '#f1f2f5',
          textSecondary: '#c7cad3',
          textMuted: '#9196a3',
          primary: '#475569',
          primaryHover: '#64748b',
          secondary: '#262830',
          onSecondary: '#e8eaef',
          accentSoft: '#272c36',
          accentFg: '#cbd5e1',
          border: '#2c2f39',
          input: '#3d414e',
          ring: '#94a3b8',
          motionHighlight: '#94a3b8',
          sidebarBg: '#16171c',
          sidebarFg: '#e8eaef',
          sidebarPrimary: '#64748b',
          sidebarAccent: '#262a33',
          sidebarAccentFg: '#e2e8f0',
          sidebarBorder: '#282b34',
          sidebarRing: '#94a3b8',
          menubarBg: 'transparent',
          dockBg: 'rgba(25, 26, 31, 0.44)',
          windowChrome: 'rgba(22, 23, 28, 0.8)',
          windowSurface: '#121316',
        })
      ),
    },
  },

  // 5. 岁朝朱金 (Spring Festival Ceremonial Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'spring-festival',
      version: '1.0.0',
      name: '岁朝朱金',
      badge: '春节',
      category: 'seasonal',
      description: '朱砂绛红与香槟流金外壳点缀，业务警示色保持独立',
      legacySkinId: 'spring-festival',
      swatches: {
        primary: '#be123c',
        secondary: '#f59e0b',
        canvasLight: '#f8f4f4',
        canvasDark: '#161114',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          primary: '#be123c',
          primaryHover: '#9f1239',
          ring: '#be123c',
          accentSoft: '#fff1f2',
          accentFg: '#9f1239',
          motionHighlight: '#fb7185',
          sidebarBg: '#fdf6f5',
          sidebarPrimary: '#be123c',
          sidebarAccent: '#ffe4e6',
          sidebarAccentFg: '#9f1239',
          sidebarBorder: '#f1d9dc',
          sidebarRing: '#be123c',
          menubarBg: 'transparent',
          dockBg: 'rgba(253, 243, 242, 0.42)',
          windowChrome: 'rgba(253, 246, 245, 0.8)',
          windowSurface: '#f8f4f4',
          skinHairline:
            'linear-gradient(90deg, rgba(190, 18, 60, 0.72) 0%, rgba(217, 119, 6, 0.85) 50%, rgba(190, 18, 60, 0.72) 100%)',
          sidebarGlow:
            'radial-gradient(95% 42% at 15% 0%, rgba(217, 119, 6, 0.14), transparent 72%), radial-gradient(80% 35% at 90% 100%, rgba(190, 18, 60, 0.08), transparent 70%)',
          headerSheen:
            'linear-gradient(90deg, rgba(255, 241, 242, 0.48), rgba(254, 243, 199, 0.34), rgba(255, 241, 242, 0.42))',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          primary: '#be123c',
          primaryHover: '#e11d48',
          ring: '#fb7185',
          accentSoft: '#3d1421',
          accentFg: '#fda4af',
          motionHighlight: '#fb7185',
          sidebarBg: '#1c1216',
          sidebarPrimary: '#f43f5e',
          sidebarAccent: '#3f1622',
          sidebarAccentFg: '#fda4af',
          sidebarBorder: '#3a2029',
          sidebarRing: '#fb7185',
          menubarBg: 'transparent',
          dockBg: 'rgba(36, 18, 24, 0.44)',
          windowChrome: 'rgba(30, 18, 22, 0.8)',
          windowSurface: '#161114',
          skinHairline:
            'linear-gradient(90deg, rgba(244, 63, 94, 0.78) 0%, rgba(251, 191, 36, 0.85) 50%, rgba(244, 63, 94, 0.78) 100%)',
          sidebarGlow:
            'radial-gradient(95% 45% at 15% 0%, rgba(251, 191, 36, 0.14), transparent 72%), radial-gradient(80% 38% at 85% 100%, rgba(244, 63, 94, 0.12), transparent 72%)',
          headerSheen:
            'linear-gradient(90deg, rgba(159, 18, 57, 0.22), rgba(217, 119, 6, 0.16), rgba(159, 18, 57, 0.18))',
        })
      ),
    },
  },

  // 6. 桂月清辉 (Mid-Autumn Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'mid-autumn',
      version: '1.0.0',
      name: '桂月清辉',
      badge: '中秋',
      category: 'seasonal',
      description: '深靛秋夜与桂金月华',
      legacySkinId: 'mid-autumn',
      swatches: {
        primary: '#b45309',
        secondary: '#fbbf24',
        canvasLight: '#f6f4ee',
        canvasDark: '#101524',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          primary: '#b45309',
          primaryHover: '#92400e',
          ring: '#b45309',
          accentSoft: '#fef3c7',
          accentFg: '#92400e',
          motionHighlight: '#fbbf24',
          sidebarBg: '#f8f6f0',
          sidebarPrimary: '#b45309',
          sidebarAccent: '#fef3c7',
          sidebarAccentFg: '#92400e',
          sidebarBorder: '#e9e1cf',
          sidebarRing: '#b45309',
          menubarBg: 'transparent',
          dockBg: 'rgba(248, 245, 237, 0.42)',
          windowChrome: 'rgba(249, 246, 239, 0.8)',
          windowSurface: '#f6f4ee',
          skinHairline:
            'linear-gradient(90deg, rgba(30, 58, 138, 0.52) 0%, rgba(217, 119, 6, 0.82) 50%, rgba(30, 58, 138, 0.52) 100%)',
          sidebarGlow:
            'radial-gradient(95% 42% at 20% 0%, rgba(245, 158, 11, 0.15), transparent 72%), radial-gradient(80% 35% at 85% 100%, rgba(30, 64, 175, 0.08), transparent 70%)',
          headerSheen:
            'linear-gradient(90deg, rgba(254, 243, 199, 0.42), rgba(239, 246, 255, 0.35), rgba(254, 243, 199, 0.38))',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          primary: '#b45309',
          primaryHover: '#d97706',
          ring: '#fbbf24',
          accentSoft: '#332512',
          accentFg: '#fcd34d',
          motionHighlight: '#fbbf24',
          sidebarBg: '#131726',
          sidebarPrimary: '#f59e0b',
          sidebarAccent: '#312516',
          sidebarAccentFg: '#fcd34d',
          sidebarBorder: '#283049',
          sidebarRing: '#fbbf24',
          menubarBg: 'transparent',
          dockBg: 'rgba(22, 27, 46, 0.44)',
          windowChrome: 'rgba(19, 23, 38, 0.8)',
          windowSurface: '#101524',
          skinHairline:
            'linear-gradient(90deg, rgba(96, 165, 250, 0.55) 0%, rgba(251, 191, 36, 0.85) 50%, rgba(96, 165, 250, 0.55) 100%)',
          sidebarGlow:
            'radial-gradient(95% 45% at 15% 0%, rgba(251, 191, 36, 0.14), transparent 72%), radial-gradient(80% 38% at 85% 100%, rgba(59, 130, 246, 0.12), transparent 72%)',
          headerSheen:
            'linear-gradient(90deg, rgba(217, 119, 6, 0.18), rgba(30, 58, 138, 0.22), rgba(217, 119, 6, 0.16))',
        })
      ),
    },
  },

  // 7. 端阳青竹 (Dragon Boat Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'dragon-boat',
      version: '1.0.0',
      name: '端阳青竹',
      badge: '端午',
      category: 'seasonal',
      description: '雨过天青与竹韵青岚',
      legacySkinId: 'dragon-boat',
      swatches: {
        primary: '#0f766e',
        secondary: '#2dd4bf',
        canvasLight: '#f1f7f6',
        canvasDark: '#0f191a',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          primary: '#0f766e',
          primaryHover: '#115e59',
          ring: '#0f766e',
          accentSoft: '#e6f7f5',
          accentFg: '#115e59',
          motionHighlight: '#2dd4bf',
          sidebarBg: '#f3f9f8',
          sidebarPrimary: '#0f766e',
          sidebarAccent: '#dff4f1',
          sidebarAccentFg: '#115e59',
          sidebarBorder: '#d5e8e5',
          sidebarRing: '#0f766e',
          menubarBg: 'transparent',
          dockBg: 'rgba(240, 249, 247, 0.42)',
          windowChrome: 'rgba(243, 249, 248, 0.8)',
          windowSurface: '#f1f7f6',
          skinHairline:
            'linear-gradient(90deg, rgba(15, 118, 110, 0.65) 0%, rgba(45, 212, 191, 0.82) 50%, rgba(15, 118, 110, 0.65) 100%)',
          sidebarGlow:
            'radial-gradient(95% 42% at 18% 0%, rgba(20, 184, 166, 0.14), transparent 72%), radial-gradient(80% 35% at 85% 100%, rgba(16, 185, 129, 0.08), transparent 70%)',
          headerSheen:
            'linear-gradient(90deg, rgba(204, 251, 241, 0.42), rgba(236, 253, 245, 0.34), rgba(204, 251, 241, 0.38))',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          primary: '#0f766e',
          primaryHover: '#14b8a6',
          ring: '#2dd4bf',
          accentSoft: '#133332',
          accentFg: '#5eead4',
          motionHighlight: '#2dd4bf',
          sidebarBg: '#101b1c',
          sidebarPrimary: '#14b8a6',
          sidebarAccent: '#143635',
          sidebarAccentFg: '#5eead4',
          sidebarBorder: '#1e3536',
          sidebarRing: '#2dd4bf',
          menubarBg: 'transparent',
          dockBg: 'rgba(16, 32, 33, 0.44)',
          windowChrome: 'rgba(15, 27, 28, 0.8)',
          windowSurface: '#0f191a',
          skinHairline:
            'linear-gradient(90deg, rgba(20, 184, 166, 0.72) 0%, rgba(94, 234, 212, 0.84) 50%, rgba(20, 184, 166, 0.72) 100%)',
          sidebarGlow:
            'radial-gradient(95% 45% at 15% 0%, rgba(45, 212, 191, 0.15), transparent 72%), radial-gradient(80% 38% at 85% 100%, rgba(16, 185, 129, 0.1), transparent 72%)',
          headerSheen:
            'linear-gradient(90deg, rgba(15, 118, 110, 0.22), rgba(16, 185, 129, 0.14), rgba(15, 118, 110, 0.2))',
        })
      ),
    },
  },

  // 8. 山河锦绣 (National Day Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'national-day',
      version: '1.0.0',
      name: '山河锦绣',
      badge: '国庆',
      category: 'seasonal',
      description: '礼赞赤绯与鎏金朝晖',
      legacySkinId: 'national-day',
      swatches: {
        primary: '#b91c1c',
        secondary: '#f59e0b',
        canvasLight: '#f8f4f3',
        canvasDark: '#171113',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          primary: '#b91c1c',
          primaryHover: '#991b1b',
          ring: '#b91c1c',
          accentSoft: '#fef2f2',
          accentFg: '#991b1b',
          motionHighlight: '#f97316',
          sidebarBg: '#fbf6f4',
          sidebarPrimary: '#b91c1c',
          sidebarAccent: '#fee2e2',
          sidebarAccentFg: '#991b1b',
          sidebarBorder: '#eedad5',
          sidebarRing: '#b91c1c',
          menubarBg: 'transparent',
          dockBg: 'rgba(251, 244, 241, 0.42)',
          windowChrome: 'rgba(251, 246, 244, 0.8)',
          windowSurface: '#f8f4f3',
          skinHairline:
            'linear-gradient(90deg, rgba(185, 28, 28, 0.75) 0%, rgba(234, 88, 12, 0.82) 50%, rgba(217, 119, 6, 0.78) 100%)',
          sidebarGlow:
            'radial-gradient(95% 42% at 16% 0%, rgba(234, 88, 12, 0.13), transparent 72%), radial-gradient(80% 35% at 88% 100%, rgba(185, 28, 28, 0.08), transparent 70%)',
          headerSheen:
            'linear-gradient(90deg, rgba(254, 226, 226, 0.42), rgba(255, 237, 213, 0.36), rgba(254, 226, 226, 0.36))',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          primary: '#b91c1c',
          primaryHover: '#dc2626',
          ring: '#f87171',
          accentSoft: '#3a1718',
          accentFg: '#fca5a5',
          motionHighlight: '#fb923c',
          sidebarBg: '#1a1315',
          sidebarPrimary: '#ef4444',
          sidebarAccent: '#3d181a',
          sidebarAccentFg: '#fca5a5',
          sidebarBorder: '#372125',
          sidebarRing: '#f87171',
          menubarBg: 'transparent',
          dockBg: 'rgba(34, 19, 23, 0.44)',
          windowChrome: 'rgba(28, 18, 21, 0.8)',
          windowSurface: '#171113',
          skinHairline:
            'linear-gradient(90deg, rgba(239, 68, 68, 0.78) 0%, rgba(251, 146, 60, 0.85) 50%, rgba(251, 191, 36, 0.8) 100%)',
          sidebarGlow:
            'radial-gradient(95% 45% at 15% 0%, rgba(251, 146, 60, 0.14), transparent 72%), radial-gradient(80% 38% at 85% 100%, rgba(239, 68, 68, 0.11), transparent 72%)',
          headerSheen:
            'linear-gradient(90deg, rgba(185, 28, 28, 0.22), rgba(234, 88, 12, 0.16), rgba(185, 28, 28, 0.18))',
        })
      ),
    },
  },

  // 9. 岁启极光 (New Year Theme)
  {
    manifest: {
      schemaVersion: THEME_TOKEN_VERSION,
      id: 'new-year',
      version: '1.0.0',
      name: '岁启极光',
      badge: '元旦',
      category: 'seasonal',
      description: '星曜靛紫与香槟流光',
      legacySkinId: 'new-year',
      swatches: {
        primary: '#6d28d9',
        secondary: '#c084fc',
        canvasLight: '#f4f3fa',
        canvasDark: '#131222',
      },
    },
    modes: {
      light: buildModeGroup(
        extendPalette(DEFAULT_LIGHT, {
          primary: '#6d28d9',
          primaryHover: '#5b21b6',
          ring: '#6d28d9',
          accentSoft: '#f3e8ff',
          accentFg: '#5b21b6',
          motionHighlight: '#c084fc',
          sidebarBg: '#f6f5fc',
          sidebarPrimary: '#6d28d9',
          sidebarAccent: '#ede9fe',
          sidebarAccentFg: '#5b21b6',
          sidebarBorder: '#e2dcf2',
          sidebarRing: '#6d28d9',
          menubarBg: 'transparent',
          dockBg: 'rgba(244, 242, 252, 0.42)',
          windowChrome: 'rgba(246, 245, 252, 0.8)',
          windowSurface: '#f4f3fa',
          skinHairline:
            'linear-gradient(90deg, rgba(109, 40, 217, 0.7) 0%, rgba(168, 85, 247, 0.84) 50%, rgba(56, 189, 248, 0.72) 100%)',
          sidebarGlow:
            'radial-gradient(95% 42% at 18% 0%, rgba(139, 92, 246, 0.15), transparent 72%), radial-gradient(80% 35% at 85% 100%, rgba(56, 189, 248, 0.09), transparent 70%)',
          headerSheen:
            'linear-gradient(90deg, rgba(237, 233, 254, 0.44), rgba(224, 242, 254, 0.34), rgba(237, 233, 254, 0.4))',
        })
      ),
      dark: buildModeGroup(
        extendPalette(DEFAULT_DARK, {
          primary: '#6d28d9',
          primaryHover: '#7c3aed',
          ring: '#a78bfa',
          accentSoft: '#271b47',
          accentFg: '#c4b5fd',
          motionHighlight: '#a78bfa',
          sidebarBg: '#141324',
          sidebarPrimary: '#8b5cf6',
          sidebarAccent: '#2b1d4f',
          sidebarAccentFg: '#c4b5fd',
          sidebarBorder: '#2c2647',
          sidebarRing: '#a78bfa',
          menubarBg: 'transparent',
          dockBg: 'rgba(25, 22, 46, 0.44)',
          windowChrome: 'rgba(21, 19, 38, 0.8)',
          windowSurface: '#131222',
          skinHairline:
            'linear-gradient(90deg, rgba(139, 92, 246, 0.78) 0%, rgba(192, 132, 252, 0.85) 50%, rgba(56, 189, 248, 0.75) 100%)',
          sidebarGlow:
            'radial-gradient(95% 45% at 15% 0%, rgba(168, 85, 247, 0.16), transparent 72%), radial-gradient(80% 38% at 85% 100%, rgba(56, 189, 248, 0.11), transparent 72%)',
          headerSheen:
            'linear-gradient(90deg, rgba(109, 40, 217, 0.22), rgba(56, 189, 248, 0.14), rgba(109, 40, 217, 0.2))',
        })
      ),
    },
  },
];

/**
 * Curated Theme Presets: one-click appearance bundles (theme + recommended wallpaper + material).
 * Applying a preset initializes these independent axes together; users can freely override
 * wallpaper, accent color, or material afterward without breaking the theme.
 */
export const BUILTIN_THEME_PRESETS: readonly ThemePreset[] = [
  {
    id: 'default',
    name: '经纬标准',
    badge: '默认',
    themeId: 'default',
    recommendedWallpaperId: 'swhi-aurora',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
  {
    id: 'spring-festival',
    name: '春节 · 岁朝朱金',
    badge: '春节',
    themeId: 'spring-festival',
    recommendedWallpaperId: 'swhi-spring-lantern',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
  {
    id: 'mid-autumn',
    name: '中秋 · 桂月清辉',
    badge: '中秋',
    themeId: 'mid-autumn',
    recommendedWallpaperId: 'swhi-mid-autumn-moon',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
  {
    id: 'dragon-boat',
    name: '端午 · 端阳青竹',
    badge: '端午',
    themeId: 'dragon-boat',
    recommendedWallpaperId: 'swhi-dragon-bamboo',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
  {
    id: 'national-day',
    name: '国庆 · 山河锦绣',
    badge: '国庆',
    themeId: 'national-day',
    recommendedWallpaperId: 'swhi-national-dawn',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
  {
    id: 'new-year',
    name: '元旦 · 岁启极光',
    badge: '元旦',
    themeId: 'new-year',
    recommendedWallpaperId: 'swhi-new-year-aurora',
    recommendedAccent: 'theme',
    recommendedMaterial: 'liquid-glass',
  },
];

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

export function getAccentHex(
  accentColor: AccentColorId,
  customAccentHex?: string | null
): string | null {
  if (accentColor === 'theme') return null;
  if (accentColor === 'custom') {
    return customAccentHex && /^#[0-9a-fA-F]{6}$/.test(customAccentHex)
      ? customAccentHex
      : null;
  }
  const found = ACCENT_COLOR_PRESETS.find((p) => p.id === accentColor);
  return found?.swatch ?? null;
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

export function getPresetById(id?: ThemePresetId | string | null): ThemePreset | undefined {
  if (!id) return undefined;
  return BUILTIN_THEME_PRESETS.find((p) => p.id === id);
}
