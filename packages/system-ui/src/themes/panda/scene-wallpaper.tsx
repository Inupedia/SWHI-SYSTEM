import * as React from 'react';
import type { SceneAnchorDefinition, ThemeSceneWallpaperProps } from '../types';

export const PANDA_SCENE_ANCHORS = [
  { id: 'bamboo-grove', label: '翠竹林', xPct: .16, yPct: .68, actionLabel: '摇竹落叶' },
  { id: 'bamboo-shoot', label: '嫩竹笋', xPct: .80, yPct: .74, actionLabel: '啃嫩竹笋' },
  { id: 'tea-stone', label: '青石茶席', xPct: .52, yPct: .80, actionLabel: '青石小憩' },
] as const satisfies readonly SceneAnchorDefinition[];

const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const leaf = 'M0 0Q15-16 48-8Q24-7 0 0';
function Branch({ color }: { color: string }) {
  return <g fill={color}>
    <path d="M0 0Q22-33 99-38Q35-29 0 0" />
    {range(9).map(i => <path key={i} d={leaf} transform={`translate(${20 + i * 9} ${-17 - i * 4 + i * i * .21}) rotate(${i % 2 ? 49 - i * 2 : -66 + i * 6}) scale(${1.45 - i * .08} 1.6)`} />)}
  </g>
}

