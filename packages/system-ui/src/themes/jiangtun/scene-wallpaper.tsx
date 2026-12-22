import * as React from 'react';
import type { SceneAnchorDefinition, ThemeSceneWallpaperProps } from '../types';

export const JIANGTUN_SCENE_ANCHORS = [
  { id: 'tide-crest', label: '潮头', xPct: 0.2, yPct: 0.72, actionLabel: '跃浪起水花' },
  { id: 'hydro-buoy', label: '水文浮标', xPct: 0.78, yPct: 0.7, actionLabel: '轻顶水文浮标' },
  { id: 'lighthouse-reef', label: '礁石灯塔', xPct: 0.5, yPct: 0.66, actionLabel: '礁石灯塔巡游' },
] as const satisfies readonly SceneAnchorDefinition[];

function Landmark({ kind, pulse, still, dark }: { kind: string; pulse: number; still: boolean; dark: boolean }) {
  const crest = kind === 'tide-crest',
    buoy = kind === 'hydro-buoy';
  const active = pulse > 0;
  return (
    <svg
      viewBox="-60 -60 120 120"
      width="100%"
      height="100%"
      aria-hidden="true"
      style={{ overflow: 'visible', display: 'block' }}
    >
      <ellipse cy="23" rx="46" ry="6" fill="#002e64" opacity=".26" />
      <ellipse cy="22" rx="51" ry="6" fill="none" stroke="#a0ffff" strokeWidth="1.5" />
      {crest ? (
        <g>
          <path d="M-65 23C-23 24-31-37 9-34Q34-32 31-10C-2-30-4 24 54 23Q-4 33-65 23" fill="#19c6e7" />
          <path d="M-54 22C-22 15-24-30 10-28C-13-16-3 17 31 22Q-7 12-17 20Q-4 3-8-8Q-20 18-54 22" fill="#65f5f4" />
          <path
            d="M-37 9Q-25-17-21-25Q-18-35-8-33Q-1-43 12-37Q23-39 27-28Q40-20 30-7Q29-18 21-14Q16-23 5-16Q-2-23-13-14Z"
            fill="#e5ffff"
          />
          <path
            d="M-19 21Q-5 14 10 21T60 21M-33-23L-39-30M36-27L42-36"
            stroke="white"
            strokeWidth="4"
            strokeLinecap="round"
            fill="none"
          />
        </g>
      ) : buoy ? (
        <g>
          {active && !still && (
            <animateTransform
              attributeName="transform"
              type="rotate"
              values="0 0 20;-19 0 20;14 0 20;-7 0 20;0 0 20"
              dur="1.4s"
            />
          )}
          <path d="M0-41V4M-17 5L-6-26H6L17 5M-12-9H12" fill="none" stroke="#eb7040" strokeWidth="4" />
          <path d="M-30 5Q0 0 30 5L24 21Q0 26-24 21Z" fill="#ff7648" />
          <path d="M-29 11Q0 15 29 11L27 17Q0 21-27 17Z" fill="#fff5df" />
          <ellipse cy="5" rx="30" ry="4" fill="#ffbf5b" />
          <rect x="-11" y="-25" width="22" height="11" rx="2" fill="#12476a" stroke="white" />
          <circle cy="-37" r="14" fill="#ffdf62" opacity={active ? 0.68 : 0.23}>
            {active && !still && <animate attributeName="r" values="9;29;9" dur=".6s" repeatCount="3" />}
          </circle>
          <circle cy="-37" r="5" fill="#fffcca" />
        </g>
      ) : (
        <g>
          <path d="M-52 21L-35 6L-20 4L-10-7L13-5L25 5L37 6L53 22Z" fill={dark ? '#142956' : '#39779a'} />
          <path d="M-49 21L-35 6L-19 5L-29 10L-34 21M10 0L33 8L26 11Z" fill="#78bec7" />
          <g>
            {active && !still && (
              <animateTransform attributeName="transform" type="rotate" values="-22 0 -54;20 0 -54;-22 0 -54" dur="1.9s" />
            )}
            <path d="M0-54L-163-83V-35ZM0-54L163-69V-26Z" fill="#fffbbb" opacity={active ? 0.55 : dark ? 0.21 : 0.06} />
          </g>
          <path d="M-9-44H9L15 10H-15Z" fill="#f1faff" />
          <path d="M-10-34H10L12-22H-12ZM-13-11H13L14 0H-14Z" fill="#f66b54" />
          <path d="M4-44H9L15 10H6Z" fill="#16356d" opacity=".28" />
          <path d="M-15-44H15M0 10V1M0-30V-24" stroke="#183860" strokeWidth="5" />
          <rect x="-8" y="-61" width="16" height="15" fill="#fff6a4" stroke="#1f4c6e" strokeWidth="3" />
          <path d="M-14-61L0-73L14-61Z" fill="#fd7853" />
        </g>
      )}
      {active && (
        <g fill="none" stroke="#dfffff" strokeWidth="2">
          <ellipse cy="22" rx="57" ry="10">
            {!still && (
              <>
                <animate attributeName="rx" values="12;88" dur="1.5s" />
                <animate attributeName="opacity" values="1;0" dur="1.5s" fill="freeze" />
              </>
            )}
          </ellipse>
          {crest &&
            Array.from({ length: 11 }, (_, i) => (
              <circle key={i} cx={i * 10 - 50} cy={-36 - (i % 3) * 10} r={2 + (i % 3)} fill="#82faff">
                {!still && (
                  <>
                    <animate attributeName="cy" values={'16;' + (-40 - (i % 4) * 12) + ';20'} dur="1.25s" />
                    <animate attributeName="opacity" values="1;1;0" dur="1.25s" fill="freeze" />
                  </>
                )}
              </circle>
            ))}
        </g>
      )}
    </svg>
  );
}

