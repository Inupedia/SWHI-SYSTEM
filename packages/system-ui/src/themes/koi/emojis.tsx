import * as React from 'react';
import type { ThemeCoreEmoji, ThemeEmojiGlyphProps } from '../types';

const gold='#ffdb82', ink='#351921', jade='#158370';
const motifs:Record<ThemeCoreEmoji,React.ReactNode>={
  '👍':<g transform="translate(48 43) rotate(27)">
    <path d="M0-13Q-5 0 0 13" fill="none" strokeWidth="6" stroke={gold}/>
    <path d="M-8-10C-15-12-10-22-5-19Q0-29 5-19C13-21 14-10 8-10Q0-4-8-10Z" fill={jade}/>
    <path d="M-6-14Q0-20 6-14" fill="none"/><circle cy="13" r="4" fill="#dc2626"/>
  </g>,
  '👌':<g><circle cx="49" cy="43" r="9" fill="none" stroke={jade} strokeWidth="5"/>
    <path d="M53 33Q59 22 60 33L56 38 62 37 56 45Z" fill={gold}/></g>,
  '👏':<g fill="#f58339">
    <path d="M11 55Q6 31 28 42L42 56Q24 63 11 55Z"/>
    <path d="M54 55Q55 28 38 41L23 54Q41 65 54 55Z"/>
    <path d="M32 41V34M25 42L20 35M39 42L44 35" strokeWidth="3"/>
  </g>,
  '🙌':<g>{[0,1].map(i=><g key={i} transform={i?'translate(64) scale(-1 1)':undefined}>
    <path fill="#ff9b41" d="M12 43Q-3 31 4 11L8 21 12 12 16 23Z"/>
    <path d="M9 6L15 2M17 11L21 6" strokeWidth="3"/>
  </g>)}</g>,
  '🤝':<g fill={jade}>
    <path d="M5 47L18 40 32 45 46 40 59 47 47 58 31 55 16 58Z"/>
    <path d="M18 47Q25 39 35 44L45 51 35 59 19 54Z" fill="#ef8936"/>
    <path d="M46 44L34 42 25 49 30 52 36 49 43 54Z" fill="#ffdf99"/>
  </g>,
  '🙏':<g fill="#f68c34">
    <path d="M16 55Q27 52 27 40Q32 32 32 44V58ZM48 55Q37 52 37 40Q32 32 32 44V58Z"/>
    <path d="M24 9Q32-2 40 9L32 14Z" fill={gold}/>
  </g>,
  '😊':<path d="M47 16C32 4 49 0 50 8C58-2 64 12 47 16" fill="#f25247"/>,
  '😄':<path d="M32 48Q12 34 32 36Q52 34 32 48" fill={ink} stroke="none"/>,
  '😁':<g><path d="M18 35H46Q42 51 22 44Z" fill="white" stroke={ink}/>
    <path d="M26 36V44M32 36V46M38 36V44" stroke="#efba84"/></g>,
  '🤔':<g><path d="M21 53Q18 41 29 39Q39 35 34 42L31 44Q44 42 37 51Z" fill="#f89b40"/>
    <path d="M44 9C47-3 64 6 54 12L51 16M50 19V22" strokeWidth="4" fill="none"/></g>,
  '😅':<path d="M51 6Q34 28 53 28Q66 26 51 6" fill="#70d9df"/>,
  '🥳':<g><path d="M17 18L24 1 44 13Z" fill={jade}/><path d="M21 10L33 8M34 39L52 44 58 39" strokeWidth="5"/>
    <circle cx="56" cy="11" r="4" fill="#ec7043"/></g>,
  '💡':<g><path d="M44 16A10 10 0 1 1 57 15L55 22H46Z" fill="#fff594"/>
    <path d="M46 21H55M37 10H32M40 4L36 1" strokeWidth="3"/></g>,
  '📌':<g transform="translate(48 42) rotate(40)"><path d="M0 0V21" strokeWidth="3"/>
    <path d="M-10 3L-5-5V-12H-8V-17H8V-12H5V-5L10 3Z" fill="#c72823"/></g>,
  '✅':<g><circle cx="48" cy="46" r="13" fill={jade}/><path d="M40 45L46 51 56 40" strokeWidth="4" fill="none"/></g>,
  '💪':<g><path d="M30 53Q35 37 48 42L45 32Q41 22 53 26L61 45Q57 61 30 53Z" fill="#f59b40"/>
    <path d="M46 32L55 29M45 41L51 45" fill="none"/></g>,
  '☕':<g><path d="M15 43Q18 60 32 58Q46 60 49 43Z" fill={jade}/>
    <ellipse cx="32" cy="43" rx="17" ry="4" fill="#884624"/>
    <path d="M23 49Q32 55 41 49M39 40Q35 36 41 32M26 41Q22 36 26 33" fill="none" stroke="#fffbdd"/>
    <path d="M7 43Q4 55 22 54L17 46ZM57 43Q60 55 42 54L47 46Z" fill="#ff9c44"/></g>,
  '🎉':<g><path d="M34 49L54 34 61 60Z" fill="#d73322"/><path d="M42 53L56 42M50 56L58 50" strokeWidth="3"/>
    {[4,15,29,45,55].map((x,i)=><path key={x} transform={`translate(${x} ${3+i*i*9%23}) rotate(${x*4})`} d="M0 0H5V8H0Z" fill={i%2?jade:gold}/>)}
  </g>,
};

