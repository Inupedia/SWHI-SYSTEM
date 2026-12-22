import * as React from 'react';
import type { ThemeMascotRigProps, ThemeAuthPeekProps, ThemeSpotlightPeekProps } from '../types';

const gold = '#ffdc83';
const ink = '#30171c';
const url = (id: string) => `url(#${id})`;

function Silk({ id }: { id: string }) {
  return <defs>
    <radialGradient id={id+'red'} cx=".35" cy=".18" r=".83">
      <stop stopColor="#ff9764"/><stop offset=".39" stopColor="#dc2626"/>
      <stop offset=".68" stopColor="#a41220"/><stop offset=".7" stopColor="#fffbea"/>
      <stop offset="1" stopColor="#e9ac7b"/>
    </radialGradient>
    <linearGradient id={id+'fin'} x2=".3" y2="1">
      <stop stopColor="#fffbe1"/><stop offset=".42" stopColor="#ffce61" stopOpacity=".83"/>
      <stop offset=".8" stopColor="#ef6025" stopOpacity=".68"/><stop offset="1" stopColor="#9c1620"/>
    </linearGradient>
    <radialGradient id={id+'gem'} cx=".33" cy=".23" r=".78">
      <stop stopColor="white"/><stop offset=".36" stopColor="#ffe693"/>
      <stop offset=".84" stopColor="#c77518"/><stop offset="1" stopColor="#fff4be"/>
    </radialGradient>
    <g id={id+'wing'} stroke={gold} strokeWidth=".85">
      <path fill={url(id+'fin')} d="M0 0C-16-19-32 0-47-19Q-46-6-37-4L-43-4Q-35 5-28 4L-32 7Q-16 12 0 0Z"/>
      <path fill="none" strokeWidth=".55" d="M-2 0Q-24-8-42-13M-4 0Q-24-3-39-7M-6 1Q-28 2-36-2M-8 2L-27 5"/>
    </g>
  </defs>;
}

function startMotion(element: SVGElement | null) {
  if (element && 'beginElement' in element) (element as SVGAnimationElement).beginElement();
}

function Swing({values,dur=2.4,move=false,once=false}:{
  values:string;dur?:number;move?:boolean;once?:boolean
}) {
  return <animateTransform key={values} ref={startMotion} begin="indefinite" attributeName="transform" type={move?'translate':'rotate'}
    dur={dur+'s'} values={values} repeatCount={once?1:'indefinite'} />;
}

function Bubbles({id,active,x,y}:{id:string;active:boolean;x:number;y:number}) {
  return <g transform={`translate(${x} ${y})`}>
    {[4,2,3].map((r,i)=><g key={i} transform={`translate(${i%2*8} ${-i*10})`}>
      <circle r={r} fill={url(id+'gem')} fillOpacity=".42" stroke={gold} strokeWidth=".8">
        {active && <animate attributeName="cy" values="2;-7;2" dur={2+i*.42+'s'} repeatCount="indefinite"/>}
      </circle>
    </g>)}
  </g>;
}

function Blessing({id,active}:{id:string;active:boolean}) {
  return <g fill={url(id+'gem')} stroke={gold} strokeWidth=".6">
    {Array.from({length:16},(_,i)=><g key={i} transform={`rotate(${i*22.5})`}>
      <g>{active && <Swing values="0 26;0 -6;0 0" move dur={1+i%4*.18}/>}
        {i%2 ? <path d="M0-44Q-9-52 1-55Q6-50 0-44"/> : <path d="M0-60L1-54 5-53 1-52 0-46-1-52-5-53-1-54Z"/>}
      </g>
    </g>)}
  </g>;
}

