import * as React from 'react';
import type { ThemeMascotRigProps, ThemeAuthPeekProps, ThemeSpotlightPeekProps } from '../types';

function Paint({ id }: { id: string }) {
  return (
    <defs>
      <radialGradient id={id + 'skin'} cx=".36" cy=".19" r=".82">
        <stop stopColor="#e4ffff" />
        <stop offset=".31" stopColor="#96edff" />
        <stop offset=".66" stopColor="#36c4ee" />
        <stop offset=".89" stopColor="#238bd2" />
        <stop offset="1" stopColor="#145fab" />
      </radialGradient>
      <linearGradient id={id + 'pearl'} x2="0" y2="1">
        <stop stopColor="#c4f8ff" />
        <stop offset=".45" stopColor="white" />
        <stop offset=".83" stopColor="#e3f6ff" />
        <stop offset="1" stopColor="#91cbe9" />
      </linearGradient>
      <linearGradient id={id + 'fin'} x1=".1" y1=".1" x2=".8" y2=".95">
        <stop stopColor="#c7ffff" />
        <stop offset=".32" stopColor="#49def4" />
        <stop offset=".68" stopColor="#1b9edf" />
        <stop offset="1" stopColor="#205dbe" />
      </linearGradient>
      <radialGradient id={id + 'bubble'} cx=".45" cy=".39" r=".62">
        <stop stopColor="#d9ffff" stopOpacity=".18" />
        <stop offset=".66" stopColor="#40ddff" stopOpacity=".44" />
        <stop offset=".84" stopColor="#459aea" />
        <stop offset="1" stopColor="#deffff" />
      </radialGradient>
      <linearGradient id={id + 'iris'} x2="0" y2="1">
        <stop stopColor="#061a40" />
        <stop offset=".62" stopColor="#0a3d70" />
        <stop offset="1" stopColor="#13e5ee" />
      </linearGradient>
      <g id={id + 'drop'}>
        <circle r="5" fill={'url(#' + id + 'bubble)'} stroke="#eaffff" strokeWidth=".6" />
        <path d="M-3 0Q-3-2-1-3M2 3l1-1" fill="none" stroke="white" strokeLinecap="round" />
      </g>
      <g id={id + 'flipper'}>
        <path d="M0 0C-11-3-24 15-21 24S3 21 8 6Q8 0 0 0" fill={'url(#' + id + 'fin)'} stroke="#1e86bf" />
        <path d="M-18 20Q-16 9-5 5Q-14 12-18 20" fill="#cfffff" />
      </g>
    </defs>
  );
}

type FaceProps = Pick<ThemeMascotRigProps, 'gazeX' | 'gazeY' | 'blinking' | 'happy'> & {
  id: string;
  blink?: boolean;
  sleepy?: boolean;
  puzzled?: boolean;
};

