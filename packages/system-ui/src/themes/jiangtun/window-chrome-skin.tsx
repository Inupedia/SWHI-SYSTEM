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

const layer: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none', overflow: 'visible' };
const glass = 'rgba(118,239,255,.68)';

function Crystal({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={id + 'wave'} x1="0" y1="0" x2=".3" y2="1">
        <stop stopColor="#ecffff" />
        <stop offset=".29" stopColor="#83f6ff" />
        <stop offset=".57" stopColor="#35cdf5" />
        <stop offset=".86" stopColor="#197bd1" />
        <stop offset="1" stopColor="#b1feff" />
      </linearGradient>
      <radialGradient id={id + 'dew'} cx=".46" cy=".42" r=".58">
        <stop stopColor="#ebffff" stopOpacity=".22" />
        <stop offset=".64" stopColor="#1dc8fd" stopOpacity=".44" />
        <stop offset=".85" stopColor="#338dd9" />
        <stop offset="1" stopColor="#deffff" />
      </radialGradient>
      <g id={id + 'orb'}>
        <circle r="6" fill={'url(#' + id + 'dew)'} stroke="#cbffff" strokeWidth=".7" />
        <path d="M-4-1Q-3-4 0-4M2 4L4 2" stroke="white" strokeLinecap="round" strokeWidth="1.5" fill="none" />
      </g>
    </defs>
  );
}

function Corner({
  side,
  bottom = false,
  active = false,
  width,
}: {
  side: 'left' | 'right';
  bottom?: boolean;
  active?: boolean;
  width: number;
}) {
  const id = React.useId();
  return (
    <svg
      viewBox="0 0 128 81"
      width={width}
      aria-hidden="true"
      style={{
        position: 'absolute',
        pointerEvents: 'none',
        [side]: -width * 0.14,
        [bottom ? 'bottom' : 'top']: -width * 0.31,
        transform: 'scale(' + (side === 'right' ? -1 : 1) + ',' + (bottom ? -1 : 1) + ')',
        overflow: 'visible',
      }}
    >
      <Crystal id={id} />
      <g fill={'url(#' + id + 'wave)'} stroke="#d4ffff" strokeWidth="1.2">
        {!bottom && <path d="M25 47C15 41 10 20 16 3C21 20 48 15 55 41Q34 32 25 47" />}
        <path d="M18 81C18 60-3 45 10 30C21 16 44 22 41 37C40 43 27 44 30 35C16 37 22 57 44 40Q59 26 79 35Q98 44 127 40Q94 48 67 43C40 40 28 72 21 60Z" />
        <path d="M10 46Q8 29 24 29Q11 34 17 53M37 50Q54 33 70 38Q49 40 37 50" fill="white" stroke="none" opacity=".78" />
        {!bottom && <path d="M18 13Q23 23 37 26L25 25Z" fill="white" />}
      </g>
      <g>
        {active && (
          <animateTransform
            attributeName="transform"
            type="translate"
            values="0 1;2 -5;0 1"
            dur="3.3s"
            repeatCount="indefinite"
          />
        )}
        <use href={'#' + id + 'orb'} x="55" y="24" />
        <use href={'#' + id + 'orb'} transform="translate(71 12) scale(.55)" />
        <use href={'#' + id + 'orb'} transform="translate(6 19) scale(.7)" />
      </g>
    </svg>
  );
}

function Pair({ width, bottom, active }: { width: number; bottom?: boolean; active?: boolean }) {
  return (
    <>
      {(['left', 'right'] as const).map((side) => (
        <Corner key={side} side={side} bottom={bottom} width={width} active={active} />
      ))}
    </>
  );
}

export function JiangtunWindowChromeSkin({ focused, maximized, compact, reduceMotion }: ThemeWindowChromeSkinProps) {
  const id = React.useId(),
    active = focused && !reduceMotion && !compact;
  return (
    <div
      aria-hidden="true"
      style={{
        ...layer,
        borderRadius: 'inherit',
        opacity: focused ? 1 : 0.46,
        boxShadow: 'inset 0 1px 0 ' + glass + ',inset 0 -1px 0 #46c7ef70',
        transition: reduceMotion ? 'none' : 'opacity .25s',
      }}
    >
      {!maximized && (
        <>
          <Pair width={compact ? 46 : 90} active={active} />
          <Pair width={compact ? 34 : 58} bottom />
          <svg
            viewBox="0 0 148 54"
            width={compact ? 76 : 130}
            style={{
              position: 'absolute',
              left: '50%',
              top: 0,
              transform: 'translate(-50%,-66%)',
              overflow: 'visible',
              pointerEvents: 'none',
            }}
          >
            <Crystal id={id} />
            <path d="M0 36Q37 29 74 35T148 36" fill="none" stroke={glass} strokeWidth="3" />
            {[-1, 1].map((s) => (
              <g key={s} transform={'translate(74 0) scale(' + s + ' 1)'}>
                <path d="M19 36C24 21 48 26 53 43C58 60 30 53 19 36" fill={'url(#' + id + 'wave)'} stroke="#b9faff" />
                <path d="M26 33Q39 29 47 41" stroke="white" strokeWidth="2.6" fill="none" strokeLinecap="round" />
                <g>
                  {active && (
                    <animateTransform
                      attributeName="transform"
                      type="translate"
                      values="0 4;0 -3;0 4"
                      dur={s === 1 ? '2s' : '2.9s'}
                      repeatCount="indefinite"
                    />
                  )}
                  <use href={'#' + id + 'orb'} transform="translate(11 18) scale(1.25)" />
                  <use href={'#' + id + 'orb'} transform="translate(29 7) scale(.6)" />
                </g>
              </g>
            ))}
          </svg>
        </>
      )}
    </div>
  );
}

