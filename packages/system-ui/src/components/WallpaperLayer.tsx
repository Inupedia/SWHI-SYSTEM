import * as React from 'react';
import { defaultThemeRegistry } from '@swhi/system-theme';
import { getThemeVisualPack } from '../themes/registry';
import type { SceneAnchorDefinition } from '../themes/types';

/**
 * Returns the calibrated top-edge contrast tone (`'light'` = dark MenuBar ink, `'dark'` = light MenuBar ink)
 * for a given dynamic theme's day/night scene wallpaper.
 */
export function getWallpaperTopTone(
  themeId?: string | null,
  resolvedTheme: 'light' | 'dark' = 'dark'
): 'light' | 'dark' {
  const pkg = defaultThemeRegistry.get(themeId);
  return pkg.manifest.world.topTone[resolvedTheme];
}

export interface WallpaperLayerProps {
  themeId?: string | null;
  resolvedTheme: 'light' | 'dark';
  /** Monotonic pulse map keyed by anchorId (driven by user clicks on themed wallpapers). */
  anchorPulses?: Readonly<Record<string, number>>;
  reduceMotion?: boolean;
  /** Compact preview mode for Settings cards & live preview. */
  compact?: boolean;
  /** Enable interactive hotspot clicks (true on live DesktopShell). Wallpaper stays stationary. */
  interactive?: boolean;
  onAnchorInteract?: (anchor: SceneAnchorDefinition, clientX: number, clientY: number) => void;
}

const EMPTY_PULSES: Readonly<Record<string, number>> = {};

/**
 * L0 Day/Night Scene Wallpaper Host (Theme System v3).
 * Renders stationary native macOS 26 liquid-glass SVG or each optional theme's day/night WebP world
 * with smooth opacity crossfades and optional click hotspot ripples (zero pointer parallax).
 */
export const WallpaperLayer: React.FC<WallpaperLayerProps> = ({
  themeId,
  resolvedTheme,
  anchorPulses = EMPTY_PULSES,
  reduceMotion = false,
  compact = false,
  interactive = false,
  onAnchorInteract,
}) => {
  const pack = getThemeVisualPack(themeId);
  const Scene = pack.SceneWallpaper;

  return (
    <div
      aria-hidden={!interactive || undefined}
      data-testid="wallpaper-layer"
      data-theme-scene={pack.id}
      data-scene-mode={resolvedTheme}
      className={
        interactive
          ? 'fixed inset-0 z-[var(--z-wallpaper)] overflow-hidden select-none'
          : 'pointer-events-none absolute inset-0 z-[var(--z-wallpaper)] overflow-hidden select-none'
      }
    >
      <Scene
        resolvedTheme={resolvedTheme}
        anchorPulses={anchorPulses}
        reduceMotion={reduceMotion}
        compact={compact}
        onAnchorInteract={interactive ? onAnchorInteract : undefined}
      />
    </div>
  );
};
