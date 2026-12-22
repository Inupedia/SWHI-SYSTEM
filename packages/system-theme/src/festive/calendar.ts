import type { FestiveId, FestiveOverlayPreference } from '@swhi/system-contracts';
import type { ThemeAtmosphereEffect } from '../schema/dtcg.js';

export interface FestiveOverlayDefinition {
  id: FestiveId;
  name: string;
  shortName: string;
  badge: string;
  effect: ThemeAtmosphereEffect;
  accentHex: {
    light: string;
    dark: string;
  };
  glowRgba: string;
  /** Subtle ambient sky veil layered over the user's active desktop wallpaper. */
  backdropTint: {
    light: string;
    dark: string;
  };
  /** Preview swatch gradient used in Settings / Control Center. */
  previewGradient: string;
}

export const FESTIVE_OVERLAY_CATALOG: readonly FestiveOverlayDefinition[] = [
  {
    id: 'spring-festival',
    name: '春节 · 岁朝朱金',
    shortName: '春节',
    badge: '烟花灯火',
    effect: 'fireworks',
    accentHex: { light: '#be123c', dark: '#f43f5e' },
    glowRgba: 'rgba(251, 191, 36, 0.28)',
    backdropTint: {
      light: 'radial-gradient(65% 48% at 82% 14%, rgba(251, 191, 36, 0.24), transparent 70%), radial-gradient(50% 42% at 16% 80%, rgba(190, 18, 60, 0.16), transparent 72%)',
      dark: 'radial-gradient(65% 48% at 82% 14%, rgba(251, 191, 36, 0.22), transparent 70%), radial-gradient(50% 42% at 16% 80%, rgba(225, 29, 72, 0.22), transparent 72%)',
    },
    previewGradient: 'linear-gradient(135deg, #4c0519 0%, #be123c 55%, #f59e0b 100%)',
  },
  {
    id: 'dragon-boat',
    name: '端午 · 端阳青竹',
    shortName: '端午',
    badge: '青竹烟雨',
    effect: 'bamboo-rain',
    accentHex: { light: '#0f766e', dark: '#2dd4bf' },
    glowRgba: 'rgba(45, 212, 191, 0.24)',
    backdropTint: {
      light: 'radial-gradient(60% 45% at 78% 20%, rgba(45, 212, 191, 0.18), transparent 72%), radial-gradient(50% 40% at 20% 78%, rgba(16, 185, 129, 0.14), transparent 72%)',
      dark: 'radial-gradient(60% 45% at 78% 20%, rgba(45, 212, 191, 0.20), transparent 72%), radial-gradient(50% 40% at 20% 78%, rgba(15, 118, 110, 0.22), transparent 72%)',
    },
    previewGradient: 'linear-gradient(135deg, #062c28 0%, #0f766e 55%, #34d399 100%)',
  },
  {
    id: 'mid-autumn',
    name: '中秋 · 桂月清辉',
    shortName: '中秋',
    badge: '飘桂月华',
    effect: 'osmanthus-moon',
    accentHex: { light: '#b45309', dark: '#fbbf24' },
    glowRgba: 'rgba(253, 224, 71, 0.26)',
    backdropTint: {
      light: 'radial-gradient(52% 46% at 80% 18%, rgba(251, 191, 36, 0.24), transparent 70%), radial-gradient(50% 42% at 22% 75%, rgba(59, 130, 246, 0.12), transparent 72%)',
      dark: 'radial-gradient(52% 46% at 80% 18%, rgba(253, 224, 71, 0.22), transparent 70%), radial-gradient(50% 42% at 22% 75%, rgba(96, 165, 250, 0.16), transparent 72%)',
    },
    previewGradient: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 52%, #f59e0b 100%)',
  },
  {
    id: 'national-day',
    name: '国庆 · 山河锦绣',
    shortName: '国庆',
    badge: '金晖礼花',
    effect: 'dawn-celebration',
    accentHex: { light: '#b91c1c', dark: '#fb923c' },
    glowRgba: 'rgba(251, 146, 60, 0.26)',
    backdropTint: {
      light: 'radial-gradient(62% 45% at 74% 16%, rgba(251, 146, 60, 0.22), transparent 70%), radial-gradient(48% 40% at 18% 82%, rgba(220, 38, 38, 0.14), transparent 72%)',
      dark: 'radial-gradient(62% 45% at 74% 16%, rgba(251, 146, 60, 0.22), transparent 70%), radial-gradient(48% 40% at 18% 82%, rgba(185, 28, 28, 0.20), transparent 72%)',
    },
    previewGradient: 'linear-gradient(135deg, #3b0a12 0%, #b91c1c 52%, #f97316 100%)',
  },
  {
    id: 'new-year',
    name: '元旦 · 岁启极光',
    shortName: '元旦',
    badge: '瑞雪极光',
    effect: 'snow-aurora',
    accentHex: { light: '#6d28d9', dark: '#a78bfa' },
    glowRgba: 'rgba(167, 139, 250, 0.26)',
    backdropTint: {
      light: 'radial-gradient(62% 46% at 28% 18%, rgba(139, 92, 246, 0.18), transparent 70%), radial-gradient(52% 42% at 78% 24%, rgba(56, 189, 248, 0.16), transparent 72%)',
      dark: 'radial-gradient(62% 46% at 28% 18%, rgba(139, 92, 246, 0.24), transparent 70%), radial-gradient(52% 42% at 78% 24%, rgba(56, 189, 248, 0.20), transparent 72%)',
    },
    previewGradient: 'linear-gradient(135deg, #110b2e 0%, #5b21b6 54%, #38bdf8 100%)',
  },
];

