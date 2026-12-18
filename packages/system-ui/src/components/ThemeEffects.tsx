import * as React from 'react';
import { defaultThemeRegistry, type ThemeAtmosphereEffect } from '@swhi/system-theme';

/** Resolves the theme's declared atmosphere effect from the single-source Theme Registry. */
export function resolveThemeAtmosphereEffect(themeId?: string | null): ThemeAtmosphereEffect {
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

type FxStyle = React.CSSProperties & {
  '--fx-dur'?: string;
  '--fx-delay'?: string;
  '--fx-drift'?: string;
  '--fx-opacity'?: string;
  '--fx-rot'?: string;
};

/* Deterministic particle descriptors (zero Math.random hydration drift) */
const SNOWFLAKES: ReadonlyArray<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  opacity: number;
  crystal: boolean;
}> = [
  { left: '3%', size: 13, dur: '11.5s', delay: '-2.1s', drift: '26px', opacity: 0.82, crystal: true },
  { left: '8%', size: 6, dur: '9.4s', delay: '-5.8s', drift: '-18px', opacity: 0.65, crystal: false },
  { left: '14%', size: 11, dur: '13.2s', delay: '-1.2s', drift: '32px', opacity: 0.74, crystal: true },
  { left: '21%', size: 5, dur: '10.6s', delay: '-7.4s', drift: '-22px', opacity: 0.56, crystal: false },
  { left: '29%', size: 10, dur: '14.5s', delay: '-3.6s', drift: '20px', opacity: 0.52, crystal: true },
  { left: '38%', size: 5, dur: '12.1s', delay: '-9.1s', drift: '-16px', opacity: 0.45, crystal: false },
  { left: '48%', size: 9, dur: '15.2s', delay: '-4.2s', drift: '24px', opacity: 0.42, crystal: true },
  { left: '58%', size: 6, dur: '11.8s', delay: '-6.5s', drift: '-20px', opacity: 0.48, crystal: false },
  { left: '67%', size: 11, dur: '13.8s', delay: '-0.8s', drift: '28px', opacity: 0.58, crystal: true },
  { left: '75%', size: 5, dur: '9.8s', delay: '-8.2s', drift: '-24px', opacity: 0.64, crystal: false },
  { left: '82%', size: 14, dur: '12.4s', delay: '-2.9s', drift: '30px', opacity: 0.84, crystal: true },
  { left: '88%', size: 7, dur: '10.1s', delay: '-5.1s', drift: '-18px', opacity: 0.72, crystal: false },
  { left: '93%', size: 12, dur: '13.6s', delay: '-7.9s', drift: '22px', opacity: 0.8, crystal: true },
  { left: '97%', size: 6, dur: '8.9s', delay: '-3.4s', drift: '-16px', opacity: 0.68, crystal: false },
];

const FIREWORKS: ReadonlyArray<{
  left?: string;
  right?: string;
  top: string;
  size: number;
  dur: string;
  delay: string;
  primary: string;
  secondary: string;
}> = [
  { right: '8%', top: '12%', size: 102, dur: '6.2s', delay: '-1.2s', primary: '#fde047', secondary: '#fb7185' },
  { right: '3%', top: '34%', size: 82, dur: '7.1s', delay: '-3.4s', primary: '#fbbf24', secondary: '#f43f5e' },
  { left: '4%', top: '58%', size: 86, dur: '6.8s', delay: '-2.2s', primary: '#fca5a5', secondary: '#fbbf24' },
  { right: '13%', top: '56%', size: 76, dur: '7.4s', delay: '-5.1s', primary: '#fbbf24', secondary: '#fb923c' },
];

const DAWN_FIREWORKS: ReadonlyArray<{
  left?: string;
  right?: string;
  top: string;
  size: number;
  dur: string;
  delay: string;
  primary: string;
  secondary: string;
}> = [
  { right: '9%', top: '13%', size: 96, dur: '6.8s', delay: '-1.4s', primary: '#fde047', secondary: '#fb923c' },
  { left: '5%', top: '58%', size: 84, dur: '7.4s', delay: '-3.6s', primary: '#fbbf24', secondary: '#f87171' },
  { right: '4%', top: '38%', size: 74, dur: '6.4s', delay: '-4.8s', primary: '#fef08a', secondary: '#fb923c' },
];

