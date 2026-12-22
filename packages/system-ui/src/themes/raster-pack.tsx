import * as React from 'react';
import type { BuiltinThemeId } from '@swhi/system-contracts';
import type {
  SceneAnchorDefinition,
  ThemeAuthPeekProps,
  ThemeClickParticleProps,
  ThemeCoreEmoji,
  ThemeDockChromeProps,
  ThemeEmojiGlyphProps,
  ThemeMascotRigProps,
  ThemeMenubarEmblemProps,
  ThemeSceneWallpaperProps,
  ThemeSpotlightAuraProps,
  ThemeSpotlightPeekProps,
  ThemeTrafficLightProps,
  ThemeVisualPack,
  ThemeWidgetFrameProps,
  ThemeWindowChromeSkinProps,
} from './types';

export interface RasterThemeAssetConfig {
  id: BuiltinThemeId;
  anchors: readonly SceneAnchorDefinition[];
  /** Soft RGB triplet for subtle aura/ripple tints (e.g. "21, 122, 84"). */
  accentRgb: string;
  wallpapers: {
    day: string;
    night: string;
    dayPreview: string;
    nightPreview: string;
  };
  pet: {
    idle: string;
    walk1: string;
    walk2: string;
    sit: string;
    happy: string;
    sleep: string;
    dragged: string;
    interact: string;
  };
  shell: {
    spotlightPeek: string;
    authIdle: string;
    authCover: string;
    authPeek: string;
    authHappy: string;
    authConfused: string;
    windowEarLeft: string;
    windowEarRight: string;
    menubarEmblem: string;
    clickParticle: string;
  };
  emojis: Readonly<Record<ThemeCoreEmoji, string>>;
}

const TRAFFIC_COLORS: Readonly<Record<ThemeTrafficLightProps['kind'], string>> = {
  close: 'var(--swhi-traffic-red, #ff5f57)',
  minimize: 'var(--swhi-traffic-yellow, #febc2e)',
  maximize: 'var(--swhi-traffic-green, #28c840)',
};

/**
 * Shared pure-image ThemeVisualPack factory (Theme System v3).
 * Replaces all hand-coded SVG art with unified high-craft raster assets and enforces
 * spatial restraint: clean frosted Dock, clean standard traffic lights, and focused-window-only corner caps.
 */
export function createRasterThemePack(config: RasterThemeAssetConfig): ThemeVisualPack {
  const { id, anchors, accentRgb, wallpapers, pet, shell, emojis } = config;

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

        {!compact && onAnchorInteract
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

  const MascotRig: React.FC<ThemeMascotRigProps> = ({
    state,
    facing,
    gazeX = 0,
    gazeY = 0,
    happy = false,
    size = 104,
    reduceMotion = false,
  }) => {
    const [walkFrame, setWalkFrame] = React.useState(0);
    const isMoving = state === 'walk' || state === 'climb';

    React.useEffect(() => {
      if (!isMoving || reduceMotion) {
        setWalkFrame(0);
        return;
      }
      const timer = window.setInterval(() => {
        setWalkFrame((prev) => (prev === 0 ? 1 : 0));
      }, 260);
      return () => window.clearInterval(timer);
    }, [isMoving, reduceMotion]);

    let src = pet.idle;
    if (state === 'dragged') src = pet.dragged;
    else if (state === 'sleep') src = pet.sleep;
    else if (happy || state === 'alert') src = pet.happy;
    else if (state === 'interact') src = pet.interact;
    else if (isMoving) src = walkFrame === 0 ? pet.walk1 : pet.walk2;
    else if (state === 'perch') src = pet.sit;

    const flipX = facing === 'left' ? -1 : 1;
    const tiltDeg = reduceMotion ? 0 : Math.max(-5, Math.min(5, gazeX * 3.5));
    const shiftY = reduceMotion ? 0 : Math.max(-2, Math.min(2, gazeY * 2));

    return (
      <div
        aria-hidden="true"
        data-slot="theme-mascot-sprite"
        data-mascot-state={state}
        style={{
          position: 'relative',
          width: `${size}px`,
          height: `${size}px`,
          pointerEvents: 'none',
          userSelect: 'none',
        }}
      >
        <img
          src={src}
          alt=""
          draggable={false}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'contain',
            objectPosition: 'center bottom',
            transform: `scaleX(${flipX}) translateY(${shiftY.toFixed(1)}px) rotate(${(tiltDeg * flipX).toFixed(1)}deg)`,
            transition: reduceMotion ? 'none' : 'transform 180ms cubic-bezier(0.22, 1, 0.36, 1)',
            filter: 'drop-shadow(0 6px 10px rgba(0, 0, 0, 0.22))',
          }}
        />
      </div>
    );
  };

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

  // Spatial Restraint: ONLY lightweight sculpted top-corner ears on focused, non-maximized windows.
  // Zero bottom brackets, zero disembodied paws, zero cluttered chrome on unfocused windows.
  const WindowChromeSkin: React.FC<ThemeWindowChromeSkinProps> = ({
    focused,
    maximized,
    compact = false,
  }) => {
    if (!focused || maximized) return null;
    const earSize = compact ? 24 : 38;
    const offsetTop = compact ? -14 : -22;
    const offsetSide = compact ? -3 : -4;
    const commonStyle: React.CSSProperties = {
      position: 'absolute',
      top: `${offsetTop}px`,
      width: `${earSize}px`,
      height: `${earSize}px`,
      objectFit: 'contain',
      pointerEvents: 'none',
      userSelect: 'none',
      filter: 'drop-shadow(0 3px 6px rgba(0, 0, 0, 0.18))',
    };

    return (
      <div
        aria-hidden="true"
        data-slot="window-focused-ears"
        style={{ position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' }}
      >
        <img
          src={shell.windowEarLeft}
          alt=""
          draggable={false}
          style={{ ...commonStyle, left: `${offsetSide}px` }}
        />
        <img
          src={shell.windowEarRight}
          alt=""
          draggable={false}
          style={{ ...commonStyle, right: `${offsetSide}px` }}
        />
      </div>
    );
  };

  // Clean restrained circular macOS traffic lights (zero gimmicky paw/hexagon traffic buttons).
  const TrafficLight: React.FC<ThemeTrafficLightProps> = ({ kind, focused }) => (
    <span
      aria-hidden="true"
      className="block size-3 rounded-full"
      style={{
        background: focused ? TRAFFIC_COLORS[kind] : 'var(--swhi-traffic-inactive, #9ca3af)',
        boxShadow: focused ? 'inset 0 1px 1px rgba(255, 255, 255, 0.35)' : undefined,
      }}
    />
  );

  // Spatial Restraint: Pure frosted glass Dock tray (ZERO ears, ZERO protruding sticks).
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

  // Spatial Restraint: Pure frosted widget card (ZERO corner stickers; subtle rim glow only when pet perches).
  const WidgetFrame: React.FC<ThemeWidgetFrameProps> = ({ petPerched = false }) => {
    if (!petPerched) return null;
    return (
      <div
        aria-hidden="true"
        style={{
          position: 'absolute',
          inset: 0,
          borderRadius: 'inherit',
          pointerEvents: 'none',
          boxShadow: `inset 0 0 0 1.5px rgba(${accentRgb}, 0.36)`,
        }}
      />
    );
  };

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
    MascotRig,
    SpotlightPeek,
    AuthPeek,
    WindowChromeSkin,
    TrafficLight,
    DockChrome,
    SpotlightAura,
    WidgetFrame,
    MenubarEmblem,
    ClickParticle,
    EmojiGlyph,
  };
}
