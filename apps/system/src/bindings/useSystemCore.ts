import { createContext, useContext, useSyncExternalStore } from 'react';
import type { SystemCore, SystemState } from '@swhi/system-core';

export const SystemCoreContext = createContext<SystemCore | null>(null);

export function useSystemCore(): SystemCore {
  const core = useContext(SystemCoreContext);
  if (!core) {
    throw new Error('useSystemCore must be used inside SystemCoreProvider');
  }
  return core;
}

export function useSystemSelector<T>(selector: (state: SystemState) => T): T {
  const core = useSystemCore();
  return useSyncExternalStore(
    core.store.subscribe,
    () => selector(core.store.getState()),
    () => selector(core.store.getState())
  );
}
