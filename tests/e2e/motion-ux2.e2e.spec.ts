import { expect, test, type Page } from '@playwright/test';
import {
  ALICE_LOGIN,
  ALICE_PASS,
  closeRestoredWindows,
  loginAs,
  seedE2eDatabase,
} from './support/harness';

const IS_CI = Boolean(process.env.CI);

async function launchSdkTestApp(page: Page) {
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('spotlight-input');
  await expect(input).toBeFocused();
  await input.fill('yanzheng');
  await expect(page.getByTestId('spotlight-item-app:example.sdk-test')).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('window-example.sdk-test')).toBeVisible();
}

async function sampleFrameDeltas(page: Page, durationMs: number) {
  return page.evaluate(async (ms) => {
    const deltas: number[] = [];
    let last = performance.now();
    const end = last + ms;
    await new Promise<void>((resolve) => {
      function step(now: number) {
        deltas.push(now - last);
        last = now;
        if (now < end) {
          requestAnimationFrame(step);
        } else {
          resolve();
        }
      }
      requestAnimationFrame(step);
    });
    const sorted = [...deltas].sort((a, b) => a - b);
    const p50 = sorted[Math.floor(sorted.length * 0.5)] ?? 0;
    const p95 = sorted[Math.floor(sorted.length * 0.95)] ?? 0;
    const max = sorted[sorted.length - 1] ?? 0;
    return { count: deltas.length, p50: Number(p50.toFixed(2)), p95: Number(p95.toFixed(2)), max: Number(max.toFixed(2)) };
  }, durationMs);
}

