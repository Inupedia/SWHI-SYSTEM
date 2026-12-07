import React from 'react';
import type { WorkspaceController } from '../services/workspace-controller';
import { SystemCoreProvider } from './SystemCoreProvider';
import { WorkspaceContext } from './useWorkspace';

export const WorkspaceProvider: React.FC<{
  controller: WorkspaceController;
  children: React.ReactNode;
}> = ({ controller, children }) => (
  <WorkspaceContext.Provider value={controller}>
    <SystemCoreProvider core={controller.core}>{children}</SystemCoreProvider>
  </WorkspaceContext.Provider>
);
