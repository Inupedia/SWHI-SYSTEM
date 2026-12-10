import { describe, expect, it } from 'vitest';
import manifest from '../app.manifest.json';

/**
 * Pure smoke test: no React, no DOM, no SDK handshake.
 * It proves Vitest runs and the generated-app manifest keeps its v1 envelope.
 * The Build agent replaces the placeholder id/version/entry with the allocated values.
 */
describe('generated app template', () => {
  it('runs Vitest in the standalone template', () => {
    expect(1 + 1).toBe(2);
  });

  it('keeps a schemaVersion 1 generated-app manifest envelope', () => {
    expect(manifest.schemaVersion).toBe(1);
    expect(manifest.id).toMatch(/^factory\.generated\.[a-z0-9][a-z0-9._-]*$/);
    expect(manifest.entry.startsWith('https://') || manifest.entry.startsWith('http://')).toBe(true);
    expect(manifest.allowedOrigins.length).toBeGreaterThan(0);
    expect(manifest.capabilities).toEqual(['theme:read', 'window:title']);
  });
});
