import * as React from 'react';
import type { BuiltinThemeId } from '@swhi/system-contracts';
import {
  ThemeBotAvatar,
  type ThemeBotAction,
  type ThemeBotExpression,
  type ThemedAvatarId,
} from './ThemeBotAvatar';
import type {
  SceneAnchorDefinition,
  ThemeAuthPeekProps,
  ThemeClickParticleProps,
  ThemeMenubarEmblemProps,
  ThemePreviewPeekProps,
  ThemeSceneWallpaperProps,
  ThemeSpotlightPeekProps,
  ThemeVisualPack,
} from './types';

export interface WallpaperAssetSet {
  day: string;
  night: string;
  dayPreview: string;
  nightPreview: string;
}

export interface RasterThemeAssetConfig {
  id: ThemedAvatarId;
  anchors: readonly SceneAnchorDefinition[];
  /** Soft RGB triplet for subtle aura/ripple tints (e.g. "21, 122, 84"). */
  accentRgb: string;
  wallpapers: WallpaperAssetSet;
  shell: {
    menubarEmblem: string;
    clickParticle: string;
  };
}

function createSceneWallpaperComponent(
  id: BuiltinThemeId,
  wallpapers: WallpaperAssetSet,
  anchors: readonly SceneAnchorDefinition[],
  accentRgb: string
): React.FC<ThemeSceneWallpaperProps> {
  const SceneWallpaper: React.FC<ThemeSceneWallpaperProps> = ({
    resolvedTheme,
    anchorPulses,
    reduceMotion = false,
    compact = false,
    onAnchorInteract,
  }) => {
    const isDark = resolvedTheme === 'dark';
    const daySrc = compact ? wallpapers.dayPreview : wallpapers.day;
    const nightSrc = compact ? wallpapers.nightPreview : wallpapers.night;
    const layerStyle: React.CSSProperties = {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      objectPosition: 'center center',
      userSelect: 'none',
      pointerEvents: 'none',
      transition: reduceMotion ? 'opacity 180ms ease' : 'opacity 420ms ease',
      willChange: 'opacity',
    };

    return (
      <div
        data-slot="raster-scene-wallpaper"
        data-theme-wallpaper={id}
        className="relative size-full overflow-hidden"
      >
        <img
          src={daySrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ ...layerStyle, opacity: isDark ? 0 : 1 }}
        />
        <img
          src={nightSrc}
          alt=""
          aria-hidden="true"
          draggable={false}
          style={{ ...layerStyle, opacity: isDark ? 1 : 0 }}
        />

        {!compact ? (
          <div
            aria-hidden="true"
            data-slot="wallpaper-menubar-scrim"
            className="pointer-events-none absolute inset-x-0 top-0"
            style={{
              height: '46px',
              background: isDark
                ? 'linear-gradient(to bottom, rgba(7, 12, 22, 0.56) 0%, rgba(7, 12, 22, 0.24) 55%, rgba(7, 12, 22, 0) 100%)'
                : 'linear-gradient(to bottom, rgba(255, 255, 255, 0.58) 0%, rgba(255, 255, 255, 0.24) 55%, rgba(255, 255, 255, 0) 100%)',
              transition: 'background 320ms ease',
            }}
          />
        ) : null}

        {!compact && onAnchorInteract && anchors.length > 0
          ? anchors.map((anchor) => {
              const pulse = anchorPulses[anchor.id] ?? 0;
              return (
                <button
                  key={anchor.id}
                  type="button"
                  data-ui-surface="custom-trigger"
                  data-scene-anchor={anchor.id}
                  aria-label={`${anchor.label}：${anchor.actionLabel}`}
                  onClick={(e) => {
                    e.stopPropagation();
                    onAnchorInteract(anchor, e.clientX, e.clientY);
                  }}
                  className="group/anchor pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  style={{
                    left: `${(anchor.xPct * 100).toFixed(1)}%`,
                    top: `${(anchor.yPct * 100).toFixed(1)}%`,
                    width: '88px',
                    height: '88px',
                    background: 'transparent',
                    border: 'none',
                  }}
                >
                  <span
                    aria-hidden="true"
                    className="pointer-events-none block size-full rounded-full opacity-0 transition-opacity duration-200 group-hover/anchor:opacity-100"
                    style={{
                      background: `radial-gradient(circle, rgba(${accentRgb}, 0.24) 0%, rgba(${accentRgb}, 0) 68%)`,
                    }}
                  />
                  {pulse > 0 && !reduceMotion ? (
                    <span
                      key={pulse}
                      aria-hidden="true"
                      className="swhi-anchor-pulse pointer-events-none absolute inset-1 rounded-full"
                      style={{
                        border: `2px solid rgba(${accentRgb}, 0.72)`,
                        boxShadow: `0 0 18px rgba(${accentRgb}, 0.45)`,
                      }}
                    />
                  ) : null}
                </button>
              );
            })
          : null}
      </div>
    );
  };

  return SceneWallpaper;
}

