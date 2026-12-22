import * as React from 'react';
import type { FestiveId } from '@swhi/system-contracts';
import {
  defaultThemeRegistry,
  getFestiveOverlayById,
  type ThemeAtmosphereEffect,
} from '@swhi/system-theme';
import {
  BAMBOO_LEAVES,
  BambooLeafGlyph,
  CornerSparkGlyph,
  DAWN_FIREWORKS,
  EMBERS,
  FIREWORKS,
  FestiveLanternGlyph,
  FireworkStarburst,
  OSMANTHUS_PETALS,
  OsmanthusGlyph,
  RAIN_DROPS,
  SNOWFLAKES,
  SnowflakeGlyph,
  type FxStyle,
} from './ThemeEffectsGlyphs';

/**
 * Resolves the effective atmosphere effect:
 * active festive overlay takes precedence on L0/L1 atmosphere; otherwise falls back to the theme's ambient layer.
 */
export function resolveThemeAtmosphereEffect(
  themeId?: string | null,
  festiveId?: FestiveId | null
): ThemeAtmosphereEffect {
  const festive = getFestiveOverlayById(festiveId);
  if (festive) return festive.effect;
  if (!themeId) return 'none';
  return defaultThemeRegistry.get(themeId).manifest.atmosphere?.effect ?? 'none';
}

const SEASONAL_ATMOSPHERE_EFFECTS = new Set<ThemeAtmosphereEffect>([
  'fireworks',
  'snow-aurora',
  'osmanthus-moon',
  'bamboo-rain',
  'dawn-celebration',
]);

const WORKSPACE_DESKTOP_EFFECTS = new Set<ThemeAtmosphereEffect>([
  'ink-mist',
  'mist-jade',
  'telemetry-grid',
]);

export interface ThemeAtmosphereLayerProps {
  themeId?: string | null;
  festiveId?: FestiveId | null;
  reduceMotion?: boolean;
  highContrast?: boolean;
  /** Compact mode for AppearanceLivePreview mini desktop scene. */
  compact?: boolean;
  className?: string;
}

/**
 * L0 Desktop Atmosphere Layer:
 * renders workspace ambient layers (Xuanzhi ink mist, Qingshan jade mist, Command telemetry grid)
 * and overlays calendar/manual festive particle layers (fireworks, snow, osmanthus, bamboo, dawn).
 */