type FaceProps = {
  id:string; dx:number;dy:number;closed?:boolean; smile?:boolean;
  startled?:boolean;active:boolean; confused?:boolean;pearl?:boolean;
};
function Face({id,dx,dy,closed,smile,startled,active,confused,pearl}:FaceProps) {
  return <g data-layer="head">
    <path fill={url(id+'red')} stroke="#a13a24" d="M-31 2C-32-33 21-40 30-7C43 33-32 37-31 2Z"/>
    <path fill="#fff5dd" d="M-30 0Q-26-12-18-12C-7-11-13 0 0 1S10-16 23-12Q30-10 31 2C33 31-31 34-30 0"/>
    <path d="M-23-16Q-14-26-4-24Q-15-21-23-16" fill="#ffd9ac"/>
    <path d="M-11-10C-16-16-8-20-5-16C-1-26 10-21 7-16Q16-17 11-11L4-10C-3-10-4-17 1-17Q6-16 2-14M-10-10Q-2-11-3-7L-7-5"
      fill="none" stroke={gold} strokeWidth="1.65" strokeLinecap="round"/>
    {[-1,1].map(s=><g key={s} transform={`translate(${s*16} 2)`}>
      <ellipse cy="9" rx="6" ry="2.8" fill="#ff8e71" opacity=".66"/>
      <g data-layer="eyes">
        {closed ? <path d={smile?'M-6 3Q0-6 6 3':'M-6 0Q0 7 6 0'} stroke={ink} strokeWidth="2" strokeLinecap="round" fill="none"/> :
        <g>
          <circle r={startled?10:8} fill="white" stroke="#df9a33" strokeWidth="1.4"/>
          <g data-layer="pupils" transform={`translate(${dx*2.4} ${dy*2.2})`}>
            <circle r={startled?4.6:5.7} fill={ink}/>
            <path d="M-4 2Q0 7 4 2Q0 4-4 2" fill="#ed9426"/>
            <circle cx="-2" cy="-2" r="1.9" fill="white"/><circle cx="2" r=".85" fill="white"/>
          </g>
        </g>}
      </g>
      <g data-layer="whiskers" transform={`scale(${s} 1) translate(-12 10) rotate(${confused?s*24:0})`}>
        <g>{active && <Swing values="-4;7;-4"/>}
          <path d="M0 0C17 14 28-10 34-1S26 8 30 3" stroke="#d38427" strokeWidth="1.4" fill="none"/>
          <circle cx="30" cy="3" r="1.5" fill={gold}/>
        </g>
      </g>
    </g>)}
    <path d={smile?'M-6 10Q0 22 6 10Z':startled?'M-3 11a3 4 0 1 0 6 0a3 4 0 1 0-6 0':'M-4 10Q0 14 4 10'}
      fill={smile||startled?ink:'none'} stroke="#af3023" strokeWidth="1.6" strokeLinecap="round"/>
    {pearl && <circle cy="16" r="5" fill={url(id+'gem')}/>}
  </g>;
}

export function KoiMascotRig({state,facing,gazeX=0,gazeY=0,blinking,happy,size=112,reduceMotion}:ThemeMascotRigProps) {
  const id=React.useId(), active=!reduceMotion, side=facing==='right'?1:-1;
  const fast=state==='walk'||state==='climb', asleep=state==='sleep', leap=state==='interact';
  const angle={idle:-4,walk:-10,climb:-57,perch:8,sleep:12,dragged:-28,alert:-5,interact:-18}[state];
  return <svg width={size} height={size} viewBox="-80 -80 160 160" aria-hidden="true" style={{overflow:'visible',pointerEvents:'none'}}>
    <Silk id={id}/>
    {state==='perch' && <g transform="translate(0 33)" stroke="#e7c878">
      <path fill="#248576" d="M-62 0C-60-15 43-19 62-2L18 0 58 4C32 19-60 16-62 0Z"/>
      <path fill="none" d="M-56 0Q0 4 40-9M0 1L33 11M0 1L-24 12M0 1L-29-10"/>
    </g>}
    {asleep && <g fill="#fff1ca" stroke="#d79940">
      <path d="M-66 34Q-30 35-40 26C-43 13-27 11-22 19C-12-1 17 3 18 20C33 8 56 29 32 32L65 36Q-15 53-66 34Z"/>
      <path d="M-25 30C-3 42 12 16-3 19Q-11 23-4 26" fill="none"/>
      <text x="29" y="-32" fontSize="19" fontWeight="bold">Zzz</text>
    </g>}
    {leap && <Blessing id={id} active={active}/>}
    <g>
      {active&&leap&&<Swing move values="0 0;0 -17;0 0" once dur={1.1}/>}
      <g transform={`scale(${side} 1) rotate(${angle})`}>
      <g>
        {active && (leap?<Swing values="0;360" once dur={1.1}/>:state==='dragged'?<Swing values="-8;9;-8" dur={1.5}/>:
          <Swing move values={asleep||state==='perch'?'0 0;0 -2;0 0':'0 2;0 -4;0 2'} dur={fast?.65:3}/>)}
        {fast && <path d="M-78 1Q-53 9-24 2M-70 13Q-47 19-26 12M-64-9L-31-8" fill="none" stroke={gold} strokeDasharray="20 4 2 3">
          {active&&<animate attributeName="stroke-dashoffset" from="0" to="29" dur=".48s" repeatCount="indefinite"/>}
        </path>}
        <g data-layer="tail" transform="translate(-28 2) scale(.93 1.25)">
          <g>{active&&<Swing values={asleep?'0;5;0':'-16;17;-16'} dur={fast?.44:state==='dragged'?1.2:2.6}/>}
            <use href={'#'+id+'wing'} transform="rotate(17)"/>
            <use href={'#'+id+'wing'} transform="scale(.94 -1) rotate(15)"/>
          </g>
        </g>
        <g data-layer="fins">
          <use href={'#'+id+'wing'} transform="translate(19 -15) rotate(12)"/>
          <use href={'#'+id+'wing'} transform="translate(8 16) scale(.68 -.8)"/>
        </g>
        <g data-layer="body">
          <path d="M-37 0C-4-32 29-31 41-5C38 28-4 32-37 0Z" fill={url(id+'red')} stroke="#c76a30"/>
          {[-2,6,14].map((y,i)=><path key={y} transform={`translate(${-22+i*4} ${y-6})`} d="M0 0q5 9 10 0q5 9 10 0q5 9 10 0" fill="none" stroke={gold}/>)}
        </g>
        <g transform={`translate(30 -2) rotate(${gazeY*5})`}>
          <Face id={id} active={active} dx={gazeX*side} dy={gazeY} smile={happy||leap} closed={asleep||blinking} startled={state==='dragged'}/>
          {state==='alert'&&<g transform="translate(0 12)"><g>
            {active&&<Swing values="-14;14;-14" dur={.86}/>}
            <path d="M0 0V8M-9 10L0 6 9 10V26L0 30-9 26Z" fill="#178676" stroke={gold} strokeWidth="2"/>
            <path stroke={gold} strokeWidth="3" d="M0 12v8m0 2v3"/>
          </g></g>}
        </g>
        <g transform="translate(6 12) rotate(-23) scale(.7 -1)"><g>
          {active&&<Swing values="0;14;0" dur={fast?.56:2.2}/>}<use href={'#'+id+'wing'}/>
        </g></g>
        <Bubbles id={id} active={active} x={64} y={asleep?8:-8}/>
      </g>
    </g></g>
  </svg>;
}