const EMBERS: ReadonlyArray<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  opacity: number;
  color: string;
}> = [
  { left: '4%', size: 4, dur: '8.4s', delay: '-1.1s', drift: '18px', opacity: 0.78, color: '#fbbf24' },
  { left: '9%', size: 3, dur: '10.2s', delay: '-4.3s', drift: '-14px', opacity: 0.65, color: '#fb7185' },
  { left: '15%', size: 4, dur: '9.1s', delay: '-6.8s', drift: '22px', opacity: 0.72, color: '#fde047' },
  { left: '22%', size: 3, dur: '11.4s', delay: '-2.5s', drift: '-12px', opacity: 0.55, color: '#fb923c' },
  { left: '78%', size: 3, dur: '9.8s', delay: '-5.2s', drift: '16px', opacity: 0.58, color: '#fde047' },
  { left: '85%', size: 4, dur: '8.7s', delay: '-0.9s', drift: '-18px', opacity: 0.74, color: '#fbbf24' },
  { left: '91%', size: 3, dur: '10.6s', delay: '-3.7s', drift: '14px', opacity: 0.7, color: '#fb7185' },
  { left: '96%', size: 4, dur: '9.3s', delay: '-7.1s', drift: '-16px', opacity: 0.8, color: '#fde047' },
];

const OSMANTHUS_PETALS: ReadonlyArray<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  opacity: number;
  color: string;
}> = [
  { left: '12%', size: 11, dur: '13.4s', delay: '-1.5s', drift: '-36px', opacity: 0.78, color: '#fde68a' },
  { left: '24%', size: 9, dur: '15.1s', delay: '-6.2s', drift: '-44px', opacity: 0.64, color: '#fbbf24' },
  { left: '39%', size: 8, dur: '14.2s', delay: '-9.4s', drift: '-30px', opacity: 0.52, color: '#fef08a' },
  { left: '56%', size: 10, dur: '16.0s', delay: '-3.1s', drift: '-48px', opacity: 0.58, color: '#fbbf24' },
  { left: '71%', size: 11, dur: '12.6s', delay: '-7.8s', drift: '-38px', opacity: 0.76, color: '#fde68a' },
  { left: '82%', size: 12, dur: '11.9s', delay: '-0.8s', drift: '-42px', opacity: 0.84, color: '#fbbf24' },
  { left: '90%', size: 9, dur: '13.8s', delay: '-4.9s', drift: '-34px', opacity: 0.8, color: '#fef08a' },
  { left: '96%', size: 11, dur: '12.2s', delay: '-8.6s', drift: '-46px', opacity: 0.74, color: '#f59e0b' },
];

const BAMBOO_LEAVES: ReadonlyArray<{
  left: string;
  size: number;
  dur: string;
  delay: string;
  drift: string;
  opacity: number;
}> = [
  { left: '5%', size: 18, dur: '12.4s', delay: '-1.6s', drift: '28px', opacity: 0.74 },
  { left: '13%', size: 14, dur: '14.2s', delay: '-6.8s', drift: '-22px', opacity: 0.62 },
  { left: '24%', size: 15, dur: '13.6s', delay: '-9.2s', drift: '24px', opacity: 0.48 },
  { left: '76%', size: 14, dur: '14.8s', delay: '-3.4s', drift: '-26px', opacity: 0.54 },
  { left: '85%', size: 18, dur: '11.9s', delay: '-5.5s', drift: '22px', opacity: 0.72 },
  { left: '92%', size: 16, dur: '13.1s', delay: '-0.9s', drift: '-24px', opacity: 0.76 },
];

const RAIN_DROPS: ReadonlyArray<{
  left: string;
  height: number;
  dur: string;
  delay: string;
}> = [
  { left: '7%', height: 28, dur: '3.6s', delay: '-0.4s' },
  { left: '17%', height: 22, dur: '4.1s', delay: '-2.1s' },
  { left: '32%', height: 24, dur: '3.9s', delay: '-1.5s' },
  { left: '68%', height: 26, dur: '4.3s', delay: '-3.0s' },
  { left: '83%', height: 28, dur: '3.5s', delay: '-1.1s' },
  { left: '93%', height: 24, dur: '4.0s', delay: '-2.6s' },
];

function SnowflakeGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <g stroke="rgba(224, 242, 254, 0.92)" strokeWidth="1.6" strokeLinecap="round">
        <line x1="12" y1="2.5" x2="12" y2="21.5" />
        <line x1="3.8" y1="7.2" x2="20.2" y2="16.8" />
        <line x1="20.2" y1="7.2" x2="3.8" y2="16.8" />
        <path d="M9.6 5.2L12 7.4L14.4 5.2M9.6 18.8L12 16.6L14.4 18.8" />
      </g>
    </svg>
  );
}

