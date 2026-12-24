'use client';

import * as React from 'react';
import { setGlassTempo } from '#liquid-glass/engine';
import { GlassLayer, type GlassOptics } from '#liquid-glass/glass-layer';
import { GlassSurfaceProvider, type GlassSurface } from '#liquid-glass/glass-surface';

export interface LiquidGlassThemeState {
  theme: 'light' | 'dark';
  material: 'liquid-glass' | 'frosted' | 'solid';
  surface: GlassSurface;
  isSolid: boolean;
  highContrast: boolean;
  reducedTransparency: boolean;
  accentColor: string;
}

const DEFAULT_ACCENT_LIGHT = '#0a5fd6';
const DEFAULT_ACCENT_DARK = '#2563eb';

// `@ui-sdk/core` and `controls/RangeSlider` rely on evergreen browser APIs
// (`Element.prototype.getAnimations`, `ResizeObserver`) that are absent in jsdom.
if (typeof Element !== 'undefined' && typeof Element.prototype.getAnimations !== 'function') {
  Element.prototype.getAnimations = () => [];
}
if (typeof window !== 'undefined' && typeof globalThis.ResizeObserver === 'undefined') {
  globalThis.ResizeObserver = class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
}

/**
 * Optical calibration matching upstream `GlassDialog` & `GlassPopup` pane surfaces:
 * 60% tint, 10.25px frost, edge-clamped radial refraction, frosted card rim frame.
 */
export const SWHI_GLASS_PANE_TINT = 0.6;
export const SWHI_GLASS_PANE_BLUR = 10.25;
export const SWHI_GLASS_PANE_OPTICS: GlassOptics = {
  frame: true,
  borderColor: '#000000',
  borderAlpha: 0.08,
  borderWidth: 0.3,
  frostMix: 0.89,
  frostEdge: 1.15,
  saturation: 1.5,
  refraction: 1,
  bendDepth: 0.7,
  bendCurve: 12,
  dark: {
    tintColor: '#000000',
    borderColor: '#ffffff',
    borderAlpha: 0.35,
  },
};

/**
 * Optical calibration matching upstream `GlassInput` & `GlassSearch` field surfaces.
 */
export const SWHI_GLASS_FIELD_TINT = 0.74;
export const SWHI_GLASS_FIELD_BLUR = 3.5;
export const SWHI_GLASS_FIELD_OPTICS: GlassOptics = {
  outlineColor: '#000000',
  outlineAlpha: 0.13,
  outlineWidth: 0.85,
  inner: 0.25,
  reflection: 0.25,
  caustic: 0.25,
  rim: 0.75,
  mirror: 0.25,
  saturation: 2,
  shadow: 1.74,
  shadowSoftness: 4.17,
  shadowOffset: 1.82,
  shadowFlush: true,
};

export const SWHI_GLASS_FIELD_INVALID_OPTICS: GlassOptics = {
  ...SWHI_GLASS_FIELD_OPTICS,
  outlineColor: '#dc2626',
  outlineAlpha: 0.82,
  outlineWidth: 1.35,
  borderColor: '#dc2626',
  borderAlpha: 0.45,
  borderWidth: 1,
  dark: {
    outlineColor: '#f87171',
    outlineAlpha: 0.85,
    borderColor: '#f87171',
    borderAlpha: 0.5,
  },
};

function readAccentHex(root: HTMLElement, isDark: boolean): string {
  if (typeof window === 'undefined' || typeof window.getComputedStyle !== 'function') {
    return isDark ? DEFAULT_ACCENT_DARK : DEFAULT_ACCENT_LIGHT;
  }
  const style = window.getComputedStyle(root);
  const raw =
    style.getPropertyValue('--swhi-color-action-primary').trim() ||
    style.getPropertyValue('--primary').trim();
  if (/^#[0-9a-fA-F]{3,8}$/.test(raw) || /^rgba?\(/.test(raw)) {
    return raw;
  }
  return isDark ? DEFAULT_ACCENT_DARK : DEFAULT_ACCENT_LIGHT;
}

