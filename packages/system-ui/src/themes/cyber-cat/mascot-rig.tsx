import * as React from 'react';
import type { ThemeMascotRigProps, ThemeSpotlightPeekProps, ThemeAuthPeekProps } from '../types';

const ice = '#22d3ee';
const uv = '#c084fc';
const sides = [1, -1];
const mirror = (s: number) => (s === 1 ? undefined : 'translate(160 0) scale(-1 1)');
type Face = ThemeAuthPeekProps['mode'] | 'empty' | 'sleep' | 'dragged' | 'blink' | 'alert';

function Alloy({ id }: { id: string }) {
  return (
    <defs>
      <linearGradient id={id + 'armor'} x2=".28" y2="1">
        {['#a3b7d2', '#52637e', '#27344b', '#141c30', '#070c19', '#36445f'].map((color, i) => (
          <stop key={color} offset={[0, 0.12, 0.34, 0.53, 0.86, 1][i]} stopColor={color} />
        ))}
      </linearGradient>
      <radialGradient id={id + 'glass'} cx=".45" cy=".8" r=".85">
        <stop stopColor="#104663" />
        <stop offset=".66" stopColor="#061426" />
        <stop offset="1" stopColor="#030715" />
      </radialGradient>
      <linearGradient id={id + 'edge'}>
        <stop stopColor={ice} />
        <stop offset=".5" stopColor="#e2ffff" />
        <stop offset="1" stopColor={uv} />
      </linearGradient>
      <linearGradient id={id + 'jet'} x2="0" y2="1">
        <stop stopColor="white" />
        <stop offset=".28" stopColor={ice} />
        <stop offset="1" stopColor="#2553ff" stopOpacity="0" />
      </linearGradient>
      <pattern id={id + 'lcd'} width="3" height="3" patternUnits="userSpaceOnUse">
        <path d="M0 0H3" stroke="#95edff" opacity=".24" />
      </pattern>
      <filter id={id + 'glow'} x="-80%" y="-80%" width="260%" height="260%">
        <feGaussianBlur stdDeviation="2" result="b" />
        <feMerge>
          <feMergeNode in="b" />
          <feMergeNode in="SourceGraphic" />
        </feMerge>
      </filter>
    </defs>
  );
}

interface HeadProps {
  id: string;
  face: Face;
  x: number;
  y: number;
  move: boolean;
  flip?: boolean;
}