function FireworkStarburst({
  size,
  primary,
  secondary,
}: {
  size: number;
  primary: string;
  secondary: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 80 80" fill="none" aria-hidden="true">
      <circle cx="40" cy="40" r="3.5" fill={primary} opacity="0.95" />
      <circle cx="40" cy="40" r="14" stroke={primary} strokeWidth="0.9" strokeDasharray="2 5" opacity="0.7" />
      <g strokeLinecap="round">
        {[0, 30, 60, 90, 120, 150, 180, 210, 240, 270, 300, 330].map((deg, idx) => (
          <g key={deg} transform={`rotate(${deg} 40 40)`}>
            <line
              x1="40"
              y1="26"
              x2="40"
              y2={idx % 2 === 0 ? '9' : '15'}
              stroke={idx % 2 === 0 ? primary : secondary}
              strokeWidth={idx % 2 === 0 ? '1.8' : '1.3'}
            />
            <circle
              cx="40"
              cy={idx % 2 === 0 ? '6.5' : '12.5'}
              r={idx % 2 === 0 ? '1.8' : '1.3'}
              fill={idx % 2 === 0 ? primary : secondary}
            />
          </g>
        ))}
      </g>
    </svg>
  );
}

function FestiveLanternGlyph({ compact, small }: { compact?: boolean; small?: boolean }) {
  const scale = (compact ? 0.6 : 1) * (small ? 0.78 : 1);
  return (
    <svg
      width={Math.round(32 * scale)}
      height={Math.round(52 * scale)}
      viewBox="0 0 32 52"
      fill="none"
      aria-hidden="true"
    >
      <line x1="16" y1="0" x2="16" y2="8" stroke="#fbbf24" strokeWidth="1.2" opacity="0.8" />
      <rect x="11" y="7" width="10" height="3" rx="1.5" fill="#fbbf24" opacity="0.9" />
      <ellipse cx="16" cy="22" rx="11" ry="13" fill="rgba(190, 18, 60, 0.78)" stroke="#fbbf24" strokeWidth="1.1" />
      <ellipse cx="16" cy="22" rx="5.5" ry="12.5" stroke="rgba(253, 224, 71, 0.55)" strokeWidth="0.9" />
      <circle cx="16" cy="21" r="4.5" fill="rgba(254, 240, 199, 0.32)" />
      <rect x="11.5" y="34" width="9" height="2.6" rx="1.2" fill="#fbbf24" opacity="0.9" />
      <line x1="16" y1="36.6" x2="16" y2="48" stroke="#fbbf24" strokeWidth="1.2" opacity="0.75" />
      <line x1="13.5" y1="37" x2="12.5" y2="45" stroke="#fb7185" strokeWidth="1" opacity="0.65" />
      <line x1="18.5" y1="37" x2="19.5" y2="45" stroke="#fb7185" strokeWidth="1" opacity="0.65" />
    </svg>
  );
}

function OsmanthusGlyph({ size, color }: { size: number; color: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <circle cx="8" cy="4.2" r="2.6" fill={color} opacity="0.9" />
      <circle cx="11.8" cy="8" r="2.6" fill={color} opacity="0.86" />
      <circle cx="8" cy="11.8" r="2.6" fill={color} opacity="0.9" />
      <circle cx="4.2" cy="8" r="2.6" fill={color} opacity="0.86" />
      <circle cx="8" cy="8" r="1.4" fill="#fffbeb" />
    </svg>
  );
}

function BambooLeafGlyph({ size }: { size: number }) {
  return (
    <svg width={size} height={Math.round(size * 0.55)} viewBox="0 0 24 14" fill="none" aria-hidden="true">
      <path
        d="M2 11C7 3 15 1.5 22.5 3.5C18.5 9.5 11 12.5 2 11Z"
        fill="rgba(52, 211, 153, 0.72)"
        stroke="rgba(167, 243, 208, 0.75)"
        strokeWidth="0.7"
      />
      <path d="M4 10.2C10 7.2 15.5 5.4 20.8 4.1" stroke="rgba(236, 253, 245, 0.55)" strokeWidth="0.6" />
    </svg>
  );
}

function CornerSparkGlyph({ color, size = 12 }: { color: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path
        d="M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5L8 1Z"
        fill={color}
      />
    </svg>
  );
}

