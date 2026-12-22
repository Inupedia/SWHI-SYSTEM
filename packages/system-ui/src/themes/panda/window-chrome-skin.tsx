import * as React from 'react';
import type {
  ThemeWindowChromeSkinProps, ThemeTrafficLightProps, ThemeDockChromeProps,
  ThemeSpotlightAuraProps, ThemeWidgetFrameProps, ThemeMenubarEmblemProps, ThemeClickParticleProps
} from '../types';

const layer: React.CSSProperties = { position: 'absolute', inset: 0, pointerEvents: 'none', borderRadius: 'inherit' };
const ink = '#25222b';
const bamboo = 'M2 21Q10 2 30 3Q22 19 2 21';
function Ear({ sleep }: { sleep: boolean }) {
  const id = React.useId();
  return <>
    <defs><radialGradient id={id} cx=".37" cy=".25" r=".76">
      <stop stopColor="#736961" /><stop offset=".54" stopColor="#38343c" /><stop offset="1" stopColor="#171621" />
    </radialGradient></defs>
    <g transform={sleep ? 'rotate(-23 27 30) translate(-2 6)' : undefined}>
      <path d="M8 34C-5 21 4 1 20 2Q40 3 38 24Q18 22 8 34" fill={'url(#' + id + ')'} stroke="#191820" />
      <path d="M10 27C3 11 25 2 30 21Q18 20 10 27" fill="#907c73" opacity=".72" />
      <path d="M7 13Q10 4 21 5" stroke="#b4a597" fill="none" strokeLinecap="round" />
    </g>
  </>
}
function Joint() {
  return <g stroke="#356b48" strokeWidth=".65">
    <path d="M3 1H9V19Q9 24 14 24H34V30H12Q3 30 3 20Z" fill="#83b85e" />
    <path d="M5 2V19Q5 27 14 27H33" stroke="#d7f595" strokeWidth="1.7" fill="none" />
    <path d="M2 10H10M18 23V31M30 23V31" strokeWidth="2" />
    <path d="M6 26Q9 7 23 5Q19 20 6 26Q21 13 30 19Q20 25 6 26" fill="#55a96a" />
    <path d="M7 25L19 10" stroke="#dafa97" />
  </g>
}
const ends = [false, true];
const mirror = (right: boolean) => right ? 'scaleX(-1)' : undefined;
function Corners({ size }: { size: number }) {
  return ends.map(right => <svg key={String(right)} viewBox="0 0 36 32" width={size} height={size}
    style={{ position: 'absolute', bottom: -2, [right ? 'right' : 'left']: -2, transform: mirror(right) }}><Joint /></svg>)
}

