import * as React from 'react';
import type { BotAvatarElement } from '@bot-avatar/core';
import { getThemeVisualPack } from '../themes/registry';
import type {
  ThemeAuthPeekProps,
  ThemeSpotlightPeekProps,
} from '../themes/types';

export interface ThemeWindowChromeProps {
  themeId?: string | null;
  focused: boolean;
  maximized?: boolean;
  enabled?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

/**
 * L1 Focused-Window Subtle Ambient Rim Ring for optional themed skins.
 * Renders nothing for native macOS 26 `default` theme, unfocused/maximized windows,
 * reduced motion, or high contrast. Zero ear or protruding corner attachments.
 */
export const ThemeWindowChrome: React.FC<ThemeWindowChromeProps> = ({
  themeId,
  focused,
  maximized = false,
  enabled = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  if (!enabled || highContrast || !focused || maximized || reduceMotion) return null;
  const pack = getThemeVisualPack(themeId);
  if (pack.isNative) return null;

  return (
    <div
      aria-hidden="true"
      data-slot="theme-window-chrome"
      data-theme-skin={pack.id}
      data-focused="true"
      data-maximized="false"
      className="swhi-theme-frame-fx"
    >
      <div className="swhi-theme-frame-ring" />
    </div>
  );
};

export interface ThemeDockChromeProps {
  themeId?: string | null;
  enabled?: boolean;
  highContrast?: boolean;
}

export const ThemeDockChrome: React.FC<ThemeDockChromeProps> = ({
  themeId,
  enabled = true,
  highContrast = false,
}) => {
  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  if (pack.isNative) return null;
  const DockSkin = pack.DockChrome;
  return (
    <div
      aria-hidden="true"
      data-slot="theme-dock-chrome"
      data-theme-skin={pack.id}
      className="pointer-events-none absolute inset-0 overflow-visible rounded-[inherit]"
    >
      <DockSkin />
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
  if (pack.isNative) return null;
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
        <Aura />
      </div>
      <div
        aria-hidden="true"
        data-slot="theme-spotlight-peek"
        data-theme-skin={pack.id}
        className="pointer-events-none absolute -top-[88px] left-1/2 z-20 -translate-x-1/2"
      >
        <Peek gazeX={gazeX} gazeY={gazeY} mood={mood} reduceMotion={reduceMotion} />
      </div>
    </>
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
  if (pack.isNative) return null;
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
  if (pack.isNative) return null;
  const AuthPeek = pack.AuthPeek;
  return (
    <div
      aria-hidden="true"
      data-testid="auth-theme-mascot"
      data-theme-skin={pack.id}
      data-auth-mode={mode}
      className="pointer-events-none -mb-2 flex justify-center overflow-visible"
    >
      <AuthPeek mode={mode} gazeX={gazeX} reduceMotion={reduceMotion} />
    </div>
  );
};

export type ThemePreviewMascotAction = 'blink' | 'nod' | 'happy';

export interface ThemePreviewMascotHandle {
  play: (action: ThemePreviewMascotAction) => void;
}

export interface ThemePreviewMascotProps {
  themeId?: string | null;
  size?: number;
  enabled?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

export const ThemePreviewMascot = React.forwardRef<
  ThemePreviewMascotHandle,
  ThemePreviewMascotProps
>(function ThemePreviewMascot(
  { themeId, size = 88, enabled = true, reduceMotion = false, highContrast = false },
  ref
) {
  const avatarRef = React.useRef<BotAvatarElement | null>(null);

  React.useImperativeHandle(
    ref,
    () => ({
      play: (action) => {
        const el = avatarRef.current;
        if (el && typeof el.play === 'function') {
          void el.play(reduceMotion ? 'blink' : action);
        }
      },
    }),
    [reduceMotion]
  );

  if (!enabled || highContrast) return null;
  const pack = getThemeVisualPack(themeId);
  if (pack.isNative) return null;
  const Preview = pack.PreviewMascot;

  return (
    <div
      data-testid="preview-theme-mascot"
      data-theme-skin={pack.id}
      className="flex shrink-0 items-center justify-center overflow-visible"
    >
      <Preview size={size} reduceMotion={reduceMotion} avatarRef={avatarRef} />
    </div>
  );
});

export const ThemeClickParticleGlyph: React.FC<{ themeId?: string | null; size?: number }> = ({
  themeId,
  size = 16,
}) => {
  const pack = getThemeVisualPack(themeId);
  if (pack.isNative) return null;
  const Particle = pack.ClickParticle;
  return <Particle size={size} />;
};