export function PandaSceneWallpaper({ resolvedTheme, parallaxX = 0, parallaxY = 0, reduceMotion, compact, anchorPulses, onAnchorInteract }: ThemeSceneWallpaperProps) {
  const id = React.useId();
  const night = resolvedTheme === 'dark';
  const move = !reduceMotion && !compact;
  const dx = move ? parallaxX * 9 : 0, dy = move ? parallaxY * 5 : 0;
  const fill = (name: string) => 'url(#' + id + name + ')';
  const pulse = (i: number) => {
    const anchor = PANDA_SCENE_ANCHORS[i];
    return anchor ? (anchorPulses[anchor.id] ?? 0) : 0;
  };
  const leaves = night ? '#174a50' : '#438352';
  const light = night ? '#99e6cb' : '#faffbf';
  const gradients = {
    sky: night ? ['#09152f', '#1a405e', '#6d9695'] : ['#bbdfd5', '#fff9df', '#d2e6bc'],
    soil: night ? ['#345e64', '#123841', '#061e2a'] : ['#dfeab0', '#99c17c', '#37795b'],
    pole: night ? ['#091f30', '#337070', '#0b2d37'] : ['#437143', '#bcda71', '#35754e'],
    rock: night ? ['#85aba4', '#365664', '#192d3c'] : ['#eeeaca', '#9eafa0', '#526f68'],
    tip: night ? ['#9fc962', '#509258', '#215447'] : ['#fbf999', '#a6d54b', '#548540']
  };
  return <div style={{ position: 'absolute', inset: 0, overflow: 'hidden', pointerEvents: 'none' }}>
    <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 1200 800" preserveAspectRatio="none">
      <defs>
        {Object.entries(gradients).map(([name, colors]) => <linearGradient key={name} id={id + name} x2={name === 'pole' ? 1 : 0} y2={name === 'pole' ? 0 : 1}>
          {colors.map((c, i) => <stop key={i} offset={i * .5} stopColor={c} />)}
        </linearGradient>)}
        <radialGradient id={id + 'haze'}><stop stopColor={light} /><stop offset="1" stopColor={light} stopOpacity="0" /></radialGradient>
        <g id={id + 'stem'}>
          {range(7).map(i => <g key={i} transform={`translate(0 ${-i * 114})`}>
            <path d="M-12 0Q-9-62-12-115H12Q8-50 12 0" fill={fill('pole')} />
            <path d="M-5-7Q-3-54-5-110" stroke={light} strokeOpacity=".29" strokeWidth="2" />
            <path d="M-14-4Q0-1 14-4L13 1Q0 5-13 1Z" fill={leaves} />
            <path d="M-13-4Q0-1 13-4" fill="none" stroke={light} opacity=".65" />
            {i > 0 && <g transform={`scale(${i % 2 ? -1 : 1} 1) rotate(${i * 12 - 42})`}><Branch color={leaves} /></g>}
          </g>)}
        </g>
        <g id={id + 'stone'}>
          <ellipse cy="9" rx="66" ry="13" fill="#102e2c" opacity=".32" />
          <path d="M-62 6L-47-18Q-15-30 36-21L60-6L63 6Q1 28-62 6" fill={fill('rock')} />
          <path d="M-47-18Q-4-31 36-21L50-12Q-15 0-47-18" fill={light} opacity=".28" />
          <path d="M-30-12l12 5-5 8 8 10M-23 1l-15 1" stroke="#264f4c" fill="none" opacity=".43" />
        </g>
      </defs>
      <path d="M0 0H1200V800H0Z" fill={fill('sky')} />
      {night && range(66).map(i => <circle key={i} cx={(i * 137) % 1200} cy={(i * i * 19) % 378} r={i % 3 * .55 + .4} fill="#d4fff7" opacity=".72" />)}
      <circle cx="797" cy="145" r="187" fill={fill('haze')} opacity=".6" />
      <g transform={`translate(${dx * .3} ${dy * .3})`}>
        {[0, 1, 2].map(i => <g key={i} transform={`translate(${i % 2 ? 1210 : -10} ${i * 69}) scale(${i % 2 ? -1 : 1} 1)`}>
          <path d="M-10 407L186 247L254 275L323 220Q358 200 394 263L421 277L539 394L653 326L694 343L865 223L917 238L995 171L1250 364V590H-10Z" fill={night ? '#102840' : '#649c8a'} opacity={.15 + i * .13} />
          <ellipse cx="602" cy="398" rx="655" ry="88" fill={fill('haze')} opacity={night ? .09 : .54} />
        </g>)}
      </g>
      {range(compact ? 12 : 32).map(i => <use key={i} href={'#' + id + 'stem'} opacity={.09 + (i % 5) * .028} transform={`translate(${(i * 173) % 1200} 555) rotate(${i % 9 - 4}) scale(.46 ${.36 + (i % 7) * .08})`} />)}
      <path d="M0 413Q440 552 730 481T1200 408V800H0Z" fill={fill('soil')} />
      {range(10).map(i => <use key={i} href={'#' + id + 'stone'} transform={`translate(${565 + Math.sin(i * .8) * 84} ${492 + i * 14 + i * i * 2.4}) scale(${.29 + i * .105})`} />)}
      <g transform={`translate(${dx} ${dy})`}>
        {[35, 114, 302, 963, 1082, 1174, 1240].map((x, i) => <use key={x} href={'#' + id + 'stem'} transform={`translate(${x} ${492 + i % 3 * 42}) rotate(${[12, -8, -13, 16, 5, -9, -13][i]}) scale(${.76 + i % 3 * .33})`} opacity={.56 + i % 3 * .18} />)}
        {!night && <g fill="#fffcd0" opacity=".23"><path d="M725-20H865L374 690H96Z" /><path d="M896-20H923L520 650H425Z" /></g>}
        <g transform={`translate(${192 - dx} ${566 - dy})`} key={pulse(0)}>
          {move && pulse(0) > 0 && <animateTransform additive="sum" attributeName="transform" type="rotate" values="0;-6;5;-3;2;0" dur="1.2s" />}
          <use href={'#' + id + 'stem'} transform="rotate(-5) scale(1.6 1.1)" />
          <g transform="translate(0 -32) scale(1.35)"><Branch color={leaves} /></g>
          {pulse(0) > 0 && range(9).map(i => <g key={i} transform={`translate(${i * 24 - 76} -15)`}>
            {move && <animateTransform attributeName="transform" additive="sum" type="translate" values={`-55 ${-300 - i * 24};30 -130;0 10`} dur={1.4 + i * .12 + 's'} />}
            <path transform={`rotate(${i * 39}) scale(.68)`} fill={light} d={leaf} />
          </g>)}
        </g>
      </g>
      <g transform="translate(960 621)">
        <ellipse rx="58" ry="12" fill="#153c30" opacity=".4" />
        {[-1, 1, 0].map(s => <g key={s} transform={`translate(${s * 28} 0) rotate(${s * 24}) scale(${s ? .62 : 1})`}>
          <g key={pulse(1)}>
            {pulse(1) > 0 && move && <animateTransform attributeName="transform" type="scale" values="1 .42;1 1.26;1 1" dur=".85s" />}
            <path d="M-25 0Q-22-47 4-84Q25-42 25 0Q0 12-25 0" fill={fill('tip')} />
            {range(3).map(i => <path key={i} transform={`translate(0 ${-i * 18}) scale(${1 - i * .2})`} d="M-25 0L-28-34Q-2-12 25-5L25 0Q0 11-25 0M25 0L28-32L-8 2" fill={fill('tip')} stroke={light} strokeWidth="1.4" />)}
            {pulse(1) > 0 && <g transform="translate(2 -69) scale(.45)"><Branch color={light} /></g>}
          </g>
        </g>)}
      </g>
      <g transform="translate(624 650)">
        <use href={'#' + id + 'stone'} transform="scale(1.46 1.25)" />
        <path d="M-19-53H19Q17-20 0-23Q-17-20-19-53" fill={fill('pole')} stroke={light} />
        <ellipse cy="-53" rx="19" ry="5" fill="#813f21" stroke="#fdebb9" strokeWidth="3" />
        {pulse(2) > 0 && <g key={pulse(2)}>{[-1, 0, 1].map(s => <g key={s} transform={`translate(${s * 11} -58)`}>
          {move && <><animateTransform attributeName="transform" additive="sum" type="translate" values="0 0;6 -34" dur={2 + s * .3 + 's'} /><animate attributeName="opacity" values="0;1;0" dur={2 + s * .3 + 's'} fill="freeze" /></>}
          <path d="M0 0C18-18-18-23 0-46" fill="none" stroke="#fffbea" strokeWidth="4" strokeLinecap="round" opacity=".8" />
        </g>)}</g>}
      </g>
      {range(compact ? 10 : 28).map(i => <g key={i} transform={`translate(${i * 137 % 1200} ${827 + i * i % 66}) rotate(${-60 + i % 5 * 9}) scale(${i * 137 % 1200 < 285 || i * 137 % 1200 > 1020 ? 1.65 : .78})`}><Branch color={i % 2 ? leaves : night ? '#092b33' : '#235f48'} /></g>)}
      {night && range(compact ? 10 : 39).map(i => <g key={i} transform={`translate(${i * 317 % 1200} ${405 + i * i * 23 % 355})`}>
        {move && <animate attributeName="opacity" values=".16;1;.16" dur={2 + i % 5 + 's'} repeatCount="indefinite" />}
        <circle r="15" fill={fill('haze')} /><circle r="2.1" fill="#fffdb1" />
      </g>)}
    </svg>
    {night && <div style={{ position: 'absolute', left: '66.42%', top: '18.125%', width: '7%', aspectRatio: '1', transform: 'translate(-50%,-50%)', borderRadius: '50%', background: 'radial-gradient(circle at 40% 35%, #fffef2, #ddf7ef 68%, #adcbde)', boxShadow: '0 0 38px #d2ffee88' }} />}
    {!compact && onAnchorInteract && PANDA_SCENE_ANCHORS.map(a => <button key={a.id} type="button" aria-label={a.label + ' · ' + a.actionLabel}
      style={{ position: 'absolute', pointerEvents: 'auto', cursor: 'pointer', left: a.xPct * 100 + '%', top: a.yPct * 100 + '%', transform: 'translate(-50%,-50%)', width: '10%', height: '12%', minWidth: 38, minHeight: 38, border: 0, background: 'transparent' }}
      onClick={e => {
        e.stopPropagation();
        const b = e.currentTarget.getBoundingClientRect();
        onAnchorInteract(a, e.detail ? e.clientX : b.left + b.width / 2, e.detail ? e.clientY : b.top + b.height / 2);
      }} />)}
  </div>
}
