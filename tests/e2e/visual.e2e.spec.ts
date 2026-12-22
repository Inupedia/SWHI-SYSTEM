import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import {
  ALICE_LOGIN,
  ALICE_PASS,
  closeRestoredWindows,
  loginAs,
  seedE2eDatabase,
  waitForPreferencesSynced,
} from './support/harness';

/**
 * Visual regression matrix for the platform refinement: every bundled surface
 * captured across theme × material × accessibility variants.
 *
 * Baselines are platform specific (font rasterisation differs per OS). A
 * platform without committed baselines skips instead of failing CI; generate
 * them once with `pnpm test:visual --update-snapshots`.
 */
const PLATFORM_BASELINE_DIR = path.join(
  process.cwd(),
  'tests/e2e/__screenshots__',
  process.platform
);
const hasPlatformBaseline = fs.existsSync(PLATFORM_BASELINE_DIR);

interface Variant {
  id: string;
  themeId?: 'jingwei' | 'xuanzhi' | 'graphite' | 'qingshan' | 'command';
  theme: 'light' | 'dark';
  material: 'liquid-glass' | 'frosted' | 'solid';
  fontScale?: 'compact' | 'large';
  highContrast?: boolean;
}

const SURFACE_VARIANTS: Variant[] = [
  { id: 'light-glass', themeId: 'jingwei', theme: 'light', material: 'liquid-glass' },
  { id: 'dark-glass', themeId: 'jingwei', theme: 'dark', material: 'liquid-glass' },
  { id: 'light-frosted', themeId: 'jingwei', theme: 'light', material: 'frosted' },
  { id: 'dark-solid', themeId: 'jingwei', theme: 'dark', material: 'solid' },
  { id: 'light-high-contrast', themeId: 'jingwei', theme: 'light', material: 'liquid-glass', highContrast: true },
  { id: 'xuanzhi-light', themeId: 'xuanzhi', theme: 'light', material: 'frosted' },
  { id: 'graphite-dark', themeId: 'graphite', theme: 'dark', material: 'solid' },
  { id: 'qingshan-light', themeId: 'qingshan', theme: 'light', material: 'frosted' },
  { id: 'command-dark', themeId: 'command', theme: 'dark', material: 'liquid-glass' },
];

const TYPOGRAPHY_VARIANTS: Variant[] = [
  { id: 'light-compact-type', theme: 'light', material: 'liquid-glass', fontScale: 'compact' },
  { id: 'light-large-type', theme: 'light', material: 'liquid-glass', fontScale: 'large' },
];

async function setSwitch(page: Page, testId: string, on: boolean) {
  const control = page.getByTestId(testId);
  const checked = (await control.getAttribute('aria-checked')) === 'true';
  if (checked !== on) await control.click();
}

/**
 * Applies a full visual variant through the real settings UI so the test covers
 * the same path a user takes: Control Center for colour mode, Settings for
 * material, typography and accessibility.
 */
async function applyVariant(page: Page, variant: Variant) {
  await page.getByTestId('dock-settings').click();
  await expect(page.getByTestId('settings-window')).toBeVisible();
  await page.getByTestId('settings-tab-appearance').click();
  await page.getByTestId(`settings-skin-${variant.themeId ?? 'jingwei'}`).click();
  if (variant.themeId !== 'command') {
    await page.getByTestId(`settings-theme-${variant.theme}`).click();
  }
  await page.getByTestId(`settings-material-${variant.material}`).click();
  await page.getByTestId(`settings-font-scale-${variant.fontScale ?? 'default'}`).click();
  await page.getByTestId('settings-festive-off').click();
  await page.getByTestId('settings-tab-accessibility').click();
  await setSwitch(page, 'settings-high-contrast', Boolean(variant.highContrast));
  // Freeze shell motion so captures never depend on animation timing.
  await setSwitch(page, 'settings-reduce-motion', true);
  await page.getByTestId('settings-tab-appearance').click();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-window')).toBeHidden();
  await waitForPreferencesSynced(page);
}

