import React from 'react';
import { selectOrderedWindows } from '@swhi/system-core';
import { AlertCircle } from 'lucide-react';
import { EmbeddedAppHost } from '../application-host/EmbeddedAppHost';
import { useSystemSelector } from '../bindings/useSystemCore';
import { WindowFrame } from './WindowFrame';

export const WindowLayer: React.FC = () => {
  const windows = useSystemSelector(selectOrderedWindows);
  const catalog = useSystemSelector((s) => s.catalog);

  return (
    <div aria-label="应用窗口层">
      {windows.map((win) => {
        const granted = catalog[win.appId];
        return (
          <WindowFrame key={win.id} win={win}>
            {!granted ? (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                <AlertCircle className="h-6 w-6 text-destructive" />
                <p className="text-sm">应用授权已变更或不存在</p>
              </div>
            ) : (
              <EmbeddedAppHost win={win} grantedApp={granted} />
            )}
          </WindowFrame>
        );
      })}
    </div>
  );
};
