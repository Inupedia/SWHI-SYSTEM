import type { BuiltinThemeId } from './theme.js';

export const LEGACY_THEME_ID_MAP: Readonly<Record<string, BuiltinThemeId>> = {
  // v1 legacy IDs
  warm: 'tianyuan',
  'qing-shan': 'jiangtun',
  'spring-festival': 'red-panda',
  'mid-autumn': 'red-panda',
  'dragon-boat': 'jiangtun',
  'national-day': 'red-panda',
  'new-year': 'default',
  // v2 static workstation IDs -> v3 canonical equivalents
  jingwei: 'default',
  xuanzhi: 'red-panda',
  graphite: 'default',
  qingshan: 'jiangtun',
  command: 'cyber-cat',
  // Retired v3 koi & shiba skins -> Chinese-element equivalents
  koi: 'red-panda',
  shiba: 'tianyuan',
};

export interface MigratedThemeIdentity {
  themeId: string;
}

/**
 * Maps any v1 or v2 themeId/skinId onto a canonical v3 ThemeId (defaulting to native macOS 26 `default`).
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
        : rawThemeId ?? 'default';

  const mappedThemeId = LEGACY_THEME_ID_MAP[candidate] ?? candidate;
  return { themeId: mappedThemeId };
}

/**
 * One-time migration for stored JSONB or cached v1/v2/early-v3 UserPreferences objects.
 * Translates legacy `themeId` / `skinId` / `presetId` into canonical v3 themes, strips obsolete
 * `wallpaperId`, `festiveOverlay`, and `immersion.petEnabled` fields, and preserves dock, widgets,
 * accessibility, and windowRestore.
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

  if (next.immersion && typeof next.immersion === 'object' && !Array.isArray(next.immersion)) {
    const imm = { ...(next.immersion as Record<string, unknown>) };
    delete imm.petEnabled;
    next.immersion = imm;
  }

  delete next.skinId;
  delete next.presetId;
  delete next.wallpaperId;
  delete next.festiveOverlay;

  return next;
}