async function captureSurfaces(page: Page, variant: Variant) {
  const variantId = variant.id;
  await expect(page.locator('html')).toHaveAttribute('data-theme', variant.theme);
  await expect(page.locator('html')).toHaveAttribute('data-swhi-theme', variant.themeId ?? 'jingwei');
  // Park the pointer and drop transient focus so hover/focus tooltips and focus
  // rings never leak into a baseline. Focus behaviour is covered by the quality spec.
  await page.mouse.move(8, 8);
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());
  await expect(page.getByTestId('dock-settings-tooltip')).toHaveCount(0, { timeout: 5_000 });
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot(`desktop-${variantId}.png`);

  await page.getByTestId('dock-launchpad').click();
  await expect(page.getByTestId('launchpad-overlay')).toBeVisible();
  await page.waitForTimeout(400);
  await expect(page).toHaveScreenshot(`launchpad-${variantId}.png`);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('launchpad-overlay')).toBeHidden();

  await page.getByTestId('dock-spotlight').click();
  await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
  const input = page.getByTestId('spotlight-input');
  await expect(input).toBeFocused();
  await input.fill('设置');
  await expect(page.getByRole('option').first()).toBeVisible();
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot(`spotlight-${variantId}.png`);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('spotlight-overlay')).toBeHidden();

  await page.getByTestId('menubar-control-center').click();
  await expect(page.getByTestId('control-center-panel')).toBeVisible();
  await page.waitForTimeout(250);
  await expect(page).toHaveScreenshot(`control-center-${variantId}.png`);
  await page.keyboard.press('Escape');

  await page.getByTestId('dock-settings').click();
  await expect(page.getByTestId('settings-window')).toBeVisible();
  await expect(page.getByTestId('appearance-live-preview')).toBeVisible();
  await page.waitForTimeout(300);
  await expect(page).toHaveScreenshot(`settings-${variantId}.png`);

  await page.getByTestId('appearance-scene-files').click();
  await page.waitForTimeout(350);
  await expect(page).toHaveScreenshot(`settings-preview-files-${variantId}.png`);

  await page.getByTestId('appearance-scene-business').click();
  await page.waitForTimeout(350);
  await expect(page).toHaveScreenshot(`settings-preview-business-${variantId}.png`);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('settings-window')).toBeHidden();

  await page.keyboard.press('Control+k');
  const search = page.getByTestId('spotlight-input');
  await expect(search).toBeFocused();
  await search.fill('yanzheng');
  await expect(page.getByTestId('spotlight-item-app:example.sdk-test')).toBeVisible();
  await page.keyboard.press('Enter');
  const sdkWindow = page.getByTestId('window-example.sdk-test');
  await expect(sdkWindow).toBeVisible();
  await expect(
    page.frameLocator('[data-testid="app-host-iframe-example.sdk-test"]').getByTestId('sdk-status-badge')
  ).toHaveText('已连接宿主', { timeout: 15_000 });
  await page.waitForTimeout(350);
  await expect(page).toHaveScreenshot(`window-${variantId}.png`);
}

test.describe('Design system visual matrix', () => {
  test.use({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  test.describe.configure({ timeout: 180_000 });

  test.beforeAll(async () => {
    await seedE2eDatabase({ includeDocsApp: true });
  });

  test.beforeEach(async ({ page }) => {
    const updating = test.info().config.updateSnapshots !== 'none';
    test.skip(
      !hasPlatformBaseline && !updating,
      `No visual baselines for ${process.platform}. Run "pnpm test:visual --update-snapshots" to create them.`
    );
    await page.clock.setFixedTime(new Date('2026-12-09T10:00:00+08:00'));
    await loginAs(page, ALICE_LOGIN, ALICE_PASS);
    await closeRestoredWindows(page);
  });

  for (const variant of SURFACE_VARIANTS) {
    test(`surface matrix · ${variant.id}`, async ({ page }) => {
      await applyVariant(page, variant);
      await captureSurfaces(page, variant);
    });
  }

  for (const variant of TYPOGRAPHY_VARIANTS) {
    test(`typography scale · ${variant.id}`, async ({ page }) => {
      await applyVariant(page, variant);
      await page.waitForTimeout(250);
      await expect(page).toHaveScreenshot(`desktop-${variant.id}.png`);
      await page.getByTestId('dock-settings').click();
      await expect(page.getByTestId('settings-window')).toBeVisible();
      await page.getByTestId('appearance-scene-business').click();
      await page.waitForTimeout(350);
      await expect(page).toHaveScreenshot(`settings-${variant.id}.png`);
    });
  }
});
