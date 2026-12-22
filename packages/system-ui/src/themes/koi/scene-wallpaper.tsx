import * as React from 'react';
import type { SceneAnchorDefinition, ThemeSceneWallpaperProps } from '../types';

export const KOI_SCENE_ANCHORS: readonly SceneAnchorDefinition[] = [
  {id:'lotus-pond',label:'青绿荷塘',actionLabel:'戏青绿荷叶',xPct:.18,yPct:.74},
  {id:'jade-bridge',label:'玉石拱桥',actionLabel:'跃鎏金石拱',xPct:.78,yPct:.70},
  {id:'ink-lantern',label:'水墨宫灯',actionLabel:'赏水墨宫灯',xPct:.5,yPct:.68},
];

const gold='#ffdc8a';
const ref=(name:string)=>`url(#${name})`;
function startMotion(element: SVGElement | null) {
  if (element && 'beginElement' in element) (element as SVGAnimationElement).beginElement();
}

function Lotus({id}:{id:string}) {
  return <g>
    <path stroke="#306c61" strokeWidth="4" fill="none" d="M-60 50Q-82-15-121-22M0 63Q15 2 0-48M41 51Q68-20 118-44"/>
    {['-112 -17 -9 .87','96 -8 8 1','-47 34 4 1.15','86 51 -7 .69'].map(p=>{
      const [x,y,a,k]=p.split(' ');
      return <g key={p} transform={`translate(${x} ${y}) rotate(${a}) scale(${k} .4)`}>
        <path fill={ref(id+'jade')} stroke={gold} strokeWidth="2" d="M-99-9C-95-96 71-92 98-22L5 3 99-4C97 57 25 76-8 62Q-94 70-99-9Z"/>
        {Array.from({length:13},(_,i)=><path key={i} transform={`rotate(${i*26+12})`} d="M0 0Q28 1 62-6M29 0l15-9" stroke={gold} opacity=".5" fill="none"/>)}
        <ellipse cx="-21" cy="-25" rx="5" ry="10" fill={ref(id+'sun')}/>
      </g>;
    })}
    {[0,114].map(x=><g key={x} transform={`translate(${x} ${x?-42:-26}) scale(${x?.46:1})`}>
      {[-73,73,-45,45,0,-24,24,-62,62].map((a,i)=><g key={i} transform={`rotate(${a}) scale(${i>4?.69:1})`}>
        <path fill={ref(id+'pink')} stroke="#ffd899" d="M0 0Q-31-19 0-66Q30-18 0 0Z"/>
        <path d="M0-6Q-6-31 0-56" stroke="#ffefe2" fill="none"/>
      </g>)}
      <ellipse rx="12" ry="5" fill={gold}/>
    </g>)}
  </g>;
}
function Bridge({id}:{id:string}) {
  return <g stroke={gold}>
    <path d="M-208 42Q0-148 208 42H109C86-49-86-49-109 42Z" fill={ref(id+'stone')} strokeWidth="3"/>
    <path d="M-214 22Q0-184 214 22M-214 27Q0-179 214 27M-120 42C-96-64 96-64 120 42" strokeWidth="2" fill="none"/>
    {Array.from({length:13},(_,i)=>{
      const x=(i-6)*34,y=-53+95*(x/208)**2;
      return <g key={x} transform={`translate(${x} ${y})`}>
        <path d="M-4 0V-32H4V0Z" fill={ref(id+'stone')}/>
        <circle cy="-34" r="5" fill={gold}/>
        <path d="M-8 11L0 6 8 11 0 16Z" fill="none"/>
      </g>;
    })}
  </g>;
}
function Lantern({id,shake}:{id:string;shake:boolean}) {
  return <g stroke={gold}>
    <circle r="115" fill={ref(id+'halo')} stroke="none"/>
    <path d="M0-41V-86M-22-40H22V-31H-22ZM-21 32H21V40H-21Z" fill="#502831" strokeWidth="2"/>
    <path d="M-21-31Q-53 0-21 32H21Q53 0 21-31Z" fill={ref(id+'lamp')} strokeWidth="2"/>
    {[-16,-8,8,16].map(x=><path key={x} d={`M${x}-31Q${x*2.65} 0 ${x} 32`} fill="none"/>)}
    <path d="M0-17L13 0 0 17-13 0Z" fill="#b6361b"/>
    <path d="M-6 0Q0-1 0-9Q0-1 6 0Q0 1 0 9Q0 1-6 0" fill={gold}/>
    <g transform="translate(0 40)"><g>
      {shake&&<animateTransform begin="indefinite" ref={startMotion} attributeName="transform" type="rotate" values="0;34;-27;17;-8;0" dur="1.6s"/>}
      <path d="M0 0V18M-3 19L-7 53H7L3 19Z" fill="#dc2626"/>
      <circle cy="15" r="5" fill="#409d8c"/>
      <path d="M0 20V53M-2 20L-4 53M2 20L4 53"/>
    </g></g>
  </g>;
}

