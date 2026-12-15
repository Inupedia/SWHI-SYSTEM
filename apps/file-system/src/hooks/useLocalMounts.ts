import { useCallback, useEffect, useState } from 'react';
import {
  removeStoredLocalMount,
  storeLocalMount,
  storedLocalMounts,
  type LocalMount,
} from '../lib/local-grants';

/**
 * Multi-root local mounts for Web B/S「本地电脑」.
 * Native handles hydrate from IndexedDB `swhi-fs-local`; snapshots are session-only.
 */
export function useLocalMounts() {
  const [mounts, setMounts] = useState<LocalMount[]>([]);
  const [hydrated, setHydrated] = useState(false);

  useEffect(() => {
    let canceled = false;
    void storedLocalMounts()
      .then((stored) => {
        if (canceled) return;
        setMounts((current) => {
          const ids = new Set(current.map((m) => m.id));
          const incoming = stored.filter((m) => m.mode === 'native' && !ids.has(m.id));
          return incoming.length === 0 ? current : [...current, ...incoming];
        });
        setHydrated(true);
      })
      .catch(() => {
        if (!canceled) setHydrated(true);
      });
    return () => {
      canceled = true;
    };
  }, []);

  const addMount = useCallback(async (mount: LocalMount) => {
    setMounts((current) => {
      if (current.some((m) => m.id === mount.id)) return current;
      return [...current, mount];
    });
    try {
      await storeLocalMount(mount);
    } catch {
      /* Session still has the mount; persistence may be unavailable. */
    }
  }, []);

  const removeMount = useCallback(async (mountId: string) => {
    setMounts((current) => current.filter((m) => m.id !== mountId));
    try {
      await removeStoredLocalMount(mountId);
    } catch {
      /* State already dropped. */
    }
  }, []);

  const clearAllMounts = useCallback(async () => {
    setMounts((current) => {
      for (const mount of current) {
        if (mount.mode === 'native') {
          void removeStoredLocalMount(mount.id).catch(() => undefined);
        }
      }
      return [];
    });
  }, []);

  return {
    mounts,
    hydrated,
    addMount,
    removeMount,
    clearAllMounts,
  };
}
