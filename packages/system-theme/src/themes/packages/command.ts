import { THEME_TOKEN_VERSION } from '@swhi/system-contracts';
import type { ThemePackage } from '../../schema/dtcg.js';
import {
  JETBRAINS_MONO_STACK,
  SYSTEM_SANS_STACK,
  buildThemeModeGroup,
  type ThemePaletteSpec,
  type ThemeVisualLanguageSpec,
} from '../builder.js';

const VISUAL: ThemeVisualLanguageSpec = {
  radius: {
    xs: '0px',
    sm: '2px',
    md: '3px',
    lg: '4px',
    xl: '6px',
    '2xl': '8px',
    '3xl': '10px',
    window: '6px',
    dock: '10px',
  },
  borderWidth: '1px',
  typography: {
    sans: SYSTEM_SANS_STACK,
    display: SYSTEM_SANS_STACK,
    mono: JETBRAINS_MONO_STACK,
    headingWeight: '600',
    displayTracking: '0.04em',
    headingTracking: '0.03em',
    bodyLineHeight: '1.52',
  },
  shadows: {
    light: {
      soft: '0 0 0 1px rgba(56, 189, 248, 0.14)',
      card: '0 0 0 1px rgba(56, 189, 248, 0.16), 0 8px 24px -8px rgba(0, 0, 0, 0.62)',
      float: '0 0 0 1px rgba(56, 189, 248, 0.24), 0 16px 36px -8px rgba(0, 0, 0, 0.75)',
      modal: '0 0 0 1px rgba(56, 189, 248, 0.30), 0 28px 64px -12px rgba(0, 0, 0, 0.86)',
    },
    dark: {
      soft: '0 0 0 1px rgba(56, 189, 248, 0.14)',
      card: '0 0 0 1px rgba(56, 189, 248, 0.16), 0 8px 24px -8px rgba(0, 0, 0, 0.62)',
      float: '0 0 0 1px rgba(56, 189, 248, 0.24), 0 16px 36px -8px rgba(0, 0, 0, 0.75)',
      modal: '0 0 0 1px rgba(56, 189, 248, 0.30), 0 28px 64px -12px rgba(0, 0, 0, 0.86)',
    },
  },
  motion: {
    press: '75ms',
    feedback: '120ms',
    enter: '140ms',
    dismiss: '100ms',
    ease: 'cubic-bezier(0.12, 0.9, 0.2, 1)',
  },
};

const DARK: ThemePaletteSpec = {
  canvas: '#070d16',
  base: '#0b1422',
  surfaceSecondary: '#132338',
  card: '#0e1a2b',
  popover: '#0f1e33',
  muted: '#132338',
  textPrimary: '#e6f2ff',
  textSecondary: '#b7d0ec',
  textMuted: '#8aa7c7',
  primary: '#38bdf8',
  primaryHover: '#7dd3fc',
  onPrimary: '#04111d',
  secondary: '#13263e',
  onSecondary: '#e6f2ff',
  accentSoft: '#102a46',
  accentFg: '#7dd3fc',
  border: '#1d3552',
  input: '#28496e',
  ring: '#38bdf8',
  motionHighlight: '#7dd3fc',
  sidebarBg: '#0a1422',
  sidebarFg: '#dbeafe',
  sidebarPrimary: '#38bdf8',
  sidebarOnPrimary: '#04111d',
  sidebarAccent: '#0f2740',
  sidebarAccentFg: '#7dd3fc',
  sidebarBorder: '#1a304a',
  sidebarRing: '#38bdf8',
  chart1: '#38bdf8',
  chart2: '#2dd4bf',
  chart3: '#818cf8',
  chart4: '#fbbf24',
  chart5: '#fb7185',
  chartGrid: '#172b44',
  shellGlass: 'rgba(10, 20, 34, 0.80)',
  shellGlassStrong: 'rgba(12, 24, 42, 0.88)',
  shellGlassRegular: 'rgba(10, 20, 34, 0.82)',
  shellGlassClear: 'rgba(8, 16, 28, 0.72)',
  shellGlassFrosted: 'rgba(11, 22, 38, 0.88)',
  shellGlassBorder: 'rgba(56, 189, 248, 0.28)',
  shellGlassClearBorder: 'rgba(56, 189, 248, 0.36)',
  shellGlassOutline: 'rgba(56, 189, 248, 0.20)',
  menubarBg: 'transparent',
  menubarFg: '#e6f2ff',
  dockBg: 'rgba(8, 17, 30, 0.76)',
  dockBorder: 'rgba(56, 189, 248, 0.32)',
  dockShadow:
    '0 0 0 1px rgba(56, 189, 248, 0.16), 0 16px 38px -10px rgba(0, 0, 0, 0.72), inset 0 1px 0 rgba(125, 211, 252, 0.18)',
  windowChrome: 'rgba(10, 20, 36, 0.90)',
  windowChromeInactive: 'rgba(8, 15, 26, 0.84)',
  windowSurface: '#070d16',
  windowShadow:
    '0 0 0 1px rgba(56, 189, 248, 0.28), 0 28px 68px -12px rgba(0, 0, 0, 0.84), 0 0 28px -8px rgba(56, 189, 248, 0.18)',
  windowShadowInactive:
    '0 0 0 1px rgba(56, 189, 248, 0.12), 0 14px 32px -10px rgba(0, 0, 0, 0.56)',
  widgetBg: 'rgba(11, 22, 38, 0.78)',
  widgetBorder: 'rgba(56, 189, 248, 0.28)',
  widgetShadow:
    '0 0 0 1px rgba(56, 189, 248, 0.14), 0 14px 32px -8px rgba(0, 0, 0, 0.64)',
  widgetBlur: '22px',
};

const DARK_GROUP = buildThemeModeGroup(DARK, VISUAL, 'dark');

export const COMMAND_THEME: ThemePackage = {
  manifest: {
    schemaVersion: THEME_TOKEN_VERSION,
    id: 'command',
    version: '2.0.0',
    name: '指挥舱',
    badge: '深色专属',
    tagline: '防汛值守 · 遥测发光描边与深海观测暗舱',
    description: '专为防汛调度与大屏值守设计的深色暗舱，含 HUD 角标框、遥测等宽字体与流域网格',
    atmosphere: { effect: 'telemetry-grid', label: '遥测网格' },
    defaults: {
      material: 'liquid-glass',
      wallpaperId: 'wp-command',
      density: 'compact',
      accentColor: 'theme',
    },
    constraints: { supportedModes: ['dark'] },
    previewMeta: {
      radiusLabel: '锐角 3px',
      fontLabel: '遥测等宽',
      motionLabel: '锁定响应',
      sampleRadiusPx: 3,
    },
    swatches: {
      primary: '#38bdf8',
      secondary: '#0ea5e9',
      canvasLight: '#070d16',
      canvasDark: '#070d16',
    },
  },
  modes: {
    // Dark-only constraint is enforced by ThemeEngine; mirroring dark tokens keeps package validation total.
    light: DARK_GROUP,
    dark: DARK_GROUP,
  },
};
