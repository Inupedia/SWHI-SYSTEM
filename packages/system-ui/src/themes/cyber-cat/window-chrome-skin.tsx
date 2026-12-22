import * as React from 'react';
import type {
  ThemeWindowChromeSkinProps,
  ThemeTrafficLightProps,
  ThemeDockChromeProps,
  ThemeSpotlightAuraProps,
  ThemeWidgetFrameProps,
  ThemeMenubarEmblemProps,
  ThemeClickParticleProps,
} from '../types';

const ice = '#22d3ee',
  uv = '#c084fc';
const overlay: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none' };
const transparent: React.CSSProperties = { pointerEvents: 'none', display: 'block' };

function Corners({ color }: { color: string }) {
  return (
    <>
      {[0, 1, 2, 3].map((i) => (
        <svg
          key={i}
          width="32"
          height="32"
          viewBox="0 0 32 32"
          style={{
            position: 'absolute',
            left: i % 2 ? undefined : 0,
            right: i % 2 ? 0 : undefined,
            top: i < 2 ? 0 : undefined,
            bottom: i >= 2 ? 0 : undefined,
            transform: `scale(${i % 2 ? -1 : 1},${i < 2 ? 1 : -1})`,
          }}
        >
          <path d="M1 31V12L12 1H31M5 22V14L14 5H22" fill="none" stroke={color} strokeWidth="1.5" />
          <path d="M3 10L10 3H6L3 6ZM24 4H30V6H24Z" fill={color} />
        </svg>
      ))}
    </>
  );
}

export function CyberCatWindowChromeSkin({ focused, maximized, compact, reduceMotion }: ThemeWindowChromeSkinProps) {
  const id = React.useId();
  const color = focused ? ice : '#8596ad';
  const fold = maximized || compact;
  return (
    <div aria-hidden="true" style={{ ...overlay, opacity: focused ? 1 : 0.56 }}>
      <Corners color={color} />
      {!fold &&
        [0, 1].map((i) => (
          <svg
            key={i}
            viewBox="0 0 108 43"
            width="24%"
            height="43"
            style={{
              position: 'absolute',
              maxWidth: 108,
              top: -33,
              left: i ? undefined : '5%',
              right: i ? '5%' : undefined,
              transform: i ? 'scaleX(-1)' : undefined,
            }}
            preserveAspectRatio="xMinYMax meet"
          >
            <defs>
              <linearGradient id={id + i} x2=".2" y2="1">
                <stop stopColor="#bdcee4" />
                <stop offset=".28" stopColor="#475474" />
                <stop offset=".7" stopColor="#0b1021" />
                <stop offset="1" stopColor="#384865" />
              </linearGradient>
            </defs>
            <g fill={`url(#${id + i})`} stroke="#0b1329" strokeLinejoin="round">
              <path d="M1 34L7 24L9 4L15 1L54 30H94L105 34Z" />
              <path
                d="M12 29L15 9L41 29Z"
                fill="#0b1128"
                stroke={focused && i ? uv : color}
                strokeWidth="2"
                style={{ filter: focused ? `drop-shadow(0 0 3px ${color})` : undefined }}
              />
              <path d="M18 25L19 18L28 25Z" stroke="none" fill={color} />
              {[50, 62, 74].map((x) => (
                <g key={x} transform={`translate(${x} 0)`}>
                  <path d="M0 32L3 24H10L11 34L8 42H2Z" />
                  <path d="M3 34H8" stroke={color} strokeWidth="2" />
                </g>
              ))}
            </g>
          </svg>
        ))}
      <svg
        width="30%"
        height="10"
        viewBox="0 0 180 10"
        preserveAspectRatio="none"
        style={{ position: 'absolute', top: fold ? 0 : -4, left: '35%' }}
      >
        <path d="M0 1H180L169 9H11Z" fill="#121d33" stroke={color} />
        <path d="M14 5H166" stroke={color} strokeDasharray="5 3" strokeWidth="3" />
        {focused && !reduceMotion && (
          <path d="M14 5H166" stroke="white" strokeDasharray="21 131" strokeWidth="3">
            <animate attributeName="stroke-dashoffset" from="152" to="0" dur="2.4s" repeatCount="indefinite" />
          </path>
        )}
      </svg>
    </div>
  );
}

