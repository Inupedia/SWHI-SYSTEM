import React from 'react';
import { selectOrderedWindows } from '@swhi/system-core';
import { Button } from '@swhi/system-ui';
import { AlertCircle, Loader2, RotateCcw } from 'lucide-react';
import { useSystemCore, useSystemSelector } from '../bindings/useSystemCore';
import { WindowFrame } from './WindowFrame';

export const WindowLayer: React.FC = () => {
  const core = useSystemCore();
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
            ) : win.status === 'failed' ? (
              <div className="flex h-full flex-col items-center justify-center gap-3 p-6 text-center">
                <AlertCircle className="h-7 w-7 text-destructive" />
                <div className="text-sm font-semibold text-foreground">应用加载失败</div>
                <p className="max-w-sm text-xs text-muted-foreground">
                  {win.errorMessage ?? '无法与目标应用建立受控连接'}
                </p>
                <div className="flex gap-2">
                  <Button
                    size="sm"
                    onClick={() => core.retryApp(win.instanceId)}
                    data-testid={`window-retry-${win.appId}`}
                  >
                    <RotateCcw className="h-3.5 w-3.5" />
                    重试加载
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => core.closeWindow(win.id, { force: true })}
                  >
                    关闭窗口
                  </Button>
                </div>
              </div>
            ) : (
              <div className="flex h-full flex-col items-center justify-center gap-2 p-6 text-center text-muted-foreground">
                <Loader2 className="h-5 w-5 animate-spin text-primary" />
                <div className="text-xs">正在初始化应用宿主（{granted.manifest.entry}）…</div>
              </div>
            )}
          </WindowFrame>
        );
      })}
    </div>
  );
};
