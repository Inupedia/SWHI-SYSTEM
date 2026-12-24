/* eslint-disable react-refresh/only-export-components */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { WindowBounds } from '@swhi/system-contracts';
import {
  computeMissionControlLayout,
  type MissionControlWindowInput,
  type MissionControlWindowTransform,
} from '@swhi/system-ui/motion';
import { useSystemSelector } from '../bindings/useSystemCore';

export interface MissionControlContextValue {
  active: boolean;
  transforms: Record<string, MissionControlWindowTransform>;
  hoveredId: string | null;
  setHoveredId: (id: string | null) => void;
  reportSettingsBounds: (bounds: WindowBounds | null) => void;
}

const EMPTY_TRANSFORMS: Record<string, MissionControlWindowTransform> = {};

const MissionControlContext = createContext<MissionControlContextValue>({
  active: false,
  transforms: EMPTY_TRANSFORMS,
  hoveredId: null,
  setHoveredId: () => {},
  reportSettingsBounds: () => {},
});

export const MissionControlProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const active = useSystemSelector((s) => s.activeOverlay === 'mission-control');
  const windows = useSystemSelector((s) => s.windows);
  const settingsOpen = useSystemSelector((s) => s.settingsOpen);
  const settingsMinimized = useSystemSelector((s) => s.settingsMinimized);
  const settingsZIndex = useSystemSelector((s) => s.settingsZIndex ?? 0);

  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [settingsBounds, setSettingsBounds] = useState<WindowBounds | null>(null);
  const [viewport, setViewport] = useState(() => ({
    width: typeof window === 'undefined' ? 1366 : window.innerWidth,
    height: typeof window === 'undefined' ? 768 : window.innerHeight,
  }));

  useEffect(() => {
    const onResize = () =>
      setViewport({ width: window.innerWidth, height: window.innerHeight });
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!active) setHoveredId(null);
  }, [active]);

  const reportSettingsBounds = useCallback((bounds: WindowBounds | null) => {
    setSettingsBounds((prev) => {
      if (!bounds && !prev) return prev;
      if (
        bounds &&
        prev &&
        bounds.x === prev.x &&
        bounds.y === prev.y &&
        bounds.width === prev.width &&
        bounds.height === prev.height
      ) {
        return prev;
      }
      return bounds;
    });
  }, []);

  const transforms = useMemo(() => {
    if (!active) return EMPTY_TRANSFORMS;

    // Only live-mounted, non-minimized, non-unloaded windows join the live scaled stage
    const liveInputs: Array<MissionControlWindowInput & { zIndex: number }> = [];
    for (const win of Object.values(windows)) {
      if (win.mode === 'minimized' || win.runtimeState === 'unloaded') continue;
      liveInputs.push({
        id: win.id,
        bounds: win.bounds,
        zIndex: win.zIndex,
      });
    }
    if (settingsOpen && !settingsMinimized && settingsBounds) {
      liveInputs.push({
        id: '__settings',
        bounds: settingsBounds,
        zIndex: settingsZIndex,
      });
    }

    liveInputs.sort((a, b) => b.zIndex - a.zIndex);

    const hasDegradedTray =
      Object.values(windows).some((w) => w.mode === 'minimized' || w.runtimeState === 'unloaded') ||
      (settingsOpen && settingsMinimized);

    return computeMissionControlLayout({
      windows: liveInputs,
      viewport,
      topInset: 84,
      bottomInset: hasDegradedTray ? 156 : 96,
      sideInset: 48,
      gap: 28,
      maxScale: 0.72,
    });
  }, [active, windows, settingsOpen, settingsMinimized, settingsBounds, settingsZIndex, viewport]);

  const value = useMemo(
    () => ({
      active,
      transforms,
      hoveredId,
      setHoveredId,
      reportSettingsBounds,
    }),
    [active, transforms, hoveredId, reportSettingsBounds]
  );

  return (
    <MissionControlContext.Provider value={value}>
      {children}
    </MissionControlContext.Provider>
  );
};

export function useMissionControl(): MissionControlContextValue {
  return useContext(MissionControlContext);
}