export const ThemeAtmosphereLayer: React.FC<ThemeAtmosphereLayerProps> = ({
  themeId,
  festiveId = null,
  reduceMotion = false,
  highContrast = false,
  compact = false,
  className,
}) => {
  const effect = resolveThemeAtmosphereEffect(themeId, festiveId);
  if (
    reduceMotion ||
    highContrast ||
    (!SEASONAL_ATMOSPHERE_EFFECTS.has(effect) && !WORKSPACE_DESKTOP_EFFECTS.has(effect))
  ) {
    return null;
  }

  return (
    <div
      aria-hidden="true"
      data-slot="theme-atmosphere"
      data-theme-effect={effect}
      data-compact={compact ? 'true' : undefined}
      className={className ? `swhi-theme-atmosphere ${className}` : 'swhi-theme-atmosphere'}
    >
      {effect === 'ink-mist' && <div className="swhi-fx-ink-mist" />}
      {effect === 'mist-jade' && <div className="swhi-fx-jade-mist" />}
      {effect === 'telemetry-grid' && (
        <>
          <div className="swhi-fx-telemetry-grid" />
          <div className="swhi-fx-telemetry-scan" />
        </>
      )}

      {effect === 'snow-aurora' && (
        <>
          <div className="swhi-fx-aurora-band" />
          {(compact ? SNOWFLAKES.slice(0, 8) : SNOWFLAKES).map((flake, i) => {
            const style: FxStyle = {
              left: flake.left,
              '--fx-dur': compact ? `${Math.max(5.5, parseFloat(flake.dur) * 0.55)}s` : flake.dur,
              '--fx-delay': flake.delay,
              '--fx-drift': compact ? `${Math.round(parseInt(flake.drift, 10) * 0.5)}px` : flake.drift,
              '--fx-opacity': String(flake.opacity),
            };
            const size = compact ? Math.max(4, Math.round(flake.size * 0.72)) : flake.size;
            return (
              <span key={`snow-${i}`} className="swhi-fx-snowflake" style={style}>
                {flake.crystal ? (
                  <SnowflakeGlyph size={size} />
                ) : (
                  <span
                    style={{
                      display: 'block',
                      width: size,
                      height: size,
                      borderRadius: '9999px',
                      background: 'radial-gradient(circle, rgba(255,255,255,0.95), rgba(186,230,253,0.45))',
                    }}
                  />
                )}
              </span>
            );
          })}
        </>
      )}

      {effect === 'fireworks' && (
        <>
          <span
            className="swhi-fx-lantern"
            style={{ right: compact ? '4%' : '2.2%', '--fx-dur': '6.2s', '--fx-delay': '0s' } as FxStyle}
          >
            <FestiveLanternGlyph compact={compact} />
          </span>
          <span
            className="swhi-fx-lantern"
            style={{ right: compact ? '10%' : '5.2%', '--fx-dur': '6.8s', '--fx-delay': '-2.1s' } as FxStyle}
          >
            <FestiveLanternGlyph compact={compact} small />
          </span>
          {(compact ? FIREWORKS.slice(0, 3) : FIREWORKS).map((fw, i) => {
            const style: FxStyle = {
              ...(fw.left ? { left: fw.left } : {}),
              ...(fw.right ? { right: fw.right } : {}),
              top: fw.top,
              '--fx-dur': compact ? `${Math.max(4.5, parseFloat(fw.dur) * 0.72)}s` : fw.dur,
              '--fx-delay': fw.delay,
            };
            return (
              <span key={`fw-${i}`} className="swhi-fx-firework" style={style}>
                <FireworkStarburst
                  size={compact ? Math.round(fw.size * 0.58) : fw.size}
                  primary={fw.primary}
                  secondary={fw.secondary}
                />
              </span>
            );
          })}
          {(compact ? EMBERS.slice(0, 5) : EMBERS).map((ember, i) => {
            const style: FxStyle = {
              left: ember.left,
              width: ember.size,
              height: ember.size,
              background: ember.color,
              boxShadow: `0 0 8px ${ember.color}`,
              '--fx-dur': compact ? `${Math.max(4.5, parseFloat(ember.dur) * 0.55)}s` : ember.dur,
              '--fx-delay': ember.delay,
              '--fx-drift': ember.drift,
              '--fx-opacity': String(ember.opacity),
            };
            return <span key={`ember-${i}`} className="swhi-fx-ember" style={style} />;
          })}
        </>
      )}

      {effect === 'osmanthus-moon' && (
        <>
          <div
            className="swhi-fx-cloud"
            style={{
              top: '14%',
              left: '8%',
              width: compact ? 110 : 280,
              height: compact ? 16 : 36,
              background: 'linear-gradient(90deg, transparent, rgba(254, 243, 199, 0.24), transparent)',
              '--fx-dur': '24s',
              '--fx-delay': '0s',
            } as FxStyle}
          />
          <div
            className="swhi-fx-cloud"
            style={{
              top: '24%',
              right: '10%',
              width: compact ? 96 : 240,
              height: compact ? 14 : 30,
              background: 'linear-gradient(90deg, transparent, rgba(191, 219, 254, 0.2), transparent)',
              '--fx-dur': '29s',
              '--fx-delay': '-8s',
            } as FxStyle}
          />
          {(compact ? OSMANTHUS_PETALS.slice(0, 6) : OSMANTHUS_PETALS).map((petal, i) => {
            const style: FxStyle = {
              left: petal.left,
              '--fx-dur': compact ? `${Math.max(5.5, parseFloat(petal.dur) * 0.5)}s` : petal.dur,
              '--fx-delay': petal.delay,
              '--fx-drift': compact ? `${Math.round(parseInt(petal.drift, 10) * 0.5)}px` : petal.drift,
              '--fx-opacity': String(petal.opacity),
            };
            return (
              <span key={`osm-${i}`} className="swhi-fx-osmanthus" style={style}>
                <OsmanthusGlyph
                  size={compact ? Math.max(7, Math.round(petal.size * 0.78)) : petal.size}
                  color={petal.color}
                />
              </span>
            );
          })}
        </>
      )}

      {effect === 'bamboo-rain' && (
        <>
          {(compact ? RAIN_DROPS.slice(0, 4) : RAIN_DROPS).map((drop, i) => {
            const style: FxStyle = {
              left: drop.left,
              height: compact ? Math.round(drop.height * 0.6) : drop.height,
              '--fx-dur': compact ? `${Math.max(2.2, parseFloat(drop.dur) * 0.65)}s` : drop.dur,
              '--fx-delay': drop.delay,
            };
            return <span key={`rain-${i}`} className="swhi-fx-rain-drop" style={style} />;
          })}
          {(compact ? BAMBOO_LEAVES.slice(0, 4) : BAMBOO_LEAVES).map((leaf, i) => {
            const style: FxStyle = {
              left: leaf.left,
              '--fx-dur': compact ? `${Math.max(5.5, parseFloat(leaf.dur) * 0.55)}s` : leaf.dur,
              '--fx-delay': leaf.delay,
              '--fx-drift': compact ? `${Math.round(parseInt(leaf.drift, 10) * 0.5)}px` : leaf.drift,
              '--fx-opacity': String(leaf.opacity),
            };
            return (
              <span key={`leaf-${i}`} className="swhi-fx-bamboo-leaf" style={style}>
                <BambooLeafGlyph size={compact ? Math.round(leaf.size * 0.72) : leaf.size} />
              </span>
            );
          })}
          <span
            className="swhi-fx-ripple"
            style={{
              left: '8%',
              bottom: compact ? '10%' : '8%',
              width: compact ? 28 : 64,
              height: compact ? 10 : 20,
              '--fx-dur': '5.8s',
              '--fx-delay': '0s',
            } as FxStyle}
          />
          <span
            className="swhi-fx-ripple"
            style={{
              right: '9%',
              bottom: compact ? '12%' : '10%',
              width: compact ? 24 : 56,
              height: compact ? 9 : 18,
              '--fx-dur': '6.4s',
              '--fx-delay': '-2.9s',
            } as FxStyle}
          />
        </>
      )}

      {effect === 'dawn-celebration' && (
        <>
          <div
            className="swhi-fx-dawn-ray"
            style={{ left: '4%', '--fx-rot': '-18deg', '--fx-dur': '10.5s', '--fx-delay': '0s' } as FxStyle}
          />
          <div
            className="swhi-fx-dawn-ray"
            style={{ right: '6%', '--fx-rot': '16deg', '--fx-dur': '12.2s', '--fx-delay': '-4.5s' } as FxStyle}
          />
          {(compact ? DAWN_FIREWORKS.slice(0, 2) : DAWN_FIREWORKS).map((fw, i) => {
            const style: FxStyle = {
              ...(fw.left ? { left: fw.left } : {}),
              ...(fw.right ? { right: fw.right } : {}),
              top: fw.top,
              '--fx-dur': compact ? `${Math.max(4.8, parseFloat(fw.dur) * 0.72)}s` : fw.dur,
              '--fx-delay': fw.delay,
            };
            return (
              <span key={`dawn-fw-${i}`} className="swhi-fx-firework" style={style}>
                <FireworkStarburst
                  size={compact ? Math.round(fw.size * 0.56) : fw.size}
                  primary={fw.primary}
                  secondary={fw.secondary}
                />
              </span>
            );
          })}
          {(compact ? EMBERS.slice(0, 5) : EMBERS).map((ember, i) => {
            const style: FxStyle = {
              left: ember.left,
              width: ember.size,
              height: ember.size,
              background: i % 2 === 0 ? '#fde047' : '#fb923c',
              boxShadow: `0 0 8px ${i % 2 === 0 ? '#fde047' : '#fb923c'}`,
              '--fx-dur': compact ? `${Math.max(4.5, parseFloat(ember.dur) * 0.55)}s` : ember.dur,
              '--fx-delay': ember.delay,
              '--fx-drift': ember.drift,
              '--fx-opacity': String(ember.opacity),
            };
            return <span key={`dawn-ember-${i}`} className="swhi-fx-ember" style={style} />;
          })}
        </>
      )}
    </div>
  );
};

