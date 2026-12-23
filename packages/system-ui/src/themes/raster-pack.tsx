import * as React from 'react';
import type { BuiltinThemeId } from '@swhi/system-contracts';
import type {
  SceneAnchorDefinition,
  ThemeAuthPeekProps,
  ThemeClickParticleProps,
  ThemeCoreEmoji,
  ThemeDockChromeProps,
  ThemeEmojiGlyphProps,
  ThemeMenubarEmblemProps,
  ThemeSceneWallpaperProps,
  ThemeSpotlightAuraProps,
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
  id: BuiltinThemeId;
  anchors: readonly SceneAnchorDefinition[];
  /** Soft RGB triplet for subtle aura/ripple tints (e.g. "21, 122, 84"). */
  accentRgb: string;
  wallpapers: WallpaperAssetSet;
  shell: {
    spotlightPeek: string;
    authIdle: string;
    authCover: string;
    authPeek: string;
    authHappy: string;
    authConfused: string;
    menubarEmblem: string;
    clickParticle: string;
  };
  emojis: Readonly<Record<ThemeCoreEmoji, string>>;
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
    parallaxX = 0,
    parallaxY = 0,
    reduceMotion = false,
    compact = false,
    onAnchorInteract,
  }) => {
    const isDark = resolvedTheme === 'dark';
    const daySrc = compact ? wallpapers.dayPreview : wallpapers.day;
    const nightSrc = compact ? wallpapers.nightPreview : wallpapers.night;
    const canMove = !reduceMotion && !compact;
    const tx = canMove ? (-parallaxX * 12).toFixed(2) : '0';
    const ty = canMove ? (-parallaxY * 8).toFixed(2) : '0';
    const layerStyle: React.CSSProperties = {
      position: 'absolute',
      inset: 0,
      width: '100%',
      height: '100%',
      objectFit: 'cover',
      objectPosition: 'center center',
      userSelect: 'none',
      pointerEvents: 'none',
      transform: canMove ? `translate3d(${tx}px, ${ty}px, 0) scale(1.035)` : 'scale(1)',
      transition: reduceMotion
        ? 'opacity 180ms ease'
        : 'opacity 420ms ease, transform 240ms cubic-bezier(0.22, 1, 0.36, 1)',
      willChange: canMove ? 'transform, opacity' : 'opacity',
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

const NativeEmojiFallback: React.FC<ThemeEmojiGlyphProps> = ({ emoji }) => (
  <span className="inline-block leading-none">{emoji}</span>
);

/**
 * Native skinless macOS 26 (Tahoe / Liquid Glass) theme visual pack.
 * Renders pure day/night liquid-wave wallpaper with zero mascot overlays, zero ear decorations,
 * standard OS cursors, and native Unicode emojis.
 */
export function createNativeThemePack(config: {
  id: BuiltinThemeId;
  wallpapers: WallpaperAssetSet;
}): ThemeVisualPack {
  return {
    id: config.id,
    isNative: true,
    anchors: [],
    SceneWallpaper: createSceneWallpaperComponent(config.id, config.wallpapers, [], '10, 95, 214'),
    SpotlightPeek: EmptySlot,
    AuthPeek: EmptySlot,
    DockChrome: EmptySlot,
    SpotlightAura: EmptySlot,
    MenubarEmblem: EmptySlot,
    ClickParticle: EmptySlot,
    EmojiGlyph: NativeEmojiFallback,
  };
}

/**
 * Shared pure-image ThemeVisualPack factory for optional themed skins (Theme System v3).
 * Enforces strict spatial restraint: zero window ears, zero desktop pet, clean frosted Dock,
 * and standard circular macOS traffic lights.
 */
export function createRasterThemePack(config: RasterThemeAssetConfig): ThemeVisualPack {
  const { id, anchors, accentRgb, wallpapers, shell, emojis } = config;
  const SceneWallpaper = createSceneWallpaperComponent(id, wallpapers, anchors, accentRgb);

  const SpotlightPeek: React.FC<ThemeSpotlightPeekProps> = ({
    gazeX,
    gazeY,
    mood,
    reduceMotion = false,
  }) => {
    const src =
      mood === 'found'
        ? shell.authHappy
        : mood === 'empty'
          ? shell.authConfused
          : shell.spotlightPeek;
    const shiftX = reduceMotion ? 0 : Math.max(-6, Math.min(6, gazeX * 5));
    const shiftY = reduceMotion ? 0 : Math.max(-3, Math.min(3, gazeY * 2.5));
    const tilt = reduceMotion ? 0 : Math.max(-4, Math.min(4, gazeX * 3));

    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          display: 'block',
          width: '124px',
          height: '86px',
          objectFit: 'contain',
          objectPosition: 'center bottom',
          pointerEvents: 'none',
          userSelect: 'none',
          transform: `translate3d(${shiftX.toFixed(1)}px, ${shiftY.toFixed(1)}px, 0) rotate(${tilt.toFixed(1)}deg)`,
          transition: reduceMotion ? 'none' : 'transform 140ms ease-out',
          filter: 'drop-shadow(0 6px 12px rgba(0, 0, 0, 0.20))',
        }}
      />
    );
  };

  const AuthPeek: React.FC<ThemeAuthPeekProps> = ({
    mode,
    gazeX = 0,
    reduceMotion = false,
  }) => {
    const src =
      mode === 'cover'
        ? shell.authCover
        : mode === 'peek'
          ? shell.authPeek
          : mode === 'happy'
            ? shell.authHappy
            : mode === 'confused'
              ? shell.authConfused
              : shell.authIdle;
    const shiftX = reduceMotion || mode === 'cover' ? 0 : Math.max(-5, Math.min(5, gazeX * 4));

    return (
      <img
        src={src}
        alt=""
        aria-hidden="true"
        draggable={false}
        style={{
          display: 'block',
          width: '156px',
          height: '108px',
          objectFit: 'contain',
          objectPosition: 'center bottom',
          pointerEvents: 'none',
          userSelect: 'none',
          transform: `translateX(${shiftX.toFixed(1)}px)`,
          transition: reduceMotion ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
          filter: 'drop-shadow(0 8px 14px rgba(0, 0, 0, 0.20))',
        }}
      />
    );
  };

  const DockChrome: React.FC<ThemeDockChromeProps> = () => (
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

  const SpotlightAura: React.FC<ThemeSpotlightAuraProps> = () => (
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

  const EmojiGlyph: React.FC<ThemeEmojiGlyphProps> = ({ emoji, size = 22 }) => (
    <img
      src={emojis[emoji]}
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
    DockChrome,
    SpotlightAura,
    MenubarEmblem,
    ClickParticle,
    EmojiGlyph,
  };
}
