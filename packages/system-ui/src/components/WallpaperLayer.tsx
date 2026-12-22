import * as React from 'react';
import { defaultThemeRegistry } from '@swhi/system-theme';
import { getThemeVisualPack } from '../themes/registry';
import type { SceneAnchorDefinition } from '../themes/types';

/**
 * Returns the calibrated top-edge contrast tone (`'light'` = dark MenuBar ink, `'dark'` = light MenuBar ink)
 * for a given dynamic theme's day/night interactive scene wallpaper.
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
  /** Monotonic pulse map keyed by anchorId (driven by user clicks & desktop pet arrivals). */
  anchorPulses?: Readonly<Record<string, number>>;
  reduceMotion?: boolean;
  /** Compact preview mode for Settings cards & live preview. */
  compact?: boolean;
  /** Enable mouse parallax and interactive hotspot clicks (true on live DesktopShell). */
  interactive?: boolean;
  onAnchorInteract?: (anchor: SceneAnchorDefinition, clientX: number, clientY: number) => void;
}

const EMPTY_PULSES: Readonly<Record<string, number>> = {};

/**
 * L0 Interactive Day/Night Scene Wallpaper Host (Theme System v3).
 * Renders each dynamic theme's bespoke day/night interactive WebP scene world with
 * pointer parallax and clickable hotspot anchors shared with the Desktop Pet.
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
  const [parallax, setParallax] = React.useState<{ x: number; y: number }>({ x: 0, y: 0 });
  const rafRef = React.useRef<number | null>(null);
  const pendingRef = React.useRef<{ x: number; y: number } | null>(null);

  React.useEffect(() => {
    if (!interactive || reduceMotion || compact || typeof window === 'undefined') {
      setParallax({ x: 0, y: 0 });
      return;
    }

    const onPointerMove = (e: PointerEvent) => {
      const vw = Math.max(1, window.innerWidth);
      const vh = Math.max(1, window.innerHeight);
      const nx = (e.clientX / vw - 0.5) * 2;
      const ny = (e.clientY / vh - 0.5) * 2;
      pendingRef.current = { x: nx, y: ny };
      if (rafRef.current === null) {
        rafRef.current = window.requestAnimationFrame(() => {
          rafRef.current = null;
          if (pendingRef.current) setParallax(pendingRef.current);
        });
      }
    };

    window.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      if (rafRef.current !== null) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [interactive, reduceMotion, compact]);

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
        parallaxX={parallax.x}
        parallaxY={parallax.y}
        reduceMotion={reduceMotion}
        compact={compact}
        onAnchorInteract={interactive ? onAnchorInteract : undefined}
      />
    </div>
  );
};
