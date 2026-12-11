import { expect, type FrameLocator } from '@playwright/test';

export async function openReleaseDetails(factory: FrameLocator): Promise<void> {
  const summary = factory.locator('details > summary').filter({ hasText: '版本与发布' });
  await expect(summary).toBeVisible();
  if (!(await summary.evaluate((element) => (element.parentElement as HTMLDetailsElement).open))) {
    await summary.click();
  }
}