export function PandaWindowChromeSkin({ focused, maximized, compact, reduceMotion }: ThemeWindowChromeSkinProps) {
  const id = React.useId();
  const w = compact ? 31 : 48;
  return <div aria-hidden="true" style={{ ...layer, opacity: focused ? 1 : .76 }}>
    {!maximized && <>
      {ends.map(right => <svg key={String(right)} width={w} height={w} viewBox="0 0 48 48"
        style={{ position: 'absolute', top: -w * .52, [right ? 'right' : 'left']: -w * .16, transform: mirror(right), overflow: 'visible' }}>
        <Ear sleep={!focused} />
        {!focused && right && <g stroke="#c6ece7" fill="#ccfcff" fillOpacity=".45">
          {!reduceMotion && <animateTransform attributeName="transform" type="translate" values="0 2;0 -5;0 2" dur="3s" repeatCount="indefinite" />}
          <circle cx="35" cy="9" r="5" /><circle cx="44" cy="-1" r="7" /><circle cx="42" cy="-4" r="1.5" fill="white" />
        </g>}
      </svg>)}
      <svg width={w * 1.55} height={w * .56} viewBox="0 0 80 30" style={{ position: 'absolute', left: '56%', top: -w * .32, overflow: 'visible' }}>
        <defs><radialGradient id={id} cy=".27" r=".78"><stop stopColor="#685f60" /><stop offset="1" stopColor="#191720" /></radialGradient></defs>
        {[14, 62].map(x => <g key={x} transform={`translate(${x} 16)`}>
          {focused && !reduceMotion && <animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;0 -3;0 0;0 0" dur="3s" begin={x === 14 ? '0s' : '-.37s'} repeatCount="indefinite" />}
          <path d="M-13 0C-14-17 15-18 14 0Q13 11 6 9Q0 15-6 9Q-14 10-13 0" fill={'url(#' + id + ')'} />
          <path d="M-6 8L-5 2M6 8L5 2" stroke="#12121b" strokeWidth="1.7" strokeLinecap="round" />
          <path d="M-9-4Q-6-8-1-8" stroke="#a89b90" fill="none" />
        </g>)}
      </svg>
    </>}
    <Corners size={maximized || compact ? 18 : 33} />
  </div>
}

export function PandaTrafficLight({ kind, focused }: ThemeTrafficLightProps) {
  const id = React.useId();
  const color = focused ? { close: '#f45d60', minimize: '#f9b82f', maximize: '#50bf73' }[kind] : '#a6a6a5';
  return <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 24 24" style={{ pointerEvents: 'none' }}>
    <defs><radialGradient id={id} cx=".36" cy=".26" r=".82">
      <stop stopColor="white" /><stop offset=".43" stopColor={color} /><stop offset="1" stopColor={color} />
    </radialGradient></defs>
    <g fill={'url(#' + id + ')'} stroke="#322419" strokeOpacity=".3">
      {kind === 'maximize' ? <path d="M2 20Q0 2 22 2Q23 23 2 20" /> : <>
        <path d="M3 17Q12 1 21 17Q23 24 12 21Q1 24 3 17" />
        {[4, 12, 20].map(x => <ellipse key={x} cx={x} cy={x === 12 ? 4 : 7} rx="3" ry="3.6" />)}
      </>}
    </g>
    <path d={kind === 'close' ? 'M10 14l4 4m0-4-4 4' : kind === 'minimize' ? 'M9 16h6' : 'M8 12h9m-4-4v9'} stroke="#452d22" opacity=".68" strokeWidth="2" strokeLinecap="round" />
  </svg>
}

export function PandaDockChrome({ position }: ThemeDockChromeProps) {
  const row = position === 'bottom';
  return <div aria-hidden="true" style={layer}>{ends.map(end => <svg key={String(end)} width="26" height="36" viewBox="0 0 36 52"
    style={{
      position: 'absolute', ...(row ? { [end ? 'right' : 'left']: -6, bottom: -2, transform: mirror(end) } :
        { [end ? 'bottom' : 'top']: -9, [position]: 0, transform: `rotate(${position === 'left' ? 90 : -90}deg) scaleX(${end === (position === 'left') ? -1 : 1})` })
    }}>
    <g transform="scale(.67)"><Ear sleep={false} /></g><g transform="translate(0 19)"><Joint /></g>
  </svg>)}</div>
}

export function PandaSpotlightAura({ reduceMotion }: ThemeSpotlightAuraProps) {
  return <div aria-hidden="true" style={{ ...layer, boxShadow: '0 0 0 1px #b4f8bc99,0 0 25px #62d88b63,0 0 65px #7dc79736' }}>
    {Array.from({ length: 10 }, (_, i) => <svg key={i} viewBox="0 0 32 24" width={14 + i % 3 * 6} height="22"
      style={{ position: 'absolute', left: i < 8 ? (i % 4 * 29 + 5) + '%' : i === 8 ? -19 : '99%', top: i < 4 ? -16 : i < 8 ? '98%' : '42%', overflow: 'visible' }}>
      <g transform={`rotate(${i * 73} 16 12)`}>
        {!reduceMotion && <animateTransform attributeName="transform" type="translate" additive="sum" values="0 -4;3 4;0 -4" dur={3 + i % 4 + 's'} repeatCount="indefinite" />}
        <path d={bamboo} fill={i % 2 ? '#7eca83' : '#b5ea85'} /><path d="M3 20L26 5" stroke="#fffcca" />
      </g>
    </svg>)}
  </div>
}

export function PandaWidgetFrame({ petPerched }: ThemeWidgetFrameProps) {
  return <div aria-hidden="true" style={{ ...layer, boxShadow: petPerched ? 'inset 0 3px 7px #d2ffabbb,0 -4px 13px #a3e88555' : undefined }}>
    <Corners size={23} />
    <div style={{ ...layer, transform: 'scaleY(-1)' }}><Corners size={17} /></div>
  </div>
}

export function PandaMenubarEmblem({ size = 18 }: ThemeMenubarEmblemProps) {
  return <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true" fill={ink} style={{ pointerEvents: 'none' }}>
    <circle cx="6" cy="8" r="6" /><circle cx="26" cy="8" r="6" />
    <path d="M1 19C2-2 30-2 31 19C32 34 0 34 1 19" fill="#fff9e8" stroke={ink} strokeWidth="1.4" />
    {[9, 23].map(x => <g key={x}><ellipse cx={x} cy="17" rx="4.3" ry="5.6" transform={`rotate(${x === 9 ? 32 : -32} ${x} 17)`} /><circle cx={x} cy="16" r="1.6" fill="white" /></g>)}
    <path d="M13 21Q16 19 19 21Q16 26 13 21" />
  </svg>
}

export function PandaClickParticle({ size = 32 }: ThemeClickParticleProps) {
  return <svg width={size} height={size} viewBox="-32 -32 64 64" aria-hidden="true" style={{ pointerEvents: 'none', overflow: 'visible' }}>
    {[0, 60, 120, 180, 240, 300].map(a => <g key={a} transform={`rotate(${a})`}>
      <g><animateTransform attributeName="transform" type="translate" values="0 0;18 -4;24 1" dur=".62s" fill="freeze" />
        <animate attributeName="opacity" values="1;1;0" dur=".62s" fill="freeze" />
        <path d="M0 0Q4-9 16-4Q9 4 0 0" fill={a % 120 ? '#67ba65' : '#c0e864'} stroke="#418b55" strokeWidth=".7" />
        <path d="M0 0L12-4" stroke="#fcffc5" />
      </g>
    </g>)}
  </svg>
}
