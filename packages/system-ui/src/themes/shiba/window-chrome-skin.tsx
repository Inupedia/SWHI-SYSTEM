import * as React from 'react';
import type {
  ThemeWindowChromeSkinProps, ThemeTrafficLightProps, ThemeDockChromeProps, ThemeSpotlightAuraProps,
  ThemeWidgetFrameProps, ThemeMenubarEmblemProps, ThemeClickParticleProps,
} from '../types';
import { Mitt } from './mascot-rig.js';

const layer:React.CSSProperties={position:'absolute',inset:0,pointerEvents:'none',borderRadius:'inherit'};
const sides=['left','right'] as const;

function Bone() {
  return <g strokeLinejoin="round">
    <path fill="#fff4d7" stroke="white" strokeWidth="5" d="M-11-5C-17-15-28-6-21 0C-27 7-16 14-11 5H11C18 14 27 7 21 0C28-7 17-15 11-5Z"/>
    <path fill="none" stroke="#cd8548" strokeWidth="1.5" d="M-11-5C-17-15-28-6-21 0C-27 7-16 14-11 5H11C18 14 27 7 21 0C28-7 17-15 11-5Z"/>
    <path d="M0 4Q-9-2-3-3L0-1Q5-6 5 0Z" fill="#f36a50"/>
  </g>;
}

export function ShibaWindowChromeSkin({ focused,maximized,compact,reduceMotion }:ThemeWindowChromeSkinProps) {
  const id=React.useId();
  const width=compact?36:60;
  return <div aria-hidden="true" style={{...layer,boxShadow:focused?'inset 0 0 0 1px #ffba6399':'inset 0 0 0 1px #e2a37255',opacity:focused?1:.72}}>
    {!maximized && sides.map((side,i)=><React.Fragment key={side}>
      <svg width={width} height={width*.7} viewBox="0 0 60 42" style={{position:'absolute',[side]:8,top:-width*.64,overflow:'visible'}}>
        <defs>
          <linearGradient id={id+side} x1=".1" y1="0" x2=".55" y2="1">
            <stop stopColor="#ffedab"/><stop offset=".5" stopColor="#ffab42"/><stop offset="1" stopColor="#dc6726"/>
          </linearGradient>
          <radialGradient id={id+side+'p'} cy=".8" r=".76">
            <stop stopColor="#ffe5bf"/><stop offset="1" stopColor="#e66e5e"/>
          </radialGradient>
        </defs>
        <g transform={i?'translate(60 0) scale(-1 1)':undefined}>
          <g transform={focused?'rotate(0 26 38)':'translate(8 17) rotate(-36 26 38) scale(1 .55)'}>
            {focused&&!reduceMotion&&<animateTransform attributeName="transform" type="rotate"
              values="0 26 38;0 26 38;-8 26 38;4 26 38;0 26 38" keyTimes="0;.8;.87;.94;1" dur={i?4.7:4.1} repeatCount="indefinite"/>}
            <path d="M4 39Q-1-4 12 1Q38 10 55 39Z" fill={`url(#${id+side})`} stroke="#af592a" strokeWidth="2"/>
            <path d="M11 35Q6 3 14 10Q34 21 44 36Z" fill={`url(#${id+side}p)`}/>
            <path d="M11 36L10 27 17 32 20 24 26 32 30 29 41 37" fill="#fff0c3"/>
            <path d="M7 17Q6 1 14 6L24 12" stroke="#fff4b9" strokeWidth="3" strokeLinecap="round" fill="none"/>
          </g>
        </g>
      </svg>
      {!compact && <svg width="46" height="36" viewBox="-30 -22 60 44" style={{position:'absolute',[side]:-5,bottom:-5,transform:`rotate(${i?-28:28}deg)`}}><Bone/></svg>}
    </React.Fragment>)}
    {!maximized && <svg width={compact?70:118} height={compact?21:36} viewBox="-60 -18 120 36"
      style={{position:'absolute',left:'50%',top:compact?-13:-23,transform:'translateX(-50%)'}}>
      <path d="M-23 1Q0 5 23 1L2 17Q0 18-2 17Z" fill="#ed4938" stroke="#ba3829"/>
      {[-10,0,10].map(x=><circle key={x} cx={x} cy={x?6:11} r="2" fill="#fff9dd"/>)}
      <Mitt x={-32} y={3} angle={170}/><Mitt x={32} y={3} angle={190}/>
      {!focused && <path d="M44-3h7l-7 7h7M51-14h8l-8 8h8" stroke="#ab6e43" fill="none" strokeWidth="2"/>}
    </svg>}
  </div>;
}