function Head({ id, gazeX = 0, gazeY = 0, blinking, happy, blink, sleepy, puzzled }: FaceProps) {
  return (
    <g data-part="head" strokeLinecap="round">
      <path
        d="M17 64C15 39 36 23 60 23S105 39 103 64C102 84 83 94 60 94S18 84 17 64"
        fill={'url(#' + id + 'skin)'}
        stroke="#247fb9"
        strokeWidth="1.2"
      />
      <path d="M19 66Q29 82 45 70Q60 58 75 70Q91 82 101 66C98 99 23 101 19 66" fill={'url(#' + id + 'pearl)'} />
      <path d="M25 49C28 33 58 21 78 31C55 27 40 45 25 49" fill="white" opacity=".54" />
      <ellipse cx="38" cy="37" rx="7" ry="2.4" transform="rotate(-28 38 37)" fill="white" />
      <use href={'#' + id + 'drop'} transform="translate(83 39) scale(.76)" />
      <circle cx="89" cy="44" r="1.6" fill="white" />
      <g data-part="eyes">
        {[-1, 1].map((s) => (
          <g key={s} transform={'translate(' + (60 + s * 22) + ' 58)'}>
            <ellipse cy="11" rx="8" ry="3.4" fill="#ff9cae" opacity=".72" />
            {blinking || sleepy ? (
              <path d={sleepy ? 'M-7 0Q0 7 7 0' : 'M-7 2Q0-6 7 2'} stroke="#12385e" strokeWidth="3" fill="none" />
            ) : (
              <g>
                {blink && (
                  <animateTransform
                    attributeName="transform"
                    type="scale"
                    values="1 1;1 1;1 .05;1 1"
                    keyTimes="0;.94;.97;1"
                    dur="3.6s"
                    repeatCount="indefinite"
                  />
                )}
                <ellipse rx="9" ry="10" fill="white" />
                <g data-part="pupils" transform={'translate(' + gazeX * 2 + ' ' + gazeY * 2 + ')'}>
                  <ellipse rx="7" ry="8" fill={'url(#' + id + 'iris)'} />
                  <ellipse cy="-1" rx="5" ry="5.8" fill="#081d3c" />
                  <circle cx="-2.4" cy="-3" r="2.7" fill="white" />
                  <circle cx="3" cy="2" r="1.35" fill="#eaffff" />
                </g>
              </g>
            )}
            {puzzled && <path d={s < 0 ? 'M-5-15L5-12' : 'M-5-16L5-19'} stroke="#156390" strokeWidth="2.5" />}
          </g>
        ))}
      </g>
      {happy && (
        <>
          <path d="M46 75Q60 82 74 75Q60 100 46 75" fill="#812e59" />
          <path d="M53 83Q60 78 67 83Q60 90 53 83" fill="#ff91a1" />
        </>
      )}
      <path d={puzzled ? 'M54 79Q60 75 66 79' : 'M42 72C47 80 73 80 78 72'} stroke="#123f67" strokeWidth="2.5" fill="none" />
      <g fill={'url(#' + id + 'bubble)'} stroke="#f2ffff">
        <ellipse cx="60" cy="19" rx="18" ry="3.4" />
        <path d="M60 3C45 21 75 21 60 3M46 9Q44 21 52 16ZM74 9Q76 21 68 16Z" />
        <circle cx="59" cy="11" r="1.2" fill="white" />
      </g>
    </g>
  );
}

function Bubbles({
  id,
  still,
  slow,
  rainbow,
  burst,
}: {
  id: string;
  still?: boolean;
  slow?: boolean;
  rainbow?: boolean;
  burst?: boolean;
}) {
  return (
    <g data-part="bubbles">
      {(rainbow || burst ? [-1, 1] : [-1]).map((side) => (
        <g key={side} transform={'translate(60 0) scale(' + side + ' 1)'}>
          {[0, 1, 2, 3].map((i) => (
            <g key={i} transform={'translate(' + (50 + (i % 2) * 7) + ' ' + (66 - i * 15) + ')'}>
              <g>
                {!still && (
                  <>
                    <animateTransform
                      attributeName="transform"
                      type="translate"
                      values="0 6;4 -6;0 -21"
                      dur={slow ? '6s' : burst ? '.8s' : '2.6s'}
                      begin={-i * 0.65 + 's'}
                      repeatCount="indefinite"
                    />
                    <animate
                      attributeName="opacity"
                      values="0;1;1;0"
                      dur={slow ? '6s' : burst ? '.8s' : '2.6s'}
                      begin={-i * 0.65 + 's'}
                      repeatCount="indefinite"
                    />
                  </>
                )}
                {rainbow && <circle r="5" fill={['#ff7496', '#ffce37', '#4bfda7', '#c98aff'][i]} />}
                <use href={'#' + id + 'drop'} transform={rainbow ? '' : 'scale(' + (i % 2 ? 0.55 : 1) + ')'} />
              </g>
            </g>
          ))}
        </g>
      ))}
    </g>
  );
}

function Surf({ double }: { double: boolean }) {
  return (
    <g stroke="#edffff" strokeWidth="2" fill="#40dfff" fillOpacity=".48">
      <ellipse cx="76" cy="111" rx="64" ry="8" />
      {double && <ellipse cx="76" cy="111" rx="74" ry="14" fill="none" />}
      <path d="M15 111Q23 106 8 91Q27 94 31 105Q36 99 34 94Q47 100 49 113M101 113Q112 95 123 98L119 105Q131 92 145 93Q133 98 134 110" />
    </g>
  );
}

