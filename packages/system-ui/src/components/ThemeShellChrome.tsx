import * as React from 'react';
import { getThemeVisualPack } from '../themes/registry';
import type {
  ThemeAuthPeekProps,
  ThemeMascotRigProps,
  ThemeSpotlightPeekProps,
} from '../themes/types';

export interface ThemeWindowChromeProps {
  themeId?: string | null;
  focused: boolean;
  maximized?: boolean;
  enabled?: boolean;
  compact?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

/**
 * L1 Sogou-style Sculpted Window Outer Silhouette & Ambient Frame Ring.
 * Mounts on the unclipped Layer-3 outer window surface so sculpted ears, gripping paws,
 * and corner accents protrude cleanly past the rectangular titlebar without blocking clicks.
 */
export const ThemeWindowChrome: React.FC<ThemeWindowChromeProps> = ({
  themeId,
  focused,
  maximized = false,
  enabled = true,
  compact = false,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  const ChromeSkin = pack.WindowChromeSkin;

  return (
    <div
      aria-hidden="true"
      data-slot="theme-window-chrome"
      data-theme-skin={pack.id}
      data-focused={String(focused)}
      data-maximized={String(maximized)}
      className="swhi-theme-frame-fx"
    >
      {!reduceMotion && focused && !maximized && <div className="swhi-theme-frame-ring" />}
      <ChromeSkin
        focused={focused}
        maximized={maximized}
        compact={compact}
        reduceMotion={reduceMotion}
      />
    </div>
  );
};

export interface ThemeDockChromeProps {
  themeId?: string | null;
  position: 'bottom' | 'left' | 'right';
  enabled?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

export const ThemeDockChrome: React.FC<ThemeDockChromeProps> = ({
  themeId,
  position,
  enabled = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  const DockSkin = pack.DockChrome;
  return (
    <div
      aria-hidden="true"
      data-slot="theme-dock-chrome"
      data-theme-skin={pack.id}
      className="pointer-events-none absolute inset-0 overflow-visible rounded-[inherit]"
    >
      <DockSkin position={position} reduceMotion={reduceMotion} />
    </div>
  );
};

export interface ThemeSpotlightChromeProps extends ThemeSpotlightPeekProps {
  themeId?: string | null;
  enabled?: boolean;
  highContrast?: boolean;
}

export const ThemeSpotlightChrome: React.FC<ThemeSpotlightChromeProps> = ({
  themeId,
  gazeX,
  gazeY,
  mood,
  enabled = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  const Aura = pack.SpotlightAura;
  const Peek = pack.SpotlightPeek;

  return (
    <>
      <div
        aria-hidden="true"
        data-slot="theme-spotlight-aura"
        data-theme-skin={pack.id}
        className="pointer-events-none absolute inset-0 overflow-visible rounded-[inherit]"
      >
        <Aura reduceMotion={reduceMotion} />
      </div>
      <div
        aria-hidden="true"
        data-slot="theme-spotlight-peek"
        data-theme-skin={pack.id}
        className="pointer-events-none absolute -top-16 left-1/2 z-20 -translate-x-1/2"
      >
        <Peek gazeX={gazeX} gazeY={gazeY} mood={mood} reduceMotion={reduceMotion} />
      </div>
    </>
  );
};

export interface ThemeWidgetFrameOverlayProps {
  themeId?: string | null;
  petPerched?: boolean;
  enabled?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

export const ThemeWidgetFrameOverlay: React.FC<ThemeWidgetFrameOverlayProps> = ({
  themeId,
  petPerched = false,
  enabled = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  const WidgetSkin = pack.WidgetFrame;

  return (
    <div
      aria-hidden="true"
      data-slot="theme-widget-frame"
      data-theme-skin={pack.id}
      data-pet-perched={petPerched ? 'true' : undefined}
      className="pointer-events-none absolute inset-0 overflow-visible rounded-[inherit]"
    >
      <WidgetSkin petPerched={petPerched} reduceMotion={reduceMotion} />
    </div>
  );
};

export interface ThemeMenubarEmblemBadgeProps {
  themeId?: string | null;
  enabled?: boolean;
  size?: number;
}

export const ThemeMenubarEmblemBadge: React.FC<ThemeMenubarEmblemBadgeProps> = ({
  themeId,
  enabled = true,
  size = 15,
}) => {
  if (!enabled) return null;
  const pack = getThemeVisualPack(themeId);
  const Emblem = pack.MenubarEmblem;
  return (
    <span
      aria-hidden="true"
      data-slot="theme-menubar-emblem"
      data-theme-skin={pack.id}
      className="inline-flex shrink-0 items-center justify-center"
    >
      <Emblem size={size} />
    </span>
  );
};

export interface ThemeAuthMascotProps extends ThemeAuthPeekProps {
  themeId?: string | null;
  enabled?: boolean;
  highContrast?: boolean;
}

export const ThemeAuthMascot: React.FC<ThemeAuthMascotProps> = ({
  themeId,
  mode,
  gazeX = 0,
  enabled = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  const AuthPeek = pack.AuthPeek;
  return (
    <div
      aria-hidden="true"
      data-testid="auth-theme-mascot"
      data-theme-skin={pack.id}
      data-auth-mode={mode}
      className="pointer-events-none -mb-3 flex justify-center overflow-visible"
    >
      <AuthPeek mode={mode} gazeX={gazeX} reduceMotion={reduceMotion} />
    </div>
  );
};

export interface ThemeMascotActorProps extends ThemeMascotRigProps {
  themeId?: string | null;
}

export const ThemeMascotActor: React.FC<ThemeMascotActorProps> = ({ themeId, ...rest }) => {
  const pack = getThemeVisualPack(themeId);
  const Rig = pack.MascotRig;
  return <Rig {...rest} />;
};

export const ThemeClickParticleGlyph: React.FC<{ themeId?: string | null; size?: number }> = ({
  themeId,
  size = 16,
}) => {
  const pack = getThemeVisualPack(themeId);
  const Particle = pack.ClickParticle;
  return <Particle size={size} />;
};
