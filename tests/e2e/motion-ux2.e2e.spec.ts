import { expect, test, type Page } from '@playwright/test';
import {
  ALICE_LOGIN,
  ALICE_PASS,
  closeRestoredWindows,
  loginAs,
  seedE2eDatabase,
} from './support/harness';

async function launchSdkTestApp(page: Page) {
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('spotlight-input');
  await expect(input).toBeFocused();
  await input.fill('yanzheng');
  await expect(page.getByTestId('spotlight-item-app:example.sdk-test')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('window-example.sdk-test')).toBeVisible();
}

test.describe('System Motion & Desktop UX 2.0 Verification (ADR-021)', () => {
  test.beforeAll(async () => {
    await seedE2eDatabase({ includeDocsApp: true });
  });

  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await loginAs(page, ALICE_LOGIN, ALICE_PASS);
    await closeRestoredWindows(page);
  });

  test('minimizes toward real Dock coordinates across orientations, supports mid-flight interrupt, preserves iframe, and maximizes via FLIP without CSS geometry transition', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    const win = page.getByTestId('window-example.sdk-test');
    const iframe = win.locator('iframe');
    await expect(iframe).toBeVisible();

    // Stamp a marker on the iframe element itself to prove DOM identity never reloads across minimize/restore
    await iframe.evaluate((el) => {
      (el as HTMLElement).dataset.persistMarker = 'ux2-alive';
    });

    // Maximize via FLIP: outer fixed wrapper must NOT animate CSS left/top/width/height
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'maximized');
    const outerTransition = await win.evaluate((el) => {
      const outer = el.parentElement?.parentElement;
      return outer ? getComputedStyle(outer).transitionProperty : '';
    });
    expect(outerTransition).not.toContain('width');
    expect(outerTransition).not.toContain('left');

    // Restore back to normal
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'normal');

    // Bottom Dock minimize: target Y delta must move downward toward the bottom Dock icon
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'minimized');
    const bottomTargetY = Number(await win.getAttribute('data-minimize-target-y'));
    expect(bottomTargetY).toBeGreaterThan(80);

    // Mid-flight interruptible restore: immediately click Dock icon without waiting for minimize settle
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'normal');
    await expect(win).toBeVisible();

    // Verify iframe element was never unmounted or replaced
    const marker = await iframe.evaluate((el) => (el as HTMLElement).dataset.persistMarker);
    expect(marker).toBe('ux2-alive');

    // Switch Dock to Left side in Settings and verify minimize trajectory points LEFT (negative dx!)
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.getByTestId('settings-tab-dock').click();
    await page.getByTestId('dock-position-left').click();
    await expect(page.getByTestId('system-dock')).toHaveAttribute('data-dock-position', 'left');
    await page.getByTestId('settings-window-close').click();

    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'minimized');
    const leftTargetX = Number(await win.getAttribute('data-minimize-target-x'));
    expect(leftTargetX).toBeLessThan(-100);

    // Restore Dock back to bottom for cleanliness
    await page.getByTestId('dock-settings').click();
    await page.getByTestId('settings-tab-dock').click();
    await page.getByTestId('dock-position-bottom').click();
    await page.getByTestId('settings-window-close').click();
  });

  test('Spotlight shows Quick Look preview, Mission Control overview restores minimized windows, and App Switcher cycles windows', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();

    // Spotlight Quick Look preview pane appears on desktop viewport
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
    await expect(page.getByTestId('spotlight-preview')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden();

    // Minimize SDK window, then invoke Mission Control via F3 and restore it directly
    await page.getByTestId('window-example.sdk-test').click();
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(page.getByTestId('window-example.sdk-test')).toHaveAttribute(
      'data-window-mode',
      'minimized'
    );

    await page.keyboard.press('F3');
    const missionControl = page.getByTestId('mission-control-overlay');
    await expect(missionControl).toBeVisible();
    await expect(page.getByTestId('mission-control-card-example.sdk-test')).toBeVisible();
    await expect(page.getByTestId('mission-control-card-__settings')).toBeVisible();

    await page
      .getByTestId('mission-control-card-example.sdk-test')
      .getByRole('button', { name: /切换到窗口/ })
      .click();
    await expect(missionControl).toBeHidden();
    await expect(page.getByTestId('window-example.sdk-test')).toHaveAttribute(
      'data-window-mode',
      'normal'
    );

    // App Switcher via Alt+Tab cycles to System Settings and focuses it on Enter
    await page.keyboard.down('Alt');
    await page.keyboard.press('Tab');
    await expect(page.getByTestId('app-switcher-overlay')).toBeVisible();
    await page.keyboard.press('Enter');
    await page.keyboard.up('Alt');
    await expect(page.getByTestId('app-switcher-overlay')).toBeHidden();
    await expect(page.getByTestId('settings-window')).toHaveAttribute('data-focused', 'true');
  });

  test('Dock hover magnification keeps layout slot dimensions constant (GPU transform driven)', async ({
    page,
  }) => {
    const launchpadBtn = page.getByTestId('dock-launchpad');
    const before = await launchpadBtn.evaluate((el) => {
      const slot = el.parentElement?.parentElement;
      return slot ? { width: slot.style.width, height: slot.style.height } : null;
    });
    const box = await launchpadBtn.boundingBox();
    expect(box).not.toBeNull();
    if (box) {
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.waitForTimeout(220);
    }
    const after = await launchpadBtn.evaluate((el) => {
      const slot = el.parentElement?.parentElement;
      return slot ? { width: slot.style.width, height: slot.style.height } : null;
    });
    expect(before).toEqual(after);
    await expect(page.getByTestId('dock-launchpad-tooltip')).toBeVisible();
  });
});
