import * as React from 'react';
import type { ThemeMascotRigProps, ThemeAuthPeekProps, ThemeSpotlightPeekProps } from '../types';

type Look = Pick<ThemeMascotRigProps, 'gazeX' | 'gazeY' | 'blinking' | 'happy' | 'reduceMotion'>;
const sides = [-1, 1];
const ink = '#241f2a';
const paint = (id: string, name: string) => 'url(#' + id + name + ')';

function Palette({ id }: { id: string }) {
  return <defs>
    {Object.entries({
      fur: ['#fffef6', '#fff9e9', '#ebdfcc', '#baaba1'],
      ink: ['#696261', '#39353c', '#231f29', '#14131c'],
      rose: ['#ff8e98', '#ffacaa', '#ffbdac', '#ffc4b1'],
      jade: ['#edff93', '#a5d74c', '#55a04a', '#206852'],
      gold: ['#fff9ad', '#ffd45b', '#ef943f', '#ab5626']
    }).map(([name, colors]) => <radialGradient key={name} id={id + name} cx="38%" cy="26%" r="78%">
      {colors.map((c, i) => <stop key={c} offset={[0, .48, .84, 1][i]} stopColor={c} stopOpacity={name === 'rose' ? [1, .8, .4, 0][i] : 1} />)}
    </radialGradient>)}
  </defs>
}

function Rock({ angle, x, y, dur = 1.6 }: { angle: number; x: number; y: number; dur?: number }) {
  return <animateTransform attributeName="transform" type="rotate" additive="sum" dur={dur + 's'} repeatCount="indefinite"
    values={[0, angle, 0, -angle, 0].map(a => [a, x, y].join(' ')).join(';')} />
}

function Sprig({ id }: { id: string }) {
  return <g fill={paint(id, 'jade')} stroke="#447d40" strokeWidth=".65">
    <path d="M0 0Q6-17 25-13Q18-1 0 0Q13-5 21 8Q7 10 0 0Q-12 12-19 4Q-11-5 0 0" />
    <path d="M-14 5L0 0L18-10M0 0L15 6" stroke="#efff99" fill="none" />
    <circle r="3.6" fill={paint(id, 'gold')} />
  </g>
}

function Head({ id, gazeX = 0, gazeY = 0, blinking, happy, reduceMotion, surprise, wag }: Look & {
  id: string; surprise?: boolean; wag?: boolean
}) {
  return <g data-part="head">
    <g data-part="ears">{sides.map(s => <g key={s} transform={`translate(${60 + s * 31} 24)`}>
      {wag && !reduceMotion && <Rock x={0} y={14} angle={18 * s} dur={.52} />}
      <circle r="16" fill={paint(id, 'ink')} />
      <circle r="10" cy="2" fill="#78615e" opacity=".55" />
      <path d="M-12-5Q-8-15 3-13Q-6-12-12-5" fill="#b8aba1" />
    </g>)}</g>
    <path d="M13 53C13 31 30 16 53 15L49 11Q57 10 62 14L68 10L67 15C92 16 106 33 107 54C112 76 88 85 60 85S7 76 13 53" fill={paint(id, 'fur')} stroke="#b3a28f" strokeWidth=".85" />
    <path d="M24 37Q33 20 55 19Q35 23 24 37" fill="white" />
    <g data-part="eyes">{sides.map(s => <g key={s} transform={`translate(${60 + s * 21} 50)`}>
      <ellipse rx="14" ry="17.5" transform={`rotate(${-s * 36})`} fill={paint(id, 'ink')} />
      <ellipse cx={s * 10} cy="16" rx="11" ry="6.5" fill={paint(id, 'rose')} />
      {blinking ? <path d="M-8 0Q0 6 8 0" stroke="#fff1dc" strokeWidth="2.1" fill="none" strokeLinecap="round" /> :
        <g transform={`translate(${-s * 2} 0)`}>
          <circle r={surprise ? 10 : 8.6} fill="#fffaf0" />
          <g data-part="pupils" transform={`translate(${2 * gazeX} ${1.9 * gazeY})`}>
            <circle r={surprise ? 5 : 6.8} fill="#18151d" />
            <path d="M-4 3Q0 6 4 3Q0 9-4 3" fill="#b88551" />
            <circle cx="-2" cy="-2.7" r="2.45" fill="white" /><circle cx="2.7" cy=".9" r="1.15" fill="white" />
          </g>
        </g>}
      {surprise && <path d="M-5-19q5-5 10 0" fill="none" stroke={ink} strokeWidth="2" strokeLinecap="round" />}
    </g>)}</g>
    <ellipse cx="60" cy="64" rx="14" ry="10" fill="#fff9e9" opacity=".8" />
    {happy ? <g><path d="M51 64Q60 67 69 64Q66 80 56 73Z" fill="#592936" />
      <path d="M55 70Q60 67 65 71Q60 77 55 70" fill="#ff9290" /></g> :
      surprise ? <ellipse cx="60" cy="69" rx="4" ry="5" fill="#672e37" /> :
        <path d="M52 65Q56 70 60 64Q64 70 68 65M60 64V61" stroke={ink} strokeWidth="1.7" strokeLinecap="round" fill="none" />}
    <path d="M54 58C54 54 66 54 66 58Q60 67 54 58" fill={paint(id, 'ink')} />
    <ellipse cx="58" cy="57" rx="2" ry=".8" fill="#c6bab2" />
  </g>
}