function Head({ id, face, x, y, move, flip }: HeadProps) {
  const paint = (part: string) => 'url(#' + id + part + ')';
  const shell = paint('armor');
  const veil = face === 'cover' || face === 'peek';
  const message: Partial<Record<Face, string>> = { sleep: 'Zzz', dragged: 'O_O', confused: 'ERR', empty: '?  ?' };
  return (
    <g data-layer="head" strokeLinejoin="round">
      <g data-layer="ears">
        {sides.map((s) => (
          <g key={s} transform={mirror(s)}>
            <g>
              {move && face === 'dragged' && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="-12 42 37;12 42 37;-12 42 37"
                  dur=".14s"
                  repeatCount="indefinite"
                />
              )}
              <path d="M43 36L30 9" stroke="#70839f" strokeWidth="3" />
              <circle cx="30" cy="9" r="3" fill={s === 1 ? ice : uv} filter={paint('glow')} />
            </g>
            <path d="M32 53L34 17L39 12L69 32L56 53Z" fill={shell} stroke="#060e22" strokeWidth="2" />
            <path d="M38 43L40 21L59 34Z" fill="#090d20" stroke={s === 1 ? ice : uv} strokeWidth="2" />
            <path d="M43 36L44 28L51 33Z" fill={s === 1 ? ice : uv} filter={paint('glow')} />
            <path d="M31 38L27 44V57L36 63" fill={shell} stroke="#71829c" />
          </g>
        ))}
      </g>
      <path
        d="M31 57Q32 25 80 25T129 57L126 76L112 88Q80 98 48 88L34 76Z"
        fill={shell}
        stroke="#070c1b"
        strokeWidth="2.5"
      />
      <path d="M51 33Q80 21 109 33L101 39H59Z" fill="#516079" opacity=".7" />
      <path d="M63 28L70 37H90L97 28M49 83L60 90M111 83L100 90" fill="none" stroke="#101a30" strokeWidth="2" />
      <path d="M73 32H87L84 35H76Z" fill={ice} />
      <g data-layer="visor">
        <path
          d="M37 59C37 39 56 39 80 39S123 39 123 59Q123 84 97 81L80 79L63 81Q37 84 37 59Z"
          fill={paint('glass')}
          stroke={paint('edge')}
          strokeWidth="2"
        />
        <path d="M41 58Q44 42 61 43H100Q110 43 116 50Q68 45 41 58Z" fill="#c3fbff" opacity=".17" />
        <g data-layer="eyes" opacity={face === 'sleep' ? 0.54 : 1} transform={flip ? mirror(-1) : undefined}>
          <g transform={`translate(${x * 6} ${y * 4})`} fill={ice} filter={paint('glow')}>
            {message[face] ? (
              <text
                textAnchor="middle"
                x="80"
                y="68"
                fontFamily="monospace"
                fontWeight="900"
                fontSize="21"
                fill={face === 'confused' ? '#ff658e' : ice}
              >
                {message[face]}
                {move && face === 'confused' && (
                  <animate attributeName="opacity" values="1;.36;1;1" dur=".65s" repeatCount="indefinite" />
                )}
              </text>
            ) : (
              sides.map((s) =>
                face === 'cover' || (face === 'peek' && s < 0) ? null : (
                  <g key={s} transform={mirror(s)}>
                    {face === 'blink' || face === 'happy' ? (
                      <path
                        d={face === 'blink' ? 'M53 62H69' : 'M53 65L61 55L69 65'}
                        fill="none"
                        stroke={ice}
                        strokeWidth="5"
                        strokeLinecap="round"
                      />
                    ) : (
                      <path d="M57 51H65V54H68V67H65V70H57V67H54V54H57Z" fill={face === 'alert' ? uv : ice} />
                    )}
                    {['idle', 'peek', 'alert'].includes(face) && <path d="M58 54H62V59H58Z" fill="white" />}
                  </g>
                ),
              )
            )}
          </g>
        </g>
        <rect x="43" y="45" width="74" height="32" rx="13" fill={paint('lcd')} />
        {veil && (
          <g>
            <rect
              x="39"
              y="41"
              width="82"
              height="38"
              rx="16"
              fill="#0d1528"
              opacity={face === 'cover' ? 1 : 0.23}
              stroke={uv}
            />
            {[0, 1, 2].map((i) => (
              <path
                key={i}
                transform={`translate(0 ${i * 7})`}
                d={face === 'cover' ? 'M48 53H68M72 53H78M81 53H99M102 53H112' : 'M80 53H94M98 53H112'}
                stroke={uv}
                strokeWidth="3"
              />
            ))}
          </g>
        )}
        {move && (face === 'idle' || face === 'peek') && (
          <path d="M46 48H114" stroke={ice} opacity=".6">
            <animateTransform
              attributeName="transform"
              type="translate"
              values="0 0;0 25;0 0"
              dur="3s"
              repeatCount="indefinite"
            />
          </path>
        )}
      </g>
      {sides.map((s) => (
        <g key={s} transform={mirror(s)}>
          <path d="M30 59L39 66L44 79L34 76L27 68Z" fill={shell} stroke="#647795" />
          <path d="M36 68L20 63M37 73L22 75" stroke={s === 1 ? ice : uv} strokeWidth="2" />
          <path d="M49 72H58" stroke={uv} strokeDasharray="2 2" strokeWidth="3" />
        </g>
      ))}
      <path d="M74 82H86L80 87Z" fill={uv} />
      <path d="M71 87Q76 91 80 87Q84 91 89 87" stroke="#99b1c9" fill="none" />
    </g>
  );
}

function Paw({ id }: { id: string }) {
  return (
    <g fill={`url(#${id}armor)`} stroke="#071020" strokeWidth="1.6">
      <rect x="-13" y="-10" width="26" height="17" rx="8" />
      {[-8, 0, 8].map((x) => (
        <g key={x}>
          <rect x={x - 4} y="-3" width="8" height="13" rx="4" />
          <path d={`M${x - 2} 5h4`} stroke={ice} />
        </g>
      ))}
    </g>
  );
}

