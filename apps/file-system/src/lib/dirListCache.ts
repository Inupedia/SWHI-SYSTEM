import type { FsEntry } from '@swhi/file-system-contracts';

export type DirCacheKey = string;

export interface DirCacheEntry {
  entries: FsEntry[];
  complete: boolean;
  cachedAt: number;
}

const MAX = 40;

/** In-memory LRU for directory listings (stale-while-revalidate). */
export class DirListCache {
  private map = new Map<DirCacheKey, DirCacheEntry>();

  static key(section: string, parentId: string | null): DirCacheKey {
    return `${section}|${parentId ?? 'root'}`;
  }

  get(key: DirCacheKey): DirCacheEntry | undefined {
    const hit = this.map.get(key);
    if (!hit) return undefined;
    this.map.delete(key);
    this.map.set(key, hit);
    return hit;
  }

  set(key: DirCacheKey, entries: FsEntry[], complete = true): void {
    if (this.map.has(key)) this.map.delete(key);
    this.map.set(key, { entries, complete, cachedAt: Date.now() });
    while (this.map.size > MAX) {
      const oldest = this.map.keys().next().value;
      if (oldest === undefined) break;
      this.map.delete(oldest);
    }
  }

  invalidate(prefix?: string): void {
    if (!prefix) {
      this.map.clear();
      return;
    }
    for (const key of [...this.map.keys()]) {
      if (key.startsWith(prefix)) this.map.delete(key);
    }
  }
}
