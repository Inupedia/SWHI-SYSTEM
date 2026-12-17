import fs from 'node:fs';
import { openReleaseDetails } from './workspace-actions';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';

const LOGIN = process.env.FACTORY_TEST_LOGIN ?? '';
const PASSWORD = process.env.FACTORY_TEST_PASSWORD ?? '';
const SHOTS = path.resolve(process.env.FACTORY_E2E_SCREENSHOT_DIR || 'docs/archive/sprints/af-screenshots');

const CALCULATOR_REQUIREMENT =
  '帮我创建一个系统原生的科学计算器 App。支持基本四则运算、括号、运算优先级、百分比、科学计算、角度与弧度切换、键盘输入、计算历史、结果复制和历史记录清理。界面简洁，符合当前 SWHI-SYSTEM 的整体设计语言，适应不同窗口大小，并自动跟随系统主题和字体设置。完成开发与测试后，交付可直接从系统 Launchpad 启动的独立应用。';

async function login(page: Page): Promise<void> {
  await page.goto('/desktop');
  await page.fill('#swhi-login-account', LOGIN);
  await page.fill('#swhi-login-password', PASSWORD);
  await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({ timeout: 30_000 });
}

async function waitForJobTerminal(
  factory: ReturnType<Page['frameLocator']>,
  previousJobId?: string | null
): Promise<void> {
  const terminal = await expect
    .poll(
      async () => {
        const badge = factory.getByTestId('creation-status');
        if ((await badge.count()) === 0) return 'running';
        const jobId = await badge.getAttribute('data-job-id');
        if (previousJobId && jobId === previousJobId) return 'running';
        const status = await badge.getAttribute('data-status');
        if (status === 'succeeded') return 'succeeded';
        if (status === 'failed' || status === 'blocked' || status === 'cancelled') return 'failed';
        return 'running';
      },
      { timeout: 60 * 60_000, intervals: [5_000] }
    )
    .not.toBe('running');
  void terminal;
  const status = await factory.getByTestId('creation-status').getAttribute('data-status');
  if (status !== 'succeeded') {
    const errorText = await factory.locator('body').innerText();
    throw new Error(`App Factory job did not succeed. Visible text excerpt: ${errorText.slice(0, 1200)}`);
  }
}

async function enterExpression(
  frame: ReturnType<Page['frameLocator']>,
  page: Page,
  expression: string
): Promise<void> {
  const input = frame
    .locator('[data-testid="calc-expression"], input[aria-label*="表达式"], textarea[aria-label*="表达式"]')
    .first();
  if ((await input.count()) > 0) {
    await input.click();
    await page.keyboard.press('ControlOrMeta+a').catch(() => {});
    await page.keyboard.press('Backspace').catch(() => {});
    await input.fill(expression);
  } else {
    await frame.locator('[data-testid="calc-display"]').click();
    await page.keyboard.type(expression);
  }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(200);
}

async function expectDisplay(
  frame: ReturnType<Page['frameLocator']>,
  page: Page,
  expression: string,
  expected: string | RegExp
): Promise<void> {
  await enterExpression(frame, page, expression);
  await expect(frame.locator('[data-testid="calc-display"]')).toContainText(expected, {
    timeout: 10_000,
  });
}