export function CyberCatMascotRig({
  state,
  facing,
  gazeX = 0,
  gazeY = 0,
  blinking,
  happy,
  size = 112,
  reduceMotion,
}: ThemeMascotRigProps) {
  const id = React.useId();
  const move = !reduceMotion;
  const flip = facing === 'left';
  const fast = state === 'walk',
    climb = state === 'climb',
    sit = state === 'perch' || state === 'sleep';
  const party = state === 'interact',
    alarm = state === 'alert',
    held = state === 'dragged';
  const face: Face =
    held || state === 'sleep' ? state : blinking ? 'blink' : happy || party ? 'happy' : alarm ? 'alert' : 'idle';
  const shell = `url(#${id}armor)`,
    glow = `url(#${id}glow)`;
  const tilt = fast ? 13 : climb ? 3 : held ? -7 : 0;
  return (
    <svg
      aria-hidden="true"
      width={size}
      height={size}
      viewBox="0 0 160 160"
      overflow="visible"
      style={{ pointerEvents: 'none' }}
    >
      <Alloy id={id} />
      <ellipse cx="80" cy="151" rx={sit ? 39 : 27} ry="4" fill="#050c21" opacity=".35" />
      <g transform={mirror(flip ? -1 : 1)}>
        <g transform={`translate(${climb ? 3 : 0} ${sit ? 19 : 0}) rotate(${tilt} 80 92)`}>
          <g>
            {move && !sit && !held && (
              <animateTransform
                attributeName="transform"
                type="translate"
                values={climb ? '0 4;0 -5;0 4' : '0 2;0 -3;0 2'}
                dur={fast ? '.46s' : climb ? '.85s' : '2.6s'}
                repeatCount="indefinite"
              />
            )}
            <g data-layer="tail" fill="none" strokeLinecap="round">
              {move && !held && state !== 'sleep' && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="-6 65 112;7 65 112;-6 65 112"
                  dur="2s"
                  repeatCount="indefinite"
                />
              )}
              {['#090d20', '#435071', uv].map((c, i) => (
                <path key={c} d="M67 111C18 142 6 106 20 97S31 119 12 87" stroke={c} strokeWidth={[10, 7, 2][i]} />
              ))}
              <path d="M12 91L5 83L8 73L17 81Z" fill={ice} stroke="#23324a" strokeWidth="3" />
            </g>
            <g data-layer="thrusters">
              {sides.map((s) => (
                <g
                  key={s}
                  transform={`translate(${80 + s * (sit ? 23 : 17)} 119) rotate(${sit ? -s * 64 : fast ? 26 : 0})`}
                >
                  {!sit && !held && !climb && (
                    <g transform={fast ? 'scale(1 1.55)' : undefined}>
                      <path d="M-9 6Q-9 22 0 38Q9 22 9 6Z" fill={`url(#${id}jet)`} filter={glow}>
                        {move && (
                          <animate
                            attributeName="opacity"
                            values="1;.45;1"
                            dur={fast ? '.18s' : '1.5s'}
                            repeatCount="indefinite"
                          />
                        )}
                      </path>
                      <path d="M-4 7L0 23L4 7Z" fill="white" />
                    </g>
                  )}
                  <path d="M-10 -12H10L12 0L9 9H-9L-12 0Z" fill={shell} stroke="#070d1a" strokeWidth="2" />
                  <path d="M-9 5H9" stroke={sit ? uv : ice} strokeWidth="3" />
                </g>
              ))}
            </g>
            <g data-layer="body">
              <path d="M55 81H105L111 102L99 120H61L49 102Z" fill={shell} stroke="#080f20" strokeWidth="3" />
              <path d="M56 98L71 105L80 116L89 105L104 98" stroke={uv} fill="none" strokeWidth="2" />
              <path d="M80 94L89 101L80 111L71 101Z" fill="#082439" stroke={ice} strokeWidth="2" />
              <circle cx="80" cy="102" r="4" fill={ice} filter={glow} />
            </g>
            <g transform={`translate(${gazeX * (flip ? -3 : 3)} ${gazeY * 2})`}>
              {move && state === 'perch' && (
                <animateTransform
                  attributeName="transform"
                  additive="sum"
                  type="rotate"
                  values="-4 80 85;4 80 85;-4 80 85"
                  dur="3s"
                  repeatCount="indefinite"
                />
              )}
              <Head {...{ id, face, flip, move }} x={gazeX} y={gazeY} />
            </g>
            {sides.map((s) => (
              <g key={s}>
                {move && climb && (
                  <animateTransform
                    attributeName="transform"
                    type="translate"
                    values={s === 1 ? '0 5;0 -5;0 5' : '0 -5;0 5;0 -5'}
                    dur=".85s"
                    repeatCount="indefinite"
                  />
                )}
                <path
                  d={
                    climb
                      ? `M108 99L136 ${87 + s * 20}`
                      : `M${80 + s * 22} 93l${s * (party ? 26 : 10)} ${party ? -4 : held || sit ? 26 : 14}`
                  }
                  stroke="#263650"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <g
                  transform={`translate(${climb ? 136 : 80 + s * (party ? 48 : 31)} ${climb ? 87 + s * 20 : party ? 89 : held || sit ? 119 : 107}) rotate(${climb ? -90 : party ? -s * 135 : 0})`}
                >
                  {climb && <path d="M-15 12H15" stroke={ice} strokeWidth="4" filter={glow} />}
                  <Paw id={id} />
                </g>
              </g>
            ))}
          </g>
        </g>
        {alarm && (
          <g transform="translate(126 33)" stroke={ice}>
            <path d="M0 0L-22 -23A32 32 0 0 1 30 -11Z" fill={ice} fillOpacity=".28">
              {move && (
                <animateTransform
                  attributeName="transform"
                  type="rotate"
                  values="-35;35;-35"
                  dur="1.2s"
                  repeatCount="indefinite"
                />
              )}
            </path>
            <path d="M-12 -16H12V10H0L-8 17V10H-12Z" fill="#111731" strokeWidth="2" />
            <path d="M0 -10V0M0 3V6" stroke="white" strokeWidth="4" />
          </g>
        )}
        {party && (
          <g fill={ice} filter={glow}>
            <path d="M128 83L118 26H156L133 83Z" opacity=".28" />
            <ellipse cx="137" cy="31" rx="10" ry="7" />
            {[-1, 0, 1].map((i) => (
              <circle key={i} cx={137 + i * 9} cy={17 + Math.abs(i) * 3} r="4" />
            ))}
            {Array.from({ length: 12 }, (_, i) => (
              <rect key={i} x={8 + (i % 2) * 136} y={40 + i * 7} width="4" height="6" fill={i % 3 ? uv : ice}>
                {move && (
                  <animateTransform
                    attributeName="transform"
                    type="translate"
                    values="0 0;5 -28;0 0"
                    dur={0.6 + i * 0.07 + 's'}
                    repeatCount="indefinite"
                  />
                )}
              </rect>
            ))}
          </g>
        )}
      </g>
    </svg>
  );
}

