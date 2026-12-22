import type { BuiltinThemeId, FestiveId, FestiveOverlayPreference } from './theme.js';

export const LEGACY_THEME_ID_MAP: Readonly<Record<string, BuiltinThemeId>> = {
  default: 'jingwei',
  warm: 'xuanzhi',
  'qing-shan': 'qingshan',
  graphite: 'graphite',
  'spring-festival': 'jingwei',
  'mid-autumn': 'jingwei',
  'dragon-boat': 'jingwei',
  'national-day': 'jingwei',
  'new-year': 'jingwei',
};

export const LEGACY_SEASONAL_TO_FESTIVE_MAP: Readonly<Record<string, FestiveId>> = {
  'spring-festival': 'spring-festival',
  'mid-autumn': 'mid-autumn',
  'dragon-boat': 'dragon-boat',
  'national-day': 'national-day',
  'new-year': 'new-year',
};

export const LEGACY_WALLPAPER_ID_MAP: Readonly<Record<string, string>> = {
  'swhi-aurora': 'wp-jingwei',
  'swhi-ocean': 'wp-vector-horizon',
  'swhi-slate': 'wp-graphite',
  'swhi-dusk': 'wp-xuanzhi',
  'swhi-mist': 'wp-qingshan',
  'swhi-spring-lantern': 'wp-jingwei',
  'swhi-mid-autumn-moon': 'wp-jingwei',
  'swhi-dragon-bamboo': 'wp-jingwei',
  'swhi-national-dawn': 'wp-jingwei',
  'swhi-new-year-aurora': 'wp-jingwei',
};

export interface MigratedThemeIdentity {
  themeId: string;
  festiveId: FestiveId | null;
}

/**
 * Maps any v1 themeId or legacy skinId into a canonical v2 ThemeId plus
 * optional festive overlay when migrating from a legacy seasonal theme.
 */
export function migrateLegacyThemeIdentity(input: {
  themeId?: string | null;
  skinId?: string | null;
}): MigratedThemeIdentity {
  const rawThemeId = typeof input.themeId === 'string' ? input.themeId : undefined;
  const rawSkinId = typeof input.skinId === 'string' ? input.skinId : undefined;

  const candidate =
    rawThemeId && rawThemeId !== 'default'
      ? rawThemeId
      : rawSkinId && rawSkinId !== 'default'
        ? rawSkinId
        : rawThemeId ?? 'jingwei';

  const festiveId = LEGACY_SEASONAL_TO_FESTIVE_MAP[candidate] ?? null;
  const mappedThemeId = LEGACY_THEME_ID_MAP[candidate] ?? candidate;
  return { themeId: mappedThemeId, festiveId };
}

/**
 * Maps a v1 wallpaperId (`swhi-*`) onto its v2 wallpaper counterpart (`wp-*`).
 */
export function migrateLegacyWallpaperId(raw?: string | null): string | undefined {
  if (typeof raw !== 'string') return undefined;
  return LEGACY_WALLPAPER_ID_MAP[raw] ?? raw;
}

/**
 * One-time migration for stored JSONB or cached v1 UserPreferences objects.
 * Translates legacy `themeId`, `skinId`, `presetId`, and `wallpaperId` into v2 fields
 * while preserving unrelated settings (dock, widgets, accessibility, windowRestore).
 */
export function migrateLegacyPreferencesInput(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return raw;
  }

  const record = raw as Record<string, unknown>;
  const next: Record<string, unknown> = { ...record };

  const rawThemeId = typeof record.themeId === 'string' ? record.themeId : undefined;
  const rawSkinId = typeof record.skinId === 'string' ? record.skinId : undefined;
  const rawPresetId = typeof record.presetId === 'string' ? record.presetId : undefined;

  const { themeId, festiveId } = migrateLegacyThemeIdentity({
    themeId: rawThemeId,
    skinId: rawSkinId ?? rawPresetId,
  });

  if (rawThemeId !== undefined || rawSkinId !== undefined || rawPresetId !== undefined) {
    next.themeId = themeId;
  }

  if (festiveId && next.festiveOverlay === undefined) {
    const migratedOverlay: FestiveOverlayPreference = {
      mode: 'manual',
      festivalId: festiveId,
    };
    next.festiveOverlay = migratedOverlay;
  }

  if (typeof record.wallpaperId === 'string') {
    const mappedWp = migrateLegacyWallpaperId(record.wallpaperId);
    if (mappedWp) {
      next.wallpaperId = mappedWp;
    }
  }

  delete next.skinId;
  delete next.presetId;

  return next;
}
