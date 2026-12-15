import type {
  AppId,
  AppInstance,
  AppWindowConfig,
  InstanceId,
  WindowBounds,
  WindowId,
  WindowInstance,
  WorkArea,
} from '@swhi/system-contracts';
import {
  clampWindowBounds,
  computeInitialWindowBounds,
  getMaximizedBounds,
} from '../windows/bounds.js';

export interface CreateStartingAppWindowInput {
  appId: AppId;
  instanceId: InstanceId;
  windowId: WindowId;
  title: string;
  route: string;
  windowConfig: AppWindowConfig;
  workArea: WorkArea;
  existingWindowCount: number;
  zIndex: number;
  startedAt: number;
  requestedMode?: 'normal' | 'maximized';
  requestedBounds?: WindowBounds;
}

export interface StartingAppWindow {
  instance: AppInstance;
  window: WindowInstance;
}

/**
 * Builds the canonical instance + window pair for a newly launched app. Shared by
 * durable catalog launches and transient preview windows so both obey identical
 * sizing, mode, and runtime semantics.
 */
export function createStartingAppWindow(input: CreateStartingAppWindowInput): StartingAppWindow {
  const winCfg = input.windowConfig;
  const desiredMode = input.requestedMode ?? winCfg.defaultMode;

  const normalBounds = input.requestedBounds
    ? clampWindowBounds(input.requestedBounds, input.workArea, {
        minWidth: winCfg.minWidth,
        minHeight: winCfg.minHeight,
      })
    : computeInitialWindowBounds(
        {
          width: winCfg.defaultWidth,
          height: winCfg.defaultHeight,
          minWidth: winCfg.minWidth,
          minHeight: winCfg.minHeight,
        },
        input.workArea,
        input.existingWindowCount
      );

  const isMax = desiredMode === 'maximized' && winCfg.maximizable;
  const instance: AppInstance = {
    id: input.instanceId,
    appId: input.appId,
    status: 'starting',
    startedAt: input.startedAt,
  };
  const window: WindowInstance = {
    id: input.windowId,
    instanceId: input.instanceId,
    appId: input.appId,
    title: input.title,
    mode: isMax ? 'maximized' : 'normal',
    bounds: isMax ? getMaximizedBounds(input.workArea) : normalBounds,
    restoreBounds: isMax ? normalBounds : undefined,
    minWidth: winCfg.minWidth,
    minHeight: winCfg.minHeight,
    resizable: winCfg.resizable,
    maximizable: winCfg.maximizable,
    zIndex: input.zIndex,
    status: 'loading',
    runtimeState: 'active',
    dirty: false,
    route: input.route,
    mountVersion: 0,
  };
  return { instance, window };
}
