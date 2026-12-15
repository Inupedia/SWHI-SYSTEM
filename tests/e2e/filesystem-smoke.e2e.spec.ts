import { expect, test } from '@playwright/test';

/**
 * Optional smoke against a running filesystem-api (:3005) or Vite proxy (:5177).
 * Skips cleanly when the service is not up (CI without FS stack).
 */
const FS_API = process.env.FILESYSTEM_API_ORIGIN ?? 'http://127.0.0.1:3005';
const FS_WEB = process.env.FILESYSTEM_WEB_ORIGIN ?? 'http://127.0.0.1:5177';

async function probe(url: string): Promise<boolean> {
  try {
    const res = await fetch(url, { signal: AbortSignal.timeout(1500) });
    return res.ok;
  } catch {
    return false;
  }
}

test.describe('filesystem smoke', () => {
  test('filesystem-api health + demo nodes expose ResourceRef without paths', async ({
    request,
  }) => {
    test.skip(!(await probe(`${FS_API}/health`)), 'filesystem-api not running');

    const health = await request.get(`${FS_API}/health`);
    expect(health.ok()).toBeTruthy();
    const healthJson = await health.json();
    expect(healthJson.resourceAuthority).toBe('file-service-core');

    const nodes = await request.get(`${FS_API}/api/v1/nodes?locationKey=personal`);
    expect(nodes.ok()).toBeTruthy();
    const body = await nodes.json();
    expect(body.complete).toBe(true);
    expect(body.entries?.length).toBeGreaterThan(0);
    const serialized = JSON.stringify(body);
    expect(serialized).not.toMatch(/[A-Za-z]:\\|\\\\Users\\|\/home\//);
    expect(serialized).toContain('resourceId');
  });

  test('file-system web shell renders browse mode', async ({ page }) => {
    test.skip(!(await probe(FS_WEB)), 'file-system web not running');

    await page.goto(FS_WEB);
    await expect(page.getByTestId('file-system-app')).toBeVisible();
    await expect(page.getByText('文件系统')).toBeVisible();
  });
});
