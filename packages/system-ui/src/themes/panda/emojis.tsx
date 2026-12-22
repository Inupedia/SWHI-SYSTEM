import * as React from 'react';
import type { ThemeCoreEmoji, ThemeEmojiGlyphProps } from '../types';

const ink = '#241e27', pink = '#ff9793', gold = '#ffd259', jade = '#7fc554', red = '#fa6361';
const spark = 'M0-11Q1-1 10 0Q1 1 0 11Q-1 1-10 0Q-1-1 0-11';
const sides = [-1, 1];

function Face({ emoji, fur, black, blush }: { emoji: ThemeCoreEmoji; fur: string; black: string; blush: string }) {
  const think = emoji === '🤔';
  const grin = emoji === '😁';
  const closed = ['😄', '😁', '😊', '🙏', '🙌', '👏', '☕'].includes(emoji);
  const open = ['😄', '🥳', '🎉', '💪', '😅', '🙌'].includes(emoji);
  return <g transform={think ? 'rotate(-12 50 55)' : emoji === '👌' ? 'rotate(9 50 55)' : undefined}>
    {sides.map(s => <g key={s} transform={`translate(${50 + s * 30} 28)`}>
      <circle r="15" fill={black} /><circle cy="2" r="9" fill="#786464" />
      <path d="M-11-5Q-7-14 4-11" fill="none" stroke="#b1a097" strokeWidth="2" strokeLinecap="round" />
    </g>)}
    <path d="M7 57C6 37 23 21 45 20L41 16L52 19L59 16L57 20C80 21 94 39 93 58C96 97 2 97 7 57" fill={fur} stroke="#806f60" strokeWidth="1.5" />
    <path d="M22 36Q32 23 49 24Q33 27 22 36" fill="white" />
    {sides.map(s => <g key={s} transform={`translate(${50 + s * 20} 52)`}>
      <ellipse rx="13" ry="16" fill={black} transform={`rotate(${-s * 36})`} />
      <ellipse cx={s * 7} cy="15" rx="12" ry="7" fill={blush} />
      {closed || (emoji === '👌' && s === 1) ? <path d={emoji === '☕' || emoji === '🙏' ? 'M-7-1Q0 6 7-1' : 'M-7 2Q0-8 7 2'} stroke="white" strokeWidth="3.3" strokeLinecap="round" fill="none" /> :
        <g transform={think ? 'translate(2 -3)' : undefined}>
          <circle r="8" fill="#fff9ec" /><circle r="6.6" cy={think ? -1 : 0} fill="#181421" />
          <circle cx="-2" cy="-2" r="2.6" fill="white" /><circle cx="3" cy="1" r="1.3" fill="white" />
          {emoji === '💡' && <path d={spark} fill={gold} transform="scale(.72)" />}
        </g>}
      {think && <path d={s === 1 ? 'M-6-15l11-4' : 'M-5-20l10 3'} stroke={ink} strokeWidth="3.5" strokeLinecap="round" />}
    </g>)}
    <path d="M44 60Q50 55 56 60Q50 69 44 60" fill={black} />
    {grin ? <g><path d="M36 66Q50 69 64 66Q62 79 50 79Q38 79 36 66" fill="white" stroke={ink} strokeWidth="2" />
      <path d="M39 72H61M46 68V78M54 68V78" stroke="#afa4a1" /></g> :
      open ? <g><path d="M39 66Q50 69 61 66Q60 79 50 79Q40 79 39 66" fill="#592334" />
        <path d="M43 74Q50 69 57 74Q50 83 43 74" fill={pink} /></g> :
        <path d={think ? 'M43 70Q50 65 55 69' : emoji === '💡' ? 'M46 70a4 4 0 1 0 8 0a4 4 0 1 0-8 0' : 'M41 66Q46 72 50 65Q54 72 59 66'} fill="none" stroke={ink} strokeLinecap="round" strokeWidth="2.7" />}
  </g>
}

