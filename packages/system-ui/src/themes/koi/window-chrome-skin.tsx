import * as React from 'react';
import type {
  ThemeWindowChromeSkinProps, ThemeTrafficLightProps, ThemeDockChromeProps,
  ThemeSpotlightAuraProps, ThemeWidgetFrameProps, ThemeMenubarEmblemProps, ThemeClickParticleProps,
} from '../types';

const gold='#ffdb85';
const layer:React.CSSProperties={position:'absolute',inset:0,pointerEvents:'none',overflow:'visible'};
const jewel=(id:string)=>`url(#${id})`;

function Metal({id,color='#c57520'}:{id:string;color?:string}) {
  return <defs>
    <radialGradient id={id} cx=".34" cy=".24" r=".79">
      <stop stopColor="#fff"/><stop offset=".26" stopColor="#fff0b1"/>
      <stop offset=".75" stopColor={color}/><stop offset="1" stopColor="#712e18"/>
    </radialGradient>
    <linearGradient id={id+'silk'} x2=".15" y2="1">
      <stop stopColor="#fff7c5"/><stop offset=".32" stopColor="#ffc959"/>
      <stop offset=".56" stopColor={color}/><stop offset="1" stopColor="#8e2023"/>
    </linearGradient>
  </defs>;
}

function Cloud({id}:{id:string}) {
  return <g stroke={gold} strokeWidth="1.25">
    <path d="M2 32Q-5 11 12 12C12-2 33-3 35 10C50 6 46 23 60 19Q53 31 30 27Q11 23 2 32Z" fill={jewel(id+'silk')}/>
    <path d="M5 26Q10 18 21 22C38 27 35 6 23 9C13 11 22 23 26 15M34 19Q40 24 49 22" fill="none"/>
  </g>;
}
function Ear({active}:{active:boolean}) {
  const id=React.useId();
  return <svg width="100%" height="100%" viewBox="0 0 104 58">
    <Metal id={id}/>
    <path d="M4 51C7 22 41 34 46 1Q53 11 47 20Q60 17 71 7Q67 26 47 30Q69 31 98 38C69 50 20 31 4 51Z"
      fill={jewel(id+'silk')} stroke={gold}/>
    <path d="M16 41Q38 30 46 9M24 40Q47 29 63 17M31 37Q70 37 89 39" stroke="#fff2c3" fill="none" strokeDasharray="14 3 2 3">
      {active&&<animate attributeName="stroke-dashoffset" from="44" to="0" dur="3.4s" repeatCount="indefinite"/>}
    </path>
    <g transform="translate(0 24)"><Cloud id={id}/></g>
    <circle cx="54" cy="31" r="5" fill={jewel(id)}/>
    <circle cx="62" cy="27" r="2" fill={gold}/>
  </svg>;
}
function Pendant({active}:{active:boolean}) {
  const id=React.useId();
  return <svg width="100%" height="100%" viewBox="0 0 78 92">
    <Metal id={id} color="#dc2626"/>
    <g transform="translate(6 33) scale(1 -1)"><Cloud id={id}/></g>
    <g transform="translate(15 25)"><g stroke={gold}>
      {active&&<animateTransform attributeName="transform" type="rotate" values="-6;6;-6" dur="4s" repeatCount="indefinite"/>}
      <path d="M0 0V32M-3 33L-6 59H6L3 33Z" fill="#c5281d"/>
      <circle cy="17" r="10" fill="#168b78"/><circle cy="17" r="5" fill="#97dfb1"/>
      <circle cy="32" r="4" fill={jewel(id)}/><path d="M0 36V60M-2 37L-3 57"/>
    </g></g>
  </svg>;
}
export function KoiWindowChromeSkin({focused,maximized,compact,reduceMotion}:ThemeWindowChromeSkinProps) {
  const id=React.useId(), active=focused&&!reduceMotion&&!maximized&&!compact;
  const width=compact?58:98;
  return <div aria-hidden="true" style={{...layer,opacity:focused?1:.53,filter:focused?undefined:'saturate(.52)'}}>
    <div style={{...layer,borderRadius:'inherit',boxShadow:'inset 0 0 0 1px #dbac5c88'}}/>
    {!maximized&&[false,true].map(right=><React.Fragment key={String(right)}>
      <div style={{...layer,inset:undefined,[right?'right':'left']:-width*.08,top:-width*.4,width,height:width*.56,transform:right?'scaleX(-1)':undefined}}>
        <Ear active={active}/>
      </div>
      <div style={{position:'absolute',[right?'right':'left']:-width*.19,bottom:-width*.51,width:width*.65,height:width*.76,transform:right?'scaleX(-1)':undefined}}>
        <Pendant active={active}/>
      </div>
    </React.Fragment>)}
    <svg viewBox="0 0 200 26" width={maximized?72:compact?104:186} style={{position:'absolute',left:'50%',top:maximized?0:-12,transform:'translateX(-50%)'}}>
      <Metal id={id}/>
      {[0,1].map(i=><g key={i} transform={i?'translate(200 0) scale(-1 1)':undefined}>
        <path d="M1 13Q55 15 72 6Q88 0 96 14Q85 7 75 12T1 13" fill={jewel(id+'silk')}/>
        <path d="M32 15Q68 7 81 16T97 13" stroke={gold} fill="none"/>
      </g>)}
      <circle cx="100" cy="12" r="7" stroke={gold} fill={jewel(id)}>
        {active&&<animate attributeName="cy" values="12;9;12" dur="3s" repeatCount="indefinite"/>}
      </circle>
    </svg>
  </div>;
}
export function KoiTrafficLight({kind,focused}:ThemeTrafficLightProps) {
  const id=React.useId(), color={close:'#ee4229',minimize:'#f6ad21',maximize:'#1eae85'}[kind];
  return <svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 20 20" style={{pointerEvents:'none'}}>
    <Metal id={id} color={focused?color:'#99958b'}/>
    <circle cx="10" cy="10" r="9" fill={jewel(id)} stroke={focused?gold:'#cbc6be'}/>
    <path d="M5 13Q11 19 16 10" stroke="white" opacity=".65" fill="none"/>
  </svg>;
}
export function KoiDockChrome({position,reduceMotion}:ThemeDockChromeProps) {
  const id=React.useId();
  return <div style={{...layer,borderRadius:'inherit',boxShadow:'inset 0 -2px 3px #e5b865aa'}} aria-hidden="true">
    {[false,true].map(end=><svg key={String(end)} viewBox="0 0 64 36" width="48" style={{
      position:'absolute', ...(position==='bottom'?{bottom:-4,[end?'right':'left']:-6}:{[position]:-12,[end?'bottom':'top']:-1}),
      transform:`rotate(${position==='bottom'?0:position==='left'?90:-90}deg) scaleX(${end?-1:1})`}}>
      <defs><linearGradient id={id+Number(end)+'silk'} x2="0" y2="1">
        <stop stopColor="#c2f2d8"/><stop offset="1" stopColor="#087560"/>
      </linearGradient></defs>
      <Cloud id={id+Number(end)}/>
      <circle cx="44" cy="10" r="3" fill={gold}>{!reduceMotion&&<animate attributeName="cy" values="10;5;10" dur="4s" repeatCount="indefinite"/>}</circle>
    </svg>)}
  </div>;
}
export function KoiSpotlightAura({reduceMotion}:ThemeSpotlightAuraProps) {
  const id=React.useId();
  return <svg aria-hidden="true" width="100%" height="100%" style={{...layer,filter:'drop-shadow(0 0 5px #efac47)'}}>
    <defs><linearGradient id={id}>
      {['#103e42',gold,'#fff9ce','#c57831','#124547'].map((color,i)=><stop key={color} offset={i/4} stopColor={color}/>)}
    </linearGradient></defs>
    <rect width="100%" height="100%" rx="20" fill="none" stroke={jewel(id)} strokeWidth="3"/>
    <rect width="100%" height="100%" rx="20" fill="none" stroke="#fff9cc" strokeWidth="2" strokeDasharray="36 5 3 122">
      {!reduceMotion&&<animate attributeName="stroke-dashoffset" from="166" to="0" dur="4s" repeatCount="indefinite"/>}
    </rect>
  </svg>;
}
export function KoiWidgetFrame({petPerched,reduceMotion}:ThemeWidgetFrameProps) {
  return <div style={{...layer,borderRadius:'inherit',boxShadow:'inset 0 0 0 1px #e2b65c88'}} aria-hidden="true">
    <div style={{position:'absolute',right:-4,top:-24,width:66,height:36}}><Ear active={!!petPerched&&!reduceMotion}/></div>
    <div style={{position:'absolute',left:-9,bottom:-32,width:48,height:56}}><Pendant active={!reduceMotion}/></div>
  </div>;
}
export function KoiMenubarEmblem({size=20}:ThemeMenubarEmblemProps) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 32 32" style={{pointerEvents:'none'}}>
    <rect x="1" y="1" width="30" height="30" rx="8" fill="#be241e" stroke={gold}/>
    <path fill="#fff1c6" d="M7 24Q12 16 6 12C6 4 22 4 24 13Q26 20 16 21L24 25Q15 28 13 21Z"/>
    <path fill="#dc2626" d="M7 13Q16 13 16 7Q26 13 18 17Q12 14 7 18Z"/>
    <circle cx="11" cy="10" r="1.6" fill="#3a1814"/><circle cx="24" cy="6" r="2" fill={gold}/>
  </svg>;
}
export function KoiClickParticle({size=32}:ThemeClickParticleProps) {
  return <svg aria-hidden="true" width={size} height={size} viewBox="-20 -20 40 40" style={{pointerEvents:'none'}}>
    {[9,15].map(r=><circle key={r} r={r} fill="none" stroke={gold} opacity=".72"/>)}
    <path d="M0-10Q1-1 8 0Q1 1 0 10Q-1 1-8 0Q-1-1 0-10" fill="#ffcd55"/>
    {[0,72,144,216,288].map(a=><circle key={a} transform={`rotate(${a})`} cy="-17" r="2" fill={gold}/>)}
  </svg>;
}
