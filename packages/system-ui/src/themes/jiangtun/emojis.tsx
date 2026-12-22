import * as React from 'react';
import type { ThemeEmojiGlyphProps, ThemeCoreEmoji } from '../types';

const ink = '#103259',
  gold = '#ffbc38',
  rose = '#ff587d';

function Star({ x, y }: { x: number; y: number }) {
  return (
    <path
      transform={'translate(' + x + ' ' + y + ')'}
      d="M0-9Q1-1 8 0Q1 1 0 9Q-1 1-8 0Q-1-1 0-9"
      fill="#ffdf46"
      stroke="white"
      strokeWidth="1.4"
    />
  );
}

function Confetti() {
  return <path d="M9 30L4 25M20 15L18 7M54 12L59 6M68 23L74 16M39 11L41 4" fill="none" stroke={rose} strokeWidth="5" />;
}

function Gesture({ emoji, id }: { emoji: ThemeCoreEmoji; id: string }) {
  const blue = 'url(#' + id + 'fin)';
  const pair = (angle: number, spread: number, y: number) =>
    [-1, 1].map((s) => (
      <g key={s} transform={'translate(' + (40 + s * spread) + ' ' + y + ') scale(' + s + ' 1) rotate(' + angle + ')'}>
        <path d="M-6 9C-12-2-3-21 4-19S14 6 5 10Z" fill={blue} stroke="#eaffff" strokeWidth="2" />
        <path d="M4-14Q9-5 6 0" stroke="#affaff" strokeWidth="2" fill="none" />
      </g>
    ));
  switch (emoji) {
    case '👍':
      return (
        <>
          <Star x={68} y={29} />
          <path d="M48 55Q54 50 56 40Q57 33 63 37Q66 40 64 48H73Q81 50 74 57Q78 62 73 65Q74 72 66 73L48 71Z" fill={blue} />
        </>
      );
    case '👌':
      return (
        <>
          <Star x={10} y={18} />
          <path
            fill={blue}
            fillRule="evenodd"
            d="M50 69Q41 59 52 50L50 38Q53 33 57 45L61 34Q66 32 65 46L72 39Q78 39 72 51C86 66 62 83 50 69M57 59A6 6 0 1 0 69 59A6 6 0 1 0 57 59"
          />
        </>
      );
    case '👏':
      return (
        <>
          {pair(-27, 11, 65)}
          <path d="M32 48L28 43M40 46V40M48 48L52 43" stroke={gold} strokeWidth="4" />
        </>
      );
    case '🙌':
      return (
        <>
          <Confetti />
          {pair(-21, 31, 42)}
        </>
      );
    case '🤝':
      return (
        <>
          <path d="M3 64L21 52L42 55L58 50L77 63L60 74L36 71L21 75Z" fill={blue} />
          <path d="M25 59L38 53L51 56L60 66L50 74L31 70L23 64Z" fill="#ffd387" />
          <path d="M51 56Q38 49 33 62Q35 67 43 61L55 70" stroke="#99552b" strokeWidth="3" fill="none" />
        </>
      );
    case '🙏':
      return (
        <>
          {pair(-9, 8, 66)}
          <Star x={40} y={42} />
        </>
      );
    case '😊':
      return <path d="M40 23C14 7 35-5 40 7C49-6 65 8 40 23" fill={rose} />;
    case '😄':
      return (
        <>
          <Star x={13} y={19} />
          <Star x={68} y={48} />
        </>
      );
    case '😁':
      return <Star x={57} y={55} />;
    case '🤔':
      return (
        <>
          <path d="M19 70Q10 56 29 55L43 54Q55 59 37 64L32 73Z" fill={blue} />
          <path d="M55 11C56-1 78 2 70 13L64 18M64 25V26" fill="none" stroke={gold} strokeWidth="6" />
        </>
      );
    case '😅':
      return (
        <>
          <path d="M64 7Q42 36 65 37Q84 35 64 7" fill={blue} />
          <path d="M60 24L59 28" strokeWidth="4" />
        </>
      );
    case '🥳':
      return (
        <>
          <Confetti />
          <path d="M21 21L42 3L49 23Z" fill={rose} />
          <path d="M31 13L46 15" stroke={gold} strokeWidth="5" />
          <path d="M43 54L71 61Q78 73 65 70" fill="none" stroke={gold} strokeWidth="6" />
        </>
      );
    case '💡':
      return (
        <>
          <path d="M32 19C11-7 70-7 48 19L46 25H34Z" fill="#ffdc45" />
          <path d="M35 25H45M38 30H42" stroke={ink} strokeWidth="4" />
          <path d="M37 13L40 19L44 13M20 10L14 7M60 10L66 6" fill="none" strokeWidth="3" />
        </>
      );
    case '📌':
      return (
        <g transform="rotate(37 60 54)">
          <path d="M60 58V79" stroke={ink} strokeWidth="4" />
          <path d="M46 38H74L69 45V54L76 60H44L51 54V45Z" fill={rose} />
          <path d="M55 44V51" strokeWidth="3" />
        </g>
      );
    case '✅':
      return (
        <>
          <circle cx="60" cy="58" r="18" fill="#06bb86" />
          <path d="M50 58L57 65L70 50" fill="none" strokeWidth="6" />
        </>
      );
    case '💪':
      return (
        <>
          <Star x={70} y={23} />
          <path d="M41 66Q42 49 60 56L58 49Q47 50 52 39L62 35Q71 35 70 46L77 62Q78 73 61 75Q46 76 41 66" fill={blue} />
        </>
      );
    case '☕':
      return (
        <>
          <circle cx="67" cy="61" r="8" fill="none" strokeWidth="5" />
          <path d="M28 52H65Q65 77 52 77H41Q28 77 28 52" fill="#ffc180" />
          <ellipse cx="46" cy="52" rx="18" ry="5" fill="#7c4127" />
          <path d="M41 45Q47 41 41 35M52 45Q57 41 52 35" fill="none" strokeWidth="3" />
        </>
      );
    case '🎉':
      return (
        <>
          <Confetti />
          <path d="M3 77L14 39L43 66Z" fill={gold} />
          <path d="M10 57L25 70M20 41Q31 32 29 22M34 50Q41 39 50 43" stroke={rose} strokeWidth="5" fill="none" />
          <Star x={57} y={19} />
        </>
      );
  }
}

