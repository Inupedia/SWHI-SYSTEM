import { describe, expect, it } from 'vitest';
import { DEFAULT_USER_PREFERENCES } from '@swhi/system-contracts';
import {
  didAppearancePreferencesChange,
  didDockViewportPreferencesChange,
} from './preferences-diff';

describe('preferences-diff', () => {
  it('ignores windowRestore, widgets, launchpad, and pinnedAppIds when checking appearance/viewport diffs', () => {
    const prev = structuredClone(DEFAULT_USER_PREFERENCES);
    const next = {
      ...prev,
      windowRestore: [
        {
          appId: 'system.files',
          route: '/',
          bounds: { x: 120, y: 80, width: 960, height: 640 },
          mode: 'normal' as const,
        },
      ],
      dock: {
        ...prev.dock,
        pinnedAppIds: ['system.files', 'system.message'],
      },
      launchpad: {
        ...prev.launchpad,
        appOrder: ['system.files', 'system.message'],
      },
    };
    expect(didAppearancePreferencesChange(prev, next)).toBe(false);
    expect(didDockViewportPreferencesChange(prev, next)).toBe(false);
  });

  it('detects appearance and dock-viewport changes accurately', () => {
    const prev = structuredClone(DEFAULT_USER_PREFERENCES);
    expect(didAppearancePreferencesChange(prev, { ...prev, themeId: 'panda' })).toBe(true);
    expect(
      didAppearancePreferencesChange(prev, {
        ...prev,
        accessibility: { ...prev.accessibility, reduceMotion: true },
      })
    ).toBe(true);
    expect(
      didDockViewportPreferencesChange(prev, {
        ...prev,
        dock: { ...prev.dock, position: 'left' },
      })
    ).toBe(true);
    expect(
      didDockViewportPreferencesChange(prev, {
        ...prev,
        dock: { ...prev.dock, autoHide: !prev.dock.autoHide },
      })
    ).toBe(true);
    expect(
      didDockViewportPreferencesChange(prev, {
        ...prev,
        windows: { ...prev.windows, tileGap: !prev.windows.tileGap },
      })
    ).toBe(true);
    expect(
      didDockViewportPreferencesChange(prev, {
        ...prev,
        windows: { ...prev.windows, edgeSnap: !prev.windows.edgeSnap },
      })
    ).toBe(false);
  });
});
