import React, { useEffect } from 'react';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from './bindings/WorkspaceProvider';
import { SystemRouter } from './router/SystemRouter';
import type { WorkspaceController } from './services/workspace-controller';
import { ShellErrorBoundary } from './shell/ShellErrorBoundary';

export const App: React.FC<{ controller: WorkspaceController }> = ({ controller }) => {
  useEffect(() => {
    void controller.boot();
  }, [controller]);

  return (
    <ShellErrorBoundary areaLabel="SWHI 工作空间">
      <SystemUIProvider toaster toasterTopOffset={40}>
        <WorkspaceProvider controller={controller}>
          <SystemRouter />
        </WorkspaceProvider>
      </SystemUIProvider>
    </ShellErrorBoundary>
  );
};