test.describe('App Factory live acceptance', () => {
  test.skip(!LOGIN || !PASSWORD, 'FACTORY_TEST_LOGIN / FACTORY_TEST_PASSWORD are required');

  test('natural language calculator: create, preview, install, launch, refine, rollback, uninstall', async ({
    page,
  }) => {
    fs.mkdirSync(SHOTS, { recursive: true });
    test.setTimeout(90 * 60_000);

    await login(page);
    await page.screenshot({ path: path.join(SHOTS, '00-desktop.png') });

    // 1. Open App Factory from the real Launchpad.
    await page.getByTestId('dock-launchpad').click();
    await expect(page.getByTestId('launchpad-overlay')).toBeVisible();
    await expect(page.getByTestId('launchpad-app-factory.workspace')).toBeVisible({ timeout: 20_000 });
    await page.screenshot({ path: path.join(SHOTS, '01-launchpad.png') });
    await page.getByTestId('launchpad-app-factory.workspace').click();

    const factory = page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
    await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '02-factory-open.png') });

    // 2. Submit the frozen natural-language requirement.
    await factory.locator('#factory-requirement').fill(CALCULATOR_REQUIREMENT);
    await factory.locator('form button[type="submit"]').click();

    await expect(factory.getByText('最新任务')).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, '03-job-created.png') });
    await waitForJobTerminal(factory);
    await page.screenshot({ path: path.join(SHOTS, '04-job-succeeded.png') });

    // 3. Trial the real candidate in an independent System window.

    const openPreview = factory.getByRole('button', { name: '在系统窗口中试用' });
    await expect(openPreview).toBeVisible({ timeout: 30_000 });
    await openPreview.click();

    const previewIframeSelector = '[data-testid^="app-host-iframe-factory.preview."]';
    await expect(page.locator(previewIframeSelector).first()).toBeVisible({ timeout: 45_000 });
    const preview = page.frameLocator(previewIframeSelector).first();
    await expect(preview.locator('[data-testid="calc-display"]')).toBeVisible({ timeout: 45_000 });
    await preview.locator('[data-testid="calc-expression"]').click().catch(() => {});
    await page.screenshot({ path: path.join(SHOTS, '05-preview.png') });

    await expectDisplay(preview, page, '2+3', /5/);
    await expectDisplay(preview, page, '2+3*4', /14/);
    await expectDisplay(preview, page, 'sqrt(144)', /12/);
    await expectDisplay(preview, page, '2^10', /1024/);
    await expectDisplay(preview, page, '0.1+0.2', /0\.3/);

    await page.locator('[data-testid^="window-close-factory.preview."]').first().click();
    await expect(page.locator(previewIframeSelector)).toHaveCount(0, { timeout: 15_000 });

    // 4. Install through the trusted Publisher, then close Factory.
    await openReleaseDetails(factory);
    const install = factory.getByRole('button', { name: /安装此版本|更新到此版本/ }).first();
    await expect(install).toBeVisible({ timeout: 20_000 });
    await install.click();
    await expect(factory.getByText(/安装 v|更新 v/).first()).toBeVisible({ timeout: 20_000 });
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(4000);
    await page.screenshot({ path: path.join(SHOTS, '06-installed-in-factory.png') });

    await page.getByTestId('window-close-factory.workspace').click();
    await expect(factory.getByTestId('app-factory-shell')).toHaveCount(0, { timeout: 20_000 });

    // 5. Launch the installed calculator from Launchpad after Factory is closed.
    await page.getByTestId('dock-launchpad').click();
    const installedApp = page.locator('[data-testid^="launchpad-app-factory.generated."]').first();
    await expect(installedApp).toBeVisible({ timeout: 30_000 });
    await page.screenshot({ path: path.join(SHOTS, '07-launchpad-installed.png') });
    await installedApp.click();

    const appIframe = page.locator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(appIframe).toBeVisible({ timeout: 60_000 });
    await page.waitForTimeout(15000);
    const app = page.frameLocator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(app.locator('[data-testid="calc-display"]')).toBeVisible({ timeout: 60_000 });
    await expectDisplay(app, page, '7*8', /56/);
    await expect(app.locator('[data-testid="calc-history"]')).toContainText('7*8');
    await page.screenshot({ path: path.join(SHOTS, '08-installed-app.png') });

    // 6. Reopen after a window close to prove history persistence.
    await page.locator('[data-testid^="window-close-factory.generated."]').first().click();
    await page.getByTestId('dock-launchpad').click();
    await page.locator('[data-testid^="launchpad-app-factory.generated."]').first().click();
    const reopened = page.frameLocator('[data-testid^="app-host-iframe-factory.generated."]').first();
    await expect(reopened.locator('[data-testid="calc-history"]')).toContainText('7*8', {
      timeout: 20_000,
    });
    await page.screenshot({ path: path.join(SHOTS, '09-reopened-history.png') });

    // 7. Refine in natural language and install the update.
    await page.getByTestId('dock-launchpad').click();
    await page.getByTestId('launchpad-app-factory.workspace').click();
    await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 30_000 });
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    const feedback = factory.getByLabel('修改需求');
    await expect(feedback).toBeVisible({ timeout: 20_000 });
    await feedback.fill('请增加阶乘功能（5! = 120），并保留现有计算、历史与主题行为；通过你们自己的测试。');
    await factory.getByRole('button', { name: '提交修改' }).click();
    await waitForJobTerminal(factory);
    await page.screenshot({ path: path.join(SHOTS, '10-refined-candidate.png') });

    await openReleaseDetails(factory);
    const update = factory.getByRole('button', { name: '更新到此版本' }).first();
    await expect(update).toBeVisible({ timeout: 30_000 });
    await update.click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '11-updated.png') });
    await page.getByTestId('window-close-factory.workspace').click();

    // 8. Roll back to the previous approved version.
    await page.getByTestId('dock-launchpad').click();
    await page.getByTestId('launchpad-app-factory.workspace').click();
    await expect(factory.getByTestId('app-factory-shell')).toBeVisible({ timeout: 30_000 });
    await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();
    await openReleaseDetails(factory);
    const rollback = factory.getByRole('button', { name: '回滚到此版本' }).first();
    await expect(rollback).toBeVisible({ timeout: 30_000 });
    await rollback.click();
    const confirmRollback = factory.getByRole('button', { name: '确认' });
    if (await confirmRollback.count()) await confirmRollback.click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '12-rolled-back.png') });

    // 9. Uninstall and prove the grant/access is revoked.
    await factory.getByRole('button', { name: '卸载' }).first().click();
    const confirmUninstall = factory.getByRole('button', { name: '确认' });
    if (await confirmUninstall.count()) await confirmUninstall.click();
    await expect(factory.getByText('已完成', { exact: true }).first()).toBeVisible({ timeout: 60_000 });
    await page.screenshot({ path: path.join(SHOTS, '13-uninstalled.png') });
    await page.getByTestId('window-close-factory.workspace').click();
    await page.getByTestId('dock-launchpad').click();
    await expect(page.locator('[data-testid^="launchpad-app-factory.generated."]')).toHaveCount(0, {
      timeout: 30_000,
    });
    await page.screenshot({ path: path.join(SHOTS, '14-uninstalled-launchpad.png') });
  });
});