export interface ThemeAtmosphereLayerProps {
  themeId?: string | null;
  reduceMotion?: boolean;
  highContrast?: boolean;
  /** Compact mode for AppearanceLivePreview mini desktop scene. */
  compact?: boolean;
  className?: string;
}

/**
 * L0 Desktop Atmosphere Layer driven by `@swhi/system-theme` manifest metadata.
 * Renders seasonal edge/sky animations (fireworks & lanterns, falling snow & aurora,
 * drifting osmanthus petals, fluttering bamboo leaves & rain ripples, dawn celebration sparks).
 */
export const ThemeAtmosphereLayer: React.FC<ThemeAtmosphereLayerProps> = ({
  themeId,
  reduceMotion = false,
  highContrast = false,
  compact = false,
  className,
}) => {
  const effect = resolveThemeAtmosphereEffect(themeId);
  if (reduceMotion || highContrast || !SEASONAL_ATMOSPHERE_EFFECTS.has(effect)) {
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
  variant?: 'window' | 'dock' | 'preview';
  focused?: boolean;
  reduceMotion?: boolean;
  highContrast?: boolean;
}

/**
 * L1 Window & Dock Perimeter Dynamic Border Effect.
 * Replaces static top color strips with a masked 1.5px flowing perimeter shimmer and subtle
 * corner micro-accents tailored to each seasonal or workspace skin.
 */
export const ThemeFrameEffect: React.FC<ThemeFrameEffectProps> = ({
  themeId,
  variant = 'window',
  focused = true,
  reduceMotion = false,
  highContrast = false,
}) => {
  const effect = resolveThemeAtmosphereEffect(themeId);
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
          <span
            className="swhi-fx-corner-spark"
            style={{ top: -5, right: 18, '--fx-dur': '3.4s', '--fx-delay': '0s' } as FxStyle}
          >
            <CornerSparkGlyph color="#fbbf24" size={variant === 'preview' ? 10 : 12} />
          </span>
          <span
            className="swhi-fx-corner-spark"
            style={{ bottom: -5, left: 22, '--fx-dur': '4.1s', '--fx-delay': '-1.6s' } as FxStyle}
          >
            <CornerSparkGlyph color="#fb7185" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}

      {showCorners && effect === 'snow-aurora' && (
        <>
          <span
            className="swhi-fx-corner-spark"
            style={{ top: -6, right: 20, '--fx-dur': '4.2s', '--fx-delay': '0s' } as FxStyle}
          >
            <SnowflakeGlyph size={variant === 'preview' ? 11 : 13} />
          </span>
          <span
            className="swhi-fx-corner-spark"
            style={{ bottom: -5, left: 20, '--fx-dur': '4.8s', '--fx-delay': '-2.2s' } as FxStyle}
          >
            <CornerSparkGlyph color="#bae6fd" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}

      {showCorners && effect === 'osmanthus-moon' && (
        <>
          <span
            className="swhi-fx-corner-spark"
            style={{ top: -5, right: 20, '--fx-dur': '4.4s', '--fx-delay': '0s' } as FxStyle}
          >
            <OsmanthusGlyph size={variant === 'preview' ? 10 : 12} color="#fde68a" />
          </span>
          <span
            className="swhi-fx-corner-spark"
            style={{ bottom: -5, left: 24, '--fx-dur': '5.0s', '--fx-delay': '-2.1s' } as FxStyle}
          >
            <CornerSparkGlyph color="#fef08a" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}

      {showCorners && effect === 'bamboo-rain' && (
        <span
          className="swhi-fx-corner-spark"
          style={{ top: -5, right: 16, '--fx-dur': '5.2s', '--fx-delay': '-0.6s' } as FxStyle}
        >
          <BambooLeafGlyph size={variant === 'preview' ? 14 : 18} />
        </span>
      )}

      {showCorners && effect === 'dawn-celebration' && (
        <>
          <span
            className="swhi-fx-corner-spark"
            style={{ top: -5, right: 18, '--fx-dur': '3.6s', '--fx-delay': '0s' } as FxStyle}
          >
            <CornerSparkGlyph color="#fde047" size={variant === 'preview' ? 10 : 12} />
          </span>
          <span
            className="swhi-fx-corner-spark"
            style={{ bottom: -5, left: 22, '--fx-dur': '4.2s', '--fx-delay': '-1.8s' } as FxStyle}
          >
            <CornerSparkGlyph color="#fb923c" size={variant === 'preview' ? 8 : 10} />
          </span>
        </>
      )}
    </div>
  );
};