export function JiangtunSceneWallpaper({
  resolvedTheme,
  anchorPulses,
  parallaxX = 0,
  parallaxY = 0,
  reduceMotion,
  compact,
  onAnchorInteract,
}: ThemeSceneWallpaperProps) {
  const id = React.useId(),
    dark = resolvedTheme === 'dark',
    still = !!(reduceMotion || compact);
  const x = still ? 0 : parallaxX * 14,
    y = still ? 0 : parallaxY * 9;
  const light = dark ? '#84faff' : '#ffffff';
  return (
    <div
      style={{
        position: 'absolute',
        inset: 0,
        overflow: 'hidden',
        pointerEvents: 'none',
        background: dark ? '#091943' : '#85deff',
      }}
    >
      <svg width="100%" height="100%" viewBox="0 0 1200 800" preserveAspectRatio="none" aria-hidden="true">
        <defs>
          <linearGradient id={id + 'sky'} x2="0" y2="1">
            <stop stopColor={dark ? '#060d30' : '#328de0'} />
            <stop offset=".64" stopColor={dark ? '#15447e' : '#90e8ff'} />
            <stop offset="1" stopColor={dark ? '#588dc3' : '#fffada'} />
          </linearGradient>
          <linearGradient id={id + 'sea'} x2="0" y2="1">
            <stop stopColor={dark ? '#337cb1' : '#5ae6ed'} />
            <stop offset=".52" stopColor={dark ? '#0b3874' : '#088fce'} />
            <stop offset="1" stopColor={dark ? '#020f35' : '#0b529e'} />
          </linearGradient>
          <radialGradient id={id + 'halo'}>
            <stop stopColor="#ffffed" stopOpacity=".85" />
            <stop offset="1" stopColor="#c2faff" stopOpacity="0" />
          </radialGradient>
          <radialGradient id={id + 'spark'}>
            <stop stopColor="white" />
            <stop offset=".22" stopColor="#99fffe" />
            <stop offset="1" stopColor="#16ceff" stopOpacity="0" />
          </radialGradient>
          <g id={id + 'jelly'} stroke="#8afff4" fill="none">
            <path d="M-32 0C-30-51 29-48 32 0Q22-7 12 0Q0-9-12 0Q-22-7-32 0" fill="#5af6ff" fillOpacity=".36" strokeWidth="2" />
            <path d="M-20-9Q-16-28 1-30M-14-1C-37 15 5 27-20 42M-4-2C-21 26 12 31-5 56M8-3C-5 21 31 34 8 46M20-1Q13 16 27 26" />
          </g>
        </defs>
        <rect width="1200" height="490" fill={'url(#' + id + 'sky)'} />
        <g transform={'translate(' + x + ' ' + y + ')'}>
          {dark ? (
            Array.from({ length: compact ? 30 : 124 }, (_, i) => (
              <circle
                key={i}
                cx={(i * 383) % 1220}
                cy={(i * i * 17) % 417}
                r={(i % 5) * 0.38 + 0.45}
                fill="white"
                opacity={0.35 + (i % 6) * 0.11}
              />
            ))
          ) : (
            <g fill="white" opacity=".56">
              <path d="M-30 237Q50 240 95 198Q147 153 203 199Q279 191 296 221L520 243Z" />
              <path d="M650 305Q773 298 822 280Q854 252 900 270Q975 203 1042 249Q1090 218 1178 273L1240 280V309Z" />
              <path d="M-20 330Q193 286 467 337L107 323Z" />
            </g>
          )}
          <circle cx="849" cy="178" r="219" fill={'url(#' + id + 'halo)'} />
          <svg x="769" y="98" width="160" height="160" viewBox="0 0 160 160">
            <circle cx="80" cy="80" r="48" fill="#fffef0" />
          </svg>
          <path
            d="M-20 467L110 396L173 418L265 381L419 461L518 428L652 463L797 452L959 418L1001 432L1103 399L1230 455V500H-20Z"
            fill={dark ? '#21457a' : '#53afcd'}
            opacity=".72"
          />
        </g>
        <rect y="470" width="1200" height="330" fill={'url(#' + id + 'sea)'} />
        <g transform={'translate(' + -x + ' ' + -y + ')'}>
          {[0, 1, 2, 3].map((i) => (
            <path
              key={i}
              d="M-40 526Q124 459 332 520T732 519T1240 503V890H-40Z"
              transform={'translate(0 ' + i * 71 + ')'}
              fill={i % 2 ? '#0672c4' : '#40f0ec'}
              fillOpacity={dark ? 0.09 : 0.19}
              stroke={light}
              strokeOpacity=".38"
              strokeWidth={i + 1}
            />
          ))}
          {Array.from({ length: compact ? 24 : 94 }, (_, i) => (
            <path
              key={i}
              d={
                'M' +
                (((i * 317) % 1240) - 20) +
                ' ' +
                (491 + ((i * 83) % 315)) +
                'q29 -6 ' +
                (26 + (i % 7) * 10) +
                ' 0q-28 -2 -56 3Z'
              }
              fill={light}
              opacity={0.12 + (i % 5) * 0.1}
            />
          ))}
          {dark && (
            <g fill={'url(#' + id + 'spark)'}>
              {!still && <animate attributeName="opacity" values=".45;1;.45" dur="3.8s" repeatCount="indefinite" />}
              {Array.from({ length: compact ? 26 : 108 }, (_, i) => {
                const cx = (i * 127) % 1220;
                return (
                  <ellipse key={i} cx={cx} cy={671 + Math.sin(cx / 123) * 40 + (i % 7) * 6} rx={3 + (i % 9)} ry={2 + (i % 5)} />
                );
              })}
            </g>
          )}
          {dark &&
            [143, 452, 1031, 1128].map((n, i) => (
              <g key={n} transform={'translate(' + n + ' ' + (715 - (i % 3) * 42) + ') scale(' + (i % 2 ? 0.62 : 1) + ')'}>
                <use href={'#' + id + 'jelly'}>
                  {!still && (
                    <animateTransform
                      attributeName="transform"
                      type="translate"
                      values="0 6;4 -8;0 6"
                      dur={4 + i + 's'}
                      repeatCount="indefinite"
                    />
                  )}
                </use>
              </g>
            ))}
        </g>
        {Array.from({ length: compact ? 16 : 48 }, (_, i) => (
          <ellipse
            key={i}
            cx={849 + x + (((i * 59) % 97) - 48) * (1 + i / 26)}
            cy={474 + i * 6.7}
            rx={8 + ((i * 11) % 43)}
            ry={1 + (i % 3) * 0.48}
            fill="#ffffeb"
            opacity={0.62 - i * 0.01}
          />
        ))}
      </svg>
      {JIANGTUN_SCENE_ANCHORS.map((a) => {
        const interactive = !!onAnchorInteract && !compact;
        return (
          <button
            key={a.id}
            type="button"
            aria-label={a.label + ' · ' + a.actionLabel}
            disabled={!interactive}
            style={{
              position: 'absolute',
              left: a.xPct * 100 + '%',
              top: a.yPct * 100 + '%',
              transform: 'translate(-50%,-50%)',
              width: compact ? '11%' : 'clamp(48px, 12vmin, 144px)',
              aspectRatio: '1',
              padding: 0,
              border: 0,
              background: 'transparent',
              pointerEvents: interactive ? 'auto' : 'none',
              cursor: interactive ? 'pointer' : undefined,
            }}
            onClick={(e) => {
              e.stopPropagation();
              const rect = e.currentTarget.getBoundingClientRect();
              onAnchorInteract?.(
                a,
                e.detail ? e.clientX : rect.left + rect.width / 2,
                e.detail ? e.clientY : rect.top + rect.height / 2,
              );
            }}
          >
            <Landmark key={anchorPulses[a.id] ?? 0} kind={a.id} pulse={anchorPulses[a.id] ?? 0} still={still} dark={dark} />
          </button>
        );
      })}
    </div>
  );
}