test.describe('System Motion & Desktop UX 2.1 Real-Browser Verification (ADR-021)', () => {
  test.beforeAll(async () => {
    await seedE2eDatabase({ includeDocsApp: true });
  });

  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await loginAs(page, ALICE_LOGIN, ALICE_PASS);
    await closeRestoredWindows(page);
  });

  test('1-4. unclipped rest shadow, real Dock-targeted Scale/Genie minimize across all orientations + autoHide, mid-flight maximize->minimize->restore interruption, and live iframe input persistence', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    const win = page.getByTestId('window-example.sdk-test');
    const clipLayer = page.getByTestId('window-clip-example.sdk-test');
    const iframeLocator = page.frameLocator('[data-testid="window-example.sdk-test"] iframe');

    // Verify resting window has clip-path: none (outer shadow is never clipped)
    await expect(win).toHaveAttribute('data-window-mode', 'normal');
    await expect(win).toHaveAttribute('data-minimize-effect', 'scale');
    const restClip = await clipLayer.evaluate((el) => getComputedStyle(el).clipPath);
    expect(restClip).toBe('none');

    // Type real text INSIDE the cross-origin SDK test app iframe to prove internal React state survives
    const sdkTitleInput = iframeLocator.locator('input').first();
    await expect(sdkTitleInput).toBeVisible();
    const sentinel = `UX2.1-live-${Date.now()}`;
    await sdkTitleInput.fill(sentinel);
    await expect(sdkTitleInput).toHaveValue(sentinel);

    // 3. Interruptible FLIP maximize -> immediately minimize mid-flight -> immediately restore
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'maximized');
    // Immediately interrupt maximize with minimize (no sleep!)
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'minimized');

    // Verify minimized window is inert + aria-hidden so keyboard focus cannot enter
    const isInert = await win.evaluate((el) => Boolean(el.closest('[inert]')));
    expect(isInert).toBe(true);
    await expect(win).toHaveAttribute('aria-hidden', 'true');

    // Bottom Dock minimize target must point downward
    const bottomTargetY = Number(await win.getAttribute('data-minimize-target-y'));
    expect(bottomTargetY).toBeGreaterThan(80);

    // 2. Mid-flight interruptible restore via Dock click
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'maximized');
    await expect(win).toBeVisible();
    await page.waitForTimeout(450);

    // Verify zero residual FLIP transform and zero clip-path after interruption recovery
    const settledState = await win.evaluate((el) => {
      const minWrap = el.parentElement;
      const overviewWrap = minWrap?.parentElement;
      const flipWrap = overviewWrap?.parentElement;
      return {
        flipTransform: flipWrap ? getComputedStyle(flipWrap).transform : '',
        clipPath: el.querySelector('[data-testid="window-clip-example.sdk-test"]')
          ? getComputedStyle(el.querySelector('[data-testid="window-clip-example.sdk-test"]')!).clipPath
          : '',
      };
    });
    expect(settledState.clipPath).toBe('none');
    expect(await win.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');
    expect(['none', 'matrix(1, 0, 0, 1, 0, 0)']).toContain(settledState.flipTransform);

    // 4. Prove cross-origin iframe internal input state was NOT reset or reloaded
    await expect(sdkTitleInput).toHaveValue(sentinel);

    // Restore window back to normal mode
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'normal');

    // 5. Test Left, Right, AutoHide, and Genie mode using the real Settings testids
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.getByTestId('settings-tab-dock').click();

    // Switch to Genie mode & Left Dock
    await page.getByTestId('settings-dock-effect-genie').click();
    await page.getByTestId('settings-dock-pos-left').click();
    await expect(page.getByTestId('system-dock')).toHaveAttribute('data-dock-position', 'left');
    await page.getByTestId('settings-window-close').click();

    await expect(win).toHaveAttribute('data-minimize-effect', 'genie');
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'minimized');
    const leftTargetX = Number(await win.getAttribute('data-minimize-target-x'));
    expect(leftTargetX).toBeLessThan(-100);

    // Restore from Left Dock and verify clip-path returns strictly to 'none'
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'normal');
    await page.waitForTimeout(450);
    expect(await clipLayer.evaluate((el) => getComputedStyle(el).clipPath)).toBe('none');

    // Switch to Right Dock + AutoHide and verify minimize aims right
    await page.getByTestId('dock-settings').click();
    await page.getByTestId('settings-tab-dock').click();
    await page.getByTestId('settings-dock-pos-right').click();
    await expect(page.getByTestId('system-dock')).toHaveAttribute('data-dock-position', 'right');
    await page.getByTestId('settings-dock-autohide').click();
    await expect(page.getByTestId('system-dock')).toHaveAttribute('data-dock-autohide', 'true');
    await page.getByTestId('settings-window-close').click();

    await page.getByTestId('window-minimize-example.sdk-test').click();
    const rightTargetX = Number(await win.getAttribute('data-minimize-target-x'));
    expect(rightTargetX).toBeGreaterThan(100);

    // Reveal auto-hidden Dock via sensor & restore defaults (bottom + scale + autoHide off)
    await page.getByTestId('dock-autohide-sensor').hover();
    await page.getByTestId('dock-settings').click();
    await page.getByTestId('settings-tab-dock').click();
    await page.getByTestId('settings-dock-autohide').click();
    await page.getByTestId('settings-dock-pos-bottom').click();
    await page.getByTestId('settings-dock-effect-scale').click();
    await expect(page.getByTestId('system-dock')).toHaveAttribute('data-dock-autohide', 'false');
    // Allow debounced preference sync to persist before next test reloads session
    await page.waitForTimeout(700);
    await page.getByTestId('settings-window-close').click();
  });

  test('UX2.2-1. minimize flight never shows a white rim: opaque transition material, no hairline, opacity held until the Dock', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    const win = page.getByTestId('window-example.sdk-test');
    await expect(win).toHaveAttribute('data-window-mode', 'normal');
    await page.waitForTimeout(400);

    // Sample every frame of the real flight in the page (no screenshots needed)
    const samples = page.evaluate(async () => {
      const section = document.querySelector('[data-testid="window-example.sdk-test"]') as HTMLElement;
      const titlebar = section.querySelector('.swhi-titlebar-glass') as HTMLElement;
      const body = section.querySelector('.swhi-window-body') as HTMLElement;
      const flight = section.parentElement as HTMLElement; // Layer 2C (opacity + transform)
      const out: Array<{
        t: number;
        opacity: number;
        transition: string | null;
        backdrop: string;
        bodyBackdrop: string;
        borderColor: string;
        shadow: string;
      }> = [];
      const start = performance.now();
      await new Promise<void>((resolve) => {
        const step = () => {
          const t = performance.now() - start;
          out.push({
            t,
            opacity: Number(getComputedStyle(flight).opacity),
            transition: section.getAttribute('data-window-transition'),
            backdrop: getComputedStyle(titlebar).backdropFilter,
            bodyBackdrop: getComputedStyle(body).backdropFilter,
            borderColor: getComputedStyle(section).borderTopColor,
            shadow: getComputedStyle(section).boxShadow,
          });
          if (t < 520) requestAnimationFrame(step);
          else resolve();
        };
        requestAnimationFrame(step);
      });
      return out;
    });
    await page.getByTestId('window-minimize-example.sdk-test').click();
    const frames = await samples;
    const inFlight = frames.filter((f) => f.transition === 'minimize');
    console.log('[UX2.2] minimize flight frames sampled:', frames.length, 'in-flight:', inFlight.length);
    expect(inFlight.length).toBeGreaterThanOrEqual(IS_CI ? 2 : 4);

    for (const f of frames) {
      // Visible-but-translucent frames only (opacity 0 after landing in the Dock is invisible)
      if (f.opacity < 0.999 && f.opacity > 0.01) {
        // Whenever the flight is translucent the glass must not rely on the (dead) backdrop-filter
        expect(f.transition).toBe('minimize');
        expect(f.backdrop).toBe('none');
        // ...and the light 1px hairline rim must be gone
        expect(f.borderColor).toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
        expect(f.shadow).not.toMatch(/0px 0px 0px 1px/);
      }
    }

    // Opacity is held at 1 for the first part of the flight (fade only near the Dock icon)
    const firstFlightT = inFlight[0]!.t;
    const early = inFlight.filter((f) => f.t - firstFlightT < 120);
    for (const f of early) expect(f.opacity).toBeGreaterThan(0.99);

    // Restore: titlebar chrome returns to Liquid Glass at rest while window body stays solid
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(win).toHaveAttribute('data-window-mode', 'normal');
    await expect(win).not.toHaveAttribute('data-window-transition', /.+/);
    await expect
      .poll(() => win.evaluate((el) => getComputedStyle(el.querySelector('.swhi-titlebar-glass')!).backdropFilter))
      .not.toBe('none');
    const bodyBackdrop = await win.evaluate((el) => getComputedStyle(el.querySelector('.swhi-window-body')!).backdropFilter);
    expect(bodyBackdrop).toBe('none');
  });

  test('UX2.2-2. Control Center choices are bordered radiogroups and clicking into an app iframe dismisses the panel', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    await page.getByTestId('menubar-control-center').click();
    const panel = page.getByTestId('control-center-panel');
    await expect(panel).toBeVisible();

    for (const name of ['外观主题', '字体大小']) {
      const group = panel.getByRole('radiogroup', { name });
      await expect(group).toBeVisible();
      const border = await group.evaluate((el) => {
        const cs = getComputedStyle(el);
        return { width: parseFloat(cs.borderTopWidth), color: cs.borderTopColor };
      });
      expect(border.width).toBeGreaterThanOrEqual(1);
      expect(border.color).not.toMatch(/rgba\(0, 0, 0, 0\)|transparent/);
      await expect(group.getByRole('radio')).toHaveCount(3);
    }
    await expect(panel.getByRole('tablist')).toHaveCount(0);

    // Clicking inside the cross-origin app iframe must close the non-modal panel
    await page.frameLocator('[data-testid="window-example.sdk-test"] iframe').locator('input').first().click();
    await expect(panel).toBeHidden();
  });

  test('6. Dock GPU magnification visibly scales icon while keeping fixed layout slot constant and smooth frames', async ({
    page,
  }) => {
    const launchpadBtn = page.getByTestId('dock-launchpad');
    // Wait until any previous test's unpinned app finishes its Dock exit animation so resting geometry is settled
    await expect(page.locator('[data-testid^="dock-app-"]')).toHaveCount(0);
    const restBox = await launchpadBtn.boundingBox();
    const restSlot = await launchpadBtn.evaluate((el) => {
      const slot = el.parentElement?.parentElement;
      return slot ? { width: slot.style.width, height: slot.style.height } : null;
    });
    expect(restBox).not.toBeNull();

    // Sweep pointer across Dock while measuring frame times
    const perfPromise = sampleFrameDeltas(page, 650);
    if (restBox) {
      await page.mouse.move(restBox.x - 12, restBox.y + restBox.height / 2);
      await page.mouse.move(restBox.x + restBox.width / 2, restBox.y + restBox.height / 2, { steps: 6 });
      await page.waitForTimeout(280);
    }
    const magnifiedBox = await launchpadBtn.boundingBox();
    const magnifiedSlot = await launchpadBtn.evaluate((el) => {
      const slot = el.parentElement?.parentElement;
      return slot ? { width: slot.style.width, height: slot.style.height } : null;
    });

    // Real visual magnification happened (> 15% wider on screen) WITHOUT mutating slot CSS width/height!
    expect(magnifiedBox!.width).toBeGreaterThan(restBox!.width * 1.15);
    expect(magnifiedSlot).toEqual(restSlot);
    await expect(page.getByTestId('dock-launchpad-tooltip')).toBeVisible();

    const frameStats = await perfPromise;
    console.log('[UX2.1 PERF] Dock sweep frame deltas (ms):', JSON.stringify(frameStats));
    expect(frameStats.count).toBeGreaterThan(IS_CI ? 5 : 10);
    expect(frameStats.p95).toBeLessThan(IS_CI ? 150 : 40);
    // Move pointer away and confirm icon returns to resting width
    await page.mouse.move(20, 20);
    await page.waitForTimeout(280);
    const settledBox = await launchpadBtn.boundingBox();
    expect(Math.abs(settledBox!.width - restBox!.width)).toBeLessThan(2);
  });

  test('7-8. Real-window Mission Control scales live mounted WindowFrames, degrades minimized windows to tray, and Web-safe App Switcher (Alt+`) switches reliably', async ({
    page,
  }) => {
    await launchSdkTestApp(page);
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();

    const sdkWin = page.getByTestId('window-example.sdk-test');
    const settingsWin = page.getByTestId('settings-window');
    const sdkBefore = await sdkWin.boundingBox();

    // Spotlight Quick Look preview
    await page.keyboard.press('Control+k');
    await expect(page.getByTestId('spotlight-preview')).toBeVisible();
    await page.keyboard.press('Escape');

    // Enter Real-Window Mission Control with F3 while both windows are open
    await page.keyboard.press('F3');
    const missionControl = page.getByTestId('mission-control-overlay');
    await expect(missionControl).toBeVisible();
    await expect(missionControl).toHaveAttribute('data-live-window-count', '2');
    await expect(sdkWin).toHaveAttribute('data-mission-live', 'true');
    await expect(settingsWin).toHaveAttribute('data-mission-live', 'true');
    await expect(page.getByTestId('mission-control-live-example.sdk-test')).toBeVisible();
    await expect(page.getByTestId('mission-control-live-__settings')).toBeVisible();
    await page.waitForTimeout(320);

    // Live scaled window must actually be smaller than desktop bounds while preserving real aspect ratio
    const sdkInOverview = await sdkWin.boundingBox();
    expect(sdkInOverview!.width).toBeLessThan(sdkBefore!.width * 0.9);

    // Pressing Esc returns live window smoothly to its exact original desktop bounds
    await page.keyboard.press('Escape');
    await expect(missionControl).toBeHidden();
    await page.waitForTimeout(360);
    const sdkAfterEsc = await sdkWin.boundingBox();
    expect(Math.abs(sdkAfterEsc!.width - sdkBefore!.width)).toBeLessThan(3);
    expect(Math.abs(sdkAfterEsc!.x - sdkBefore!.x)).toBeLessThan(3);

    // Bring SDK window frontmost via Dock, minimize it, then open Mission Control ->
    // Settings stays live while SDK degrades to minimized tray
    await page.getByTestId('dock-app-example.sdk-test').click();
    await expect(sdkWin).toHaveAttribute('data-focused', 'true');
    await page.getByTestId('window-minimize-example.sdk-test').click();
    await expect(sdkWin).toHaveAttribute('data-window-mode', 'minimized');

    // Measure frame deltas during Mission Control entry + exit
    const mcPerfPromise = sampleFrameDeltas(page, 550);
    await page.keyboard.press('F3');
    await expect(page.getByTestId('mission-control-live-__settings')).toBeVisible();
    await expect(page.getByTestId('mission-control-minimized-tray')).toBeVisible();
    const mcFrameStats = await mcPerfPromise;
    console.log('[UX2.1 PERF] Mission Control frame deltas (ms):', JSON.stringify(mcFrameStats));
    expect(mcFrameStats.count).toBeGreaterThan(IS_CI ? 0 : 10);

    await page
      .getByTestId('mission-control-card-example.sdk-test')
      .getByRole('button', { name: /切换到窗口/ })
      .click();
    await expect(missionControl).toBeHidden();
    await expect(sdkWin).toHaveAttribute('data-window-mode', 'normal');

    // Web-safe App Switcher via Alt+Backquote (never hijacked by Windows OS)
    await page.keyboard.down('Alt');
    await page.keyboard.press('Backquote');
    await expect(page.getByTestId('app-switcher-overlay')).toBeVisible();
    await page.keyboard.press('Enter');
    await page.keyboard.up('Alt');
    await expect(page.getByTestId('app-switcher-overlay')).toBeHidden();
    await expect(settingsWin).toHaveAttribute('data-focused', 'true');
  });

  test('9. Reduced Motion & Reduce Transparency disable glass blur and instant-switch animations cleanly', async ({
    page,
  }) => {
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    // Both switches live directly on the Appearance tab (default active tab)
    await page.getByTestId('settings-reduce-motion').scrollIntoViewIfNeeded();
    await page.getByTestId('settings-reduce-motion').click();
    await page.getByTestId('settings-reduce-transparency').click();

    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await expect(page.locator('html')).toHaveAttribute('data-reduce-transparency', 'true');

    // Dock backdrop-filter must be disabled under Reduce Transparency
    await expect
      .poll(() =>
        page
          .locator('[data-testid="system-dock"] .swhi-dock-glass')
          .evaluate((el) => ({
            backdrop: getComputedStyle(el).backdropFilter,
            htmlAttr: document.documentElement.getAttribute('data-reduce-transparency'),
            htmlMaterial: document.documentElement.getAttribute('data-material'),
            htmlClass: document.documentElement.className,
          }))
      )
      .toMatchObject({ backdrop: 'none', htmlAttr: 'true' });

    // Restore accessibility flags to default and wait for debounced preference flush
    await page.getByTestId('settings-reduce-transparency').click();
    await page.getByTestId('settings-reduce-motion').click();
    await page.waitForTimeout(700);
    await page.getByTestId('settings-window-close').click();
  });
});