export function ShibaTrafficLight({kind,focused}:ThemeTrafficLightProps) {
  const id=React.useId();
  const color=focused?{close:'#ee5936',minimize:'#f3a022',maximize:'#78ad51'}[kind]:'#b5a79c';
  return <svg width="100%" height="100%" viewBox="-12 -12 24 24" aria-hidden="true" style={{pointerEvents:'none'}}>
    <defs><radialGradient id={id} cx=".36" cy=".22" r=".8"><stop stopColor="#fff3c9"/><stop offset=".78" stopColor={color}/></radialGradient></defs>
    <circle r="11" fill={`url(#${id})`} stroke={color}/>
    <g fill="#fff9df"><path d="M-6 5Q0-7 6 5Q7 9 0 7Q-7 9-6 5"/>
      {[-5,0,5].map(i=><ellipse key={i} cx={i} cy={i?-3:-6} rx="2" ry="2.6"/>)}
    </g>
  </svg>;
}

export function ShibaDockChrome({position}:ThemeDockChromeProps) {
  const vertical=position!=='bottom';
  return <div aria-hidden="true" style={{...layer,boxShadow:'inset 0 -3px 0 #cf783544'}}>
    {[0,1].map(i=><svg key={i} width="46" height="32" viewBox="-32 -22 64 44"
      style={{position:'absolute',...(vertical?{[position]:-9,[i?'bottom':'top']:-4}:{bottom:-8,[i?'right':'left']:-7}),
        transform:`rotate(${(vertical?90:0)+(i?-13:13)}deg)`}}>
      <rect x="-31" y="-15" width="62" height="30" rx="11" fill="#efab5d" stroke="#ae5f2c" strokeWidth="2"/>
      {[-11,-6,5,10].map(y=><path key={y} d={`M-27 ${y}q14-4 26 0t27 0`} stroke="#c37036" fill="none"/>)}
      <Bone/>
    </svg>)}
  </div>;
}

function Flower({x,y}:{x:number;y:number}) {
  return <g transform={`translate(${x} ${y})`}>
    {[0,72,144,216,288].map(a=><ellipse key={a} cy="-6" rx="4" ry="6" transform={`rotate(${a})`} fill="#ffe594" stroke="#f7a13e"/>)}
    <circle r="4" fill="#ef762f"/>
  </g>;
}

export function ShibaSpotlightAura({reduceMotion}:ThemeSpotlightAuraProps) {
  return <div aria-hidden="true" style={{...layer,boxShadow:'0 0 24px #ffbd6866,0 4px 56px #ff962b44'}}>
    {sides.map((side,i)=><svg key={side} width="38" height="68" viewBox="-19 -34 38 68"
      style={{position:'absolute',[side]:-22,top:i?'55%':'8%'}}>
      {!reduceMotion&&<animateTransform attributeName="transform" type="translate" values="0 0;0 -4;0 0" dur="3s" repeatCount="indefinite"/>}
      <Flower x={0} y={0}/><path fill="#ffad42" d="M-7-15Q-16-27-6-26Q0-26-7-15M7 16Q17 24 9 28Q1 28 7 16"/>
    </svg>)}
  </div>;
}

export function ShibaWidgetFrame({petPerched,reduceMotion}:ThemeWidgetFrameProps) {
  return <div aria-hidden="true" style={{...layer,border:'1px dashed #e79a536e',boxShadow:petPerched?'0 -5px 18px #ffae4555':undefined}}>
    <svg width="44" height="32" viewBox="-22 -16 44 32" style={{position:'absolute',bottom:-7,right:-9}}>
      {petPerched&&!reduceMotion&&<animateTransform attributeName="transform" type="rotate" values="-6;6;-6" dur="2s" repeatCount="indefinite"/>}
      <path d="M-21 9Q-17-5 2 1Q-6 14-21 9" fill="#92b866"/><Flower x={7} y={0}/>
    </svg>
  </div>;
}

export function ShibaMenubarEmblem({size=18}:ThemeMenubarEmblemProps) {
  return <svg width={size} height={size} viewBox="0 0 32 32" fill="currentColor" aria-hidden="true" style={{pointerEvents:'none'}}>
    <path fillRule="evenodd" d="M3 15Q1-5 7 3L12 8Q16 7 20 8L25 3Q31-5 29 15L31 21Q29 30 16 30Q3 30 1 21ZM5 20Q6 27 16 28Q26 27 27 20Q20 23 16 19Q12 23 5 20M8 15a2 2 0 1 0 4 0a2 2 0 1 0-4 0M20 15a2 2 0 1 0 4 0a2 2 0 1 0-4 0"/>
    <path d="M13 20H19Q16 27 13 20"/>
  </svg>;
}

export function ShibaClickParticle({size=22}:ThemeClickParticleProps) {
  return <svg width={size} height={size} viewBox="-20 -20 40 40" style={{pointerEvents:'none'}} aria-hidden="true">
    <Flower x={-5} y={5}/><path fill="#fff594" stroke="#ff9829" d="M10-19Q11-10 19-9Q11-8 10 1Q9-8 1-9Q9-10 10-19"/>
  </svg>;
}
