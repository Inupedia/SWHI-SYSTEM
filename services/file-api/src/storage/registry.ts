import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import type { FileApiConfig } from '../config/env.js';
import {
  ManagedPosixStorageAdapter,
  MountedDirectoryAdapter,
  StorageError,
  type ManagedStorageAdapter,
  type StorageAdapter,
} from './adapter.js';
import { UpstreamOssTokenResolver } from './actor-context.js';
import { DynamicManagedStorageAdapter } from './dynamic-managed-adapter.js';
import { S3StorageAdapter } from './s3-adapter.js';

export interface FileRouteAdapters {
  managed: ManagedStorageAdapter;
  dynamicManaged?: DynamicManagedStorageAdapter;
  externalNas: MountedDirectoryAdapter;
  mounts?: ReadonlyMap<string, MountedDirectoryAdapter>;
}

export function createStorageRegistry(
  config: FileApiConfig,
  deps?: { pool?: Pool; platformClient?: PlatformAuthClient }
): FileRouteAdapters {
  let managed: ManagedStorageAdapter;
  let dynamicManaged: DynamicManagedStorageAdapter | undefined;

  if (deps?.pool && deps?.platformClient) {
    const tokens = new UpstreamOssTokenResolver(deps.platformClient);
    dynamicManaged = new DynamicManagedStorageAdapter(config, deps.pool, tokens);
    managed = dynamicManaged;
  } else if (config.managedBackend === 's3') {
    if (!config.s3) {
      throw new Error('FILE_MANAGED_BACKEND=s3 requires complete s3 configuration');
    }
    managed = new S3StorageAdapter(config.s3);
  } else {
    managed = new ManagedPosixStorageAdapter(config.managedStorageRoot);
  }

  return {
    managed,
    ...(dynamicManaged ? { dynamicManaged } : {}),
    externalNas: new MountedDirectoryAdapter(config.externalNasRoot, config.externalNasRequireMount),
    mounts: new Map(
      Object.entries(config.externalMounts ?? {}).map(([id, mount]) => [
        id,
        new MountedDirectoryAdapter(mount.root, mount.requireMount),
      ])
    ),
  };
}

export function getMountAdapter(
  adapters: FileRouteAdapters,
  locationId: string
): MountedDirectoryAdapter | undefined {
  return (
    adapters.mounts?.get(locationId) ??
    (locationId === 'loc.nas.enterprise' ? adapters.externalNas : undefined)
  );
}

export function resolveAdapter(
  kind: string,
  locationId: string,
  adapters: FileRouteAdapters
): StorageAdapter {
  if (kind === 'managed_posix') return adapters.managed;
  const adapter = getMountAdapter(adapters, locationId);
  if (!adapter) {
    throw new StorageError('MOUNT_UNAVAILABLE', 'The storage location is not configured', 503);
  }
  return adapter;
}
