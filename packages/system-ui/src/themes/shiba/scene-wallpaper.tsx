import * as React from 'react';
import type { SceneAnchorDefinition, ThemeSceneWallpaperProps } from '../types';

export const SHIBA_SCENE_ANCHORS = [
  { id:'frisbee-lawn', label:'飞盘草坪', xPct:.20, yPct:.74, actionLabel:'追橙色飞盘' },
  { id:'wood-kennel', label:'暖木小屋', xPct:.80, yPct:.72, actionLabel:'钻暖木小屋' },
  { id:'dandelion-patch', label:'蒲公英丛', xPct:.50, yPct:.80, actionLabel:'吹散蒲公英' },
] as const satisfies readonly SceneAnchorDefinition[];

const range = (n: number) => Array.from({length:n}, (_,i)=>i);

const Meadow = React.memo(function Meadow({ night, dx, dy, compact }: { night:boolean; dx:number; dy:number; compact:boolean }) {
  const id = React.useId();
  const paint = (key:string) => `url(#${id}${key})`;
  return <svg width="100%" height="100%" viewBox="0 0 1440 900" preserveAspectRatio="none" aria-hidden="true">
    <defs>
      {[
        ['sky',night?'#151b46':'#80d7f4',night?'#55487d':'#ffefbf',night?'#fe956a':'#ffce76'],
        ['grass',night?'#505582':'#f4ec83',night?'#263e57':'#abcd61',night?'#11283d':'#529c66'],
        ['pine',night?'#374969':'#86b876',night?'#222e4a':'#488665',night?'#171f39':'#316954']
      ].map(([key,a,b,c])=><linearGradient key={key} id={id+key} x2="0" y2="1">
        <stop stopColor={a}/><stop offset=".62" stopColor={b}/><stop offset="1" stopColor={c}/>
      </linearGradient>)}
      {['sun','mist','fire'].map(key=><radialGradient key={key} id={id+key}>
        <stop stopColor={key==='mist'?'#d2b5ff':'#fff7ac'}/>
        <stop offset="1" stopColor={key==='mist'?'#8eafff':'#ff9936'} stopOpacity="0"/>
      </radialGradient>)}
    </defs>
    <rect width="1440" height="900" fill={paint('sky')}/>
    <g transform={`translate(${dx} ${dy})`}>
      {night ? <g>
        <ellipse cx="720" cy="214" rx="1080" ry="124" transform="rotate(-18 720 214)" fill={paint('mist')} opacity=".36"/>
        {range(compact?70:420).map(i=>{
          const x=(i*733.79)%1480-20;
          const y=i%3 ? 445-x*.32+Math.sin(i*38)*72 : i*173%520;
          return <circle key={i} cx={x} cy={y} r={i%9===0?2.1:1} fill="#fff7de" opacity={.24+i%7*.12}/>;
        })}
        {range(16).map(i=><path key={i} transform={`translate(${i*331%1440} ${i*139%403})`}
          fill="#ffe7a3" d="M0-8Q1 0 6 0Q0 1 0 8Q-1 0-6 0Q0-1 0-8"/>)}
        <circle cx="1180" cy="141" r="134" fill={paint('sun')} opacity=".46"/>
        <path d="M1200 88A57 57 0 1 0 1231 166A55 55 0 0 1 1200 88" fill="#fff6ca"/>
      </g> : <g>
        <circle cx="328" cy="194" r="310" fill={paint('sun')}/>
        {range(16).map(i=><path key={i} transform={`rotate(${i*22.5} 328 194)`} d="M328 94V71" stroke="#fff6bb" strokeWidth="7" strokeLinecap="round"/>)}
        <circle cx="328" cy="194" r="79" fill="#fffaaf" stroke="#fffbd5" strokeWidth="6"/>
        {[[90,267,1],[506,112,.47],[950,228,1.3],[1324,85,.65],[558,336,.86]].map(([x,y,s])=>
          <g key={x} transform={`translate(${x} ${y}) scale(${s})`}>
            <path d="M-135 4Q-125-26-81-21C-83-66-38-68-20-53C9-124 104-77 93-22Q161-21 160 2Q9 26-135 4" fill="#fffdf1"/>
            <path d="M-154 9Q-4-13 63 3T194 4Q116 31-154 9" fill="#fff1d5"/>
            <path d="M-74 28H78M88 27h36" stroke="white" strokeWidth="4" strokeLinecap="round"/>
          </g>)}
      </g>}
    </g>
    <g transform={`translate(${dx*1.6} ${dy})`}>
      <path d="M-60 430Q180 289 410 430T856 442Q1231 257 1500 411V690H-60Z" fill={night?'#494574':'#a2cba1'}/>
      <path d="M-60 487Q342 567 649 441T1128 458T1500 395V700H-60Z" fill={night?'#373957':'#88bc80'}/>
      {range(50).map(i=><g key={i} transform={`translate(${i*32-55} ${538+Math.sin(i*.21)*30}) scale(${.32+Math.cos(i*7)**2*.83})`}>
        <path d="M-5 0v-57H5V0" fill="#754134"/>
        <path d="M0-148L-30-91-17-97-44-52-26-58-54-15Q0-1 54-15L26-58 44-52 17-97 30-91Z" fill={paint('pine')}/>
        <path d="M0-148L-30-91-17-97-44-52-26-58-54-15-2-39-17-35 0-80" fill="#fff3a6" opacity=".13"/>
      </g>)}
    </g>
    <path d="M0 488Q237 473 594 532T1440 468V900H0" fill={night?'#58607b':'#ccde79'}/>
    <path d="M0 552Q412 627 898 533Q1201 470 1440 543V900H0" fill={paint('grass')}/>
    <path d="M713 539C234 614 1231 626 967 900H544C1152 612 184 617 713 539" fill={night?'#eda488':'#ffe79b'} opacity=".32"/>
    {range(compact?54:236).map(i=><g key={i} transform={`translate(${i*537.8%1440} ${548+i*97%361}) scale(${.42+i%8*.12})`}>
      <path fill={i%2?'#fff9aa':'#234d41'} opacity={night?.14:.45} d="M-12-7Q-4-6 0 0Q-4-14 1-16L4-2Q7-11 14-9L5 3H-4Z"/>
      {i%5===0 && <g fill={night?'#ffce66':'#fffbe7'}>
        {range(5).map(k=><ellipse key={k} transform={`rotate(${72*k} 0 -11)`} cy="-16" rx="3" ry="5"/>)}
        <circle cy="-11" r="3.5" fill="#ff9e32"/>
      </g>}
    </g>)}
    {night && <g transform="translate(492 644)">
      <path d="M-158 0L-46-127 76-110 151-2 9 20Z" fill="#ef8245" stroke="#592e39" strokeWidth="5"/>
      <path d="M-158 0L-46-127 9 20Z" fill="#ffd56d"/>
      <path d="M-122 4L-48-97-10 16Z" fill="#ffefad"/>
      <path d="M-46-127L-210 13M77-109L198 10" stroke="#f9bc79" strokeWidth="2"/>
      <g transform="translate(101 52)">
        <ellipse rx="175" ry="76" fill={paint('fire')} opacity=".6"/>
        <circle cy="-38" r="124" fill={paint('fire')} opacity=".62"/>
        <path d="M-38 6L32-9M-32-9L40 7" stroke="#793529" strokeLinecap="round" strokeWidth="17"/>
        <path d="M0-3Q-43-9-29-55L-17-39Q-22-61 4-88Q4-65 19-43L28-59Q48-9 0-3" fill="#ff702c"/>
        <path d="M0-3Q-25-8 1-55Q29-10 0-3" fill="#fff59b"/>
        {range(8).map(i=><circle key={i} cx={i*31%71-35} cy={-70-i*11} r={i%3+1} fill="#ffe299"/>)}
      </g>
    </g>}
  </svg>;
});

