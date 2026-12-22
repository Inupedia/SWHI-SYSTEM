import * as React from 'react';
import type { ThemeMascotRigProps, ThemeSpotlightPeekProps, ThemeAuthPeekProps } from '../types';

const sides = [-1, 1];
const ink = '#512d28';

function Loop({ values, speed = 1.6, turn = false }: { values: string; speed?: number; turn?: boolean }) {
  return <animateTransform attributeName="transform" type={turn ? 'rotate' : 'translate'}
    values={values} dur={speed} repeatCount="indefinite" additive="sum" />;
}

export function Mitt({ x, y, angle = 0, scale = 1, pad = false }: {
  x: number; y: number; angle?: number; scale?: number; pad?: boolean;
}) {
  return <g transform={`translate(${x} ${y}) rotate(${angle}) scale(${scale})`}>
    <path fill="#ffe4bd" stroke="#a55b35" strokeWidth="1.6"
      d="M-12 1Q-13-8-6-9Q-1-15 5-10Q12-10 12 0C14 15-12 16-12 1Z"/>
    <path fill="#fffdf2" d="M-11 0Q-11-8-6-8Q-1-14 5-9Q11-9 11-1C12 10-10 11-11 0"/>
    {pad ? <g fill="#f78d84">
      <path d="M-6 4Q-1-7 5 2Q9 8 0 7Q-7 9-6 4"/>
      {[-6,0,6].map(i => <circle key={i} cx={i} cy={i ? -3 : -6} r="2.3"/>)}
    </g> : <path d="M-5-9l2 5M5-9L4-5" stroke="#d59d72" fill="none" strokeLinecap="round"/>}
  </g>;
}

type Face = {
  x?: number; y?: number; closed?: boolean; joy?: boolean; tongue?: boolean;
  surprise?: boolean; twitch?: boolean; raised?: boolean; grin?: boolean; sly?: boolean; wink?: boolean;
};