function Peek({mode,gazeX=0,gazeY=0,reduceMotion,auth=false}:{
  mode:ThemeAuthPeekProps['mode']|ThemeSpotlightPeekProps['mood'];gazeX?:number;gazeY?:number;reduceMotion?:boolean;auth?:boolean
}) {
  const id=React.useId(), active=!reduceMotion, puzzled=mode==='empty'||mode==='confused';
  const joy=mode==='happy'||mode==='found';
  return <svg aria-hidden="true" width={auth?148:126} height={auth?84:70} viewBox="-64 -46 128 72" style={{pointerEvents:'none',overflow:'visible'}}>
    <Silk id={id}/>
    {joy&&<Blessing id={id} active={active}/>}
    <g transform={`rotate(${puzzled?-13:0})`}>
      <g>
        {active&&<Swing move values={mode==='happy'?'0 0;0 -19;0 0':mode==='typing'?'0 0;0 3;0 0':'0 0;0 -2;0 0'} dur={joy?.8:mode==='typing'?.5:3} once={joy}/>}
        <use href={'#'+id+'wing'} transform="translate(10 -18) rotate(28) scale(.58 .72)"/>
        <ellipse cy="17" rx="28" ry="11" fill={url(id+'red')}/>
        <Face id={id} active={active} dx={gazeX} dy={gazeY} smile={joy} confused={puzzled} pearl={auth&&mode==='idle'}/>
        {[-1,1].map(s=>{
          const cover=mode==='cover'||(mode==='peek'&&s===-1);
          return <g key={s} transform={`scale(${s} 1) translate(31 21)`}>
            <g style={{transform:`rotate(${cover?31:mode==='peek'?-5:-137}deg) scale(${cover?'.78,1.42':'.53,.94'})`,transition:active?'transform .42s ease':undefined}}>
              {cover&&<ellipse cx="-22.6" cy="-6" rx="14.5" ry="8.6" fill="#ffcf72" stroke={gold}/>}
              <use href={'#'+id+'wing'}/>
            </g>
          </g>;
        })}
      </g>
    </g>
    {puzzled?<g><Bubbles id={id} active={active} x={42} y={-6}/><text x="44" y="-22" fontSize="22" fill={gold} stroke="#b25a16">?</text></g>:
      !auth&&<g>{active&&<Swing move values="0 0;0 -5;0 0"/>}<circle cx="39" cy="-21" r="6" fill={url(id+'gem')}/></g>}
    {mode==='found'&&<path d="M0 13L-12 43 0 35 12 43Z" fill={url(id+'fin')}/>}
  </svg>;
}
export function KoiSpotlightPeek({mood,...props}:ThemeSpotlightPeekProps) {
  return <Peek mode={mood} {...props}/>;
}
export function KoiAuthPeek(props:ThemeAuthPeekProps) {
  return <Peek auth {...props}/>;
}
