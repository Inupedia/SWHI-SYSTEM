import React, { useEffect } from 'react';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from './bindings/WorkspaceProvider';
import { SystemContextMenuHost } from './context-menu/SystemContextMenuHost';
import { SystemRouter } from './router/SystemRouter';
import type { WorkspaceController } from './services/workspace-controller';
import { ShellErrorBoundary } from './shell/ShellErrorBoundary';

export const App: React.FC<{ controller: WorkspaceController }> = ({ controller }) => {
  useEffect(() => {
    void controller.boot();
  }, [controller]);

  return (
    <SystemUIProvider toaster toasterTopOffset={40} standaloneContextMenu={false}>
      <ShellErrorBoundary areaLabel="SWHI 工作空间">
        <WorkspaceProvider controller={controller}>
          <SystemRouter />
          <SystemContextMenuHost />
        </WorkspaceProvider>
      </ShellErrorBoundary>
    </SystemUIProvider>
  );
};
