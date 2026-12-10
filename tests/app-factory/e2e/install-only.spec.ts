import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
test('install calculator for demo', async ({page}) => {
  await page.goto('/desktop'); await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click(); await page.getByTestId('launchpad-app-factory.workspace').click();
  const factory=page.frameLocator('[data-testid="app-host-iframe-factory.workspace"]');
  await expect(factory.getByTestId('app-factory-shell')).toBeVisible({timeout:60000});
  await factory.getByTestId('factory-nav-apps').click(); await factory.getByRole('tab',{name:'版本与发布'}).click();
  const install=factory.getByRole('button',{name:/安装此版本|更新到此版本/}).first();
  await expect(install).toBeVisible({timeout:20000}); await install.click();
  await expect(factory.getByText(/安装 v|更新 v/).first()).toBeVisible({timeout:20000});
  await expect(factory.getByText('已完成',{exact:true}).first()).toBeVisible({timeout:60000});
  await page.screenshot({path:'docs/sprints/af-screenshots/06-installed-in-factory.png'});
  await page.getByTestId('window-close-factory.workspace').click();
  await page.getByTestId('dock-launchpad').click();
  await expect(page.locator('[data-testid^="launchpad-app-factory.generated."]').first()).toBeVisible({timeout:30000});
  await page.screenshot({path:'docs/sprints/af-screenshots/07-launchpad-installed.png'});
});
