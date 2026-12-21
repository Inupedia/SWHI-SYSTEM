import { useMemo } from 'react';
import { selectDockEntries, selectIsSettingsFrontmost } from '@swhi/system-core';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';

export function useDockEntries(pinnedAppIds: string[]) {
  const core = useSystemCore();
  const catalog = useSystemSelector((s) => s.catalog);
  const windows = useSystemSelector((s) => s.windows);
  const focusedWindowId = useSystemSelector((s) => s.focusedWindowId);
  const activeOverlay = useSystemSelector((s) => s.activeOverlay);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsFrontmost = useSystemSelector(selectIsSettingsFrontmost);
  const transientApps = useSystemSelector((s) => s.transientApps);

  const dockEntries = useMemo(
    () =>
      selectDockEntries(
        {
          catalog,
          transientApps,
          windows,
          focusedWindowId,
          instances: {},
          nextZIndex: 20,
          workArea: core.getState().workArea,
          activeOverlay,
          settingsOpen,
          settingsMinimized,
          activeContext: null,
          windowCommands: {},
        },
        pinnedAppIds
      ),
    [
      catalog,
      transientApps,
      windows,
      focusedWindowId,
      pinnedAppIds,
      core,
      activeOverlay,
      settingsOpen,
      settingsMinimized,
    ]
  );

  const pinnedEntryIds = useMemo(
    () => dockEntries.filter((e) => e.pinned).map((e) => e.app.manifest.id),
    [dockEntries]
  );
  const dockEntryById = useMemo(() => {
    const map = new Map<string, (typeof dockEntries)[number]>();
    for (const entry of dockEntries) {
      map.set(entry.app.manifest.id, entry);
    }
    return map;
  }, [dockEntries]);

  return {
    windows, focusedWindowId, activeOverlay, settingsOpen, settingsMinimized,
    settingsFrontmost, dockEntries, pinnedEntryIds, dockEntryById,
  };
}
