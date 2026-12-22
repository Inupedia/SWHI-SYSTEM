import type { BuiltinThemeId } from './theme.js';

export const LEGACY_THEME_ID_MAP: Readonly<Record<string, BuiltinThemeId>> = {
  // v1 legacy IDs
  default: 'panda',
  warm: 'shiba',
  'qing-shan': 'jiangtun',
  'spring-festival': 'koi',
  'mid-autumn': 'koi',
  'dragon-boat': 'jiangtun',
  'national-day': 'koi',
  'new-year': 'panda',
  // v2 static workstation IDs -> v3 dynamic world equivalents
  jingwei: 'panda',
  xuanzhi: 'koi',
  graphite: 'panda',
  qingshan: 'jiangtun',
  command: 'cyber-cat',
};

export interface MigratedThemeIdentity {
  themeId: string;
}

/**
 * Maps any v1 or v2 themeId/skinId onto a canonical v3 dynamic ThemeId.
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
        : rawThemeId ?? 'panda';

  const mappedThemeId = LEGACY_THEME_ID_MAP[candidate] ?? candidate;
  return { themeId: mappedThemeId };
}

/**
 * One-time migration for stored JSONB or cached v1/v2 UserPreferences objects.
 * Translates legacy `themeId` / `skinId` / `presetId` into v3 dynamic themes, strips obsolete
 * `wallpaperId` and `festiveOverlay` fields, and preserves dock, widgets, accessibility, and windowRestore.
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

  const { themeId } = migrateLegacyThemeIdentity({
    themeId: rawThemeId,
    skinId: rawSkinId ?? rawPresetId,
  });

  if (rawThemeId !== undefined || rawSkinId !== undefined || rawPresetId !== undefined) {
    next.themeId = themeId;
  }

  delete next.skinId;
  delete next.presetId;
  delete next.wallpaperId;
  delete next.festiveOverlay;

  return next;
}