export function KoiEmojiGlyph({emoji,size=32,className}:ThemeEmojiGlyphProps) {
  const id=React.useId(), smile='😊😄😅🥳🎉👏🙌🙏'.includes(emoji);
  return <svg width={size} height={size} className={className} viewBox="0 0 64 64" role="img" aria-label={emoji}>
    <defs>
      <radialGradient id={id} cx=".38" cy=".14" r=".9">
        <stop stopColor="#ffab66"/><stop offset=".4" stopColor="#dc2626"/>
        <stop offset=".64" stopColor="#ad1d25"/><stop offset=".66" stopColor="#fff9e9"/><stop offset="1" stopColor="#eda665"/>
      </radialGradient>
    </defs>
    <g transform={emoji==='🤔'?'rotate(-12 32 32)':undefined}>
      <path fill="#f78632" stroke={gold} d="M20 17Q20 4 39 3L36 9 46 7 40 18M13 30L1 25Q0 44 16 43M51 30L63 25Q64 44 48 43"/>
      <path fill={`url(#${id})`} stroke="#ae3e21" d="M7 32C7 1 57 1 57 32C61 63 3 63 7 32"/>
      <path fill="#fff5da" d="M9 32Q11 19 20 20C29 20 26 27 32 27S36 20 44 20Q54 20 55 32C57 57 7 57 9 32"/>
      <path d="M25 18Q20 13 28 14C30 7 39 12 35 15Q43 13 39 18H32Q28 17 32 15" stroke={gold} strokeWidth="2" fill="none"/>
      {[20,44].map(x=><g key={x} transform={`translate(${x} 29)`}>
        <ellipse cy="7" rx="5" ry="2.5" fill="#ff9982"/>
        {smile||(emoji==='👌'&&x===44)?<path d={emoji==='🙏'?'M-4 0Q0 5 4 0':'M-4 1Q0-6 4 1'} stroke={ink} strokeWidth="2.5" fill="none"/>:
          <g transform={emoji==='🤔'?'translate(2 -2)':undefined}>
            <circle r="5.6" fill={ink} stroke={gold} strokeWidth="1.6"/>
            <circle cx="-1.6" cy="-2" r="1.8" fill="white"/>
          </g>}
      </g>)}
      <path d="M27 37Q3 49 4 36M37 37Q61 49 60 36" stroke="#c47c22" fill="none"/>
      <path d={emoji==='🤔'?'M28 36L36 35':'M27 36Q32 42 37 36'} stroke={ink} strokeWidth="2" fill="none"/>
    </g>
    <g stroke={gold} strokeWidth="1.5" strokeLinejoin="round">{motifs[emoji]}</g>
  </svg>;
}
