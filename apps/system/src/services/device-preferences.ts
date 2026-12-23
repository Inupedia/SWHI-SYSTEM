import {
  DEFAULT_USER_PREFERENCES,
  parseUserPreferencesWithMigration,
  type SessionInfo,
  type ThemeMode,
  type UserPreferences,
} from '@swhi/system-contracts';
import type { PreferenceCachePort } from '@swhi/system-runtime';

export function unauthenticatedSession(): SessionInfo {
  return {
    status: 'unauthenticated',
    user: null,
    expiresAt: null,
    lockedAt: null,
    csrfToken: null,
    serverTime: new Date().toISOString(),
    timezone: 'Asia/Shanghai',
  };
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export function normalizeLegacyPreferences(prefs: UserPreferences): UserPreferences {
  return parseUserPreferencesWithMigration(prefs);
}

export function buildCleanDevicePreferences(storage: PreferenceCachePort): UserPreferences {
  return {
    ...DEFAULT_USER_PREFERENCES,
    theme: storage.readDeviceTheme() ?? 'dark',
    themeId: storage.readDeviceThemeId() ?? DEFAULT_USER_PREFERENCES.themeId,
  };
}
