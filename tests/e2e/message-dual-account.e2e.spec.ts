import { expect, test } from '@playwright/test';

const SYSTEM_URL = process.env.SWHI_SYSTEM_URL ?? 'http://127.0.0.1:3080';
const USER_A_LOGIN = process.env.SWHI_E2E_USER_A_LOGIN;
const USER_A_PASSWORD = process.env.SWHI_E2E_USER_A_PASSWORD;
const USER_B_LOGIN = process.env.SWHI_E2E_USER_B_LOGIN;
const USER_B_PASSWORD = process.env.SWHI_E2E_USER_B_PASSWORD;
const USER_A_NAME = process.env.SWHI_E2E_USER_A_NAME ?? USER_A_LOGIN ?? '';
const USER_B_NAME = process.env.SWHI_E2E_USER_B_NAME ?? USER_B_LOGIN ?? '';

const HAS_DUAL_CREDS = Boolean(
  USER_A_LOGIN && USER_A_PASSWORD && USER_B_LOGIN && USER_B_PASSWORD
);

test.describe('Message Dual-Account Live E2E (B08)', () => {
  test.skip(
    !HAS_DUAL_CREDS,
    'Requires SWHI_E2E_USER_A_LOGIN/PASSWORD and SWHI_E2E_USER_B_LOGIN/PASSWORD against a live System + Message stack'
  );

  test('two real accounts launch system.message, see peer display names, exchange realtime SSE messages, and convert message to task', async ({
    browser,
  }) => {
    const ctxA = await browser.newContext();
    const ctxB = await browser.newContext();
    const pageA = await ctxA.newPage();
    const pageB = await ctxB.newPage();

    try {
      const loginAndOpenMessage = async (
        page: typeof pageA,
        login: string,
        password: string
      ) => {
        await page.goto(`${SYSTEM_URL}/login`, { waitUntil: 'networkidle' });
        await page.fill('input[name="login"]', login);
        await page.fill('input[name="password"]', password);
        await page.getByRole('button', { name: '登录工作空间' }).click();
        await page.waitForURL((url) => !url.pathname.includes('/login'), { timeout: 20_000 });

        // Open Message app from Dock / Launchpad or Spotlight
        const messageBtn = page.getByRole('button', { name: /即时通讯/ }).first();
        await expect(messageBtn).toBeVisible({ timeout: 15_000 });
        await messageBtn.click();

        const frame = page.frameLocator('iframe[src*=":3087"], iframe[title*="即时通讯"]').first();
        await expect(frame.getByRole('button', { name: /发起聊天|新建/ }).first()).toBeVisible({
          timeout: 20_000,
        });
        return frame;
      };

      const frameA = await loginAndOpenMessage(pageA, USER_A_LOGIN!, USER_A_PASSWORD!);
      const frameB = await loginAndOpenMessage(pageB, USER_B_LOGIN!, USER_B_PASSWORD!);

      // User A starts direct chat with User B
      await frameA.getByRole('button', { name: /发起聊天|新建/ }).first().click();
      await frameA.getByPlaceholder(/搜索人员/).fill(USER_B_LOGIN!);
      await frameA.getByRole('button', { name: new RegExp(USER_B_NAME, 'i') }).first().click();
      await frameA.getByRole('button', { name: '创建' }).click();

      const uniqueText = `E2E协同验证-${Date.now()}`;
      await frameA.locator('textarea, input[placeholder*="消息"]').first().fill(uniqueText);
      await frameA.getByRole('button', { name: '发送' }).click();
      await expect(frameA.getByText(uniqueText)).toBeVisible({ timeout: 10_000 });

      // User B sees User A's name (NOT User B's own name) and receives message via SSE
      const convOnB = frameB.getByText(USER_A_NAME).first();
      await expect(convOnB).toBeVisible({ timeout: 15_000 });
      await convOnB.click();
      await expect(frameB.getByText(uniqueText)).toBeVisible({ timeout: 10_000 });

      // User A converts the message into a collaboration task
      await frameA.getByRole('button', { name: /转为任务/ }).last().click();
      await frameA.getByRole('button', { name: '创建任务' }).click();
      await expect(frameA.getByText(/已关联任务/)).toBeVisible({ timeout: 10_000 });
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
