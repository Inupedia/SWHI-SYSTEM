import { describe, expect, it, vi } from 'vitest';
import { createFsUuid } from './uuid.js';

const UUID_V4_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

describe('createFsUuid', () => {
  it('returns a valid RFC 4122 v4 UUID when crypto.randomUUID is available', () => {
    expect(createFsUuid()).toMatch(UUID_V4_RE);
  });

  it('falls back cleanly to crypto.getRandomValues on non-HTTPS HTTP origins', () => {
    const originalCrypto = globalThis.crypto;
    vi.stubGlobal('crypto', {
      getRandomValues: (arr: Uint8Array) => originalCrypto.getRandomValues(arr),
    });
    try {
      const a = createFsUuid();
      const b = createFsUuid();
      expect(a).toMatch(UUID_V4_RE);
      expect(b).toMatch(UUID_V4_RE);
      expect(a).not.toBe(b);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