export function KoiSceneWallpaper({resolvedTheme,anchorPulses,parallaxX=0,parallaxY=0,reduceMotion,compact,onAnchorInteract}:ThemeSceneWallpaperProps) {
  const id=React.useId(), night=resolvedTheme==='dark', live=!reduceMotion&&!compact;
  const palette={
    sky:night?['#070f1a','#24404d','#70503a']:['#ecd5ac','#fff7e1','#ffdfaa'],
    pond:night?['#1b4145','#0c242e','#040e19']:['#f8e7bd','#91c6b5','#307c78'],
    jade:night?['#509383','#17524f','#072832']:['#afd294','#328f77','#095658'],
    pink:['#ef5861','#ffb9a2','#fff9e6'],stone:night?['#566a6a','#263844','#10252c']:['#fff0b8','#acc6af','#55877b']
  };
  return <div style={{position:'absolute',inset:0,overflow:'hidden',pointerEvents:'none'}}>
    <svg width="100%" height="100%" viewBox="0 0 1600 900" preserveAspectRatio="none" aria-hidden="true">
      <defs>
        {Object.entries(palette).map(([key,colors])=><linearGradient key={key} id={id+key} x2="0" y2="1">
          {colors.map((c,i)=><stop key={c} offset={i/2} stopColor={c}/>)}
        </linearGradient>)}
        <radialGradient id={id+'halo'}><stop stopColor="#ffb540" stopOpacity=".8"/><stop offset="1" stopColor="#ffab34" stopOpacity="0"/></radialGradient>
        <radialGradient id={id+'lamp'}><stop stopColor="#fffbd3"/><stop offset=".62" stopColor="#ffac39"/><stop offset="1" stopColor="#c52316"/></radialGradient>
        <radialGradient id={id+'sun'}><stop stopColor="#fffef6"/><stop offset="1" stopColor={night?'#f8e7b6':'#f79b60'}/></radialGradient>
        <pattern id={id+'grain'} width="73" height="59" patternUnits="userSpaceOnUse">
          <path d="M4 10l8-1m15 20l16 2m17 14l6-2M19 51l8 1" stroke="#fff5cb" opacity=".14"/>
        </pattern>
      </defs>
      <path fill={ref(id+'sky')} d="M0 0H1600V530H0Z"/>
      <g transform={live?`translate(${parallaxX*16} ${parallaxY*9})`:undefined}>
        <circle cx="1170" cy="222" r="170" fill={ref(id+'halo')}/>
        <circle cx="1170" cy="222" r="76" fill={ref(id+'sun')}/>
        {[0,1,2,3].map(i=><g key={i} transform={`translate(${i%2?1650:-50} ${i*58}) scale(${i%2?-1:1} 1)`} opacity={.22+i*.18}>
          <path d="M-50 500V183Q50 218 95 129T190 96C235 104 242 261 302 215Q374 132 430 256T623 314Q752 233 863 362T1121 340Q1290 164 1412 284L1720 163V530Z" fill={ref(id+'jade')} stroke={gold}/>
          {[0,1,2,3,4,5].map(j=><path key={j} transform={`translate(${j*7} ${j*12})`} d="M-34 236C115 251 115 17 177 99S202 302 312 221Q374 165 409 266" fill="none" stroke={gold} opacity=".32"/>)}
        </g>)}
      </g>
      <g stroke={gold} fill="none" opacity={night?.34:.75}>
        {[0,1,2].map(i=><g key={i} transform={`translate(${[372,966,1320][i]} ${[169,308,104][i]}) scale(${i===1?-.75:.9} .75)`}>
          <path d="M-133 8H22C66 8 51-30 28-23C11-18 20 4 34-7M-111 0H3Q-8-19 14-25Q47-58 65-19Q94-24 94-3H184M-61 16H100"/>
          <path d="M-93 26H-36M77 8H212" strokeWidth="2"/>
        </g>)}
      </g>
      <path fill={ref(id+'pond')} d="M0 480Q370 500 782 482T1600 480V900H0Z"/>
      <path fill={ref(id+'grain')} d="M0 0H1600V900H0Z"/>
      {Array.from({length:compact?36:128},(_,i)=><path key={i} transform={`translate(${i*337%1600} ${501+i*71%400})`} d="M-70 0Q-38-6 0 0T84 0M-16 7H42" stroke={gold} strokeWidth={i%3+.5} opacity={.13+i%5*.1} fill="none"/>)}
      {night&&Array.from({length:compact?24:92},(_,i)=><circle key={i} cx={(i*397+i*i*17)%1600} cy={(i*i*131+i*47)%897} r={1+i%3} fill={gold}>
        {live&&<animate attributeName="opacity" values=".15;1;.15" dur={2+i%6+'s'} repeatCount="indefinite"/>}
      </circle>)}
      <g transform="translate(1248 672) scale(1 -.58)" opacity=".23"><Bridge id={id}/></g>
      {Array.from({length:24},(_,i)=><ellipse key={i} cx={800+Math.sin(i*8)*14} cy={713+i*8} rx={10+i*13%42} ry={2+i%3} opacity={.8-i*.03} fill={i%2?gold:'#eb7523'}/>)}
      <g transform="translate(1562 860) scale(-1.3 1.3)"><Lotus id={id}/></g>
      <g transform="translate(16 870) scale(1.6)"><Lotus id={id}/></g>
      {KOI_SCENE_ANCHORS.map(a=>{
        const count=anchorPulses[a.id]??0, fire=live&&count>0;
        return <g key={a.id+count} transform={`translate(${a.xPct*1600} ${a.yPct*900})`}>
          {a.id==='lotus-pond'?<g>
            {fire&&<animateTransform begin="indefinite" ref={startMotion} attributeName="transform" type="rotate" values="0;7;-5;2;0" dur="1.3s"/>}
            <Lotus id={id}/>
            {fire&&<ellipse cy="49" rx="70" ry="24" stroke={gold} strokeWidth="3" fill="none" opacity="0">
              <animate begin="indefinite" ref={startMotion} attributeName="rx" values="70;260" dur="1.35s"/><animate begin="indefinite" ref={startMotion} attributeName="opacity" values="1;0" dur="1.35s"/>
            </ellipse>}
          </g>:a.id==='jade-bridge'?<g>
            <Bridge id={id}/>
            {fire&&<path d="M-209 31Q0-154 209 31" stroke={gold} strokeWidth="8" fill="none" opacity="0">
              <animate begin="indefinite" ref={startMotion} attributeName="opacity" values="0;1;0" dur="1.4s"/><animate begin="indefinite" ref={startMotion} attributeName="stroke-dasharray" values="0 500;500 0" dur="1.3s"/>
            </path>}
          </g>:<Lantern id={id} shake={fire}/>}
        </g>;
      })}
    </svg>
    {!compact&&onAnchorInteract&&KOI_SCENE_ANCHORS.map(a=><button key={a.id} type="button" aria-label={a.actionLabel}
      style={{position:'absolute',left:a.xPct*100+'%',top:a.yPct*100+'%',transform:'translate(-50%,-50%)',width:a.id==='ink-lantern'?'6%':'22%',height:'15%',pointerEvents:'auto',cursor:'pointer',background:'transparent',border:0}}
      onClick={e=>{
        const rect=e.currentTarget.getBoundingClientRect();
        onAnchorInteract(a,e.detail?e.clientX:rect.left+rect.width/2,e.detail?e.clientY:rect.top+rect.height/2);
      }}/>)}
  </div>;
}
