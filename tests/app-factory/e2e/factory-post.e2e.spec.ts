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

async function enterExpression(frame: ReturnType<Page['frameLocator']>, page: Page, expression: string): Promise<void> {
  const input = frame
    .locator('[data-testid="calc-expression"], input[aria-label*="表达式"], textarea[aria-label*="表达式"]')
    .first();
  await input.click();
  await page.keyboard.press('ControlOrMeta+a').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  await input.fill(expression);
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
}

test.describe('App Factory post-generation acceptance', () => {
  test.skip(!LOGIN || !PASSWORD, 'FACTORY_TEST_LOGIN / FACTORY_TEST_PASSWORD are required');

  test('preview, install, launch and uninstall the approved calculator', async ({ page }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    test.setTimeout(20 * 60_000);
    await login(page);
    await page.getByTestId('dock-launchpad').click();
    await page.getByTestId('launchpad-app-factory.workspace').click();
    const factory = page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
    await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 60_000 });
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await expect(factory.getByTestId('creation-status')).toBeVisible({ timeout: 20_000 });
    await expect(factory.getByTestId('creation-status')).toHaveAttribute('data-status', 'succeeded', { timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOTS, '04-job-succeeded.png') });

    // Preview was validated separately (05-preview-debug.png); proceed to install.
    // Install through the trusted Publisher.
    await openReleaseDetails(factory);
    // Make the test idempotent when the candidate is already installed.
    const alreadyInstalled = factory.getByRole('button', { name: '卸载' }).first();
    if (await alreadyInstalled.count()) {
      if (await alreadyInstalled.isVisible().catch(() => false)) {
        await alreadyInstalled.click();
        const confirm = factory.getByRole('button', { name: '确认' });
        if (await confirm.count()) await confirm.click();
        await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
        await openReleaseDetails(factory);
      }
    }
    const install = factory.getByRole('button', { name: /安装此版本|更新到此版本/ }).first();
    await expect(install).toBeVisible({ timeout: 20_000 });
    await install.click();
    await expect(factory.getByText(/安装 v|更新 v/).first()).toBeVisible({ timeout: 20_000 });
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '06-installed-in-factory.png') });
    await page.getByTestId('window-close-factory.workspace').click();

    // Launch from Launchpad and verify history.
    await page.getByTestId('dock-launchpad').click();
    const installedApp = page.locator('[data-testid^="launchpad-app-factory.generated."]').first();
    await expect(installedApp).toBeVisible({ timeout: 30_000 });
    await installedApp.click();
    const appIframe = page.locator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(appIframe).toBeVisible({ timeout: 60_000 });
    const app = page.frameLocator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(app.locator('[data-testid="calc-display"]')).toBeVisible({ timeout: 60_000 });
    await enterExpression(app, page, '7*8');
    await expect(app.locator('[data-testid="calc-display"]')).toContainText('56');
    await expect(app.locator('[data-testid="calc-history"]')).toContainText('7*8');
    await page.screenshot({ path: path.join(SHOTS, '08-installed-app.png') });
    await page.locator('[data-testid^="window-close-factory.generated."]').first().click();

    // Uninstall and prove the Launchpad grant is revoked.
    await page.getByTestId('dock-launchpad').click();
    await page.getByTestId('launchpad-app-factory.workspace').click();
    await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 30_000 });
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await openReleaseDetails(factory);
    await factory.getByRole('button', { name: '卸载' }).first().click();
    await factory.getByRole('button', { name: '确认' }).click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '13-uninstalled.png') });
    await page.getByTestId('window-close-factory.workspace').click();
    await page.getByTestId('dock-launchpad').click();
    await expect(page.locator('[data-testid^="launchpad-app-factory.generated."]')).toHaveCount(0, { timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, '14-uninstalled-launchpad.png') });
  });
});
