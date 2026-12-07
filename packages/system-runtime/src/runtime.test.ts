import { describe, expect, it } from 'vitest';
import { createWebRuntime, RuntimeError } from './index.js';

describe('@swhi/system-runtime (T23)', () => {
  it('reports native capabilities as strictly false in web runtime', async () => {
    const rt = createWebRuntime();
    const caps = await rt.getCapabilities();
    expect(rt.kind).toBe('web');
    expect(caps.localFilesystem).toBe(false);
    expect(caps.localProcess).toBe(false);
    expect(caps.localSandbox).toBe(false);
    rt.dispose();
  });

  it('rejects native operations with NOT_SUPPORTED instead of faking success', async () => {
    const rt = createWebRuntime();
    await expect(rt.native.openLocalFile()).rejects.toMatchObject({
      name: 'RuntimeError',
      code: 'NOT_SUPPORTED',
    });
    await expect(rt.native.spawnLocalProcess()).rejects.toBeInstanceOf(RuntimeError);
    await expect(rt.native.createLocalSandbox()).rejects.toMatchObject({
      code: 'NOT_SUPPORTED',
    });
    rt.dispose();
  });

  it('rejects non-http(s) external links', async () => {
    const rt = createWebRuntime();
    await expect(rt.externalLinks.openExternal('javascript:alert(1)')).rejects.toMatchObject({
      code: 'INVALID_URL',
    });
    rt.dispose();
  });
});
