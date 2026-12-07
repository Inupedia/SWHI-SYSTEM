// Sprint 1 headless core scaffold; full state machines and service lifecycle implemented in Sprint 2.
export const SYSTEM_CORE_VERSION = '0.1.0' as const;

export type {
  AppId,
  AppInstance,
  AppManifest,
  GrantedApp,
  InstanceId,
  WindowBounds,
  WindowId,
  WindowInstance,
  WindowMode,
  WorkArea,
} from '@swhi/system-contracts';
