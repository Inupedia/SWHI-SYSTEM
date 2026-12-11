import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
async function waitSucceeded(factory: ReturnType<import('@playwright/test').Page['frameLocator']>) {
  await expect(factory.getByTestId('creation-status')).toHaveAttribute('data-status','succeeded',{timeout:60*60_000});
}
test('refine min-window scroll', async ({page}) => {
  test.setTimeout(70*60_000);
  await page.goto('/desktop'); await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click(); await page.getByTestId('launchpad-app-factory.workspace').click();
  const factory=page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
  await expect(factory.getByTestId('app-factory-shell')).toBeVisible({timeout:60000});
  await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click(); await waitSucceeded(factory);
  await factory.getByLabel('修改需求').fill('只修复最小窗口布局：应用根容器改为 height:auto/min-height:100%/overflow-y:auto，显示 10px 可见滚动条；480×560 下等号与历史必须可滚动到达，不能被 overflow:hidden 裁切。保留全部计算、历史、主题和键盘行为。');
  await factory.getByRole('button',{name:'提交修改'}).click();
  await waitSucceeded(factory);
  await page.screenshot({path:'docs/sprints/af-screenshots/15-refined-scroll.png'});
});
