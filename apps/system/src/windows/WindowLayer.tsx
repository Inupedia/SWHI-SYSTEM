import React, { useMemo } from 'react';
import { AnimatePresence } from '@swhi/system-ui/motion';
import { AlertCircle } from '@swhi/system-ui/icons';
import { EmbeddedAppHost } from '../application-host/EmbeddedAppHost';
import { useSystemSelector } from '../bindings/useSystemCore';
import { WindowFrame } from './WindowFrame';

export const WindowLayer: React.FC = () => {
  const windowsMap = useSystemSelector((s) => s.windows);
  const catalog = useSystemSelector((s) => s.catalog);
  const transientApps = useSystemSelector((s) => s.transientApps);

  // Keep DOM order strictly stable by window creation order (Object.values insertion order).
  // Re-sorting rendered windows by zIndex causes React to call insertBefore on WindowFrame nodes,
  // which per the HTML spec destroys and reloads any embedded <iframe> every time a window is focused!
  // Visual stacking order is controlled exclusively via CSS z-index (paintZIndex).
  const { stableWindows, zRankById } = useMemo(() => {
    const all = Object.values(windowsMap);
    const byZ = [...all].sort((a, b) => a.zIndex - b.zIndex);
    const rankMap = new Map<string, number>();
    byZ.forEach((win, idx) => {
      rankMap.set(win.id, idx);
    });
    return { stableWindows: all, zRankById: rankMap };
  }, [windowsMap]);

  return (
    <div aria-label="应用窗口层">
      <AnimatePresence>
        {stableWindows.map((win) => {
          const granted = catalog[win.appId] ?? transientApps?.[win.appId];
          const zRank = zRankById.get(win.id) ?? 0;
          return (
            <WindowFrame key={win.id} win={win} paintZIndex={Math.min(480, 100 + zRank)}>
              {!granted ? (
                <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                  <AlertCircle className="h-6 w-6 text-destructive" />
                  <p className="text-control">应用授权已变更或不存在</p>
                </div>
              ) : (
                <EmbeddedAppHost win={win} grantedApp={granted} />
              )}
            </WindowFrame>
          );
        })}
      </AnimatePresence>
    </div>
  );
};
