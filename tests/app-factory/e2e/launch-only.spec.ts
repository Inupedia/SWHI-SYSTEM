import { expect, test } from '@playwright/test';
const LOGIN=process.env.FACTORY_TEST_LOGIN??''; const PASSWORD=process.env.FACTORY_TEST_PASSWORD??'';
test('launch installed calculator', async ({page}) => {
  page.on('console', (m)=>{ if(m.type()==='error') console.log('PAGE',m.text().slice(0,300)); });
  await page.goto('/desktop'); await page.fill('#swhi-login-account',LOGIN); await page.fill('#swhi-login-password',PASSWORD); await page.click('button[type="submit"]');
  await expect(page.getByTestId('desktop-shell')).toBeVisible({timeout:30000});
  await page.getByTestId('dock-launchpad').click();
  const app=page.locator('[data-testid^="launchpad-app-factory.generated."]').first();
  await expect(app).toBeVisible({timeout:30000}); await app.click();
  await page.waitForTimeout(15000);
  for (const f of page.frames()) console.log('FRAMEURL',f.url());
  const frame=page.frameLocator('[data-testid^="app-host-iframe-factory.generated."]').first();
  await expect(frame.locator('[data-testid="calc-display"]')).toBeVisible({timeout:30000});
  const input=frame.locator('[data-testid="calc-expression"]').first();
  await input.fill('7*8'); await page.keyboard.press('Enter');
  await expect(frame.locator('[data-testid="calc-display"]')).toContainText('56');
  await page.screenshot({path:'docs/sprints/af-screenshots/08-installed-app.png'});
  await page.locator('[data-testid^="window-close-factory.generated."]').first().click();
});