function Prop({ index, night, pulse, still }: { index:number; night:boolean; pulse:number; still:boolean }) {
  const id=React.useId();
  const active=pulse>0;
  const animate=active&&!still;
  return <svg viewBox="-100 -100 200 200" width="100%" height="100%" style={{overflow:'visible',display:'block'}} aria-hidden="true">
    <defs>
      <radialGradient id={id}><stop stopColor="#fff9a2"/><stop offset="1" stopColor="#ffa032" stopOpacity="0"/></radialGradient>
      <linearGradient id={id+'wood'} x2="0" y2="1"><stop stopColor="#aa4e26"/><stop offset="1" stopColor="#ffc270"/></linearGradient>
    </defs>
    <ellipse cy={index===0?23:61} rx="82" ry="13" fill="#31213c" opacity=".22"/>
    <g key={pulse}>
      {index===0 ? <g transform={active&&still?'rotate(12)':'rotate(-9)'}>
        {animate && <animateTransform attributeName="transform" type="translate" additive="sum" values="0 0;14 -80;22 0;10 -26;0 0" dur=".85s"/>}
        <ellipse rx="82" ry="27" fill="#c94516"/>
        <ellipse cy="-7" rx="81" ry="26" fill="#ff8525" stroke="#ffca65" strokeWidth="3"/>
        <ellipse cy="-8" rx="62" ry="17" fill="#ef5817" stroke="#fff7c8" strokeWidth="4"/>
        <path d="M-47-13Q-16-25 43-15" fill="none" stroke="#b53b18" strokeWidth="3"/>
        <path d="M-16-4Q0-20 16-4Q0 1-16-4" fill="#ffdf77"/>
        {[-15,0,15].map(i=><ellipse key={i} cx={i} cy={i?-12:-16} rx="5" ry="2.6" fill="#ffdf77"/>)}
      </g> : index===1 ? <g strokeLinejoin="round">
        <path d="M-72 58V-23L-12-78 53-24V61Z" fill={`url(#${id}wood)`} stroke="#753622" strokeWidth="4"/>
        <path d="M53 61L81 48V-28L53-24Z" fill="#843e26"/>
        {range(5).map(i=><g key={i} transform={`translate(0 ${i*18-22})`}>
          <path d="M-70 0H51L79-9" fill="none" stroke="#863b1d" strokeWidth="2"/>
          <path d="M-66 3H49" stroke="#ffc77c" strokeWidth="2"/>
          <path d="M-68 10q12-6 21-1t20-1M27 9q11 5 22-1" fill="none" stroke="#9c4323" opacity=".65"/>
        </g>)}
        <path d="M-42 59V16A30 30 0 0 1 18 16V59" fill="#432031" stroke="#f7b55a" strokeWidth="6"/>
        <path d="M-12-87L23-84 96-30 66-19Z" fill="#ac3826" stroke="#742e21" strokeWidth="4"/>
        <path d="M-85-15L-12-87 66-19" fill="none" stroke="#7c3422" strokeWidth="21" strokeLinecap="round"/>
        <path d="M-85-18L-12-90 66-22" fill="none" stroke="#f26538" strokeWidth="14" strokeLinecap="round"/>
        <path d="M-86-22L-12-94 65-27" fill="none" stroke="#ffb568" strokeWidth="3"/>
        <path d="M-27-42C-35-54-46-41-39-35C-46-26-32-19-27-29H3C10-20 21-28 15-35C22-45 9-52 3-42Z" fill="#fff1ca" stroke="#934121" strokeWidth="2"/>
        <path d="M66-14V5" stroke="#482126" strokeWidth="4"/>
        <rect x="56" y="4" width="20" height="26" rx="7" fill="#ffdc71" stroke="#713621" strokeWidth="3"/>
        <g opacity={active&&still?1:night?.76:.12}>
          {animate && <animate attributeName="opacity" values="0;1;.68;1;.3" dur="1.4s"/>}
          <path d="M-39 59V16A27 27 0 0 1 15 16V59" fill="#ffd16a"/>
          <circle cx="66" cy="17" r="53" fill={`url(#${id})`}/>
          <circle cx="-12" cy="31" r="93" fill={`url(#${id})`}/>
        </g>
      </g> : [-49,0,49].map((x,i)=><g key={x}>
        <path d={`M0 63Q${x} 31 ${x} ${x?0:-39}`} fill="none" stroke="#507c3d" strokeWidth="4"/>
        <path d={`M0 61Q${x} 24 ${x*1.6} 37Q${x} 63 0 61`} fill="#89b444"/>
        <g transform={`translate(${x} ${x?0:-39}) scale(${x?.82:1})`}>
          <circle r="29" fill="#fffbe9" opacity=".55"/>
          <circle r="7" fill="#f6bf48"/>
          {range(22).map(j=><g key={j}>
            {animate && j%2===0 && <>
              <animateTransform attributeName="transform" type="translate" values={`0 0;${50+j*8} ${-100-i*48+j*2}`} dur="1.6s"/>
              <animate attributeName="opacity" values="1;1;0" dur="1.6s"/>
            </>}
            <path transform={`rotate(${j*360/22}) translate(0 ${active&&still&&j%2?-12:0})`}
              d="M0-4V-26M-5-31L0-26 5-31M0-26V-34" stroke="#fffef1" strokeWidth="2.4" strokeLinecap="round" fill="none"/>
          </g>)}
        </g>
      </g>)}
    </g>
  </svg>;
}

