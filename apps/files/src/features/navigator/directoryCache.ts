const DEFAULT_MAX_ENTRIES = 32;

/**
 * Owner-scoped in-memory LRU cache for directory listings (SWR).
 * Purges immediately whenever the authenticated owner changes or clears so
 * cross-account data can never leak across fast user switches.
 */
export class DirectoryListingCache<T> {
  private owner: string | null = null;
  private readonly entries = new Map<string, T>();

  constructor(private readonly maxEntries = DEFAULT_MAX_ENTRIES) {}

  syncOwner(owner: string | null | undefined): void {
    const normalized = owner ?? null;
    if (this.owner !== normalized) {
      this.entries.clear();
      this.owner = normalized;
    }
  }

  get(owner: string | null | undefined, key: string): T | undefined {
    this.syncOwner(owner);
    if (!key) return undefined;
    const hit = this.entries.get(key);
    if (hit !== undefined) {
      this.entries.delete(key);
      this.entries.set(key, hit);
    }
    return hit;
  }

  set(owner: string | null | undefined, key: string, value: T): void {
    this.syncOwner(owner);
    if (!key) return;
    this.entries.delete(key);
    this.entries.set(key, value);
    if (this.entries.size > this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
  }

  clear(): void {
    this.entries.clear();
    this.owner = null;
  }
}
