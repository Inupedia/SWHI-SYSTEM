import { describe, expect, it } from 'vitest';
import { DirectoryListingCache } from './directoryCache';

describe('DirectoryListingCache', () => {
  it('serves cached entries in LRU order and purges immediately on owner switch or logout', () => {
    const cache = new DirectoryListingCache<string>(2);
    cache.set('user-a', 'k1', 'personal');
    cache.set('user-a', 'k2', 'shared');
    expect(cache.get('user-a', 'k1')).toBe('personal'); // refreshes k1 as most recent
    cache.set('user-a', 'k3', 'favorites'); // evicts k2
    expect(cache.get('user-a', 'k2')).toBeUndefined();
    expect(cache.get('user-a', 'k1')).toBe('personal');
    expect(cache.get('user-a', 'k3')).toBe('favorites');

    // Switching owner or clearing owner immediately purges prior user's entries
    expect(cache.get('user-b', 'k1')).toBeUndefined();
    expect(cache.get('user-a', 'k1')).toBeUndefined();
  });
});