export function ShibaSceneWallpaper({ resolvedTheme, anchorPulses, parallaxX=0, parallaxY=0, reduceMotion, compact=false, onAnchorInteract }: ThemeSceneWallpaperProps) {
  const night=resolvedTheme==='dark';
  const still=!!reduceMotion||compact;
  return <div style={{position:'absolute',inset:0,overflow:'hidden',containerType:'size',pointerEvents:'none'}}>
    <Meadow night={night} dx={still?0:parallaxX*13} dy={still?0:parallaxY*9} compact={compact}/>
    {SHIBA_SCENE_ANCHORS.map((a,index)=>{
      const style:React.CSSProperties={position:'absolute',left:a.xPct*100+'%',top:a.yPct*100+'%',
        width:['10%','16%','10%'][index],maxWidth:index===1?'32cqh':'20cqh',aspectRatio:'1',transform:'translate(-50%,-50%)'};
      const art=<Prop index={index} night={night} pulse={anchorPulses[a.id]??0} still={still}/>;
      return compact||!onAnchorInteract ? <div key={a.id} style={style}>{art}</div> :
        <button key={a.id} type="button" aria-label={a.actionLabel} title={a.label}
          style={{...style,background:'transparent',border:0,padding:0,pointerEvents:'auto',cursor:'pointer'}}
          onClick={event=>{
            const r=event.currentTarget.getBoundingClientRect();
            onAnchorInteract(a,event.detail?event.clientX:r.left+r.width/2,event.detail?event.clientY:r.top+r.height/2);
          }}>{art}</button>;
    })}
  </div>;
}
