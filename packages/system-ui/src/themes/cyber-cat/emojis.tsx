import * as React from 'react';
import type { ThemeCoreEmoji, ThemeEmojiGlyphProps } from '../types';

const mint = '#22d3ee',
  lilac = '#c084fc',
  gold = '#ffcf52',
  pink = '#ff709e';
const eyes = {
  joy: 'M15 32L20 26L25 32',
  calm: 'M15 31Q20 24 25 31',
  bright: 'M20 25V32M16 28H24',
  keen: 'M15 26L24 30',
  pixel: 'M20 26V32',
  wink: 'M15 32L23 29L15 26',
};
const mouths = {
  smile: 'M26 37Q32 44 38 37',
  tiny: 'M27 37Q29 40 32 37Q35 40 37 37',
  laugh: 'M26 36H38Q32 48 26 36Z',
  flat: 'M29 38H35',
  grin: 'M24 36H40L37 41H27Z',
  oh: 'M30 38a2 2 0 1 0 4 0a2 2 0 1 0 -4 0',
};

type Expression = [keyof typeof eyes, keyof typeof mouths, string, React.ReactNode];
const glove = 'M3 12V4Q5 1 7 4V10V1Q9 -2 11 1V10V3Q13 0 15 3V12L18 9Q22 9 20 13L14 21H6Z';
const icons: Record<ThemeCoreEmoji, Expression> = {
  '👍': ['wink', 'smile', mint, <path d="M3 12H8L14 1Q20 0 17 10H24L21 23H3ZM8 12V23" />],
  '👌': [
    'pixel',
    'tiny',
    mint,
    <path
      fillRule="evenodd"
      d="M3 9L1 3L4 1L8 7L9 0H13L14 7L19 1L22 4L17 10A9 9 0 1 1 3 9ZM7 15a4 4 0 1 0 8 0a4 4 0 1 0 -8 0"
    />,
  ],
  '👏': [
    'joy',
    'laugh',
    gold,
    <g>
      <path d={glove} transform="translate(-6 5) rotate(-24)" />
      <path d={glove} transform="translate(6 -2) rotate(22)" />
      <path d="M-3 1L-6 -4M3 -2V-8M8 0L12 -5" stroke={gold} />
    </g>,
  ],
  '🙌': [
    'bright',
    'laugh',
    gold,
    <g transform="translate(-36 1)">
      <path d={glove} />
      <path d={glove} transform="translate(57 0) scale(-1 1)" />
      <path d="M25 6L21 0M29 4V-4M33 6L37 0" stroke={gold} />
    </g>,
  ],
  '🤝': [
    'calm',
    'smile',
    mint,
    <g transform="translate(-23 0)">
      <path d="M0 6L10 2L18 5L25 2L36 6L33 15L28 16L20 23L6 16L2 17Z" />
      <path fill={lilac} d="M27 5L20 3L11 10L14 13L20 10L28 17L33 14" />
      <path d="M12 15L17 19M16 13L22 18" />
    </g>,
  ],
  '🙏': [
    'calm',
    'flat',
    lilac,
    <path transform="translate(-17 1)" d="M0 16L6 13L10 0H14L18 13L24 16L20 23L12 19L4 23ZM12 2V19" />,
  ],
  '😊': ['calm', 'tiny', pink, <path d="M0 3Q6 -4 10 3Q17 -4 20 3Q23 9 10 18Q-3 9 0 3Z" />],
  '😄': [
    'joy',
    'laugh',
    gold,
    <path d="M7 0L10 7L17 10L10 13L7 21L4 13L-3 10L4 7ZM20 -5L22 0L27 2L22 4L20 9L18 4L13 2L18 0Z" />,
  ],
  '😁': ['joy', 'grin', mint, <path d="M-26 -3V1M-21 -3V1M-16 -3V1M1 3L6 8L1 13L-4 8Z" stroke="#122446" />],
  '🤔': [
    'keen',
    'flat',
    gold,
    <g>
      <path d="M-16 11L-4 6L0 -4Q5 -7 5 -1L3 12L-3 21H-16Z" />
      <path d="M4 -27Q6 -35 14 -32Q21 -28 13 -23L11 -20M11 -16V-15" fill="none" stroke={gold} strokeWidth="4" />
    </g>,
  ],
  '😅': ['wink', 'grin', mint, <path transform="translate(2 -31)" d="M10 0Q26 22 10 22Q-6 22 10 0Z" />],
  '🥳': [
    'wink',
    'oh',
    lilac,
    <g>
      <path d="M-13 0L11 6L15 1L20 7L14 13L-13 3Z" />
      <path d="M-27 -25L-15 -38L-3 -23Z" fill={gold} />
      <path d="M-20 -32L-10 -29M5 -15L11 -18M-45 -20L-40 -17" stroke={pink} strokeWidth="4" />
    </g>,
  ],
  '💡': [
    'bright',
    'oh',
    gold,
    <g>
      <path d="M6 17C-8 -2 28 -8 15 17V22H6ZM6 17H15M11 17V10" />
      <path d="M-2 1L-6 -3M10 -3V-9M21 1L25 -3" stroke={gold} />
    </g>,
  ],
  '📌': ['keen', 'tiny', pink, <path d="M0 24L8 12L4 8L14 6L17 0L26 9L20 12L18 21L14 17Z" />],
  '✅': [
    'wink',
    'smile',
    '#48f4ae',
    <g>
      <path d="M1 5L6 0H20L24 4V19L20 23H5L1 19Z" />
      <path d="M6 11L11 16L20 6" strokeWidth="4" fill="none" />
    </g>,
  ],
  '💪': ['keen', 'grin', gold, <path d="M0 13Q6 7 13 12L12 5H8L10 0H18L24 18Q17 26 0 21ZM7 16Q10 12 14 13" />],
  '☕': [
    'calm',
    'tiny',
    gold,
    <g>
      <path d="M0 6H18V9H24Q26 18 17 18L14 22H4ZM17 18L18 9" />
      <path d="M5 2Q1 -3 6 -7M12 2Q8 -3 13 -7" stroke="white" fill="none" />
    </g>,
  ],
  '🎉': [
    'bright',
    'smile',
    pink,
    <g>
      <path d="M0 24L6 3L21 17ZM4 13L10 20" />
      <path d="M12 4Q10 -7 19 -6M17 9L25 1M21 13L28 11" stroke={gold} strokeWidth="3" fill="none" />
    </g>,
  ],
};

