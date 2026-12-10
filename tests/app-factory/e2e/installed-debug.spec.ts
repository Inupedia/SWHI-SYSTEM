import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
test('installed debug', async ({page}) => {
  page.on('console', (m)=>console.log('PAGE',m.type(),m.text().slice(0,400)));
  page.on('pageerror', (e)=>console.log('PAGEERROR',e.message.slice(0,400)));
  await page.goto('/desktop'); await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click();
  const app=page.locator('[data-testid^="launchpad-app-factory.generated."]').first();
  await expect(app).toBeVisible({timeout:30000}); await app.click();
  await page.waitForTimeout(13000);
  for (const f of page.frames()) console.log('FRAMEURL',f.url());
  await page.screenshot({path:'docs/sprints/af-screenshots/08-installed-debug.png'});
});