function Peek({ auth = false, ...head }: HeadProps & { auth?: boolean }) {
  const { id, face, move } = head;
  const bottom = auth ? 119 : 86;
  return (
    <svg
      aria-hidden="true"
      viewBox={`15 0 130 ${bottom + 11}`}
      width={auth ? 142 : 104}
      style={{ display: 'block', pointerEvents: 'none' }}
    >
      <Alloy id={id} />
      {auth && <path d="M43 119L53 77H107L117 119Z" fill={`url(#${id}armor)`} stroke="#091424" />}
      {auth && <path d="M54 97L80 109L106 97" fill="none" stroke={uv} strokeWidth="3" />}
      <g transform={face === 'empty' ? 'rotate(-10 80 66)' : undefined}>
        {move && (
          <animateTransform
            attributeName="transform"
            additive="sum"
            type="translate"
            values="0 0;0 3;0 0"
            dur="2.8s"
            repeatCount="indefinite"
          />
        )}
        <Head {...head} />
      </g>
      {[45, 115].map((x) => (
        <g key={x} transform={`translate(${x} ${bottom})`}>
          <Paw id={id} />
        </g>
      ))}
    </svg>
  );
}

export function CyberCatSpotlightPeek({ gazeX, gazeY, mood, reduceMotion }: ThemeSpotlightPeekProps) {
  const id = React.useId();
  return (
    <Peek
      id={id}
      face={mood === 'found' ? 'happy' : mood === 'empty' ? 'empty' : 'idle'}
      x={gazeX}
      y={gazeY}
      move={!reduceMotion}
    />
  );
}

export function CyberCatAuthPeek({ mode, gazeX = 0, reduceMotion }: ThemeAuthPeekProps) {
  const id = React.useId();
  return <Peek auth id={id} face={mode} x={gazeX} y={0} move={!reduceMotion} />;
}
