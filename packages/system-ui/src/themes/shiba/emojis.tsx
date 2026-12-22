import * as React from 'react';
import type { ThemeCoreEmoji, ThemeEmojiGlyphProps } from '../types';
import { Mitt, ShibaHead } from './mascot-rig.js';

function Rays() {
  return <path d="M-16-6l-7-5M-6-13l-2-10M6-13l2-10M16-6l7-5" stroke="#ff9e20" strokeWidth="5" fill="none"/>;
}

function Heart() {
  return <path d="M0 9C-24-5-8-17 0-8C8-17 24-5 0 9" fill="#ff6472" stroke="#c33a46" strokeWidth="2"/>;
}

function Accessory({emoji}:{emoji:ThemeCoreEmoji}):React.ReactNode {
  switch(emoji) {
    case '👍': return <g transform="translate(33 26) rotate(14)">
      <path d="M-12 2Q-23-25-12-25Q-7-26-4-6" fill="#fff4d6" stroke="#a45a2d" strokeWidth="3"/>
      <Mitt x={3} y={8} pad scale={1.45}/><path d="M4-20l4-7M12-14l8-4" stroke="#ffa623" strokeWidth="4"/>
    </g>;
    case '👌': return <g transform="translate(36 26) rotate(-23)">
      <path d="M0 0V-20M8 1L11-18M14 6L20-9" stroke="#ae612d" strokeWidth="10"/>
      <path d="M0 0V-20M8 1L11-18M14 6L20-9" stroke="#fff1d6" strokeWidth="6"/>
      <circle r="11" stroke="#ac5c32" strokeWidth="13" fill="none"/><circle r="11" stroke="#fff9de" strokeWidth="8" fill="none"/>
    </g>;
    case '👏': return <g transform="translate(19 34)"><Rays/>
      <Mitt x={8} y={-4} angle={-38} scale={1.42} pad/><Mitt x={-6} y={3} angle={-41} scale={1.45}/>
    </g>;
    case '🙌': return <g>
      {[-1,1].map(s=><g key={s} transform={`translate(${s*42} 3)`}>
        <path d="M0 34V0" stroke="#ffa339" strokeWidth="19"/><Mitt x={0} y={0} pad scale={1.36}/>
        <path d="M-7-20l-4-7M3-21l2-10" stroke="#ff8636" strokeWidth="4"/>
      </g>)}
    </g>;
    case '🤝': return <g transform="translate(0 35)">
      <path d="M-44-7L-9 4 10 1 44-7" stroke="#995327" strokeWidth="24" fill="none"/>
      <path d="M-44-7L-9 4 10 1 44-7" stroke="#ffb345" strokeWidth="19" fill="none"/>
      <Mitt x={-10} y={0} angle={103} scale={1.3}/><Mitt x={10} y={-2} angle={-103} scale={1.3}/>
      <path d="M10-10L1-12-10-3Q-8 4 4-3" fill="#fff4d9" stroke="#b46133" strokeWidth="2"/>
    </g>;
    case '🙏': return <g>
      <path d="M-21 48L-4 30 4 30 21 48" fill="none" stroke="#ee7739" strokeWidth="15"/>
      <Mitt x={-10} y={31} angle={18} scale={1.15}/><Mitt x={10} y={31} angle={-18} scale={1.15}/>
      <g transform="translate(0 -41) scale(.83)"><Heart/></g>
    </g>;
    case '😊': return <g>
      <g transform="translate(-43 -20) rotate(-22)"><Heart/></g>
      <g transform="translate(45 -7) rotate(19) scale(.74)"><Heart/></g>
    </g>;
    case '😄': return <g>
      <path fill="#72caff" stroke="#3189c4" strokeWidth="2" d="M-25 0Q-54 1-48 12Q-41 22-25 0M25 0Q54 1 48 12Q41 22 25 0"/>
      <Mitt x={-24} y={32} angle={24}/><Mitt x={24} y={32} angle={-24}/>
    </g>;
    case '😁': return <path fill="#fffac0" stroke="#f4ab28" strokeWidth="2"
      d="M13 4Q14 15 25 16Q14 17 13 29Q11 17 1 16Q12 15 13 4M43-25L46-18 53-15 45-13 43-5 40-12 33-15 40-18Z"/>;
    case '🤔': return <g>
      <Mitt x={-8} y={30} angle={67} scale={1.4}/>
      <path d="M-24 26Q-3 10 6 17Q12 23-7 25" fill="#fff8db" stroke="#b46737" strokeWidth="2"/>
      <path d="M36-32C36-51 62-45 50-31L44-24M44-15v1" fill="none" stroke="#774334" strokeWidth="6"/>
    </g>;
    case '😅': return <g>
      <path d="M32-40Q57-12 38-6Q18-2 32-40" fill="#5cc9fa" stroke="#3176b8" strokeWidth="2.5"/>
      <path d="M31-24Q27-13 34-12" stroke="white" strokeWidth="4" fill="none"/>
    </g>;
    case '🥳': return <g>
      <path d="M-25-24L-8-56 15-26Q-6-17-25-24" fill="#f65570" stroke="#a63544" strokeWidth="2"/>
      <path d="M-17-39L-3-46M-21-28L5-37" stroke="#ffdf57" strokeWidth="6"/>
      <circle cx="-8" cy="-54" r="6" fill="#ffd130"/>
      <path d="M5 18L43 9Q55 8 50 19T39 15" fill="none" stroke="#55c8b5" strokeWidth="8"/>
      <path d="M13 13l3 8M24 10l3 8" stroke="#fff6a3" strokeWidth="5"/>
    </g>;
    case '💡': return <g transform="translate(33 -31)">
      <Rays/><path d="M-8 14C-8 6-17 5-16-6A16 16 0 1 1 16-6C17 4 8 7 8 14Z" fill="#ffeb53" stroke="#db8526" strokeWidth="3"/>
      <path d="M-8 14H8M-6 20H6" stroke="#676077" strokeWidth="5"/>
      <path d="M-4 11L-7-5 0 0 7-5 4 11" fill="none" stroke="white" strokeWidth="3"/>
    </g>;
    case '📌': return <g transform="translate(24 23) rotate(32)">
      <path d="M0 0V34" stroke="#4a5268" strokeWidth="5"/>
      <path d="M-17 9Q-17 1-9-3V-18H9V-3Q17 1 17 9Z" fill="#ec4134" stroke="#982730" strokeWidth="3"/>
      <ellipse cy="-19" rx="15" ry="7" fill="#ff7771" stroke="#ae2930" strokeWidth="3"/>
      <path d="M-6-21h8M-5-10v8" stroke="#fff0c0" strokeWidth="4"/>
    </g>;
    case '✅': return <g transform="translate(32 26)">
      <circle r="23" fill="#4db574" stroke="white" strokeWidth="4"/>
      <path d="M-13-1L-3 9 13-10" stroke="white" strokeWidth="7" fill="none"/>
    </g>;
    case '💪': return <g>
      <path d="M5 25Q13 9 31 20L26 3 41-2Q63 33 43 42Q19 52 5 41" fill="#ffad43" stroke="#a55329" strokeWidth="3"/>
      <path d="M18 33Q24 21 36 29" stroke="#ffdd88" strokeWidth="5" fill="none"/>
      <Mitt x={31} y={-1} scale={1.25} angle={-50} pad/>
    </g>;
    case '☕': return <g transform="translate(0 25)">
      <path d="M18-3Q43-9 36 7Q34 15 18 14" fill="none" stroke="#ae5732" strokeWidth="7"/>
      <path d="M-25-6Q-24 25-10 25H10Q24 24 25-6Z" fill="#fff3da" stroke="#ab633b" strokeWidth="3"/>
      <ellipse cy="-6" rx="25" ry="9" fill="#9b522e" stroke="#ffdb9a" strokeWidth="3"/>
      <path d="M0-1Q-22-12-7-11L0-8 7-11Q22-12 0-1" fill="#fff3d2"/>
      <path d="M-13-18Q-5-22-12-29T-10-41M7-18Q15-21 9-29" fill="none" stroke="white" strokeWidth="4"/>
      <Mitt x={-28} y={8} angle={90}/><Mitt x={29} y={9} angle={-90}/>
    </g>;
    case '🎉': return <g>
      <path d="M-41 50L-29 8 1 34Z" fill="#ef5061" stroke="#a63237" strokeWidth="3"/>
      <path d="M-34 24L-15 40M-38 36L-27 45" stroke="#ffdc59" strokeWidth="6"/>
      <path d="M-14 20Q-10-7 11 3T34-8" stroke="#56cbbb" strokeWidth="5" fill="none"/>
      {Array.from({length:14},(_,i)=><path key={i} transform={`translate(${i*29%101-50} ${i*17%61-47}) rotate(${i*73})`}
        stroke={['#ffcc32','#f65081','#5580e9'][i%3]} strokeWidth="6" d="M0 0v9"/>)}
    </g>;
  }
}

export function ShibaEmojiGlyph({emoji,size=32,className}:ThemeEmojiGlyphProps) {
  const inSet=(...list:ThemeCoreEmoji[])=>list.includes(emoji);
  return <svg width={size} height={size} className={className} role="img" aria-label={emoji} viewBox="-62 -62 124 124"
    strokeLinecap="round" strokeLinejoin="round">
    <g transform={`translate(${inSet('💡','🤔','💪')?-9:0} ${inSet('🥳','💡','🎉')?9:0}) rotate(${inSet('🤔','😄','👌')?-9:inSet('😊','😅','🎉')?7:0})`}>
      <ShibaHead joy={inSet('😊','😄','😅','👏','🙌','🎉')} grin={inSet('😁','💪','😅')}
        tongue={inSet('😄','🙌','👏','👌')} sly={inSet('🤔','👍')} closed={inSet('🙏','☕')}
        wink={inSet('👌','✅','🥳')} surprise={inSet('📌','💡')} x={inSet('💡','📌')?1:0} y={emoji==='💡'?-1:0}/>
    </g>
    <Accessory emoji={emoji}/>
  </svg>;
}