export function ShibaHead({ x=0, y=0, closed, joy, tongue, surprise, twitch, raised, grin, sly, wink }: Face) {
  const id = React.useId();
  const paint = (name: string) => `url(#${id}${name})`;
  return <g data-part="head" strokeLinejoin="round" strokeLinecap="round">
    <defs>
      {[['fur','#ffe69b','#ffae46','#dc6728'],['milk','#fffef2','#fff5d8','#ffd69b'],
        ['ear','#ffdbb3','#ff9c82','#c85541'],['eye','#955236','#492524','#27171d']].map(([name,a,b,c]) =>
        <radialGradient id={id+name} key={name} cx="44%" cy="25%" r="78%">
          <stop stopColor={a}/><stop offset=".58" stopColor={b}/><stop offset="1" stopColor={c}/>
        </radialGradient>)}
      <radialGradient id={id+'pink'}><stop stopColor="#ff8176"/><stop offset="1" stopColor="#ff8671" stopOpacity="0"/></radialGradient>
    </defs>
    {sides.map(s => <g key={s} transform={`scale(${s} 1)`} data-part="ear">
      <g transform={raised ? 'rotate(-9 25 -17)' : 'rotate(4 25 -17)'}>
        {twitch && <Loop turn values="-7 25 -17;9 25 -17;-7 25 -17" speed={.38}/>}
        <path fill={paint('fur')} stroke="#a45125" strokeWidth="2"
          d="M10-25Q20-44 33-49C40-52 44-21 36-9Z"/>
        <path fill={paint('ear')} d="M18-24Q25-38 33-43Q39-32 34-14Z"/>
        <path fill="#ffe3ac" d="M19-22l3-9 3 7 5-6-1 7 6-3-4 10"/>
        <path stroke="#fff1b2" strokeWidth="2" d="M23-39q6-6 10-7"/>
      </g>
    </g>)}
    <path fill={paint('fur')} stroke="#a45125" strokeWidth="2"
      d="M-40-1Q-37-29-9-31L-12-35Q-5-35 0-32L6-36 5-32Q36-31 40-2L44 4 41 5 45 10 41 11C35 39-34 43-41 11L-45 10-41 5-44 4Z"/>
    <path fill={paint('milk')} d="M-41 6Q-32-3-19 8Q-12 11-8 4Q0-2 8 4Q13 11 20 8Q33-3 41 6L38 8 42 10C34 37-34 41-42 10L-38 8Z"/>
    {sides.map(s => <g key={s} transform={`translate(${17*s} 0)`} data-part="eye">
      <ellipse cy={surprise || (sly && s===1) ? -19 : -13} rx="6" ry="3.6" fill="#fff4cc" transform={`rotate(${s*13})`}/>
      <ellipse cx={s*11} cy="10" rx="12" ry="7" fill={paint('pink')}/>
      <path stroke="#fffae4" strokeWidth="1.4" d={`M${s*10} 8l-1 3m5-3-1 3`}/>
      {closed || joy || (wink && s===1) ?
        <path d={closed ? 'M-6 0Q0 6 6 0' : 'M-6 2Q0-7 6 2'} fill="none" stroke={ink} strokeWidth="3"/> :
        <g transform={sly ? 'scale(1 .68)' : undefined}>
          <ellipse rx={surprise ? 8 : 6.8} ry="8" fill="white"/>
          <g data-part="pupil" transform={`translate(${sly ? 2 : x*2} ${y*1.8})`}>
            <ellipse rx={surprise ? 4 : 5.6} ry={surprise ? 5 : 6.9} fill={paint('eye')}/>
            <circle cx="-1.6" cy="-3" r="2" fill="white"/><circle cx="2" cy="3" r="1" fill="#ffc98d"/>
          </g>
        </g>}
    </g>)}
    <path fill={ink} d="M-6 9C-8 4 8 4 6 9Q0 17-6 9"/>
    <ellipse cx="-2" cy="8" rx="2.4" ry="1" fill="#b88970"/>
    {grin ? <g><path d="M-13 14Q0 18 13 14Q0 35-13 14Z" fill="white" stroke={ink} strokeWidth="2"/>
      <path d="M-5 16v6M2 16v8M8 16v4" stroke="#eac7a6"/></g> :
      surprise ? <ellipse cy="20" rx="4" ry="5" fill={ink}/> :
      <g>
        {tongue && <g><path d="M-8 16Q0 11 8 16Q8 29 0 28Q-7 28-8 16" fill={ink}/>
          <path d="M-6 21Q0 17 6 21C6 32-5 32-6 21" fill="#ff8993"/><path d="M0 21v3" stroke="#dc5165"/></g>}
        <path d={sly ? 'M0 12Q6 20 14 11M0 12Q-3 17-8 16' : 'M0 12Q-5 20-11 14M0 12Q5 20 11 14'}
          stroke={ink} strokeWidth="2.2" fill="none"/>
      </g>}
  </g>;
}

function Tail({ still, fast }: { still: boolean; fast?: boolean }) {
  return <g data-part="tail">
    {!still && <Loop turn values="-14 0 0;16 0 0;-14 0 0" speed={fast ? .38 : .86}/>}
    <path fill="#ffae47" stroke="#a55025" strokeWidth="2" d="M0 5C-45 0-39-45-13-40C6-38 4-11-13-14Q-23-16-17-25Q-31-13 1-9Z"/>
    <path fill="#fff2ca" d="M-31-20Q-32-40-14-39C4-37 2-12-13-15Q-21-16-17-23Q-13-18-10-24Q-9-32-22-28L-21-32Z"/>
  </g>;
}

function Scarf() {
  return <g fill="#e84032" stroke="#a52f29" strokeWidth="1.6">
    <path d="M-21-3L-42 1-34 7-39 15-15 8Z"/>
    <path d="M-26-4Q0 4 25-5L21 6 3 20Q0 23-3 20L-23 7Z"/>
    {[-16,-8,0,8,16].map(i => <circle key={i} cx={i} cy={i%16 ? 9 : 4} r="2" fill="white" stroke="none"/>)}
    <circle cy="15" r="2" fill="white" stroke="none"/>
  </g>;
}

function Question() {
  return <path d="M-6 0C-6-11 12-9 6 0L0 6V9M0 16v.5" stroke="#e97929" strokeLinecap="round" strokeWidth="5" fill="none"/>;
}

