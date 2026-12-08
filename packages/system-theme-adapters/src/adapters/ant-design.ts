import type { ResolvedThemeSnapshot } from '@swhi/system-theme';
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

export function toAntDesignThemeConfig(snapshot: ResolvedThemeSnapshot): AntDesignThemeConfig {
  const t = snapshot.tokens;
  const isDark = snapshot.resolvedTheme === 'dark';

  return {
    algorithm: isDark ? 'dark' : 'default',
    token: {
      colorPrimary: t['--swhi-color-action-primary'] ?? (isDark ? '#3b8bff' : '#0a5fd6'),
      colorPrimaryHover: t['--swhi-color-action-primary-hover'] ?? (isDark ? '#5ca0ff' : '#084fb3'),
      colorBgBase: t['--swhi-color-surface-base'] ?? (isDark ? '#181c26' : '#ffffff'),
      colorBgLayout: t['--swhi-color-surface-canvas'] ?? (isDark ? '#12151d' : '#f2f4f7'),
      colorBgContainer: t['--swhi-color-surface-card'] ?? (isDark ? '#181c26' : '#ffffff'),
      colorBgElevated: t['--swhi-color-surface-popover'] ?? (isDark ? '#1b202c' : '#ffffff'),
      colorTextBase: t['--swhi-color-text-primary'] ?? (isDark ? '#eef2f8' : '#111827'),
      colorTextSecondary: t['--swhi-color-text-muted'] ?? (isDark ? '#96a0b5' : '#59606e'),
      colorBorder: t['--swhi-color-border-input'] ?? (isDark ? '#343d52' : '#cbd0dc'),
      colorBorderSecondary: t['--swhi-color-border-default'] ?? (isDark ? '#272e3f' : '#e3e6ee'),
      colorSuccess: t['--swhi-color-status-success'] ?? (isDark ? '#4ade80' : '#156f3d'),
      colorWarning: t['--swhi-color-status-warning'] ?? (isDark ? '#fbbf24' : '#9a5400'),
      colorError: t['--swhi-color-status-danger'] ?? (isDark ? '#f87171' : '#c61a2c'),
      colorInfo: t['--swhi-color-status-info'] ?? (isDark ? '#60a5fa' : '#0854bf'),
      borderRadius: 10,
      fontSize: FONT_SIZE_BY_SCALE[snapshot.fontScale] ?? 14,
    },
    components: {
      Layout: {
        bodyBg: t['--swhi-color-surface-canvas'] ?? (isDark ? '#12151d' : '#f2f4f7'),
        siderBg: t['--swhi-color-sidebar-bg'] ?? (isDark ? '#151922' : '#f7f8fa'),
        headerBg: t['--swhi-color-surface-card'] ?? (isDark ? '#181c26' : '#ffffff'),
      },
      Menu: {
        itemSelectedBg: t['--swhi-color-sidebar-accent'] ?? (isDark ? '#1d2f4d' : '#e8f1ff'),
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
