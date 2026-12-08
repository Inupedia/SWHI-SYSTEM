import type { FileApiConfig } from '../config/env.js';
import { ManagedPosixStorageAdapter, MountedDirectoryAdapter, StorageError, type StorageAdapter } from './adapter.js';

export interface FileRouteAdapters {
  managed: ManagedPosixStorageAdapter;
  externalNas: MountedDirectoryAdapter;
  mounts?: ReadonlyMap<string, MountedDirectoryAdapter>;
}

export function createStorageRegistry(config: FileApiConfig): FileRouteAdapters {
  return {
    managed: new ManagedPosixStorageAdapter(config.managedStorageRoot),
    externalNas: new MountedDirectoryAdapter(config.externalNasRoot, config.externalNasRequireMount),
    mounts: new Map(Object.entries(config.externalMounts ?? {}).map(([id, mount]) => [
      id, new MountedDirectoryAdapter(mount.root, mount.requireMount),
    ])),
  };
}

export function getMountAdapter(adapters: FileRouteAdapters, locationId: string): MountedDirectoryAdapter | undefined {
  return adapters.mounts?.get(locationId) ??
    (locationId === 'loc.nas.enterprise' ? adapters.externalNas : undefined);
}

export function resolveAdapter(kind: string, locationId: string, adapters: FileRouteAdapters): StorageAdapter {
  if (kind === 'managed_posix') return adapters.managed;
  const adapter = getMountAdapter(adapters, locationId);
  if (!adapter) throw new StorageError('MOUNT_UNAVAILABLE', 'The storage location is not configured', 503);
  return adapter;
}