export interface ThemeFrameEffectProps {
  themeId?: string | null;
  festiveId?: FestiveId | null;
  variant?: 'window' | 'dock' | 'preview';
  focused?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

/**
 * L1 Window & Dock Perimeter Dynamic Border Effect.
 * Applies a subtle 1.5px masked perimeter shimmer tuned to the active festive overlay or workspace theme.
 */
export const ThemeFrameEffect: React.FC<ThemeFrameEffectProps> = ({
  themeId,
  festiveId = null,
  variant = 'window',
  focused = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  const effect = resolveThemeAtmosphereEffect(themeId, festiveId);
  if (effect === 'none' || highContrast) {
    return null;
  }

  const showCorners = !reduceMotion && variant !== 'dock' && SEASONAL_ATMOSPHERE_EFFECTS.has(effect);

  return (
    <div
      aria-hidden="true"
      data-slot="theme-frame-effect"
      data-effect={effect}
      data-variant={variant}
      data-focused={String(focused)}
      className="swhi-theme-frame-fx"
    >
      <div className="swhi-theme-frame-glow" />
      <div className="swhi-theme-frame-ring swhi-fx-rim-animated" />

      {showCorners && effect === 'fireworks' && (
        <>
          <span className="swhi-fx-corner-spark" style={{ top: -5, right: 18, '--fx-dur': '3.4s', '--fx-delay': '0s' } as FxStyle}>
            <CornerSparkGlyph color="#fbbf24" size={variant === 'preview' ? 10 : 12} />
          </span>
          <span className="swhi-fx-corner-spark" style={{ bottom: -5, left: 22, '--fx-dur': '4.1s', '--fx-delay': '-1.6s' } as FxStyle}>
            <CornerSparkGlyph color="#fb7185" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}
      {showCorners && effect === 'snow-aurora' && (
        <>
          <span className="swhi-fx-corner-spark" style={{ top: -6, right: 20, '--fx-dur': '4.2s', '--fx-delay': '0s' } as FxStyle}>
            <SnowflakeGlyph size={variant === 'preview' ? 11 : 13} />
          </span>
          <span className="swhi-fx-corner-spark" style={{ bottom: -5, left: 20, '--fx-dur': '4.8s', '--fx-delay': '-2.2s' } as FxStyle}>
            <CornerSparkGlyph color="#bae6fd" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}
      {showCorners && effect === 'osmanthus-moon' && (
        <>
          <span className="swhi-fx-corner-spark" style={{ top: -5, right: 20, '--fx-dur': '4.4s', '--fx-delay': '0s' } as FxStyle}>
            <OsmanthusGlyph size={variant === 'preview' ? 10 : 12} color="#fde68a" />
          </span>
          <span className="swhi-fx-corner-spark" style={{ bottom: -5, left: 24, '--fx-dur': '5.0s', '--fx-delay': '-2.1s' } as FxStyle}>
            <CornerSparkGlyph color="#fef08a" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}
      {showCorners && effect === 'bamboo-rain' && (
        <span className="swhi-fx-corner-spark" style={{ top: -5, right: 16, '--fx-dur': '5.2s', '--fx-delay': '-0.6s' } as FxStyle}>
          <BambooLeafGlyph size={variant === 'preview' ? 14 : 18} />
        </span>
      )}
      {showCorners && effect === 'dawn-celebration' && (
        <>
          <span className="swhi-fx-corner-spark" style={{ top: -5, right: 18, '--fx-dur': '3.6s', '--fx-delay': '0s' } as FxStyle}>
            <CornerSparkGlyph color="#fde047" size={variant === 'preview' ? 10 : 12} />
          </span>
          <span className="swhi-fx-corner-spark" style={{ bottom: -5, left: 22, '--fx-dur': '4.2s', '--fx-delay': '-1.8s' } as FxStyle}>
            <CornerSparkGlyph color="#fb923c" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}
    </div>
  );
};
