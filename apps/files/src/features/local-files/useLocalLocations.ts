import { useEffect, useState } from 'react';
import {
  queryLocalDirectoryPermission,
  readLocalDirectory,
  storeLocalMount,
  storedLocalMounts,
  type LocalEntry,
  type LocalMountState,
} from '../../local-fs';

export type LocalPermissionStatus = 'granted' | 'prompt' | 'denied';

export function useLocalLocations(activeId: string | undefined, path: string, notify: (message: string) => void) {
  const [mounts, setMounts] = useState<LocalMountState[]>([]);
  const [permissions, setPermissions] = useState<Record<string, LocalPermissionStatus>>({});
  const [refreshCount, setRefreshCount] = useState(0);
  const [listing, setListing] = useState<{ key: string; entries: LocalEntry[]; error?: string; requiresPermission?: boolean }>();
  const mount = mounts.find((item) => item.id === activeId);
  const key = mount ? JSON.stringify([mount.id, path, refreshCount]) : '';

  useEffect(() => {
    let canceled = false;
    void storedLocalMounts().then((stored) => {
      if (!canceled) setMounts((current) => [...current, ...stored.filter((item) => !current.some((m) => m.id === item.id))]);
    }).catch(() => {/* Directory selection still works in the current session. */});
    return () => { canceled = true; };
  }, []);

  useEffect(() => {
    let canceled = false;
    if (!mounts.length) {
      setPermissions({});
      return;
    }
    void Promise.all(mounts.map(async (item) => [item.id, await queryLocalDirectoryPermission(item)] as const))
      .then((entries) => {
        if (!canceled) setPermissions(Object.fromEntries(entries));
      })
      .catch(() => {});
    return () => { canceled = true; };
  }, [mounts, refreshCount]);

  useEffect(() => {
    if (!mount) return;
    const controller = new AbortController();
    void readLocalDirectory(mount, path, controller.signal).then((entries) => {
      if (!controller.signal.aborted) {
        setListing({ key, entries });
        setPermissions((prev) => ({ ...prev, [mount.id]: 'granted' }));
      }
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) {
        const requiresPermission = error instanceof DOMException && (error.name === 'NotAllowedError' || error.name === 'SecurityError');
        if (requiresPermission) {
          setPermissions((prev) => ({ ...prev, [mount.id]: 'prompt' }));
        }
        setListing({
          key,
          entries: [],
          error: error instanceof Error ? error.message : '无法读取本地目录',
          requiresPermission,
        });
      }
    });
    return () => controller.abort();
  }, [key, mount, path]);

  const addMount = (entry: LocalMountState) => {
    setMounts((current) => [...current, entry]);
    setPermissions((prev) => ({ ...prev, [entry.id]: 'granted' }));
    void storeLocalMount(entry).catch(() => notify('当前浏览器只能在本次会话中保留此目录授权。'));
  };
  const removeMount = async (entry: LocalMountState) => {
    try {
      await storeLocalMount(entry, true);
      setMounts((current) => current.filter((item) => item.id !== entry.id));
    } catch {
      notify('无法从浏览器保存的目录中移除此位置。');
    }
  };

  return {
    mounts, mount, permissions, addMount, removeMount,
    loading: Boolean(mount) && listing?.key !== key,
    listing: listing?.key === key ? listing : undefined,
    refresh: () => setRefreshCount((current) => current + 1),
  };
}
