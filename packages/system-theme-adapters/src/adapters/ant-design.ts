import { SYSTEM_SANS_STACK, type ResolvedThemeSnapshot } from '@swhi/system-theme';
import type { AntDesignThemeConfig, ThemeAdapter, ThemeAdapterContext } from '../types.js';
import { cssVarsAdapter, type CssVarsAdapterOptions } from './css-vars.js';

export interface AntDesignAdapterOptions extends CssVarsAdapterOptions {
  /** Callback invoked with an Ant Design v5 ConfigProvider-compatible theme config object. */
  onConfigChange: (config: AntDesignThemeConfig) => void;
  /** Also write `--swhi-*` CSS custom properties to document root (default true). */
  applySwhiVars?: boolean;
}

const FONT_SIZE_BY_SCALE = {
  compact: 13,
  default: 14,
  large: 16,
} as const;

const CONTROL_HEIGHT_BY_DENSITY = {
  compact: { default: 36, sm: 32 },
  regular: { default: 40, sm: 36 },
  comfortable: { default: 44, sm: 40 },
} as const;

function parsePx(raw: string | undefined, fallback: number): number {
  if (!raw) return fallback;
  const match = raw.match(/^(\d+(?:\.\d+)?)px$/);
  return match ? Math.round(Number(match[1])) : fallback;
}

export function toAntDesignThemeConfig(snapshot: ResolvedThemeSnapshot): AntDesignThemeConfig {
  const t = snapshot.tokens;
  const isDark = snapshot.resolvedTheme === 'dark';
  const heights = CONTROL_HEIGHT_BY_DENSITY[snapshot.density] ?? CONTROL_HEIGHT_BY_DENSITY.regular;

  return {
    algorithm: isDark ? 'dark' : 'default',
    token: {
      colorPrimary: t['--swhi-color-action-primary'] ?? (isDark ? '#409cff' : '#0a5fd6'),
      colorPrimaryHover: t['--swhi-color-action-primary-hover'] ?? (isDark ? '#63aeff' : '#084fb3'),
      colorBgBase: t['--swhi-color-surface-base'] ?? (isDark ? '#242426' : '#ffffff'),
      colorBgLayout: t['--swhi-color-surface-canvas'] ?? (isDark ? '#1c1c1e' : '#ffffff'),
      colorBgContainer: t['--swhi-color-surface-card'] ?? (isDark ? '#242426' : '#ffffff'),
      colorBgElevated: t['--swhi-color-surface-popover'] ?? (isDark ? '#28282a' : '#ffffff'),
      colorTextBase: t['--swhi-color-text-primary'] ?? (isDark ? '#f5f5f7' : '#1d1d1f'),
      colorTextSecondary: t['--swhi-color-text-muted'] ?? (isDark ? '#98989d' : '#636366'),
      colorBorder: t['--swhi-color-border-input'] ?? (isDark ? '#48484a' : '#d1d1d6'),
      colorBorderSecondary: t['--swhi-color-border-default'] ?? (isDark ? '#38383a' : '#e5e5ea'),
      colorSuccess: t['--swhi-color-status-success'] ?? (isDark ? '#4ade80' : '#156f3d'),
      colorWarning: t['--swhi-color-status-warning'] ?? (isDark ? '#fbbf24' : '#9a5400'),
      colorError: t['--swhi-color-status-danger'] ?? (isDark ? '#f87171' : '#c61a2c'),
      colorInfo: t['--swhi-color-status-info'] ?? (isDark ? '#60a5fa' : '#0854bf'),
      borderRadius: parsePx(t['--swhi-radius-md'], 10),
      borderRadiusSM: parsePx(t['--swhi-radius-sm'], 8),
      borderRadiusLG: parsePx(t['--swhi-radius-lg'], 12),
      fontSize: FONT_SIZE_BY_SCALE[snapshot.fontScale] ?? 14,
      fontFamily: t['--swhi-font-sans'] ?? SYSTEM_SANS_STACK,
      controlHeight: heights.default,
      controlHeightSM: heights.sm,
    },
    components: {
      Layout: {
        bodyBg: t['--swhi-color-surface-canvas'] ?? (isDark ? '#1c1c1e' : '#ffffff'),
        siderBg: t['--swhi-color-sidebar-bg'] ?? (isDark ? '#232325' : '#f5f5f7'),
        headerBg: t['--swhi-color-surface-card'] ?? (isDark ? '#242426' : '#ffffff'),
      },
      Menu: {
        itemSelectedBg: t['--swhi-color-sidebar-accent'] ?? (isDark ? '#20324c' : '#e8f1ff'),
        itemSelectedColor: t['--swhi-color-sidebar-accent-fg'] ?? (isDark ? '#7cb7ff' : '#0952b8'),
      },
    },
  };
}

/**
 * React + Ant Design v5 ConfigProvider adapter.
 * Zero dependency on `antd`: passes a plain serializable theme config object to `onConfigChange`.
 */
export function antDesignAdapter(options: AntDesignAdapterOptions): ThemeAdapter {
  const base = options.applySwhiVars !== false ? cssVarsAdapter(options) : null;

  return {
    name: 'ant-design',
    apply(snapshot: ResolvedThemeSnapshot, context?: ThemeAdapterContext) {
      base?.apply(snapshot, context);
      if (snapshot.supportLevel === 'none') return;
      options.onConfigChange(toAntDesignThemeConfig(snapshot));
    },
    dispose() {
      base?.dispose?.();
    },
  };
}
