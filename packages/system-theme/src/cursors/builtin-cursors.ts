import type { BuiltinThemeId } from '@swhi/system-contracts';

export interface ThemeHardwareCursorSet {
  default: string;
  pointer: string;
  grab: string;
  grabbing: string;
}

function toCursorUrl(svg: string, hotX: number, hotY: number, fallback: string): string {
  const encoded = encodeURIComponent(svg.replace(/\s+/g, ' ').trim());
  return `url("data:image/svg+xml,${encoded}") ${hotX} ${hotY}, ${fallback}`;
}

export const BUILTIN_THEME_CURSORS: Readonly<Record<BuiltinThemeId, ThemeHardwareCursorSet>> = {
  panda: {
    default: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs><linearGradient id="p1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#ffffff"/><stop offset="100%" stop-color="#dcefe4"/></linearGradient></defs><path d="M5 4 L22 15 L14 17.2 L10.2 25.5 Z" fill="url(#p1)" stroke="#141715" stroke-width="2" stroke-linejoin="round"/><circle cx="19" cy="23.5" r="5" fill="#ffffff" stroke="#141715" stroke-width="1.6"/><circle cx="15.2" cy="19.8" r="2.2" fill="#141715"/><circle cx="22.8" cy="19.8" r="2.2" fill="#141715"/><ellipse cx="17.2" cy="23.4" rx="1.4" ry="1.1" fill="#141715"/><ellipse cx="20.8" cy="23.4" rx="1.4" ry="1.1" fill="#141715"/><circle cx="19" cy="25.2" r="0.9" fill="#157347"/></svg>',
      5,
      4,
      'auto'
    ),
    pointer: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="19" r="7.5" fill="#141715" stroke="#ffffff" stroke-width="1.8"/><circle cx="11" cy="11" r="2.9" fill="#141715" stroke="#ffffff" stroke-width="1.4"/><circle cx="16" cy="8.5" r="3" fill="#141715" stroke="#ffffff" stroke-width="1.4"/><circle cx="21" cy="11" r="2.9" fill="#141715" stroke="#ffffff" stroke-width="1.4"/><ellipse cx="16" cy="20" rx="4.2" ry="3.2" fill="#86efac"/><circle cx="11" cy="11" r="1.1" fill="#86efac"/><circle cx="16" cy="8.5" r="1.2" fill="#86efac"/><circle cx="21" cy="11" r="1.1" fill="#86efac"/></svg>',
      16,
      8,
      'pointer'
    ),
    grab: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><ellipse cx="16" cy="19" rx="8.5" ry="7" fill="#ffffff" stroke="#141715" stroke-width="2"/><circle cx="9.5" cy="12" r="2.6" fill="#141715"/><circle cx="14" cy="9.5" r="2.6" fill="#141715"/><circle cx="18.5" cy="9.5" r="2.6" fill="#141715"/><circle cx="23" cy="12" r="2.6" fill="#141715"/><ellipse cx="16" cy="19.5" rx="4.5" ry="3.2" fill="#157347"/></svg>',
      16,
      16,
      'grab'
    ),
    grabbing: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="8" ry="6.4" fill="#141715" stroke="#ffffff" stroke-width="1.8"/><ellipse cx="16" cy="18.6" rx="4.2" ry="2.8" fill="#4ade80"/><circle cx="11" cy="13" r="2.1" fill="#ffffff"/><circle cx="16" cy="11.5" r="2.1" fill="#ffffff"/><circle cx="21" cy="13" r="2.1" fill="#ffffff"/></svg>',
      16,
      16,
      'grabbing'
    ),
  },
  shiba: {
    default: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs><linearGradient id="s1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fde68a"/><stop offset="100%" stop-color="#f97316"/></linearGradient></defs><path d="M5 4 L22 15 L14 17.2 L10.2 25.5 Z" fill="url(#s1)" stroke="#431407" stroke-width="2" stroke-linejoin="round"/><path d="M15 21 L17 17 L19.5 20.5 L22.5 17 L24 21.5 C24.6 25 22 27.5 19.5 27.5 C16.5 27.5 14.3 25 15 21 Z" fill="#fb923c" stroke="#431407" stroke-width="1.5"/><ellipse cx="19.5" cy="24.6" rx="3.4" ry="2.1" fill="#fff7ed"/><circle cx="19.5" cy="23.8" r="1" fill="#431407"/></svg>',
      5,
      4,
      'auto'
    ),
    pointer: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="19" r="7.4" fill="#f97316" stroke="#ffffff" stroke-width="1.8"/><circle cx="10.8" cy="11.2" r="2.8" fill="#fb923c" stroke="#ffffff" stroke-width="1.4"/><circle cx="16" cy="8.5" r="3" fill="#fb923c" stroke="#ffffff" stroke-width="1.4"/><circle cx="21.2" cy="11.2" r="2.8" fill="#fb923c" stroke="#ffffff" stroke-width="1.4"/><ellipse cx="16" cy="20" rx="4.2" ry="3.1" fill="#fed7aa"/></svg>',
      16,
      8,
      'pointer'
    ),
    grab: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><ellipse cx="16" cy="19" rx="8.2" ry="6.8" fill="#fff7ed" stroke="#9a3412" stroke-width="2"/><circle cx="10" cy="12" r="2.5" fill="#f97316"/><circle cx="14.5" cy="9.5" r="2.5" fill="#f97316"/><circle cx="19" cy="9.5" r="2.5" fill="#f97316"/><circle cx="23" cy="12.5" r="2.4" fill="#f97316"/><ellipse cx="16" cy="19.5" rx="4.2" ry="3" fill="#fb7185"/></svg>',
      16,
      16,
      'grab'
    ),
    grabbing: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><ellipse cx="16" cy="18" rx="7.8" ry="6.2" fill="#f97316" stroke="#fff7ed" stroke-width="1.8"/><ellipse cx="16" cy="18.6" rx="4" ry="2.6" fill="#fda4af"/></svg>',
      16,
      16,
      'grabbing'
    ),
  },
  jiangtun: {
    default: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs><linearGradient id="j1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#e0f2fe"/><stop offset="100%" stop-color="#0284c7"/></linearGradient></defs><path d="M5 4 C13 8 19 11 23 15 L14.2 17.5 L10.5 25.5 C8.2 19 6.5 11.5 5 4 Z" fill="url(#j1)" stroke="#082f49" stroke-width="1.9" stroke-linejoin="round"/><circle cx="21" cy="23" r="4.2" fill="#7dd3fc" stroke="#082f49" stroke-width="1.4"/><circle cx="19.8" cy="21.8" r="1.2" fill="#ffffff"/></svg>',
      5,
      4,
      'auto'
    ),
    pointer: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="9.5" fill="rgba(56,189,248,0.28)" stroke="#0284c7" stroke-width="2"/><circle cx="16" cy="16" r="4.8" fill="#38bdf8" stroke="#ffffff" stroke-width="1.6"/><circle cx="14.4" cy="14.2" r="1.5" fill="#ffffff"/></svg>',
      16,
      16,
      'pointer'
    ),
    grab: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M16 7 C22 12 25 16 23 21 C21 25 11 25 9 21 C7 16 10 12 16 7 Z" fill="#bae6fd" stroke="#0369a1" stroke-width="2"/><circle cx="14" cy="15" r="1.8" fill="#ffffff"/></svg>',
      16,
      16,
      'grab'
    ),
    grabbing: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#0284c7" stroke="#e0f2fe" stroke-width="2"/><path d="M11 16 Q16 11 21 16 Q16 21 11 16 Z" fill="#7dd3fc"/></svg>',
      16,
      16,
      'grabbing'
    ),
  },
  'cyber-cat': {
    default: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M4 4 L23 13 L15 16.5 L12.5 25 Z" fill="#0f172a" stroke="#22d3ee" stroke-width="2" stroke-linejoin="miter"/><path d="M8.5 8.5 L16 12.5 L12.5 14 Z" fill="#c084fc"/><rect x="18" y="20" width="7" height="5" rx="1" fill="#0f172a" stroke="#22d3ee" stroke-width="1.5"/><circle cx="20.2" cy="22.5" r="0.9" fill="#22d3ee"/><circle cx="23" cy="22.5" r="0.9" fill="#c084fc"/></svg>',
      4,
      4,
      'auto'
    ),
    pointer: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><polygon points="16,4 26,10 26,22 16,28 6,22 6,10" fill="rgba(15,23,42,0.86)" stroke="#22d3ee" stroke-width="2"/><circle cx="16" cy="16" r="3.2" fill="#c084fc"/><path d="M16 8 V11 M16 21 V24 M8 16 H11 M21 16 H24" stroke="#67e8f9" stroke-width="1.8"/></svg>',
      16,
      16,
      'pointer'
    ),
    grab: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><rect x="7" y="9" width="18" height="14" rx="3" fill="#0f172a" stroke="#22d3ee" stroke-width="2"/><path d="M11 13 L16 19 L21 13" fill="none" stroke="#c084fc" stroke-width="2.2" stroke-linecap="round"/></svg>',
      16,
      16,
      'grab'
    ),
    grabbing: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><polygon points="16,6 25,16 16,26 7,16" fill="#22d3ee" stroke="#0f172a" stroke-width="2"/><circle cx="16" cy="16" r="3" fill="#0f172a"/></svg>',
      16,
      16,
      'grabbing'
    ),
  },
  koi: {
    default: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><defs><linearGradient id="k1" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fef08a"/><stop offset="55%" stop-color="#f59e0b"/><stop offset="100%" stop-color="#b92b27"/></linearGradient></defs><path d="M5 4 C12 7 18 11 22.5 15 L14 17 L10.5 25.5 C8.5 19.5 7 12 5 4 Z" fill="url(#k1)" stroke="#450a0a" stroke-width="1.8" stroke-linejoin="round"/><circle cx="20.5" cy="22.5" r="4" fill="#b92b27" stroke="#fde047" stroke-width="1.5"/><circle cx="20.5" cy="22.5" r="1.4" fill="#fef9c3"/></svg>',
      5,
      4,
      'auto'
    ),
    pointer: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><path d="M16 5 C21 10 25 14 25 19 C25 23.5 21 27 16 27 C11 27 7 23.5 7 19 C7 14 11 10 16 5 Z" fill="#b92b27" stroke="#fde047" stroke-width="2"/><circle cx="16" cy="18" r="3.6" fill="#fef08a"/></svg>',
      16,
      6,
      'pointer'
    ),
    grab: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8.5" fill="#fef3c7" stroke="#b92b27" stroke-width="2"/><path d="M11 16 C13 12 19 12 21 16 C19 20 13 20 11 16 Z" fill="#b92b27"/></svg>',
      16,
      16,
      'grab'
    ),
    grabbing: toCursorUrl(
      '<svg xmlns="http://www.w3.org/2000/svg" width="32" height="32" viewBox="0 0 32 32"><circle cx="16" cy="16" r="8" fill="#b92b27" stroke="#fde047" stroke-width="2"/><circle cx="16" cy="16" r="3.4" fill="#fde047"/></svg>',
      16,
      16,
      'grabbing'
    ),
  },
};

export function getBuiltinThemeCursors(themeId?: string | null): ThemeHardwareCursorSet {
  if (themeId && themeId in BUILTIN_THEME_CURSORS) {
    return BUILTIN_THEME_CURSORS[themeId as BuiltinThemeId];
  }
  return BUILTIN_THEME_CURSORS.panda;
}
