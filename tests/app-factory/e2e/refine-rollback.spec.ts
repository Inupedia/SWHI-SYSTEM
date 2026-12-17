import fs from 'node:fs';
import { openReleaseDetails } from './workspace-actions';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const LOGIN = process.env.FACTORY_TEST_LOGIN ?? '';
const PASSWORD = process.env.FACTORY_TEST_PASSWORD ?? '';
const SHOTS = path.resolve(process.env.FACTORY_E2E_SCREENSHOT_DIR || 'docs/archive/sprints/af-screenshots');

async function login(page: Page): Promise<void> {
  await page.goto('/desktop');
  await page.fill('#swhi-login-account', LOGIN);
  await page.fill('#swhi-login-password', PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({ timeout: 30_000 });
}

async function openFactory(page: Page) {
  await page.getByTestId('dock-launchpad').click();
  await page.getByTestId('launchpad-app-factory.workspace').click();
  const factory = page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
  await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 60_000 });
  return factory;
}

async function waitSucceeded(
  factory: ReturnType<Page['frameLocator']>,
  previousJobId?: string | null
): Promise<void> {
  await expect(factory.getByTestId('creation-status')).toBeVisible({ timeout: 30_000 });
  if (previousJobId) {
    await expect(factory.getByTestId('creation-status')).not.toHaveAttribute('data-job-id', previousJobId, {
      timeout: 60 * 60_000,
    });
  }
  await expect(factory.getByTestId('creation-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 60 * 60_000 });
}

test.describe('App Factory refine/update/rollback', () => {
  test.skip(!LOGIN || !PASSWORD, 'FACTORY_TEST_LOGIN / FACTORY_TEST_PASSWORD are required');

  test('refine the installed calculator, update, rollback and uninstall', async ({ page }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    test.setTimeout(70 * 60_000);
    await login(page);
    let factory = await openFactory(page);
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await waitSucceeded(factory);

    const previousJobId = await factory.getByTestId('creation-status').getAttribute('data-job-id');
    const feedback = factory.getByLabel('修改需求');
    await expect(feedback).toBeVisible({ timeout: 20_000 });
    await feedback.fill(
      '请只修复最小窗口 480×560 的布局：计算器内容和历史必须完整可达，允许纵向滚动，等号与历史不能裁切；同时让最小窗口下主计算流程可操作。保留现有全部计算、历史、主题和键盘行为，不改变应用身份与依赖。'
    );
    await factory.getByRole('button', { name: '提交修改' }).click();
    await expect(factory.getByText('最新任务')).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, '09-refine-submitted.png') });
    await waitSucceeded(factory, previousJobId);
    await page.screenshot({ path: path.join(SHOTS, '10-refined-candidate.png') });

    // Install the refined version through the Publisher.
    await openReleaseDetails(factory);
    const update = factory.getByRole('button', { name: '更新到此版本' }).first();
    await expect(update).toBeVisible({ timeout: 30_000 });
    await update.click();
    await expect(factory.getByText(/更新 v|安装 v/).first()).toBeVisible({ timeout: 20_000 });
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '11-updated.png') });
    await page.getByTestId('window-close-factory.workspace').click();

    // Launch the updated app from Launchpad and verify it is usable.
    await page.getByTestId('dock-launchpad').click();
    const installed = page.locator('[data-testid^="launchpad-app-factory.generated."]').first();
    await expect(installed).toBeVisible({ timeout: 30_000 });
    await installed.click();
    await page.waitForTimeout(15000);
    const app = page.frameLocator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(app.locator('[data-testid="calc-display"]')).toBeVisible({ timeout: 30_000 });
    await app.locator('[data-testid="calc-expression"]').fill('9*9');
    await page.keyboard.press('Enter');
    await expect(app.locator('[data-testid="calc-display"]')).toContainText('81');
    await page.locator('[data-testid^="window-close-factory.generated."]').first().click();

    // Roll back to the first installed version.
    factory = await openFactory(page);
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await openReleaseDetails(factory);
    const rollback = factory.getByRole('button', { name: '回滚到此版本' }).first();
    await expect(rollback).toBeVisible({ timeout: 30_000 });
    await rollback.click();
    const confirm = factory.getByRole('button', { name: '确认' });
    if (await confirm.count()) await confirm.click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '12-rolled-back.png') });
    await page.getByTestId('window-close-factory.workspace').click();

    // Uninstall and verify revocation.
    factory = await openFactory(page);
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await openReleaseDetails(factory);
    await factory.getByRole('button', { name: '卸载' }).first().click();
    const confirmUninstall = factory.getByRole('button', { name: '确认' });
    if (await confirmUninstall.count()) await confirmUninstall.click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.getByTestId('window-close-factory.workspace').click();
    await page.getByTestId('dock-launchpad').click();
    await expect(page.locator('[data-testid^="launchpad-app-factory.generated."]')).toHaveCount(0, { timeout: 30_000 });
  });
});
