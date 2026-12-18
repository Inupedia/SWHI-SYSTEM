import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';

export interface StorageHealth {
  status: 'online' | 'degraded' | 'offline';
  backing: 'directory' | 'mount' | 's3' | 'wg_oss';
  capacityBytes?: number;
  availableBytes?: number;
}

export async function isMountPoint(root: string): Promise<boolean> {
  if (process.platform === 'linux') {
    const content = await fsp.readFile('/proc/self/mountinfo', 'utf-8');
    return content.split('\n').some((line) => {
      const mount = line.split(' ')[4]?.replace(/\\([0-7]{3})/g, (_, octal: string) => String.fromCharCode(parseInt(octal, 8)));
      return mount === root;
    });
  }
  const [entry, parent] = await Promise.all([fsp.stat(root), fsp.stat(path.dirname(root))]);
  return entry.dev !== parent.dev;
}

export async function inspectStorageRoot(root: string, writable: boolean, requireMount: boolean): Promise<StorageHealth> {
  let backing: StorageHealth['backing'] = 'directory';
  try {
    const canonical = await fsp.realpath(root);
    backing = await isMountPoint(canonical) ? 'mount' : 'directory';
    if (requireMount && backing !== 'mount') return { status: 'offline', backing };
    if (!(await fsp.stat(canonical)).isDirectory()) return { status: 'offline', backing };
    await fsp.access(canonical, fs.constants.R_OK | fs.constants.X_OK | (writable ? fs.constants.W_OK : 0));
    const stats = await fsp.statfs(canonical);
    return {
      status: 'online',
      backing,
      capacityBytes: Math.min(Number.MAX_SAFE_INTEGER, stats.blocks * stats.bsize),
      availableBytes: Math.min(Number.MAX_SAFE_INTEGER, stats.bavail * stats.bsize),
    };
  } catch (error) {
    return {
      status: ['EACCES', 'EPERM', 'EROFS'].includes((error as NodeJS.ErrnoException).code ?? '') ? 'degraded' : 'offline',
      backing,
    };
  }
}

const samples = new WeakMap<object, {
  expires: number;
  pending: boolean;
  backing: StorageHealth['backing'];
  result: Promise<StorageHealth>;
}>();

export function storageHealth(adapter: { health(): Promise<StorageHealth> } | undefined): Promise<StorageHealth> {
  if (!adapter) return Promise.resolve({ status: 'offline', backing: 'directory' });
  const cached = samples.get(adapter);
  if (cached && (cached.pending || cached.expires > Date.now())) return cached.result;
  const backing = cached?.backing ?? 'directory';
  let timeout: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<StorageHealth>((resolve) => {
    timeout = setTimeout(() => resolve({ status: 'degraded', backing }), 1400);
  });
  const probe = Promise.resolve().then(() => adapter.health()).catch((): StorageHealth => ({ status: 'offline', backing }));
  const result = Promise.race([probe, deadline]).finally(() => clearTimeout(timeout));
  samples.set(adapter, { expires: 0, pending: true, backing, result });
  void probe.then((health) => {
    samples.set(adapter, { expires: Date.now() + 5000, pending: false, backing: health.backing, result: Promise.resolve(health) });
  });
  return result;
}

export function invalidateStorageHealth(adapter: object | undefined): void {
  if (adapter) samples.delete(adapter);
}
