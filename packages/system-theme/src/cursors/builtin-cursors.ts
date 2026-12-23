import type { BuiltinThemeId } from '@swhi/system-contracts';

export interface ThemeHardwareCursorSet {
  default: string;
  pointer: string;
  grab: string;
  grabbing: string;
}

interface CursorThemeSpec {
  arrowFillStart: string;
  arrowFillEnd: string;
  arrowHalo: string;
  arrowAccent: string;
  handFill: string;
  handStroke: string;
  handOuterHalo: string;
  cuffFill: string;
  cuffHighlight: string;
  angular?: boolean;
  badgeSvg: string;
}

function toSvgCursorUrl(svg: string, hotX: number, hotY: number, fallback: string): string {
  const compact = svg.replace(/\s+/g, ' ').trim();
  const encoded = compact
    .replace(/%/g, '%25')
    .replace(/"/g, "'")
    .replace(/#/g, '%23')
    .replace(/</g, '%3C')
    .replace(/>/g, '%3E');
  return `url("data:image/svg+xml,${encoded}") ${hotX} ${hotY}, ${fallback}`;
}

function buildDefaultArrowSvg(id: string, spec: CursorThemeSpec): string {
  const gid = `a-${id}`;
  const path = spec.angular
    ? 'M4.4 3.6 L4.4 19.6 L8.8 15.6 L11.8 22.3 L13.9 21.3 L11 14.8 L16.9 14.8 Z'
    : 'M4 3 L4 19.5 L8.1 15.6 L11.1 22.1 C11.4 22.8 12.2 23.1 12.9 22.8 C13.6 22.5 13.9 21.7 13.6 21 L10.6 14.5 L16.3 14.5 Z';
  const join = spec.angular ? 'round' : 'round';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
    <defs>
      <linearGradient id="${gid}" x1="4" y1="3" x2="16" y2="23" gradientUnits="userSpaceOnUse">
        <stop offset="0%" stop-color="${spec.arrowFillStart}"/>
        <stop offset="100%" stop-color="${spec.arrowFillEnd}"/>
      </linearGradient>
    </defs>
    <path d="${path}" fill="#000000" fill-opacity="0.24" transform="translate(0.9 1.5)"/>
    <path d="${path}" fill="${spec.arrowHalo}" stroke="${spec.arrowHalo}" stroke-width="2.4" stroke-linejoin="${join}" stroke-linecap="round"/>
    <path d="${path}" fill="url(#${gid})"/>
    <path d="${spec.angular ? 'M5 5.1 L5 17.1 L8.5 14 L15 14 Z' : 'M5.1 5.2 L5.1 16.9 L8.1 14.1 L14.1 14.1 Z'}" fill="none" stroke="${spec.arrowAccent}" stroke-opacity="${spec.angular ? '0.78' : '0.35'}" stroke-width="0.9" stroke-linejoin="${join}"/>
    ${spec.badgeSvg}
  </svg>`;
}

function buildPointerHandSvg(spec: CursorThemeSpec): string {
  // Crisp ergonomic macOS-style pointing hand; exact fingertip hotspot at (10, 3)
  const handPath =
    'M10 3 C8.9 3 8.2 3.8 8.2 4.9 L8.2 13.5 L6.7 12.1 C5.9 11.4 4.7 11.5 4.1 12.3 C3.5 13.1 3.7 14.2 4.4 15 L8.6 19.6 C9.6 20.8 11.1 21.5 12.7 21.5 L16.2 21.5 C18.8 21.5 20.8 19.4 20.8 16.8 L20.8 12.3 C20.8 11.3 20 10.5 19.1 10.5 C18.6 10.5 18.2 10.7 17.9 11 C17.7 10.1 16.9 9.5 16 9.5 C15.4 9.5 14.9 9.8 14.6 10.2 C14.3 9.4 13.6 8.8 12.7 8.8 C12.2 8.8 11.9 9 11.7 9.2 L11.7 4.9 C11.7 3.8 11.1 3 10 3 Z';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
    <path d="${handPath}" fill="#000000" fill-opacity="0.22" transform="translate(0.9 1.4)"/>
    <path d="${handPath}" fill="${spec.handOuterHalo}" stroke="${spec.handOuterHalo}" stroke-width="2.6" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${handPath}" fill="${spec.handFill}" stroke="${spec.handStroke}" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="11.7" y1="10.2" x2="11.7" y2="14.2" stroke="${spec.handStroke}" stroke-opacity="0.45" stroke-width="1" stroke-linecap="round"/>
    <line x1="14.7" y1="10.7" x2="14.7" y2="14.4" stroke="${spec.handStroke}" stroke-opacity="0.45" stroke-width="1" stroke-linecap="round"/>
    <line x1="17.8" y1="11.4" x2="17.8" y2="14.6" stroke="${spec.handStroke}" stroke-opacity="0.45" stroke-width="1" stroke-linecap="round"/>
    <rect x="9.6" y="21.2" width="9.2" height="3.2" rx="1.6" fill="${spec.cuffFill}" stroke="${spec.handOuterHalo}" stroke-width="1.1"/>
    <circle cx="14.2" cy="22.8" r="0.9" fill="${spec.cuffHighlight}"/>
  </svg>`;
}

function buildGrabHandSvg(spec: CursorThemeSpec): string {
  // Open balanced grabbing hand; center hotspot at (14, 14)
  const handPath =
    'M12.1 5.6 C11.2 5.6 10.5 6.3 10.5 7.2 L10.5 11.4 L10.1 11.4 L10.1 8.3 C10.1 7.4 9.4 6.7 8.5 6.7 C7.6 6.7 6.9 7.4 6.9 8.3 L6.9 14.2 L5.9 13.1 C5.2 12.4 4.1 12.5 3.6 13.3 C3.1 14 3.2 15 3.9 15.7 L8.2 20.1 C9.3 21.2 10.8 21.8 12.4 21.8 L16.2 21.8 C19.1 21.8 21.3 19.5 21.3 16.6 L21.3 9.7 C21.3 8.8 20.6 8.1 19.7 8.1 C18.8 8.1 18.1 8.8 18.1 9.7 L18.1 11.6 L17.6 11.6 L17.6 7.4 C17.6 6.5 16.9 5.8 16 5.8 C15.1 5.8 14.4 6.5 14.4 7.4 L14.4 11.4 L13.8 11.4 L13.8 7.2 C13.8 6.3 13.1 5.6 12.1 5.6 Z';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
    <path d="${handPath}" fill="#000000" fill-opacity="0.22" transform="translate(0.9 1.4)"/>
    <path d="${handPath}" fill="${spec.handOuterHalo}" stroke="${spec.handOuterHalo}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${handPath}" fill="${spec.handFill}" stroke="${spec.handStroke}" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="10.3" y1="11.2" x2="10.3" y2="14.1" stroke="${spec.handStroke}" stroke-opacity="0.35" stroke-width="0.95" stroke-linecap="round"/>
    <line x1="14.1" y1="11.1" x2="14.1" y2="14.2" stroke="${spec.handStroke}" stroke-opacity="0.35" stroke-width="0.95" stroke-linecap="round"/>
    <line x1="17.8" y1="11.4" x2="17.8" y2="14.3" stroke="${spec.handStroke}" stroke-opacity="0.35" stroke-width="0.95" stroke-linecap="round"/>
    <rect x="9.6" y="21.4" width="9.2" height="3.1" rx="1.55" fill="${spec.cuffFill}" stroke="${spec.handOuterHalo}" stroke-width="1.1"/>
    <circle cx="14.2" cy="22.95" r="0.85" fill="${spec.cuffHighlight}"/>
  </svg>`;
}

function buildGrabbingHandSvg(spec: CursorThemeSpec): string {
  // Compact closed dragging fist; center hotspot at (14, 14)
  const handPath =
    'M8.5 9.8 C7.5 9.8 6.8 10.6 6.8 11.6 L6.8 13.8 L5.9 13.1 C5.1 12.6 4.1 12.9 3.8 13.7 C3.5 14.4 3.7 15.2 4.3 15.8 L8.1 19.7 C9.2 20.8 10.8 21.5 12.5 21.5 L16.2 21.5 C19.1 21.5 21.2 19.4 21.2 16.5 L21.2 12.2 C21.2 11.2 20.4 10.4 19.4 10.4 C18.8 10.4 18.3 10.7 18 11.1 C17.7 10.2 16.9 9.6 16 9.6 C15.3 9.6 14.7 9.9 14.4 10.4 C14.1 9.6 13.3 9.1 12.4 9.1 C11.6 9.1 10.9 9.6 10.6 10.3 C10.2 9.9 9.4 9.8 8.5 9.8 Z';

  return `<svg xmlns="http://www.w3.org/2000/svg" width="28" height="28" viewBox="0 0 28 28" fill="none">
    <path d="${handPath}" fill="#000000" fill-opacity="0.22" transform="translate(0.9 1.4)"/>
    <path d="${handPath}" fill="${spec.handOuterHalo}" stroke="${spec.handOuterHalo}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>
    <path d="${handPath}" fill="${spec.handFill}" stroke="${spec.handStroke}" stroke-width="1.25" stroke-linejoin="round" stroke-linecap="round"/>
    <line x1="10.4" y1="11.2" x2="10.4" y2="15" stroke="${spec.handStroke}" stroke-opacity="0.48" stroke-width="1.05" stroke-linecap="round"/>
    <line x1="14.1" y1="10.9" x2="14.1" y2="15.1" stroke="${spec.handStroke}" stroke-opacity="0.48" stroke-width="1.05" stroke-linecap="round"/>
    <line x1="17.7" y1="11.4" x2="17.7" y2="15" stroke="${spec.handStroke}" stroke-opacity="0.48" stroke-width="1.05" stroke-linecap="round"/>
    <rect x="9.6" y="21.1" width="9.2" height="3.1" rx="1.55" fill="${spec.cuffFill}" stroke="${spec.handOuterHalo}" stroke-width="1.1"/>
    <circle cx="14.2" cy="22.65" r="0.85" fill="${spec.cuffHighlight}"/>
  </svg>`;
}

function createThemeCursorSet(id: string, spec: CursorThemeSpec): ThemeHardwareCursorSet {
  return {
    default: toSvgCursorUrl(buildDefaultArrowSvg(id, spec), 4, 3, 'auto'),
    pointer: toSvgCursorUrl(buildPointerHandSvg(spec), 10, 3, 'pointer'),
    grab: toSvgCursorUrl(buildGrabHandSvg(spec), 14, 14, 'grab'),
    grabbing: toSvgCursorUrl(buildGrabbingHandSvg(spec), 14, 14, 'grabbing'),
  };
}

const THEME_CURSOR_SPECS: Readonly<Record<Exclude<BuiltinThemeId, 'default'>, CursorThemeSpec>> = {
  panda: {
    arrowFillStart: '#1e2420',
    arrowFillEnd: '#0f1311',
    arrowHalo: '#ffffff',
    arrowAccent: '#34d399',
    handFill: '#ffffff',
    handStroke: '#141715',
    handOuterHalo: '#ffffff',
    cuffFill: '#157347',
    cuffHighlight: '#6ee7b7',
    // Crisp twin bamboo leaves tucked cleanly below-right of the arrow tail
    badgeSvg:
      '<g stroke="#ffffff" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill">' +
      '<path d="M17.2 21.8 C17.8 18.6 20.9 16.9 24.4 17.5 C23.6 20.8 20.6 22.5 17.2 21.8 Z" fill="#15803d"/>' +
      '<path d="M16.5 23.4 C18.5 21.4 21.6 21.1 24.1 22.7 C22.1 24.6 19 25 16.5 23.4 Z" fill="#34d399"/>' +
      '</g>',
  },
  tianyuan: {
    arrowFillStart: '#d97706',
    arrowFillEnd: '#9a4308',
    arrowHalo: '#fffdf7',
    arrowAccent: '#fef3c7',
    handFill: '#fffdf8',
    handStroke: '#9a4308',
    handOuterHalo: '#fffdf7',
    cuffFill: '#d97706',
    cuffHighlight: '#fef3c7',
    // Crisp 4-petal golden Chinese osmanthus blossom emblem
    badgeSvg:
      '<g stroke="#fffdf7" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke fill">' +
      '<ellipse cx="21" cy="18.3" rx="1.45" ry="2" fill="#f59e0b"/>' +
      '<ellipse cx="21" cy="23.5" rx="1.45" ry="2" fill="#f59e0b"/>' +
      '<ellipse cx="18.4" cy="20.9" rx="2" ry="1.45" fill="#fbbf24"/>' +
      '<ellipse cx="23.6" cy="20.9" rx="2" ry="1.45" fill="#fbbf24"/>' +
      '<circle cx="21" cy="20.9" r="1.05" fill="#b45309" stroke="none"/>' +
      '</g>',
  },
  jiangtun: {
    arrowFillStart: '#0284c7',
    arrowFillEnd: '#075985',
    arrowHalo: '#ffffff',
    arrowAccent: '#bae6fd',
    handFill: '#f8fcff',
    handStroke: '#075985',
    handOuterHalo: '#ffffff',
    cuffFill: '#0284c7',
    cuffHighlight: '#bae6fd',
    // Clean river droplet with specular glint
    badgeSvg:
      '<g>' +
      '<path d="M21 16.4 C21 16.4 24.4 20.1 24.4 22.1 C24.4 24 22.9 25.4 21 25.4 C19.1 25.4 17.6 24 17.6 22.1 C17.6 20.1 21 16.4 21 16.4 Z" fill="#0ea5e9" stroke="#ffffff" stroke-width="2" stroke-linejoin="round" paint-order="stroke fill"/>' +
      '<path d="M19.8 21.8 C19.8 22.8 20.4 23.5 21.3 23.7" stroke="#e0f2fe" stroke-width="1.15" stroke-linecap="round"/>' +
      '</g>',
  },
  'cyber-cat': {
    arrowFillStart: '#1e293b',
    arrowFillEnd: '#090d16',
    arrowHalo: '#22d3ee',
    arrowAccent: '#67e8f9',
    handFill: '#0f172a',
    handStroke: '#22d3ee',
    handOuterHalo: '#090d16',
    cuffFill: '#06b6d4',
    cuffHighlight: '#ecfeff',
    angular: true,
    // Sleek futuristic HUD cat-ear chevron reticle
    badgeSvg:
      '<g stroke="#090d16" stroke-width="1.3" stroke-linejoin="round">' +
      '<path d="M17.3 22.8 L17.3 18.2 L19.6 20 L22.2 20 L24.5 18.2 L24.5 22.8 L22.6 24.3 L19.2 24.3 Z" fill="#0f172a"/>' +
      '<path d="M17.6 22.7 L17.6 18.6 L19.6 20.2 L22.2 20.2 L24.2 18.6 L24.2 22.7 L22.5 24 L19.3 24 Z" fill="none" stroke="#22d3ee" stroke-width="1.1"/>' +
      '<circle cx="19.8" cy="21.9" r="0.8" fill="#67e8f9" stroke="none"/>' +
      '<circle cx="22" cy="21.9" r="0.8" fill="#67e8f9" stroke="none"/>' +
      '</g>',
  },
  'red-panda': {
    arrowFillStart: '#dc2626',
    arrowFillEnd: '#991b1b',
    arrowHalo: '#fffbeb',
    arrowAccent: '#fde68a',
    handFill: '#fffdf7',
    handStroke: '#991b1b',
    handOuterHalo: '#fffbeb',
    cuffFill: '#b91c1c',
    cuffHighlight: '#fcd34d',
    // Crisp crimson & gold autumn maple leaf badge
    badgeSvg:
      '<g stroke="#fffbeb" stroke-width="1.8" stroke-linejoin="round" paint-order="stroke fill">' +
      '<path d="M21 17.2 L22.1 19.6 L24.5 19.1 L23.1 21.1 L24.4 22.8 L21.7 22.5 L21 24.4 L20.3 22.5 L17.6 22.8 L18.9 21.1 L17.5 19.1 L19.9 19.6 Z" fill="#dc2626"/>' +
      '<path d="M21 19.2 L21 23.2 M19.4 20.8 L21 21.8 L22.6 20.8" stroke="#fcd34d" stroke-width="1" stroke-linecap="round" fill="none" paint-order="fill stroke"/>' +
      '</g>',
  },
};

export const BUILTIN_THEME_CURSORS: Readonly<Record<BuiltinThemeId, ThemeHardwareCursorSet>> = {
  default: {
    default: 'auto',
    pointer: 'pointer',
    grab: 'grab',
    grabbing: 'grabbing',
  },
  panda: createThemeCursorSet('panda', THEME_CURSOR_SPECS.panda),
  tianyuan: createThemeCursorSet('tianyuan', THEME_CURSOR_SPECS.tianyuan),
  jiangtun: createThemeCursorSet('jiangtun', THEME_CURSOR_SPECS.jiangtun),
  'cyber-cat': createThemeCursorSet('cyber-cat', THEME_CURSOR_SPECS['cyber-cat']),
  'red-panda': createThemeCursorSet('red-panda', THEME_CURSOR_SPECS['red-panda']),
};

export function getBuiltinThemeCursors(themeId: string): ThemeHardwareCursorSet {
  return BUILTIN_THEME_CURSORS[themeId as BuiltinThemeId] ?? BUILTIN_THEME_CURSORS.default;
}