const EmptySlot: React.FC = () => null;

/**
 * Native skinless macOS 26 (Tahoe / Liquid Glass) theme visual pack.
 * Renders an infinitely sharp pure-SVG day/night liquid-glass wallpaper with zero mascot overlays,
 * zero ear decorations, standard OS cursors, and native Unicode emojis.
 */
export function createNativeThemePack(config: {
  id: BuiltinThemeId;
  SceneWallpaper: React.FC<ThemeSceneWallpaperProps>;
}): ThemeVisualPack {
  return {
    id: config.id,
    isNative: true,
    anchors: [],
    SceneWallpaper: config.SceneWallpaper,
    SpotlightPeek: EmptySlot,
    AuthPeek: EmptySlot,
    PreviewMascot: EmptySlot,
    DockChrome: EmptySlot,
    SpotlightAura: EmptySlot,
    MenubarEmblem: EmptySlot,
    ClickParticle: EmptySlot,
  };
}

/**
 * Shared ThemeVisualPack factory for optional themed skins (Theme System v3).
 * Uses lazy-loaded 2.5D WebGL `@bot-avatar/react` 3D spherical animal heads for
 * Spotlight, Login/LockScreen, and Settings Live Preview while preserving strict
 * L0/L1 spatial restraint (zero window ears, zero desktop pet, clean frosted Dock).
 */
