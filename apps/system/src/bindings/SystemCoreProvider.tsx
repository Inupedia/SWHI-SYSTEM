import React from 'react';
import type { SystemCore } from '@swhi/system-core';
import { SystemCoreContext } from './useSystemCore';

export const SystemCoreProvider: React.FC<{
  core: SystemCore;
  children: React.ReactNode;
}> = ({ core, children }) => (
  <SystemCoreContext.Provider value={core}>{children}</SystemCoreContext.Provider>
);
