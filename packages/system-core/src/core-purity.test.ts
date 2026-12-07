import { describe, expect, it } from 'vitest';
import { SYSTEM_CORE_VERSION } from './index.js';

describe('@swhi/system-core (T03 Node purity)', () => {
  it('loads cleanly in Node without DOM or React globals', () => {
    expect(typeof (globalThis as Record<string, unknown>).window).toBe('undefined');
    expect(typeof (globalThis as Record<string, unknown>).document).toBe('undefined');
    expect(SYSTEM_CORE_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });
});