export function getFestiveOverlayById(id?: FestiveId | string | null): FestiveOverlayDefinition | null {
  if (!id) return null;
  return FESTIVE_OVERLAY_CATALOG.find((item) => item.id === id) ?? null;
}

/**
 * Exact Gregorian dates [month (1-12), day] for major Chinese lunar festivals (2024-2036).
 * Deterministic and dependency-free for SSR/browser/Node consistency.
 */
const LUNAR_FESTIVAL_DATES: Readonly<
  Record<
    number,
    {
      springFestival: readonly [number, number];
      dragonBoat: readonly [number, number];
      midAutumn: readonly [number, number];
    }
  >
> = {
  2024: { springFestival: [2, 10], dragonBoat: [6, 10], midAutumn: [9, 17] },
  2025: { springFestival: [1, 29], dragonBoat: [5, 31], midAutumn: [10, 6] },
  2026: { springFestival: [2, 17], dragonBoat: [6, 19], midAutumn: [9, 25] },
  2027: { springFestival: [2, 6], dragonBoat: [6, 9], midAutumn: [9, 15] },
  2028: { springFestival: [1, 26], dragonBoat: [5, 28], midAutumn: [10, 3] },
  2029: { springFestival: [2, 13], dragonBoat: [6, 16], midAutumn: [9, 22] },
  2030: { springFestival: [2, 3], dragonBoat: [6, 5], midAutumn: [9, 12] },
  2031: { springFestival: [1, 23], dragonBoat: [6, 24], midAutumn: [10, 1] },
  2032: { springFestival: [2, 11], dragonBoat: [6, 12], midAutumn: [9, 19] },
  2033: { springFestival: [1, 31], dragonBoat: [6, 1], midAutumn: [9, 8] },
  2034: { springFestival: [2, 19], dragonBoat: [6, 20], midAutumn: [9, 27] },
  2035: { springFestival: [2, 8], dragonBoat: [6, 10], midAutumn: [9, 16] },
  2036: { springFestival: [1, 28], dragonBoat: [5, 30], midAutumn: [10, 4] },
};

const MS_PER_DAY = 86_400_000;

function utcDayNumber(year: number, month: number, day: number): number {
  return Math.floor(Date.UTC(year, month - 1, day) / MS_PER_DAY);
}

function isWithinDayWindow(
  targetDay: number,
  anchorYear: number,
  anchorMonth: number,
  anchorDay: number,
  daysBefore: number,
  daysAfter: number
): boolean {
  const anchor = utcDayNumber(anchorYear, anchorMonth, anchorDay);
  const diff = targetDay - anchor;
  return diff >= -daysBefore && diff <= daysAfter;
}

/**
 * Evaluates whether `now` falls within an active solar or lunar festival window:
 * - Spring Festival (春节): -3d .. +10d around Lunar New Year
 * - Dragon Boat (端午): -2d .. +3d around 5/5 Lunar
 * - Mid-Autumn (中秋): -2d .. +3d around 8/15 Lunar
 * - National Day (国庆): Sep 30 .. Oct 7
 * - New Year (元旦): Dec 30 .. Jan 3
 */
export function getActiveCalendarFestival(now: Date = new Date()): FestiveOverlayDefinition | null {
  const year = now.getFullYear();
  const month = now.getMonth() + 1;
  const day = now.getDate();
  const today = utcDayNumber(year, month, day);

  // Solar: New Year (Dec 30 - Jan 3, spans year boundary)
  if (
    isWithinDayWindow(today, year, 1, 1, 2, 2) ||
    isWithinDayWindow(today, year + 1, 1, 1, 2, 2)
  ) {
    return getFestiveOverlayById('new-year');
  }

  // Solar: National Day (Sep 30 - Oct 7)
  if (isWithinDayWindow(today, year, 10, 1, 1, 6)) {
    return getFestiveOverlayById('national-day');
  }

  // Lunar windows (check current year and adjacent year for late-Jan Spring Festival boundaries)
  for (const checkYear of [year, year + 1]) {
    const entry = LUNAR_FESTIVAL_DATES[checkYear];
    if (!entry) continue;
    if (isWithinDayWindow(today, checkYear, entry.springFestival[0], entry.springFestival[1], 3, 10)) {
      return getFestiveOverlayById('spring-festival');
    }
    if (isWithinDayWindow(today, checkYear, entry.dragonBoat[0], entry.dragonBoat[1], 2, 3)) {
      return getFestiveOverlayById('dragon-boat');
    }
    if (isWithinDayWindow(today, checkYear, entry.midAutumn[0], entry.midAutumn[1], 2, 3)) {
      return getFestiveOverlayById('mid-autumn');
    }
  }

  return null;
}

export interface ResolveFestivalOptions {
  themeId: string;
  reducedMotion: boolean;
  highContrast: boolean;
  now?: Date;
}

/**
 * Resolves the active festive overlay respecting accessibility and theme policies:
 * - Suppressed whenever `reducedMotion` or `highContrast` is enabled.
 * - Suppressed automatically under the `command` (指挥舱) theme in `auto` mode.
 */
export function resolveEffectiveFestival(
  pref: FestiveOverlayPreference | undefined,
  options: ResolveFestivalOptions
): FestiveOverlayDefinition | null {
  if (options.reducedMotion || options.highContrast) {
    return null;
  }

  const mode = pref?.mode ?? 'auto';
  if (mode === 'off') {
    return null;
  }

  if (mode === 'manual') {
    return getFestiveOverlayById(pref?.festivalId ?? null);
  }

  // Auto calendar mode: suppressed on tactical Command theme by default
  if (options.themeId === 'command') {
    return null;
  }

  return getActiveCalendarFestival(options.now);
}
