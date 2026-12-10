import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
test('uninstall calculator and revoke launchpad grant', async ({page}) => {
  await page.goto('/desktop'); await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click(); await page.getByTestId('launchpad-app-factory.workspace').click();
  const factory=page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
  await expect(factory.getByTestId('app-factory-shell')).toBeVisible({timeout:60000});
  await factory.getByTestId('factory-nav-apps').click();
  await factory.getByRole('tab',{name:'版本与发布'}).click();
  await factory.getByRole('button',{name:'卸载'}).first().click();
  await factory.getByRole('button',{name:'确认'}).click();
  await expect(factory.getByText('已完成',{exact:true}).first()).toBeVisible({timeout:60000});
  await page.screenshot({path:'docs/sprints/af-screenshots/13-uninstalled.png'});
  await page.getByTestId('window-close-factory.workspace').click();
  await page.getByTestId('dock-launchpad').click();
  await expect(page.locator('[data-testid^="launchpad-app-factory.generated."]')).toHaveCount(0,{timeout:30000});
  await page.screenshot({path:'docs/sprints/af-screenshots/14-uninstalled-launchpad.png'});
});