export function JiangtunTrafficLight({ kind, focused }: ThemeTrafficLightProps) {
  const id = React.useId();
  const color = focused ? { close: '#ff526c', minimize: '#ffb42f', maximize: '#18d391' }[kind] : '#94adbc';
  return (
    <svg width="100%" height="100%" viewBox="0 0 16 16" aria-hidden="true" style={{ pointerEvents: 'none' }}>
      <defs>
        <radialGradient id={id} cx=".42" cy=".32" r=".72">
          <stop stopColor="white" />
          <stop offset=".43" stopColor={color} />
          <stop offset=".78" stopColor={color} />
          <stop offset="1" stopColor="#17446b" />
        </radialGradient>
      </defs>
      <circle cx="8" cy="8" r="7.4" fill={'url(#' + id + ')'} stroke={color} />
      <path d="M3 8Q4 3 9 3M8 13Q12 13 13 10" fill="none" stroke="white" strokeWidth="1.2" strokeLinecap="round" opacity=".82" />
    </svg>
  );
}

export function JiangtunDockChrome({ position, reduceMotion }: ThemeDockChromeProps) {
  return (
    <div aria-hidden="true" style={{ ...layer, borderRadius: 'inherit', boxShadow: 'inset 0 -2px 5px ' + glass }}>
      {position === 'bottom' ? (
        <Pair width={60} bottom active={!reduceMotion} />
      ) : (
        <>
          <Corner width={48} side={position} active={!reduceMotion} />
          <Corner width={48} side={position} bottom />
        </>
      )}
    </div>
  );
}

export function JiangtunSpotlightAura({ reduceMotion }: ThemeSpotlightAuraProps) {
  const id = React.useId();
  return (
    <div
      aria-hidden="true"
      style={{
        ...layer,
        inset: -4,
        borderRadius: 'inherit',
        boxShadow: '0 0 0 1px ' + glass + ',0 0 24px #38c4ff56,0 0 0 6px #82ebff26',
      }}
    >
      <svg width="100%" height="100%" style={layer}>
        <Crystal id={id} />
        {[7, 23, 69, 86, 97].map((x, i) => (
          <g key={x}>
            {!reduceMotion && (
              <animateTransform
                attributeName="transform"
                type="translate"
                values="0 2;4 -9;0 2"
                dur={2 + i * 0.47 + 's'}
                repeatCount="indefinite"
              />
            )}
            <use href={'#' + id + 'orb'} x={x + '%'} y={i % 2 ? '100%' : '0%'} />
          </g>
        ))}
      </svg>
    </div>
  );
}

export function JiangtunWidgetFrame({ petPerched, reduceMotion }: ThemeWidgetFrameProps) {
  return (
    <div aria-hidden="true" style={{ ...layer, borderRadius: 'inherit', boxShadow: 'inset 0 1px 2px ' + glass }}>
      <Pair width={38} bottom />
      {petPerched && <Pair width={50} active={!reduceMotion} />}
    </div>
  );
}

export function JiangtunMenubarEmblem({ size = 22 }: ThemeMenubarEmblemProps) {
  const id = React.useId();
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" style={{ pointerEvents: 'none' }}>
      <Crystal id={id} />
      <path d="M2 18C2 1 30 1 30 18S2 34 2 18M16 0Q9 8 16 7Q23 8 16 0" fill={'url(#' + id + 'wave)'} stroke="#1479b4" />
      <path d="M3 19Q7 23 12 20Q16 17 20 20Q25 23 29 19C27 32 5 32 3 19" fill="white" />
      <g fill="#07385e">
        <circle cx="9" cy="16" r="2.4" />
        <circle cx="23" cy="16" r="2.4" />
      </g>
      <path d="M11 21Q16 26 21 21" fill="none" stroke="#07385e" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

export function JiangtunClickParticle({ size = 28 }: ThemeClickParticleProps) {
  const id = React.useId();
  return (
    <svg
      width={size}
      height={size}
      viewBox="-20 -20 40 40"
      aria-hidden="true"
      style={{ pointerEvents: 'none', overflow: 'visible' }}
    >
      <Crystal id={id} />
      <circle r="12" stroke="#86efff" strokeWidth="2" fill="none">
        <animate attributeName="r" values="4;20" dur=".52s" fill="freeze" />
        <animate attributeName="opacity" values="1;0" dur=".52s" fill="freeze" />
      </circle>
      <use href={'#' + id + 'orb'} />
      <use href={'#' + id + 'orb'} transform="translate(10 -10) scale(.6)" />
      <use href={'#' + id + 'orb'} transform="translate(-10 6) scale(.44)" />
    </svg>
  );
}