function readDomGlassState(): LiquidGlassThemeState {
  if (typeof document === 'undefined' || !document.documentElement) {
    return {
      theme: 'light',
      material: 'liquid-glass',
      surface: 'hybrid',
      isSolid: false,
      highContrast: false,
      reducedTransparency: false,
      accentColor: DEFAULT_ACCENT_LIGHT,
    };
  }
  const root = document.documentElement;
  const isDark = root.classList.contains('dark') || root.dataset.theme === 'dark';
  const rawMaterial = root.dataset.material;
  const material: LiquidGlassThemeState['material'] =
    rawMaterial === 'frosted' || rawMaterial === 'solid' ? rawMaterial : 'liquid-glass';
  const reducedTransparency =
    root.dataset.reduceTransparency === 'true' ||
    root.classList.contains('swhi-reduce-transparency');
  const highContrast =
    root.dataset.highContrast === 'true' || root.classList.contains('swhi-high-contrast');
  const isSolid = material === 'solid' || reducedTransparency || highContrast;
  const surface: GlassSurface =
    isSolid || material === 'frosted' ? 'frosted' : 'hybrid';

  return {
    theme: isDark ? 'dark' : 'light',
    material,
    surface,
    isSolid,
    highContrast,
    reducedTransparency,
    accentColor: readAccentHex(root, isDark),
  };
}

const LiquidGlassThemeContext = React.createContext<LiquidGlassThemeState>({
  theme: 'light',
  material: 'liquid-glass',
  surface: 'hybrid',
  isSolid: false,
  highContrast: false,
  reducedTransparency: false,
  accentColor: DEFAULT_ACCENT_LIGHT,
});

export function useLiquidGlassTheme(): LiquidGlassThemeState {
  return React.useContext(LiquidGlassThemeContext);
}

/**
 * Synchronizes SWHI Theme Engine DOM state (`data-material`, `data-reduce-transparency`,
 * `data-high-contrast`, `.dark`, `--swhi-color-action-primary`) into upstream
 * `GlassSurfaceProvider`, `--glass-tint`, and `setGlassTempo`.
 */
export function LiquidGlassSurfaceBridge({
  children,
  tempo = 'quick',
}: {
  children: React.ReactNode;
  tempo?: 'default' | 'quick';
}) {
  const [state, setState] = React.useState<LiquidGlassThemeState>(() => readDomGlassState());

  React.useEffect(() => {
    setGlassTempo(tempo);
  }, [tempo]);

  React.useEffect(() => {
    if (typeof document === 'undefined' || !document.documentElement) return;
    const root = document.documentElement;
    const sync = () => {
      const next = readDomGlassState();
      root.dataset.swhiGlassSolid = next.isSolid ? 'true' : 'false';
      setState((prev) =>
        prev.theme === next.theme &&
        prev.material === next.material &&
        prev.surface === next.surface &&
        prev.isSolid === next.isSolid &&
        prev.highContrast === next.highContrast &&
        prev.reducedTransparency === next.reducedTransparency &&
        prev.accentColor === next.accentColor
          ? prev
          : next
      );
    };
    sync();
    if (typeof MutationObserver === 'undefined') return;
    const observer = new MutationObserver(sync);
    observer.observe(root, {
      attributes: true,
      attributeFilter: [
        'class',
        'style',
        'data-theme',
        'data-material',
        'data-reduce-transparency',
        'data-high-contrast',
      ],
    });
    return () => observer.disconnect();
  }, []);

  return (
    <LiquidGlassThemeContext.Provider value={state}>
      <GlassSurfaceProvider surface={state.surface}>{children}</GlassSurfaceProvider>
    </LiquidGlassThemeContext.Provider>
  );
}

/**
 * Shared non-interactive Liquid Glass pane backdrop for menus, popovers, dialogs, tooltips,
 * and sheets. Automatically degrades to opaque solid surfaces when `solid`,
 * `reduce-transparency`, or `high-contrast` mode is active.
 */
export function LiquidGlassPaneLayer({
  kind = 'pane',
  surface,
  invalid = false,
}: {
  kind?: 'pane' | 'field';
  surface?: GlassSurface;
  invalid?: boolean;
}) {
  const glass = useLiquidGlassTheme();
  if (glass.isSolid) return null;
  if (kind === 'field') {
    return (
      <GlassLayer
        material="clear"
        surface={surface ?? glass.surface}
        tint={SWHI_GLASS_FIELD_TINT}
        blur={SWHI_GLASS_FIELD_BLUR}
        optics={invalid ? SWHI_GLASS_FIELD_INVALID_OPTICS : SWHI_GLASS_FIELD_OPTICS}
        swell={false}
        pull={false}
      />
    );
  }
  return (
    <GlassLayer
      material="clear"
      surface={surface ?? 'liquid'}
      tint={SWHI_GLASS_PANE_TINT}
      blur={SWHI_GLASS_PANE_BLUR}
      optics={SWHI_GLASS_PANE_OPTICS}
      swell={false}
      pull={false}
    />
  );
}
