import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
test('preview debug', async ({page}) => {
  page.on('console', (m)=>console.log('PAGE',m.type(),m.text().slice(0,300)));
  page.on('pageerror', (e)=>console.log('PAGEERROR',e.message.slice(0,300)));
  page.on('frameattached', (f)=>console.log('FRAME',f.url()));
  await page.goto('/desktop');
  await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click(); await page.getByTestId('launchpad-app-factory.workspace').click();
  const factory=page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
  await expect(factory.getByTestId('app-factory-shell')).toBeVisible({timeout:60000});
  await factory.getByTestId('factory-nav-apps').click();
    await factory.getByRole('list', { name: '应用列表' }).getByRole('button').first().click();

  await factory.getByRole('button',{name:'在系统窗口中试用'}).click();
  await page.waitForTimeout(14000);
  for (const f of page.frames()) console.log('FRAMEURL',f.url());
  await page.screenshot({path:'docs/sprints/af-screenshots/05-preview-debug.png'});
});