export function ShibaMascotRig({ state, facing, gazeX=0, gazeY=0, blinking, happy, size=116, reduceMotion }: ThemeMascotRigProps) {
  const id = React.useId();
  const dir = facing==='left' ? -1 : 1;
  const walk=state==='walk', climb=state==='climb', nap=state==='sleep', rest=state==='perch';
  const lift=state==='dragged', play=state==='interact', warn=state==='alert';
  const low = nap || rest;
  return <svg width={size} height={size} viewBox="0 0 160 160" aria-hidden="true" style={{pointerEvents:'none'}}>
    <defs><linearGradient id={id} x2="0" y2="1"><stop stopColor="#ffd572"/><stop offset="1" stopColor="#e67c2e"/></linearGradient></defs>
    <g transform={`translate(80 0) scale(${dir} 1)`}>
      {!lift && !climb && <ellipse cy="145" rx="56" ry="8" fill="#803c1f" opacity=".16"/>}
      <g>
        {!reduceMotion && !nap && <Loop values={lift ? '-4 0;4 0;-4 0' : walk || climb ? '0 0;0 -5;0 0' : '0 0;0 -2;0 0'} speed={walk ? .23 : climb ? .36 : lift ? .8 : 2.2}/>}
        {!nap && <g transform={rest ? 'translate(-32 129)' : 'translate(-27 112)'}><Tail still={!!reduceMotion} fast={walk || play}/></g>}
        <g data-part="body" transform={low ? 'translate(-10 121) scale(1.42 .73)' : 'translate(-6 105)'}>
          {!reduceMotion && (state==='idle' || nap) && <animateTransform attributeName="transform" additive="sum"
            type="scale" values="1 1;1.035 1.05;1 1" dur={nap ? 3.4 : 2.2} repeatCount="indefinite"/>}
          <ellipse rx="34" ry="33" fill={`url(#${id})`} stroke="#ae5729" strokeWidth="2"/>
          <ellipse cx="7" cy="4" rx="20" ry="26" fill="#fff0cc"/>
        </g>
        {!nap && sides.map(s => <g key={s} transform={`translate(${s*22-6+(walk&&reduceMotion?s*9:0)} ${lift ? 142 : walk&&reduceMotion ? 132+s*6 : 136})`}>
          {!reduceMotion && (walk || climb || lift) && <Loop speed={walk ? .46 : .72} values={`${s*9} ${s*6-5};${-s*9} ${-s*6-5};${s*9} ${s*6-5}`}/>}
          <path d="M-9-17L-10 1H10L9-17" fill="#ed8d36"/>
          <Mitt x={0} y={0} angle={178} pad={lift}/>
        </g>)}
        {!nap && <g transform={rest ? 'translate(11 109)' : 'translate(6 85)'}><Scarf/></g>}
        <g transform={nap ? 'translate(16 110) rotate(16)' : rest ? 'translate(12 84)' : 'translate(7 60)'}>
          <ShibaHead x={dir*gazeX} y={gazeY} closed={nap || blinking} joy={happy || play} surprise={lift}
            tongue={rest || (happy && !play)} raised={warn || lift} twitch={warn && !reduceMotion}/>
          {play && <g transform="translate(0 20) rotate(-9)">
            <ellipse rx="32" ry="9" fill="#d74418" stroke="#9d3719" strokeWidth="2"/>
            <ellipse cy="-3" rx="31" ry="7" fill="#ff8626"/><ellipse cy="-3" rx="24" ry="4" fill="none" stroke="#ffe78d" strokeWidth="2"/>
          </g>}
        </g>
        {warn && <g transform={`translate(9 111) scale(${dir} 1)`}>
          <path fill="#fffae3" stroke="#ac5b30" strokeWidth="2" d="M-22-11C-32-26-50-9-38 0C-48 14-30 23-22 11H22C34 25 49 9 38 0C50-13 30-25 22-11Z"/>
          <path fill="none" stroke="#cd4c23" strokeWidth="3" d="M-10-6h6V5h-6ZM0-7h12M6-7V7M0 0h12M-1 7h14"/>
        </g>}
        {!nap && sides.map(s => <g key={s} data-part="paw" transform={`translate(${s*(climb ? 51 : rest ? 19 : 30)+5} ${climb ? 73+(reduceMotion?s*21:0) : rest ? 137 : warn ? 119 : walk&&reduceMotion ? 111-s*8 : 111})`}>
          {!reduceMotion && (walk || climb || lift) && <Loop speed={walk ? .46 : .72}
            values={climb ? `0 ${s*26};0 ${-s*26};0 ${s*26}` : `${-s*10} 6;${s*10} -6;${-s*10} 6`}/>}
          {climb && <path d={`M0 0L${-s*25} 34`} stroke="#f99f39" strokeWidth="16"/>}
          <Mitt x={0} y={0} angle={climb || lift ? 0 : 180} pad={lift || climb}/>
        </g>)}
        {nap && <g transform="translate(-2 141) rotate(-35) scale(1.6 1.2)"><Tail still/></g>}
      </g>
      {nap && <g transform={`translate(-28 60) scale(${dir} 1)`} fill="none" stroke="#a56542" strokeWidth="4" strokeLinejoin="round">
        {!reduceMotion && <Loop values="0 0;0 -9;0 0" speed={3}/>}
        <path d="M0 0h8L0 9h8M-16-16h12L-16-3h12M-39-38h17L-39-21h17"/>
      </g>}
      {play && [-60,-43,57,67,39].map((i,k) => <g key={i} transform={`translate(${i} ${24+k*19})`}>
        {!reduceMotion && <Loop values="0 8;0 -15;0 8" speed={.75+k*.15}/>}
        <path fill="#ffdb51" stroke="#ed841d" d="M0-10Q1-1 9 0Q1 2 0 10Q-2 1-9 0Q-1-2 0-10"/>
      </g>)}
    </g>
  </svg>;
}

