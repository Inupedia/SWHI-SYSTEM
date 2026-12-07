import { createContext, useContext, useSyncExternalStore } from 'react';
import type { WorkspaceController, WorkspaceRuntimeSnapshot } from '../services/workspace-controller';

export const WorkspaceContext = createContext<WorkspaceController | null>(null);

export function useWorkspace(): WorkspaceController {
  const ctx = useContext(WorkspaceContext);
  if (!ctx) {
    throw new Error('useWorkspace must be used within WorkspaceProvider');
  }
  return ctx;
}

export function useWorkspaceSnapshot<T>(selector: (snap: WorkspaceRuntimeSnapshot) => T): T {
  const ctrl = useWorkspace();
  return useSyncExternalStore(
    ctrl.subscribe,
    () => selector(ctrl.getSnapshot()),
    () => selector(ctrl.getSnapshot())
  );
}