export function CyberCatEmojiGlyph({ emoji, size = 32, className }: ThemeEmojiGlyphProps) {
  const id = React.useId();
  const [eye, mouth, color, badge] = icons[emoji];
  return (
    <svg
      viewBox="0 0 68 66"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={emoji}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      <defs>
        <linearGradient id={id + 'metal'} x2=".3" y2="1">
          <stop stopColor="#879cb9" />
          <stop offset=".4" stopColor="#35435f" />
          <stop offset="1" stopColor="#090c1c" />
        </linearGradient>
        <linearGradient id={id + 'screen'} x2="0" y2="1">
          <stop stopColor="#020819" />
          <stop offset="1" stopColor="#133c55" />
        </linearGradient>
      </defs>
      <g transform={emoji === '🤔' ? 'rotate(-8 32 29)' : undefined}>
        <path
          d="M5 35L7 4L24 13H40L57 4L59 35L50 46Q32 53 14 46Z"
          fill={`url(#${id}metal)`}
          stroke="#081026"
          strokeWidth="2"
        />
        <rect x="8" y="18" width="48" height="26" rx="12" fill={`url(#${id}screen)`} stroke={mint} strokeWidth="1.6" />
        <path d="M14 24Q18 17 46 21" fill="none" stroke="white" opacity=".3" />
        {[false, true].map((right) => (
          <g key={String(right)} transform={right ? 'translate(64 0) scale(-1 1)' : undefined}>
            <path d="M10 18L11 10L18 15Z" fill={right ? lilac : mint} />
            <path d="M2 32L9 35M2 40L9 39" stroke={right ? lilac : mint} strokeWidth="2" />
            <path d={eyes[right && eye === 'wink' ? 'pixel' : eye]} fill="none" stroke={mint} strokeWidth="3.5" />
            <path d="M15 36H20" stroke={pink} strokeWidth="2.5" />
          </g>
        ))}
        <path
          d={mouths[mouth]}
          fill={mouth === 'grin' ? 'white' : mouth === 'laugh' ? pink : 'none'}
          stroke={mouth === 'laugh' ? pink : mint}
          strokeWidth="2"
        />
      </g>
      <g transform="translate(39 39)" fill={color} stroke="#111b34" strokeWidth="2">
        {badge}
      </g>
    </svg>
  );
}