export function CyberCatTrafficLight({ kind, focused }: ThemeTrafficLightProps) {
  const color = focused ? { close: '#ff557d', minimize: '#ffce45', maximize: '#3deeb9' }[kind] : '#8596aa';
  return (
    <svg aria-hidden="true" viewBox="0 0 18 18" width="100%" height="100%" style={transparent}>
      <path d="M9 1L16 5V13L9 17L2 13V5Z" fill="#0e192e" stroke={color} strokeWidth="1.6" />
      <path d="M9 3L14 6V12L9 15L4 12V6Z" fill={color} />
      <path
        d={{ close: 'M7 7L11 11M11 7L7 11', minimize: 'M6 9H12', maximize: 'M7 11V7H11V11Z' }[kind]}
        stroke="#18243b"
        fill="none"
        strokeWidth="1.4"
      />
    </svg>
  );
}

export function CyberCatDockChrome({ position, reduceMotion }: ThemeDockChromeProps) {
  const bottom = position === 'bottom';
  return (
    <div aria-hidden="true" style={overlay}>
      {[0, 1].map((i) => (
        <svg
          key={i}
          width="50"
          height="50"
          viewBox="0 0 50 50"
          style={{
            position: 'absolute',
            left: bottom ? (i ? undefined : -12) : position === 'left' ? 0 : undefined,
            right: bottom ? (i ? -12 : undefined) : position === 'right' ? 0 : undefined,
            top: !bottom && !i ? -12 : undefined,
            bottom: bottom ? 0 : i ? -12 : undefined,
            transform: `rotate(${bottom ? 0 : position === 'left' ? 90 : -90}deg) scaleX(${i === Number(position === 'right') ? 1 : -1})`,
          }}
        >
          <path d="M2 8L18 21L22 36L48 46H18L8 34Z" fill="#17223a" stroke="#8492b3" />
          <path d="M6 17L14 25L17 37L30 43" stroke={ice} strokeWidth="3" fill="none">
            {!reduceMotion && <animate attributeName="opacity" values=".5;1;.5" dur="3s" repeatCount="indefinite" />}
          </path>
        </svg>
      ))}
    </div>
  );
}

export function CyberCatSpotlightAura({ reduceMotion }: ThemeSpotlightAuraProps) {
  return (
    <div
      aria-hidden="true"
      style={{ ...overlay, borderRadius: 'inherit', boxShadow: '0 0 22px #22d3ee42, inset 0 0 0 1px #22d3ee88' }}
    >
      <svg width="100%" height="100%" overflow="visible">
        {[ice, uv].map((color, i) => (
          <rect
            key={color}
            width="100%"
            height="100%"
            rx="16"
            fill="none"
            stroke={color}
            pathLength="100"
            strokeDasharray="17 33"
            strokeDashoffset={i * 25}
            strokeWidth="2"
          >
            {!reduceMotion && (
              <animate
                attributeName="stroke-dashoffset"
                from={i * 25}
                to={i * 25 - 100}
                dur="6s"
                repeatCount="indefinite"
              />
            )}
          </rect>
        ))}
      </svg>
    </div>
  );
}

export function CyberCatWidgetFrame({ petPerched, reduceMotion }: ThemeWidgetFrameProps) {
  return (
    <div aria-hidden="true" style={overlay}>
      <Corners color={petPerched ? ice : uv} />
      <svg width="42%" height="6" style={{ position: 'absolute', left: '29%', top: 0 }}>
        <path d="M0 2H900" stroke={petPerched ? ice : uv} strokeWidth="3" strokeDasharray="8 3">
          {petPerched && !reduceMotion && (
            <animate attributeName="stroke-dashoffset" from="11" to="0" dur=".6s" repeatCount="indefinite" />
          )}
        </path>
      </svg>
    </div>
  );
}

export function CyberCatMenubarEmblem({ size = 20 }: ThemeMenubarEmblemProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24" style={transparent}>
      <path d="M2 15L3 3L9 7H15L21 3L22 15L18 20H6Z" fill="#111a32" stroke={ice} strokeWidth="1.6" />
      <path d="M6 12L10 14M18 12L14 14" stroke={ice} strokeWidth="2.5" />
      <path d="M10 16H14L12 19Z" fill={uv} />
    </svg>
  );
}

export function CyberCatClickParticle({ size = 18 }: ThemeClickParticleProps) {
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox="0 0 20 20" style={transparent}>
      <path fill={ice} d="M10 1H16V5H12V9H16V12H12V16H8V19H5V14H8V11H4V8H8V5H10Z" />
      <path fill={uv} d="M1 3H5V7H1ZM15 14H19V18H15Z" />
    </svg>
  );
}