function Prop({ emoji, black }: { emoji: ThemeCoreEmoji; black: string }) {
  const hand = <g fill={black} stroke="#fff5d9" strokeWidth="1.7">
    <path d="M-12 13C-24 1-18-9-13-8Q-13-17-6-14Q-2-22 4-15Q13-18 14-8Q21 7 10 14Z" />
    <path d="M-8 5Q0-9 8 5Q9 11 0 9Q-9 11-8 5" fill={pink} stroke="none" />
    {[-8, 0, 8].map(x => <circle key={x} cx={x} cy={x ? -6 : -10} r="3" fill={pink} stroke="none" />)}
  </g>
  const confetti = <g fill="none" strokeWidth="5">
    <path d="M8 37Q21 24 11 11M62 17Q72 6 81 12" stroke={red} />
    <path d="M82 34Q97 30 92 14M30 4L35 14" stroke={gold} />
    <path d="M52 4l-8 9M4 52l8-7" stroke={jade} />
  </g>
  switch (emoji) {
    case '👍': return <g stroke="#fff2d8" strokeWidth="2">
      <path d="M60 91V72Q74 66 74 53C77 44 87 50 82 65H93Q100 67 96 74Q99 80 94 83Q96 90 89 94H72Z" fill={black} />
      <path d="M87 74H96M86 83H94" stroke="#9c8884" /><path d={spark} transform="translate(90 41) scale(.7)" fill={gold} />
    </g>
    case '👌': return <g fill={black} stroke="#fff7e9" strokeWidth="2">
      <path fillRule="evenodd" d="M66 92C49 71 66 59 76 64L73 51Q77 44 82 51L85 61L88 49Q96 45 95 56L93 66Q101 58 99 70Q95 94 83 95ZM66 77A6 6 0 1 0 78 77A6 6 0 1 0 66 77" />
      <path d={spark} transform="translate(13 60)" fill={jade} />
    </g>
    case '👏': return <>
      <g transform="translate(62 73) rotate(-38)">{hand}</g><g transform="translate(42 81) rotate(33)">{hand}</g>
      <path d="M24 73L10 68M25 82L9 88M79 61L91 53M82 69L97 70" stroke={gold} strokeWidth="5" />
    </>
    case '🙌': return <>{sides.map(s => <g key={s} transform={`translate(${50 + s * 36} 42) rotate(${s * 18}) scale(.85)`}>{hand}</g>)}
      <path d="M50 14V2M40 17L32 7M60 17L68 7" stroke={gold} strokeWidth="5" /></>
    case '🤝': return <g stroke="#fff7df" strokeWidth="2" fill={black}>
      <path d="M7 77L24 65L38 74L51 70L73 87L60 97L30 88L21 94Z" />
      <path d="M96 78L77 66L66 73L50 69L35 80Q38 89 53 80L69 92L81 85L87 91Z" />
      <path d="M19 69L29 89M78 69L84 87" stroke={jade} strokeWidth="6" />
      <path d="M46 94l5-6m4 8 4-5" stroke={pink} />
    </g>
    case '🙏': return <>{sides.map(s => <g key={s} transform={`translate(50 0) scale(${s} 1)`}>
      <path d="M0 89V63Q5 54 10 68L16 79L27 85L19 97Z" stroke="#fff0ce" strokeWidth="2" fill={black} />
      <path d="M19 81L12 93" stroke={jade} strokeWidth="6" />
      <path d={spark} fill={gold} transform="translate(26 72) scale(.58)" />
    </g>)}</>
    case '😊': return <>{sides.map(s => <g key={s} transform={`translate(${50 + s * 32} 70)`}>
      <path d="M0 10C-22-5-6-15 0-6C6-15 22-5 0 10" fill={red} /></g>)}</>
    case '😄': return <>{sides.map(s => <g key={s} transform={`translate(${50 + s * 32} 77) rotate(${-s * 23}) scale(.72)`}>{hand}</g>)}</>
    case '😁': return <g fill={gold}><path d={spark} transform="translate(65 69)" /><path d={spark} transform="translate(12 36) scale(.8)" /></g>
    case '🤔': return <g><path d="M37 92Q22 78 34 67Q40 64 41 78L62 73Q72 78 57 84Q56 99 37 92" stroke="white" strokeWidth="2" fill={black} />
      <path d="M76 12C80-1 102 8 88 18L84 22V25M84 29V34" stroke="#dc9231" strokeWidth="5" fill="none" /></g>
    case '😅': return <g><path d="M78 7Q48 45 78 45Q104 44 78 7" fill="#69cbed" stroke="white" strokeWidth="2" /><ellipse cx="72" cy="33" rx="3" ry="5" fill="white" /></g>
    case '🥳': return <>{confetti}<path d="M16 32L31 4L53 27Z" fill={red} stroke="#b23546" />
      <path d="M24 17L41 15M20 25L46 22" stroke={gold} strokeWidth="5" /><circle cx="31" cy="6" r="5" fill={jade} />
      <path d="M53 71L88 84L95 66Z" fill={gold} stroke="#db7a3a" strokeWidth="2" /></>
    case '💡': return <g stroke="#d68624" strokeWidth="2.5"><path d="M42 33C42 27 34 25 34 17C34-3 66-3 66 17C66 25 58 27 58 33Z" fill={gold} />
      <path d="M43 35H57M44 40H56M26 15H16M74 15H84M28 6L21 1M72 6L79 1" />
      <path d="M44 15L50 24L56 15M50 24V31" stroke="white" fill="none" /></g>
    case '📌': return <g transform="translate(72 69) rotate(36)">
      <path d="M-3 2H3L0 31Z" stroke="#656276" fill="white" />
      <path d="M-13-22H13V-16H8V-3L17 6H-17L-8-3V-16H-13Z" fill={red} stroke="#aa2b3e" strokeWidth="2" />
      <path d="M-8-19H6M-4-13V-5" stroke="#ffd8ba" strokeWidth="3" /></g>
    case '✅': return <g><circle cx="75" cy="73" r="22" fill="#39b977" stroke="white" strokeWidth="3" />
      <path d="M62 73L71 82L88 63" stroke="white" strokeWidth="7" fill="none" strokeLinecap="round" /></g>
    case '💪': return <g><path d="M45 89Q41 60 75 71L77 54L66 52Q61 36 78 37L89 42L97 77Q90 102 45 89" fill={black} stroke="#fff7dc" strokeWidth="2" />
      <path d="M52 78Q65 65 77 78M77 54L89 51" stroke="#948486" strokeWidth="4" fill="none" /><path d={spark} transform="translate(93 30) scale(.65)" fill={gold} /></g>
    case '☕': return <g><path d="M31 72H69L66 93Q50 99 34 93Z" fill="#639e4a" stroke="#325c35" strokeWidth="2" />
      <ellipse cx="50" cy="72" rx="19" ry="5" stroke="#e0ed91" strokeWidth="3" fill="#864e23" />
      <path d="M33 88H67" stroke="#cddc6c" strokeWidth="4" />
      {sides.map(s => <ellipse key={s} cx={50 + s * 20} cy="84" rx="10" ry="11" fill={black} />)}
      <path d="M51 67C62 60 41 57 52 47" stroke="white" strokeWidth="4" fill="none" /></g>
    case '🎉': return <>{confetti}<path d="M6 96L17 55L46 81Z" fill={gold} stroke="#ca6b2d" strokeWidth="2" />
      <path d="M12 71L29 88M9 82L17 91" stroke={red} strokeWidth="6" />
      <path d="M29 64Q26 27 43 23Q44 44 29 64M36 66Q53 44 73 59Q48 58 36 66" fill={jade} />
      <path d="M37 70Q79 72 77 43Q76 30 96 42" fill="none" stroke={red} strokeWidth="4" /></>
  }
}

export function PandaEmojiGlyph({ emoji, size = 32, className }: ThemeEmojiGlyphProps) {
  const id = React.useId();
  return <svg role="img" aria-label={emoji} width={size} height={size} className={className} viewBox="0 0 100 100">
    <defs>
      <radialGradient id={id + 'fur'} cx=".42" cy=".26" r=".8">
        <stop stopColor="#fffef7" /><stop offset=".7" stopColor="#fff6e4" /><stop offset="1" stopColor="#cab7a7" />
      </radialGradient>
      <radialGradient id={id + 'ink'} cx=".32" cy=".23" r=".8">
        <stop stopColor="#60595c" /><stop offset=".65" stopColor={ink} /><stop offset="1" stopColor="#110f19" />
      </radialGradient>
      <radialGradient id={id + 'pink'}><stop stopColor={pink} /><stop offset="1" stopColor={pink} stopOpacity="0" /></radialGradient>
    </defs>
    <Face emoji={emoji} black={`url(#${id}ink)`} fur={`url(#${id}fur)`} blush={`url(#${id}pink)`} />
    <Prop emoji={emoji} black={`url(#${id}ink)`} />
  </svg>
}