export function createRasterThemePack(config: RasterThemeAssetConfig): ThemeVisualPack {
  const { id, anchors, accentRgb, wallpapers, shell } = config;
  const SceneWallpaper = createSceneWallpaperComponent(id, wallpapers, anchors, accentRgb);

  const SpotlightPeek: React.FC<ThemeSpotlightPeekProps> = ({
    mood,
    reduceMotion = false,
  }) => {
    const prevMoodRef = React.useRef(mood);
    const [cue, setCue] = React.useState<{ action?: ThemeBotAction; key: number }>({ key: 0 });

    React.useEffect(() => {
      const prev = prevMoodRef.current;
      prevMoodRef.current = mood;
      if (prev === mood) return;
      if (mood === 'found') {
        setCue((c) => ({ action: 'nod', key: c.key + 1 }));
      } else if (mood === 'empty') {
        setCue((c) => ({ action: 'shake', key: c.key + 1 }));
      }
    }, [mood]);

    const expression: ThemeBotExpression =
      mood === 'found' ? 'happy' : mood === 'empty' ? 'confused' : 'neutral';

    return (
      <ThemeBotAvatar
        themeId={id}
        fallbackSrc={shell.menubarEmblem}
        size={104}
        track="page"
        idle={[10, -6]}
        expression={expression}
        action={cue.action}
        actionKey={cue.key > 0 ? cue.key : undefined}
        reduceMotion={reduceMotion}
        interactive
      />
    );
  };

  const AuthPeek: React.FC<ThemeAuthPeekProps> = ({
    mode,
    reduceMotion = false,
  }) => {
    const prevModeRef = React.useRef(mode);
    const [cue, setCue] = React.useState<{ action?: ThemeBotAction; key: number }>({ key: 0 });

    React.useEffect(() => {
      const prev = prevModeRef.current;
      prevModeRef.current = mode;
      if (prev === mode) return;
      if (mode === 'happy') {
        setCue((c) => ({ action: 'happy', key: c.key + 1 }));
      } else if (mode === 'confused') {
        setCue((c) => ({ action: 'shake', key: c.key + 1 }));
      } else if (mode === 'peek') {
        setCue((c) => ({ action: 'blink', key: c.key + 1 }));
      }
    }, [mode]);

    const expression: ThemeBotExpression =
      mode === 'cover'
        ? 'shy'
        : mode === 'peek'
          ? 'peek'
          : mode === 'happy'
            ? 'happy'
            : mode === 'confused'
              ? 'confused'
              : 'neutral';

    const pose: [number, number] | undefined =
      mode === 'cover'
        ? [-36, -8]
        : mode === 'peek'
          ? [0, 10]
          : undefined;

    return (
      <ThemeBotAvatar
        themeId={id}
        fallbackSrc={shell.menubarEmblem}
        size={128}
        track="page"
        idle={[8, -6]}
        pose={pose}
        expression={expression}
        blink={mode === 'cover' ? 'off' : undefined}
        action={cue.action}
        actionKey={cue.key > 0 ? cue.key : undefined}
        reduceMotion={reduceMotion}
      />
    );
  };

  const PreviewMascot: React.FC<ThemePreviewPeekProps> = ({
    size = 88,
    reduceMotion = false,
    avatarRef,
  }) => (
    <ThemeBotAvatar
      themeId={id}
      fallbackSrc={shell.menubarEmblem}
      size={size}
      track="page"
      idle={[12, -8]}
      expression="neutral"
      reduceMotion={reduceMotion}
      interactive
      avatarRef={avatarRef}
    />
  );

  const DockChrome: React.FC = () => (
    <div
      aria-hidden="true"
      data-slot="dock-tint-rim"
      style={{
        position: 'absolute',
        inset: 0,
        borderRadius: 'inherit',
        pointerEvents: 'none',
        boxShadow: `inset 0 0 0 1px rgba(${accentRgb}, 0.24), 0 8px 24px rgba(${accentRgb}, 0.08)`,
      }}
    />
  );

  const SpotlightAura: React.FC = () => (
    <div
      aria-hidden="true"
      style={{
        position: 'absolute',
        inset: '-1px',
        borderRadius: 'inherit',
        pointerEvents: 'none',
        boxShadow: `0 0 0 1px rgba(${accentRgb}, 0.28), 0 18px 48px rgba(${accentRgb}, 0.16)`,
      }}
    />
  );

  const MenubarEmblem: React.FC<ThemeMenubarEmblemProps> = ({ size = 16 }) => (
    <img
      src={shell.menubarEmblem}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{
        display: 'block',
        width: `${size}px`,
        height: `${size}px`,
        objectFit: 'contain',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    />
  );

  const ClickParticle: React.FC<ThemeClickParticleProps> = ({ size = 18 }) => (
    <img
      src={shell.clickParticle}
      alt=""
      aria-hidden="true"
      draggable={false}
      style={{
        display: 'block',
        width: `${size}px`,
        height: `${size}px`,
        objectFit: 'contain',
        pointerEvents: 'none',
        userSelect: 'none',
      }}
    />
  );

  return {
    id,
    anchors,
    SceneWallpaper,
    SpotlightPeek,
    AuthPeek,
    PreviewMascot,
    DockChrome,
    SpotlightAura,
    MenubarEmblem,
    ClickParticle,
  };
}
