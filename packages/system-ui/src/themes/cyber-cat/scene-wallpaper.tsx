import * as React from 'react';
import type { SceneAnchorDefinition, ThemeSceneWallpaperProps } from '../types';

export const CYBER_CAT_SCENE_ANCHORS: readonly SceneAnchorDefinition[] = [
  { id: 'charge-pad', label: '全息充能舱', xPct: 0.18, yPct: 0.76, actionLabel: '充能' },
  { id: 'data-spire', label: '数据矩阵塔', xPct: 0.8, yPct: 0.68, actionLabel: '同步' },
  { id: 'neon-skyline', label: '霓虹信号阵', xPct: 0.5, yPct: 0.74, actionLabel: '发射' },
];

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const cyan = '#22d3ee',
  violet = '#c084fc';

export function CyberCatSceneWallpaper({
  resolvedTheme = 'dark',
  anchorPulses,
  parallaxX = 0,
  parallaxY = 0,
  compact,
  reduceMotion,
  onAnchorInteract,
}: ThemeSceneWallpaperProps) {
  const id = React.useId();
  const light = resolvedTheme === 'light';
  const edge = light ? '#009bb8' : cyan,
    accent = light ? '#8064ce' : violet;
  const metal = light ? '#aebfd2' : '#10172d',
    side = light ? '#dceaf5' : '#070c1f';
  const depth = compact || reduceMotion ? 0 : 12;
  const ref = (name: string) => `url(#${id}${name})`;
  return (
    <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
      <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none">
        <defs>
          <linearGradient id={id + 'sky'} x2="0" y2="1">
            <stop stopColor={light ? '#d5e4f0' : '#030714'} />
            <stop offset=".46" stopColor={light ? '#f8fdff' : '#131739'} />
            <stop offset=".64" stopColor={light ? '#c6edf5' : '#334376'} />
            <stop offset=".65" stopColor={light ? '#effaff' : '#151932'} />
            <stop offset="1" stopColor={light ? '#c5d7e5' : '#030615'} />
          </linearGradient>
          <radialGradient id={id + 'halo'}>
            <stop stopColor={edge} stopOpacity=".32" />
            <stop offset="1" stopColor={edge} stopOpacity="0" />
          </radialGradient>
          <pattern id={id + 'grid'} width="64" height="64" patternUnits="userSpaceOnUse">
            <path d="M0 64V0H64" fill="none" stroke={edge} opacity=".23" />
          </pattern>
        </defs>
        <rect width="1600" height="900" fill={ref('sky')} />
        <rect width="1600" height="580" fill={ref('grid')} />
        <g transform={`translate(${-parallaxX * depth} ${-parallaxY * depth})`}>
          <ellipse cx="800" cy="450" rx="650" ry="350" fill={ref('halo')} />
          {[218, 235, 290].map((r) => (
            <circle
              key={r}
              cx="800"
              cy="455"
              r={r}
              fill="none"
              stroke={edge}
              opacity=".25"
              strokeDasharray={r === 235 ? '2 9' : '180 30'}
            />
          ))}
          {range(compact ? 20 : 68).map((i) => {
            const h = 54 + ((i * 137) % 193) + Math.abs(Math.cos(i)) * 36;
            return (
              <rect
                key={i}
                x={i * (compact ? 86 : 25) - 24}
                y={560 - h}
                width={compact ? 84 : 24}
                height={h}
                fill={metal}
                opacity=".36"
              />
            );
          })}
          {range(23).map((i) => {
            const h = 90 + ((i * 71) % 168) + Math.max(0, 5 - Math.abs((i % 11) - 1)) * 20;
            const neon = i % 3 ? edge : accent;
            return (
              <g key={i} transform={`translate(${i * 76 - 45} ${582 - h})`}>
                <path d={`M0 ${h}V22L23 0H56L78 25V${h}Z`} fill={metal} />
                <path d={`M56 0L78 25V${h}H56Z`} fill={side} />
                <path
                  d={`M7 ${h * 0.58}V25L26 6H47M62 38V${h * 0.78}`}
                  fill="none"
                  stroke={neon}
                  strokeWidth="2"
                  opacity=".75"
                />
                <path d="M38 0V-39M33 -17H43" stroke={neon} />
                {!compact && (
                  <path
                    d={`M21 38V${h - 12}M34 38V${h * 0.68}M47 38V${h * 0.87}`}
                    stroke={neon}
                    strokeWidth="6"
                    strokeDasharray="2 8"
                    opacity=".38"
                  />
                )}
              </g>
            );
          })}
        </g>
        <rect y="568" width="1600" height="332" fill={ref('sky')} opacity=".25" />
        <g stroke={edge} opacity=".34">
          {range(41).map((i) => (
            <line key={i} x1={800 + (i - 20) * 45} y1="580" x2={800 + (i - 20) * 205} y2="900" />
          ))}
          {range(15).map((i) => (
            <path key={i} d={`M0 ${580 + i * i * 1.62}H1600`} />
          ))}
        </g>
        <path d="M0 579H1600" stroke={edge} strokeWidth="3" />
        {!compact && !reduceMotion && (
          <path d="M0 584H1600" stroke={edge} opacity=".45">
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0;0 320"
              dur="8s"
              repeatCount="indefinite"
            />
          </path>
        )}
      </svg>
      {CYBER_CAT_SCENE_ANCHORS.map((anchor) => {
        const pad = anchor.id === 'charge-pad',
          tower = anchor.id === 'data-spire';
        const pulse = anchorPulses[anchor.id] ?? 0;
        const active = !!onAnchorInteract && !compact;
        const color = tower ? accent : edge;
        return (
          <button
            key={anchor.id}
            type="button"
            aria-label={anchor.label}
            disabled={!active}
            onClick={(e) => {
              const rect = e.currentTarget.getBoundingClientRect();
              onAnchorInteract?.(
                anchor,
                e.detail ? e.clientX : rect.left + rect.width / 2,
                e.detail ? e.clientY : rect.top + rect.height / 2,
              );
            }}
            style={{
              position: 'absolute',
              left: anchor.xPct * 100 + '%',
              top: anchor.yPct * 100 + '%',
              transform: 'translate(-50%,-50%)',
              width: '14%',
              height: '13%',
              background: 'transparent',
              padding: 0,
              border: 0,
              opacity: 1,
              pointerEvents: active ? 'auto' : 'none',
              cursor: active ? 'pointer' : 'default',
            }}
          >
            <svg
              aria-hidden="true"
              viewBox="-110 -60 220 120"
              width="100%"
              height="100%"
              overflow="visible"
              style={{ display: 'block', pointerEvents: 'none' }}
            >
              <defs>
                <linearGradient id={id + anchor.id} x2="0" y2="1">
                  <stop stopColor={color} stopOpacity="0" />
                  <stop offset="1" stopColor={color} stopOpacity=".48" />
                </linearGradient>
              </defs>
              <ellipse rx="99" ry="25" cy="19" fill={side} stroke={color} strokeDasharray="61 4 6 4" strokeWidth="3" />
              <ellipse rx="88" ry="22" cy="10" fill={metal} stroke={color} />
              <ellipse rx="72" ry="16" cy="8" fill={side} stroke={color} strokeWidth="3" />
              <path d="M-65 9V-94H65V9Q0 33 -65 9" fill={ref(anchor.id)} />
              {pad ? (
                <g stroke={edge}>
                  <ellipse rx="65" ry="15" cy="-64" fill="none" strokeDasharray="28 5" />
                  <path d="M-65 8V-64M65 8V-64" opacity=".6" />
                  <path d="M6 -64L-19 -23H-3L-9 4L19 -36H4Z" fill={edge} />
                </g>
              ) : tower ? (
                range(5).map((i) => (
                  <g key={i} transform={`translate(${(i - 2) * 23} 4)`}>
                    <rect
                      y={-140 + Math.abs(i - 2) * 39}
                      width="19"
                      x="-10"
                      height={140 - Math.abs(i - 2) * 39}
                      fill={side}
                      stroke={accent}
                    />
                    <path
                      d={`M-4 -4V${-132 + Math.abs(i - 2) * 39}M4 -9V${-121 + Math.abs(i - 2) * 39}`}
                      stroke={edge}
                      strokeDasharray="5 4"
                    />
                  </g>
                ))
              ) : (
                <g stroke={edge} fill="none" strokeWidth="4">
                  <path d="M-19 9L0 -48L19 9Z" fill={metal} />
                  <circle cy="-48" r="6" fill={accent} />
                  {[22, 38, 54].map((r) => (
                    <path
                      key={r}
                      d={`M${-r} ${-48 - r * 0.6}Q${-r * 1.5} -48 ${-r} ${-48 + r * 0.6}M${r} ${-48 - r * 0.6}Q${r * 1.5} -48 ${r} ${-48 + r * 0.6}`}
                    />
                  ))}
                </g>
              )}
              {pulse > 0 && !compact && (
                <g
                  key={pulse}
                  opacity={reduceMotion ? 0 : 1}
                  stroke={light ? '#007395' : 'white'}
                  fill="none"
                  strokeWidth="3"
                >
                  {reduceMotion && <set attributeName="opacity" to="1" dur=".65s" />}
                  {!reduceMotion && <animate attributeName="opacity" values="0;1;0" dur="1.25s" fill="freeze" />}
                  <g transform={tower ? 'translate(0 -34)' : pad ? 'translate(0 8)' : 'translate(0 -48)'}>
                    {tower ? (
                      <path d="M-46 0V-22M-23 -8V-49M0 -14V-80M23 0V-50M46 8V-12" strokeDasharray="7 3" />
                    ) : (
                      <ellipse rx="68" ry={pad ? 17 : 68} />
                    )}
                    {!reduceMotion && (
                      <animateTransform
                        attributeName="transform"
                        additive="sum"
                        type={tower ? 'translate' : 'scale'}
                        values={tower ? '0 30;0 -135' : '.3;2'}
                        dur="1.25s"
                        fill="freeze"
                      />
                    )}
                  </g>
                </g>
              )}
            </svg>
          </button>
        );
      })}
    </div>
  );
}