function Paw({ id, pads = false }: { id: string; pads?: boolean }) {
  return <g fill={paint(id, 'ink')}>
    <path d="M-12 1C-15-7-9-14-5-12Q0-17 5-12C12-13 15-4 12 4C10 16-11 16-12 1" />
    {pads ? <g fill="#df9990">
      <path d="M-6 4Q0-7 6 4Q8 9 0 7Q-8 9-6 4" />
      {[-6, 0, 6].map(x => <ellipse key={x} cx={x} cy={x ? -5 : -8} rx="2.1" ry="2.8" />)}
    </g> : <path d="M-5-11l1 5m9-5L4-6" stroke="#827476" strokeLinecap="round" />}
  </g>
}

export function PandaMascotRig({ state, facing, gazeX = 0, gazeY = 0, blinking, happy, size = 112, reduceMotion }: ThemeMascotRigProps) {
  const id = React.useId();
  const flip = facing === 'left' ? -1 : 1;
  const walk = state === 'walk', climb = state === 'climb', nap = state === 'sleep', sit = state === 'perch';
  const lift = state === 'dragged', bell = state === 'alert', hug = state === 'interact';
  const motion = !reduceMotion;
  const pace = walk ? .68 : climb ? .98 : lift ? 1.1 : nap ? 4 : 3.2;
  const black = paint(id, 'ink');
  return <svg width={size} height={size} viewBox="-16 -4 152 152" aria-hidden="true" style={{ overflow: 'visible', pointerEvents: 'none' }}>
    <Palette id={id} />
    <g transform={`translate(${flip < 0 ? 120 : 0} 0) scale(${flip} 1)`}>
      {!lift && !climb && <ellipse cx="60" cy="133" rx="43" ry="6" fill="#142a24" opacity=".17" />}
      {climb && <g fill={paint(id, 'jade')}><rect x="90" y="6" width="15" height="136" rx="6" />
        {[24, 71, 117].map(y => <rect key={y} x="88" y={y} width="19" height="5" rx="2" />)}</g>}
      <g transform={nap ? 'translate(-3 48) scale(1 .66)' : climb ? 'rotate(14 70 90)' : lift ? 'translate(0 -6)' : sit ? 'translate(0 12) scale(1 .93)' : undefined}>
        {motion && <Rock angle={walk ? 5 : lift ? 8 : climb ? 4 : 1.8} x={60} y={lift ? 16 : 115} dur={pace} />}
        <g data-part="tail"><circle cx="27" cy="108" r="12" fill={paint(id, 'fur')} /></g>
        <g data-part="body">
          {motion && <animateTransform attributeName="transform" type="translate" values="0 0;0 -3;0 0" dur={pace + 's'} repeatCount="indefinite" />}
          <path d="M30 78Q60 53 90 78C105 119 86 128 60 128S14 119 30 78" fill={black} />
          <path d="M31 97Q60 105 89 97C96 138 22 138 31 97" fill={paint(id, 'fur')} />
        </g>
        <g data-part="feet">{sides.map(s => <g key={s} transform={`translate(${60 + s * 23 + (climb ? 11 : 0)} ${walk ? 119 + s * 5 : lift ? 131 : sit ? 126 : 122}) rotate(${climb ? -50 : walk ? s * 32 : s * 18})`}>
          {motion && (walk || sit || lift || climb) && <Rock x={0} y={-18} angle={s * (sit ? 15 : 26)} dur={sit ? 1.55 : pace} />}
          <ellipse rx="12" ry="16" cy="-6" fill={black} /><Paw id={id} pads={sit || hug || lift} />
        </g>)}</g>
        <g transform={nap ? 'translate(-5 17) rotate(-11 60 60)' : climb ? 'translate(7 0)' : lift ? 'translate(0 6)' : undefined}>
          {motion && <animateTransform additive="sum" attributeName="transform" type="translate" values="0 0;0 -2.6;0 0" dur={pace + 's'} repeatCount="indefinite" />}
          <Head id={id} gazeX={flip * gazeX} gazeY={gazeY} blinking={nap || blinking} surprise={lift} happy={!lift && !nap && (happy || hug)} wag={hug} reduceMotion={reduceMotion} />
          <g transform="translate(57 85)"><Sprig id={id} /></g>
        </g>
        {hug && <g transform="translate(60 104) rotate(10) scale(1.2)" fill={paint(id, 'jade')} stroke="#507b33">
          <path d="M-14 13Q-14-7 0-25Q14-7 14 13Q0 21-14 13" />
          <path d="M-11-3L10 6M9-7L-12 7M14 4L-5 16" fill="none" stroke="#faf2a7" strokeWidth="3" />
        </g>}
        <g data-part="paws">{sides.map(s => {
          const raised = bell && s === 1;
          const x = climb ? (s > 0 ? 101 : 96) : hug ? 60 + s * 17 : 60 + s * (raised ? 51 : lift ? 39 : 32);
          const y = raised ? 57 : climb ? (s > 0 ? 68 : 99) : walk ? 95 - s * 9 : nap ? 114 : lift ? 111 : 98;
          return <g key={s}>
            {!hug && <path d={`M${climb ? 76 : 60 + s * 25} 88 Q${x} 94 ${x} ${y}`} stroke={black} strokeWidth="20" fill="none" />}
            <g transform={`translate(${x} ${y})`} >
              {motion && (raised || walk || climb || lift) && <Rock x={0} y={raised ? 22 : -12} angle={s * (raised ? 19 : 23)} dur={raised ? .45 : pace} />}
              {raised && <g fill={paint(id, 'gold')} stroke="#ac5a25">
                <circle cy="-15" r="5" /><path d="M-15-12Q-10-16-11-23C-10-42 10-42 11-23Q10-16 15-12Z" />
                <path d="M-11-18H11" stroke="#fff8aa" strokeWidth="3" />
              </g>}
              <Paw id={id} pads={lift || raised} />
            </g>
          </g>
        })}</g>
      </g>
      {(nap || hug) && [0, 1, 2].map(i => <g key={i} transform={`translate(${86 + i * 12} ${nap ? 64 - i * 13 : 31 - i * 12})`}>
        {motion && <><animateTransform attributeName="transform" additive="sum" type="translate" values="0 4;5 -20" begin={-i * .7 + 's'} dur="2.1s" repeatCount="indefinite" />
          <animate attributeName="opacity" values="0;1;0" begin={-i * .7 + 's'} dur="2.1s" repeatCount="indefinite" /></>}
        {nap ? <path d="M-4-5H4L-4 5H4" transform={`scale(${flip * (1 + i * .3)} ${1 + i * .3})`} stroke="#71b99f" strokeWidth="2.7" fill="none" /> :
          i === 1 ? <g transform="scale(.55)"><Sprig id={id} /></g> : <path d="M0 7C-17-4-5-11 0-5C6-11 16-4 0 7" fill="#ff797c" />}
      </g>)}
    </g>
  </svg>
}

