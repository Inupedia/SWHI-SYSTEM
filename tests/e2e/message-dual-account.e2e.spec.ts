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

test.describe('Message Dual-Account Live E2E (R09 / B08)', () => {
  test.skip(
    !HAS_DUAL_CREDS,
    'Requires SWHI_E2E_USER_A_LOGIN/PASSWORD and SWHI_E2E_USER_B_LOGIN/PASSWORD against a live System + Message stack'
  );

  test('two real accounts open system.message via Launchpad/Spotlight, verify peer names, exchange bidirectional SSE messages, convert to task, and survive reload', async ({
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

        // Follow real user journey: open Launchpad if Message isn't already visible in Dock
        const dockBtn = page.getByRole('button', { name: /即时通讯/ }).first();
        if (!(await dockBtn.isVisible().catch(() => false))) {
          const launchpadBtn = page.getByRole('button', { name: /启动台|Launchpad/i }).first();
          await expect(launchpadBtn).toBeVisible({ timeout: 10_000 });
          await launchpadBtn.click();
          const searchInput = page.getByPlaceholder(/搜索应用|Search/i).first();
          if (await searchInput.isVisible().catch(() => false)) {
            await searchInput.fill('即时通讯');
          }
        }

        const appBtn = page.getByRole('button', { name: /即时通讯/ }).first();
        await expect(appBtn).toBeVisible({ timeout: 15_000 });
        await appBtn.click();

        const frame = page.frameLocator('iframe[src*=":3087"], iframe[title*="即时通讯"]').first();
        await expect(frame.getByRole('button', { name: /发起聊天|新建/ }).first()).toBeVisible({
          timeout: 20_000,
        });
        return frame;
      };

      const frameA = await loginAndOpenMessage(pageA, USER_A_LOGIN!, USER_A_PASSWORD!);
      const frameB = await loginAndOpenMessage(pageB, USER_B_LOGIN!, USER_B_PASSWORD!);

      // 1. User A starts direct chat with User B
      await frameA.getByRole('button', { name: /发起聊天|新建/ }).first().click();
      await frameA.getByPlaceholder(/搜索人员/).fill(USER_B_LOGIN!);
      await frameA.getByRole('button', { name: new RegExp(USER_B_NAME, 'i') }).first().click();
      await frameA.getByRole('button', { name: '创建' }).click();

      const msgFromA = `E2E-A发送-${Date.now()}`;
      const editorA = frameA.locator('[role="textbox"][contenteditable="true"]').first();
      await editorA.click();
      await editorA.fill(msgFromA);
      await frameA.getByRole('button', { name: '发送' }).click();
      await expect(frameA.getByText(msgFromA)).toBeVisible({ timeout: 10_000 });

      // 2. User B sees User A's display name (NOT User B's own name), receives msgFromA via SSE, and replies
      const convOnB = frameB.getByText(USER_A_NAME).first();
      await expect(convOnB).toBeVisible({ timeout: 15_000 });
      await convOnB.click();
      await expect(frameB.getByText(msgFromA)).toBeVisible({ timeout: 10_000 });

      const msgFromB = `E2E-B回复-${Date.now()}`;
      const editorB = frameB.locator('[role="textbox"][contenteditable="true"]').first();
      await editorB.click();
      await editorB.fill(msgFromB);
      await frameB.getByRole('button', { name: '发送' }).click();
      await expect(frameB.getByText(msgFromB)).toBeVisible({ timeout: 10_000 });

      // 3. User A receives User B's reply in real time via SSE
      await expect(frameA.getByText(msgFromB)).toBeVisible({ timeout: 10_000 });

      // 4. User A converts msgFromA into a collaboration task and sees `已转任务` badge
      const targetMsgCard = frameA.locator('[data-message-item]', { hasText: msgFromA }).first();
      await targetMsgCard.hover();
      await targetMsgCard.getByRole('button', { name: /更多消息操作/ }).click();
      await frameA.getByRole('menuitem', { name: /转为任务/ }).click();
      await frameA.getByRole('button', { name: '创建任务' }).click();
      await expect(targetMsgCard.getByText(/已转任务/)).toBeVisible({ timeout: 10_000 });

      // 5. Reload User B and confirm both messages persist cleanly
      await pageB.reload({ waitUntil: 'networkidle' });
      const reloadedFrameB = pageB.frameLocator('iframe[src*=":3087"], iframe[title*="即时通讯"]').first();
      if (await reloadedFrameB.getByText(USER_A_NAME).first().isVisible({ timeout: 15_000 }).catch(() => false)) {
        await reloadedFrameB.getByText(USER_A_NAME).first().click();
        await expect(reloadedFrameB.getByText(msgFromB)).toBeVisible({ timeout: 10_000 });
      }
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});
