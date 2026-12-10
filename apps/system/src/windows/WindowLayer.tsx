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

  const windows = useMemo(
    () => Object.values(windowsMap).sort((a, b) => a.zIndex - b.zIndex),
    [windowsMap]
  );

  return (
    <div aria-label="应用窗口层">
      <AnimatePresence>
        {windows.map((win, index) => {
          const granted = catalog[win.appId] ?? transientApps?.[win.appId];
          return (
            <WindowFrame key={win.id} win={win} paintZIndex={Math.min(480, 100 + index)}>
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