function Peek({ mode, gazeX = 0, gazeY, reduceMotion, auth }: Look & { auth?: boolean; mode: ThemeAuthPeekProps['mode'] | ThemeSpotlightPeekProps['mood'] }) {
  const id = React.useId();
  const cheer = mode === 'happy', puzzled = mode === 'empty' || mode === 'confused';
  return <svg aria-hidden="true" viewBox={auth ? '-18 0 156 110' : '-18 0 156 85'} width={auth ? 176 : 140} style={{ pointerEvents: 'none', overflow: 'visible', display: 'block' }}>
    <Palette id={id} />
    {auth && <path d="M20 110Q22 64 60 64Q98 64 100 110" fill={paint(id, 'ink')} />}
    <g transform={puzzled ? 'rotate(-13 60 60)' : undefined}>
      {!reduceMotion && <animateTransform additive="sum" attributeName="transform" type="translate" values="0 0;0 -2;0 0" dur={mode === 'typing' ? '.5s' : '3s'} repeatCount="indefinite" />}
      <Head id={id} gazeX={gazeX} gazeY={gazeY} happy={cheer || mode === 'found'} wag={cheer || mode === 'found'} surprise={puzzled} reduceMotion={reduceMotion} />
      {auth && <g transform="translate(60 88)"><Sprig id={id} /></g>}
    </g>
    {sides.map(s => {
      const cover = mode === 'cover' || mode === 'peek';
      const peek = mode === 'peek' && s > 0;
      const x = cheer ? 60 + s * 54 : cover ? 60 + s * 21 + (peek ? 14 : 0) : 60 + s * 37;
      const y = cheer ? 39 : cover ? peek ? 67 : 50 : auth ? 102 : 80;
      return <g key={s}>
        {auth && <path d={`M${60 + s * 28} 97 Q${60 + s * 49} 94 ${x} ${y}`} fill="none" stroke={paint(id, 'ink')} strokeWidth="25" strokeLinecap="round" />}
        <g transform={`translate(${x} ${y}) rotate(${cover ? s * 32 : 0}) scale(${cover ? 1.48 : 1})`}>
          {cheer && !reduceMotion && <Rock x={0} y={21} angle={s * 14} dur={.6} />}
          <Paw id={id} pads={cheer} />
        </g>
      </g>
    })}
    {mode === 'empty' && <path d="M110 14c0-15 22-9 12 1l-6 6v3m0 8v.5" fill="none" stroke="#ecab42" strokeWidth="5" strokeLinecap="round" />}
    {mode === 'confused' && <path d="M102 7Q83 33 103 32Q118 30 102 7" fill="#80d5ed" stroke="white" strokeWidth="2" />}
  </svg>
}

export function PandaSpotlightPeek({ mood, ...look }: ThemeSpotlightPeekProps) {
  return <Peek mode={mood} {...look} />
}
export function PandaAuthPeek(props: ThemeAuthPeekProps) {
  return <Peek auth {...props} />
}