export function JiangtunEmojiGlyph({ emoji, size = 32, className }: ThemeEmojiGlyphProps) {
  const id = React.useId();
  const closed = '😊😄😁😅☕🙏'.includes(emoji);
  const laugh = '👏🙌😄😅🎉💪'.includes(emoji);
  return (
    <svg
      viewBox="0 0 80 80"
      width={size}
      height={size}
      className={className}
      role="img"
      aria-label={emoji}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <defs>
        <radialGradient id={id + 'face'} cx=".38" cy=".16" r=".86">
          <stop stopColor="#e8ffff" />
          <stop offset=".47" stopColor="#59e3ff" />
          <stop offset=".86" stopColor="#1e9be1" />
          <stop offset="1" stopColor="#1366b1" />
        </radialGradient>
        <linearGradient id={id + 'fin'} x2="0" y2="1">
          <stop stopColor="#96ffff" />
          <stop offset=".5" stopColor="#17c9ef" />
          <stop offset="1" stopColor="#126bc8" />
        </linearGradient>
      </defs>
      <g transform={emoji === '🤔' ? 'rotate(-12 40 40)' : undefined}>
        <path
          d="M5 44C4 23 20 12 40 12S76 23 75 44C74 80 6 80 5 44"
          fill={'url(#' + id + 'face)'}
          stroke="#1578bb"
          strokeWidth="2"
        />
        <path d="M7 46Q18 57 29 48Q40 39 51 48Q63 57 73 46C69 77 10 77 7 46" fill="#edfaff" />
        <path d="M14 31Q21 15 42 17Q24 20 14 31" fill="white" />
        {[-1, 1].map((s) => (
          <g key={s} transform={'translate(' + (40 + s * 17) + ' 37)'}>
            <ellipse cy="10" rx="7" ry="3.3" fill="#ff93ad" />
            {closed || (emoji === '👌' && s === 1) ? (
              <path
                d={emoji === '☕' || emoji === '🙏' ? 'M-6 0Q0 7 6 0' : 'M-6 1Q0-8 6 1'}
                fill="none"
                stroke={ink}
                strokeWidth="4"
              />
            ) : (
              <g transform={emoji === '🤔' ? 'translate(2 -3)' : undefined}>
                <ellipse rx="7" ry="8" fill={ink} stroke="white" strokeWidth="1.4" />
                <circle cx="-2" cy="-3" r="2.8" fill="white" />
                <circle cx="2" cy="3" r="1.8" fill="#67faff" />
              </g>
            )}
          </g>
        ))}
        {emoji === '😁' ? (
          <path d="M25 50Q40 54 55 50C53 67 27 67 25 50" fill="white" stroke={ink} strokeWidth="3" />
        ) : emoji === '🥳' || emoji === '💡' ? (
          <ellipse cx="40" cy="54" rx="5" ry="6" fill={ink} />
        ) : laugh ? (
          <>
            <path d="M27 50Q40 54 53 50Q40 74 27 50" fill="#702755" />
            <path d="M34 59Q40 54 46 59Q40 65 34 59" fill="#ff899c" />
          </>
        ) : (
          <path d={emoji === '🤔' ? 'M33 51L44 49' : 'M27 51Q40 62 53 51'} stroke={ink} strokeWidth="3.5" fill="none" />
        )}
      </g>
      <g stroke="white" strokeWidth="2">
        <Gesture emoji={emoji} id={id} />
      </g>
    </svg>
  );
}
