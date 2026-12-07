import React, { useEffect, useState } from 'react';
import { WorkspaceProvider } from './bindings/WorkspaceProvider';
import { SystemRouter } from './router/SystemRouter';
import { WorkspaceController } from './services/workspace-controller';
import { ShellErrorBoundary } from './shell/ShellErrorBoundary';

export const App: React.FC = () => {
  const [controller] = useState(() => new WorkspaceController());

  useEffect(() => {
    void controller.boot();
    return () => {
      void controller.dispose();
    };
  }, [controller]);

  return (
    <ShellErrorBoundary areaLabel="SWHI 工作空间">
      <WorkspaceProvider controller={controller}>
        <SystemRouter />
      </WorkspaceProvider>
    </ShellErrorBoundary>
  );
};