function Peek({ auth, mode, x=0, y=0, still }: {
  auth?: boolean; mode: ThemeAuthPeekProps['mode'] | ThemeSpotlightPeekProps['mood']; x?: number; y?: number; still?: boolean;
}) {
  const ask=mode==='empty'||mode==='confused', yay=mode==='happy'||mode==='found';
  return <svg width={auth ? 164 : 130} height={auth ? 116 : 86} viewBox={auth ? '-82 -60 164 116' : '-65 -54 130 86'}
    aria-hidden="true" style={{pointerEvents:'none',overflow:'visible',display:'block'}}>
    {auth && <g>
      <g transform="translate(-28 48)"><Tail still={!!still || !yay} fast/></g>
      <path d="M-34 56Q-31 6 0 9Q31 6 34 56" fill="#f69a3a"/>
      <path d="M-18 56Q0 7 18 56" fill="#fff2d8"/>
      <g transform="translate(0 25)"><Scarf/></g>
    </g>}
    <g transform={`rotate(${ask ? 13 : auth && mode==='idle' ? -8 : x*3})`}>
      {!still && <Loop values="0 1;0 -1;0 1" speed={mode==='typing' ? .55 : 2.5}/>}
      <ShibaHead x={x} y={y} raised={ask} twitch={yay && !still} tongue={yay || ask} joy={mode==='happy'} closed={mode==='cover'}/>
    </g>
    {ask && <g transform="translate(57 -34)"><Question/></g>}
    {sides.map(s => {
      const cover=mode==='cover'||(mode==='peek' && s===-1);
      const wave=mode==='happy';
      return <g key={s} transform={`translate(${s*(cover ? 17 : wave ? 48 : 32)} ${cover ? 0 : wave ? 8 : auth ? 44 : 24})`}>
        {wave && !still && <Loop turn values="-18 0 30;18 0 30;-18 0 30" speed={.52}/>}
        {auth && <path d={`M0 0L${-s*(wave ? 26 : 5)} ${cover || wave ? 38 : 5}`} stroke="#fff4da" strokeWidth="21" strokeLinecap="round"/>}
        <Mitt x={0} y={0} scale={cover ? 1.36 : 1.1} angle={s*12} pad={wave}/>
      </g>;
    })}
  </svg>;
}

export function ShibaSpotlightPeek({ gazeX, gazeY, mood, reduceMotion }: ThemeSpotlightPeekProps) {
  return <Peek mode={mood} x={gazeX} y={gazeY} still={reduceMotion}/>;
}

export function ShibaAuthPeek({ mode, gazeX, reduceMotion }: ThemeAuthPeekProps) {
  return <Peek auth mode={mode} x={gazeX} still={reduceMotion}/>;
}
