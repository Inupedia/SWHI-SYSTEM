import * as React from 'react';

export type VectorWallpaperKind = 'contour' | 'prism' | 'horizon';

export interface VectorWallpaperProps {
  kind: VectorWallpaperKind;
  mode: 'light' | 'dark';
  gradId: string;
}

/**
 * Three architecturally distinct generative SVG fallback wallpapers
 * (hydrological contour map, optical glass prism, calm horizon reflection),
 * ensuring zero shared "mountain ridge" template duplication.
 */
export const VectorWallpaperScene: React.FC<VectorWallpaperProps> = ({ kind, mode, gradId }) => {
  if (kind === 'contour') {
    const isDark = mode === 'dark';
    const stroke = isDark ? 'rgba(56, 189, 248, 0.24)' : 'rgba(14, 116, 144, 0.20)';
    const accent = isDark ? 'rgba(45, 212, 191, 0.34)' : 'rgba(2, 132, 199, 0.28)';
    return (
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <defs>
          <radialGradient id={`${gradId}-contour-glow`} cx="58%" cy="62%" r="55%">
            <stop offset="0%" stopColor={isDark ? '#0ea5e9' : '#38bdf8'} stopOpacity={isDark ? '0.24' : '0.18'} />
            <stop offset="100%" stopColor="transparent" stopOpacity="0" />
          </radialGradient>
        </defs>
        <rect width="1920" height="1080" fill={`url(#${gradId}-contour-glow)`} />
        <g fill="none" stroke={stroke} strokeWidth="1.25">
          <path d="M-120 760 C 260 660, 540 820, 920 690 C 1320 550, 1580 720, 2040 580" />
          <path d="M-120 820 C 280 715, 580 875, 960 740 C 1360 605, 1610 770, 2040 635" />
          <path d="M-120 885 C 310 775, 620 930, 1005 795 C 1395 660, 1650 825, 2040 695" />
          <path d="M-120 690 C 240 610, 510 755, 880 630 C 1270 495, 1550 660, 2040 520" />
          <path d="M-120 620 C 220 555, 490 680, 845 565 C 1220 445, 1520 595, 2040 465" opacity="0.72" />
          <path d="M-120 550 C 210 495, 460 605, 815 505 C 1185 395, 1490 530, 2040 410" opacity="0.48" />
          <ellipse cx="1160" cy="700" rx="460" ry="185" opacity="0.52" />
          <ellipse cx="1160" cy="700" rx="330" ry="125" opacity="0.68" />
          <ellipse cx="1160" cy="700" rx="205" ry="72" stroke={accent} strokeWidth="1.6" />
          <ellipse cx="480" cy="760" rx="340" ry="130" opacity="0.46" />
          <ellipse cx="480" cy="760" rx="210" ry="76" opacity="0.65" />
        </g>
        <path
          d="M-80 940 C 340 820, 620 790, 960 680 C 1260 580, 1520 645, 1980 480"
          fill="none"
          stroke={accent}
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      </svg>
    );
  }

  if (kind === 'prism') {
    const isDark = mode === 'dark';
    return (
      <svg
        viewBox="0 0 1920 1080"
        preserveAspectRatio="xMidYMid slice"
        style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
      >
        <defs>
          <linearGradient id={`${gradId}-prism-a`} x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stopColor={isDark ? '#60a5fa' : '#3b82f6'} stopOpacity={isDark ? '0.22' : '0.18'} />
            <stop offset="100%" stopColor={isDark ? '#818cf8' : '#38bdf8'} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={`${gradId}-prism-b`} x1="100%" y1="0%" x2="0%" y2="100%">
            <stop offset="0%" stopColor={isDark ? '#38bdf8' : '#0ea5e9'} stopOpacity={isDark ? '0.26' : '0.20'} />
            <stop offset="100%" stopColor={isDark ? '#1e3a8a' : '#dbeafe'} stopOpacity="0.04" />
          </linearGradient>
        </defs>
        <polygon points="0,540 940,260 1580,1080 0,1080" fill={`url(#${gradId}-prism-a)`} />
        <polygon points="620,1080 1240,320 1920,560 1920,1080" fill={`url(#${gradId}-prism-b)`} />
        <polygon
          points="260,1080 980,460 1920,860 1920,1080"
          fill={isDark ? 'rgba(255,255,255,0.035)' : 'rgba(255,255,255,0.34)'}
        />
        <line
          x1="0"
          y1="540"
          x2="940"
          y2="260"
          stroke={isDark ? 'rgba(186,230,253,0.22)' : 'rgba(255,255,255,0.65)'}
          strokeWidth="1.5"
        />
        <line
          x1="1240"
          y1="320"
          x2="1920"
          y2="560"
          stroke={isDark ? 'rgba(129,140,248,0.26)' : 'rgba(255,255,255,0.58)'}
          strokeWidth="1.5"
        />
      </svg>
    );
  }

  // kind === 'horizon'
  const isDark = mode === 'dark';
  return (
    <svg
      viewBox="0 0 1920 1080"
      preserveAspectRatio="xMidYMid slice"
      style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }}
    >
      <defs>
        <radialGradient id={`${gradId}-horizon-sun`} cx="50%" cy="50%" r="50%">
          <stop offset="0%" stopColor={isDark ? '#7dd3fc' : '#ffffff'} stopOpacity={isDark ? '0.45' : '0.88'} />
          <stop offset="55%" stopColor={isDark ? '#0284c7' : '#bae6fd'} stopOpacity="0.16" />
          <stop offset="100%" stopColor="transparent" stopOpacity="0" />
        </radialGradient>
        <linearGradient id={`${gradId}-horizon-sea`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor={isDark ? '#0b2942' : '#93c5fd'} stopOpacity="0.82" />
          <stop offset="100%" stopColor={isDark ? '#041220' : '#3b82f6'} stopOpacity="0.96" />
        </linearGradient>
      </defs>
      <circle cx="960" cy="610" r="280" fill={`url(#${gradId}-horizon-sun)`} />
      <rect x="0" y="612" width="1920" height="468" fill={`url(#${gradId}-horizon-sea)`} />
      <line
        x1="0"
        y1="612"
        x2="1920"
        y2="612"
        stroke={isDark ? 'rgba(186,230,253,0.34)' : 'rgba(255,255,255,0.72)'}
        strokeWidth="1.2"
      />
      <g stroke={isDark ? 'rgba(125,211,252,0.22)' : 'rgba(255,255,255,0.45)'} strokeLinecap="round">
        <line x1="760" y1="646" x2="1160" y2="646" strokeWidth="2" />
        <line x1="810" y1="686" x2="1110" y2="686" strokeWidth="1.6" opacity="0.78" />
        <line x1="855" y1="732" x2="1065" y2="732" strokeWidth="1.4" opacity="0.6" />
        <line x1="890" y1="784" x2="1030" y2="784" strokeWidth="1.2" opacity="0.42" />
      </g>
    </svg>
  );
};
