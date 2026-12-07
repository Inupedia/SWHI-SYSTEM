import React, { useEffect } from 'react';
import { WorkspaceProvider } from './bindings/WorkspaceProvider';
import { RouterWrapper } from './router/RouterWrapper';
import type { WorkspaceController } from './services/workspace-controller';
import { ShellErrorBoundary } from './shell/ShellErrorBoundary';

export const App: React.FC<{ controller: WorkspaceController }> = ({ controller }) => {
  useEffect(() => {
    void controller.boot();
  }, [controller]);

  return (
    <ShellErrorBoundary areaLabel="SWHI 工作空间">
      <WorkspaceProvider controller={controller}>
        <RouterWrapper />
      </WorkspaceProvider>
    </ShellErrorBoundary>
  );
};