export function JiangtunMascotRig({
  state,
  facing,
  gazeX = 0,
  gazeY = 0,
  blinking,
  happy,
  size = 112,
  reduceMotion: still,
}: ThemeMascotRigProps) {
  const id = React.useId();
  const sign = facing === 'left' ? 1 : -1;
  const swim = state === 'walk',
    climb = state === 'climb',
    rest = state === 'perch',
    sleep = state === 'sleep';
  const drag = state === 'dragged',
    alert = state === 'alert',
    spin = state === 'interact';
  const tilt = climb ? 48 : swim ? 10 : drag ? -14 : spin ? 22 : 0;
  const lift = alert ? 30 : sleep ? 31 : rest ? 20 : climb ? -3 : 9;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 -14 160 160"
      aria-hidden="true"
      style={{ overflow: 'visible', pointerEvents: 'none' }}
    >
      <Paint id={id} />
      <g transform={sign < 0 ? 'translate(160 0) scale(-1 1)' : undefined}>
        <g key={state}>
          {!still && (
            <animateTransform
              attributeName="transform"
              type="translate"
              values={climb ? '0 9;-4 -8;0 9' : swim ? '4 0;-4 2;4 0' : spin ? '0 4;0 -13;0 4' : '0 0;0 -4;0 0'}
              dur={sleep ? '5s' : spin ? '1.3s' : swim || climb ? '1s' : '2.8s'}
              repeatCount="indefinite"
            />
          )}
          <g transform={'translate(-4 ' + lift + ') rotate(' + tilt + ' 78 64)'}>
            <g>
              {spin && !still && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="0 78 64;360 78 64"
                  dur="1.3s"
                  repeatCount="indefinite"
                />
              )}
              <g data-part="tail">
                {!still && (
                  <animateTransform
                    attributeName="transform"
                    type="rotate"
                    values="-10 122 77;13 122 77;-10 122 77"
                    dur={swim || climb ? '.52s' : sleep ? '6s' : '2s'}
                    repeatCount="indefinite"
                  />
                )}
                <path
                  d="M120 80Q134 69 124 44Q141 47 143 62Q154 56 162 55Q157 76 136 75L130 85"
                  fill={'url(#' + id + 'fin)'}
                  stroke="#1477b9"
                />
                <path d="M129 49Q138 55 138 65M145 67L156 60" stroke="#afffff" strokeWidth="2" fill="none" />
              </g>
              <path data-part="body" d="M58 43C101 24 103 83 136 69Q130 105 66 99Z" fill={'url(#' + id + 'skin)'} />
              <path d="M60 81Q104 100 132 78Q114 108 57 97" fill={'url(#' + id + 'pearl)'} />
              <Head
                id={id}
                gazeX={gazeX * sign}
                gazeY={gazeY}
                blinking={blinking || rest}
                sleepy={sleep}
                happy={happy || rest || spin}
              />
              <g data-part="fins" transform={rest || sleep ? 'translate(0 -3)' : undefined}>
                {[1, -1].map((s) => (
                  <g
                    key={s}
                    transform={
                      'translate(' +
                      (s === 1 ? 28 : 91) +
                      ' 82) scale(' +
                      s +
                      ' 1) rotate(' +
                      (swim ? (s === 1 ? -68 : 35) : rest || sleep ? 30 : 0) +
                      ')'
                    }
                  >
                    <use href={'#' + id + 'flipper'}>
                      {!still && (
                        <animateTransform
                          attributeName="transform"
                          type="rotate"
                          values={drag ? '-40;65;-40' : '-6;8;-6'}
                          dur={drag ? '.28s' : '2s'}
                          repeatCount="indefinite"
                        />
                      )}
                    </use>
                  </g>
                ))}
              </g>
              {alert && (
                <g transform="translate(60 0)" stroke="white" strokeWidth="1.5">
                  <path d="M-6-3L-3-22H3L6-3" fill="#ff7048" />
                  <path d="M-4-14H4" strokeWidth="5" />
                  <rect x="-14" y="-6" width="28" height="9" rx="4" fill="#ff9237" />
                  <circle cy="-23" r="5" fill="#ffdf41">
                    {!still && <animate attributeName="r" values="4;7;4" dur=".8s" repeatCount="indefinite" />}
                  </circle>
                  <path d="M-17-26V-10M-25-18H-9M18-19V-7M12-13H24" strokeWidth="3" />
                </g>
              )}
            </g>
          </g>
          <g transform="translate(5 10)">
            <Bubbles id={id} still={still} slow={sleep} burst={drag || alert || spin || climb} />
          </g>
        </g>
        {(rest || sleep || spin || climb) && (
          <g transform={sleep ? 'translate(0 9)' : undefined}>
            <Surf double={spin} />
          </g>
        )}
        {sleep && (
          <g
            transform={sign < 0 ? 'translate(242 0) scale(-1 1)' : undefined}
            fill="#e9ffff"
            stroke="#298cca"
            paintOrder="stroke"
            strokeWidth="3"
            fontWeight="bold"
          >
            <text x="101" y="51" fontSize="24">
              Z
            </text>
            <text x="119" y="36" fontSize="17">
              z
            </text>
            <text x="133" y="26">
              z
            </text>
          </g>
        )}
      </g>
    </svg>
  );
}

function Peek({ mode, gazeX, gazeY, reduceMotion: still, spot }: ThemeAuthPeekProps & { gazeY?: number; spot?: boolean }) {
  const id = React.useId();
  const cover = mode === 'cover' || mode === 'peek';
  return (
    <svg
      viewBox={spot ? '-5 0 130 98' : '-5 0 130 109'}
      width={spot ? 118 : 148}
      height={spot ? 88 : 124}
      preserveAspectRatio="xMidYMax meet"
      aria-hidden="true"
      style={{ overflow: 'visible', pointerEvents: 'none', display: 'block' }}
    >
      <Paint id={id} />
      <g transform={mode === 'confused' ? 'rotate(-10 60 70)' : undefined}>
        {!spot && <ellipse cx="60" cy="89" rx="34" ry="20" fill={'url(#' + id + 'pearl)'} />}
        <Head
          id={id}
          gazeX={gazeX}
          gazeY={gazeY}
          blink={!still && !cover}
          happy={mode === 'happy'}
          puzzled={mode === 'confused'}
        />
        {[-1, 1].map((s) => {
          const hide = cover && !(mode === 'peek' && s === 1);
          const angle = hide ? 165 : mode === 'peek' ? 120 : mode === 'happy' && !spot ? 73 : 34;
          return (
            <g
              key={s}
              transform={
                'translate(' + (60 + 32 * s) + ' ' + (cover ? 80 : mode === 'happy' && !spot ? 68 : 78) + ') scale(' + -s + ' 1)'
              }
            >
              <g style={{ transform: 'rotate(' + angle + 'deg)', transition: still ? 'none' : 'transform 260ms ease-out' }}>
                <use href={'#' + id + 'flipper'} transform={cover ? 'scale(1.35 1.42)' : 'scale(.84)'} />
              </g>
            </g>
          );
        })}
      </g>
      <Bubbles id={id} still={still} rainbow={mode === 'happy'} />
      {mode === 'confused' && (
        <g fill="#47dafa" stroke="white" strokeWidth="2">
          <circle cx="105" cy="19" r="14" />
          <path d="M100 15C100 6 117 12 106 19L105 22M105 25V28" strokeWidth="3.5" fill="none" />
        </g>
      )}
    </svg>
  );
}

export function JiangtunSpotlightPeek({ mood, ...props }: ThemeSpotlightPeekProps) {
  return <Peek {...props} spot mode={mood === 'found' ? 'happy' : mood === 'empty' ? 'confused' : 'idle'} />;
}

export function JiangtunAuthPeek(props: ThemeAuthPeekProps) {
  return <Peek {...props} />;
}
