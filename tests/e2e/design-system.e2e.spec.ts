import { expect, test, type Page } from '@playwright/test';
import {
  ALICE_LOGIN,
  ALICE_PASS,
  closeRestoredWindows,
  loginAs,
  seedE2eDatabase,
} from './support/harness';

/**
 * Phase 4 quality gates for the platform refinement: accessibility, keyboard
 * focus management, responsive shell behaviour and multi-window runtime cost.
 * These run in Chromium and WebKit and never depend on visual baselines.
 */
/** Dock only lists pinned and running apps, so launch through Spotlight like a user would. */
async function launchFromSpotlight(page: Page, query: string, appId: string) {
  await page.keyboard.press('Control+k');
  const input = page.getByTestId('spotlight-input');
  await expect(input).toBeFocused();
  await input.fill(query);
  await expect(page.getByTestId(`spotlight-item-app:${appId}`)).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId(`window-${appId}`)).toBeVisible();
}

test.describe('Design system quality gates', () => {
  test.beforeAll(async () => {
    await seedE2eDatabase({ includeDocsApp: true });
  });

  test.describe.configure({ timeout: 120_000 });

  test.beforeEach(async ({ page }) => {
    await loginAs(page, ALICE_LOGIN, ALICE_PASS);
    await closeRestoredWindows(page);
  });

  test('every visible shell control exposes an accessible name and a usable hit target', async ({
    page,
  }) => {
    const report = await page.evaluate(() => {
      const unnamed: string[] = [];
      const tiny: string[] = [];
      const root = document.querySelector('[data-testid="desktop-shell"]');
      if (!root) return { unnamed: ['desktop shell missing'], tiny: [] };
      const controls = root.querySelectorAll<HTMLElement>(
        'button, a[href], input, select, textarea, [role="button"], [role="switch"]'
      );
      for (const control of controls) {
        if (control.closest('[aria-hidden="true"]')) continue;
        const style = getComputedStyle(control);
        if (style.display === 'none' || style.visibility === 'hidden') continue;
        const rect = control.getBoundingClientRect();
        if (rect.width === 0 || rect.height === 0) continue;
        const labelledBy = control.getAttribute('aria-labelledby');
        const name = (
          control.getAttribute('aria-label') ??
          control.getAttribute('title') ??
          control.textContent ??
          ''
        ).trim();
        if (!name && !labelledBy) {
          unnamed.push(control.outerHTML.slice(0, 140));
        }
        if (rect.width < 18 || rect.height < 18) {
          tiny.push(`${Math.round(rect.width)}x${Math.round(rect.height)} ${name.slice(0, 30)}`);
        }
      }
      return { unnamed, tiny };
    });

    expect(report.unnamed, `Unnamed controls: ${report.unnamed.join('\n')}`).toEqual([]);
    expect(report.tiny, `Hit targets under 18px: ${report.tiny.join('\n')}`).toEqual([]);
  });

  test('shell overlays expose dialog semantics and move keyboard focus inside', async ({ page }) => {
    await page.getByTestId('dock-spotlight').click();
    const spotlight = page.getByTestId('spotlight-overlay');
    await expect(spotlight).toBeVisible();
    await expect(spotlight).toHaveAttribute('role', 'dialog');
    await expect(spotlight).toHaveAttribute('aria-modal', 'true');
    await expect(spotlight).toHaveAttribute('aria-label', /.+/);
    await expect(page.getByTestId('spotlight-input')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(spotlight).toBeHidden();

    await page.getByTestId('dock-launchpad').click();
    const launchpad = page.getByTestId('launchpad-overlay');
    await expect(launchpad).toBeVisible();
    await expect(launchpad).toHaveAttribute('role', 'dialog');
    await expect(launchpad).toHaveAttribute('aria-modal', 'true');
    await expect(launchpad).toHaveAttribute('aria-label', /.+/);
    await page.keyboard.press('Escape');
    await expect(launchpad).toBeHidden();

    await page.getByTestId('menubar-notifications').click();
    const notifications = page.getByTestId('notification-center-panel');
    await expect(notifications).toBeVisible();
    await expect(notifications).toHaveAttribute('aria-modal', 'false');
    await expect(notifications).toHaveAttribute('aria-label', /.+/);
    await page.keyboard.press('Escape');
    await expect(notifications).toBeHidden();
  });

  test('modal overlays trap Tab and return focus to their opener', async ({ page, browserName }) => {
    const spotlightOpener = page.getByTestId('dock-spotlight');
    // Activate via keyboard so :focus-visible tracks the keyboard opener (pointer clicks intentionally avoid flashing focus rings on close)
    await page.keyboard.press('Tab');
    await spotlightOpener.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
    // WebKit only tabs through form controls (Safari full keyboard access is an OS
    // preference), so the cycling assertion runs where the platform contract applies.
    if (browserName === 'chromium') {
      for (let i = 0; i < 18; i += 1) await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => {
          const overlay = document.querySelector('[data-testid="spotlight-overlay"]');
          return overlay?.contains(document.activeElement) ?? false;
        })
      ).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('spotlight-overlay')).toBeHidden();
    await expect(spotlightOpener).toBeFocused();

    const launchpadOpener = page.getByTestId('dock-launchpad');
    await page.keyboard.press('Tab');
    await launchpadOpener.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('launchpad-overlay')).toBeVisible();
    if (browserName === 'chromium') {
      for (let i = 0; i < 30; i += 1) await page.keyboard.press('Tab');
      expect(
        await page.evaluate(() => {
          const overlay = document.querySelector('[data-testid="launchpad-overlay"]');
          return overlay?.contains(document.activeElement) ?? false;
        })
      ).toBe(true);
    }
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('launchpad-overlay')).toBeHidden();
    await expect(launchpadOpener).toBeFocused();
  });

  test('Settings closes with Escape and returns focus to the Dock', async ({ page }) => {
    const opener = page.getByTestId('dock-settings');
    await opener.click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await expect(page.getByTestId('settings-tab-appearance')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-window')).toBeHidden();
    await expect(opener).toBeFocused();
  });

  test('keyboard navigation reaches the appearance controls without a mouse', async ({
    page,
    browserName,
  }) => {
    test.skip(browserName !== 'chromium', 'WebKit tabs through form controls only by default.');
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    // The sidebar category list is reachable from the window body with Tab.
    let reached = false;
    for (let i = 0; i < 40 && !reached; i += 1) {
      await page.keyboard.press('Tab');
      reached = await page.evaluate(() => {
        const active = document.activeElement;
        return Boolean(active?.closest('[data-testid="settings-tab-appearance"]'));
      });
    }
    expect(reached).toBe(true);
    await page.keyboard.press('Enter');
    const dark = page.getByTestId('settings-theme-dark');
    await dark.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
    // Restore the light theme for the remaining assertions in this file.
    await page.getByTestId('settings-theme-light').click();
    await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  });

  test('shell stays inside the viewport at desktop and compact widths', async ({ page }) => {
    for (const viewport of [
      { width: 1024, height: 768 },
      { width: 1280, height: 800 },
      { width: 1440, height: 900 },
      { width: 1920, height: 1080 },
    ]) {
      await page.setViewportSize(viewport);
      await page.waitForTimeout(250);
      const metrics = await page.evaluate(() => ({
        scrollWidth: document.documentElement.scrollWidth,
        innerWidth: window.innerWidth,
        dockVisible: Boolean(document.querySelector('[data-testid="system-dock"]')),
        menubarVisible: Boolean(document.querySelector('[data-testid="menubar-clock"]')),
      }));
      expect(metrics.scrollWidth, `horizontal overflow at ${viewport.width}px`).toBeLessThanOrEqual(
        metrics.innerWidth + 1
      );
      expect(metrics.dockVisible).toBe(true);
      expect(metrics.menubarVisible).toBe(true);
    }

    // Compact viewport: Settings clamps to the work area and keeps its body scrollable.
    await page.setViewportSize({ width: 1024, height: 720 });
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.waitForTimeout(300);
    const bounds = await page.getByTestId('settings-window').boundingBox();
    expect(bounds).not.toBeNull();
    expect(bounds!.x).toBeGreaterThanOrEqual(0);
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(1024 + 1);
    expect(bounds!.y).toBeGreaterThanOrEqual(0);
    expect(bounds!.height).toBeGreaterThan(320);
    const overflow = await page.evaluate(() => ({
      doc: document.documentElement.scrollWidth,
      win: window.innerWidth,
    }));
    expect(overflow.doc).toBeLessThanOrEqual(overflow.win + 1);
  });

  test('two app windows plus Settings stay within runtime and compositing budgets', async ({
    page,
    browserName,
  }) => {
    await page.evaluate(() => {
      const state = window as unknown as { __swhiLongTasks?: Array<{ duration: number }> };
      state.__swhiLongTasks = [];
      try {
        new PerformanceObserver((list) => {
          for (const entry of list.getEntries()) {
            state.__swhiLongTasks!.push({ duration: entry.duration });
          }
        }).observe({ entryTypes: ['longtask'] });
      } catch {
        state.__swhiLongTasks = undefined;
      }
    });

    const now = () => page.evaluate(() => performance.now());
    const t0 = await now();
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    const tSettings = await now();

    await launchFromSpotlight(page, 'yanzheng', 'example.sdk-test');
    const tFirstWindow = await now();

    await launchFromSpotlight(page, 'docs', 'example.sdk-docs');
    const tSecondWindow = await now();

    // Interact with the layered surfaces: control centre above two windows + settings.
    await page.getByTestId('menubar-control-center').click();
    await expect(page.getByTestId('control-center-panel')).toBeVisible();
    await page.waitForTimeout(400);
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('control-center-panel')).toBeHidden();

    expect(tSettings - t0, 'settings open latency').toBeLessThan(2500);
    expect(tFirstWindow - tSettings, 'first app window latency').toBeLessThan(5000);
    expect(tSecondWindow - tFirstWindow, 'second app window latency').toBeLessThan(5000);

    const glassLayers = await page.evaluate(() => {
      const layers: Array<{ area: number; cls: string }> = [];
      for (const element of document.querySelectorAll<HTMLElement>('*')) {
        const style = getComputedStyle(element);
        const filter = style.backdropFilter || (style as unknown as { webkitBackdropFilter?: string }).webkitBackdropFilter;
        if (!filter || filter === 'none') continue;
        const rect = element.getBoundingClientRect();
        if (rect.width <= 0 || rect.height <= 0) continue;
        layers.push({ area: Math.round(rect.width * rect.height), cls: String(element.className).slice(0, 60) });
      }
      return layers.sort((a, b) => b.area - a.area);
    });
    const largeGlassLayers = glassLayers.filter((layer) => layer.area >= 20_000);
    const glassLayerReport = largeGlassLayers
      .map((layer) => `${layer.area}px² ${layer.cls}`)
      .join('\n');
    expect(
      largeGlassLayers.length,
      `large visible blur surfaces while three surfaces are open:\n${glassLayerReport}`
    ).toBeLessThanOrEqual(12);

    if (browserName === 'chromium') {
      const longTasks = await page.evaluate(
        () => (window as unknown as { __swhiLongTasks?: Array<{ duration: number }> }).__swhiLongTasks ?? []
      );
      const blocking = longTasks.reduce((total, task) => total + Math.max(0, task.duration - 50), 0);
      expect(longTasks.length, 'long tasks while opening three surfaces').toBeLessThanOrEqual(40);
      expect(blocking, 'total long-task blocking time (ms)').toBeLessThan(2500);
    }
  });

  test('window chrome keeps focus, z-order and resize affordances under keyboard control', async ({
    page,
  }) => {
    await launchFromSpotlight(page, 'yanzheng', 'example.sdk-test');
    const window = page.getByTestId('window-example.sdk-test');
    await expect(window).toHaveAttribute('data-focused', 'true');

    // Opening a second window moves focus and paints above the first one.
    await launchFromSpotlight(page, 'docs', 'example.sdk-docs');
    const docsWindow = page.getByTestId('window-example.sdk-docs');
    await expect(docsWindow).toHaveAttribute('data-focused', 'true');
    await expect(window).toHaveAttribute('data-focused', 'false');
    await page.getByTestId('window-titlebar-example.sdk-test').click();
    await expect(window).toHaveAttribute('data-focused', 'true');

    // Maximise and restore through the shared titlebar controls.
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(window).toHaveAttribute('data-window-mode', 'maximized');
    await page.getByTestId('window-maximize-example.sdk-test').click();
    await expect(window).toHaveAttribute('data-window-mode', 'normal');

    await page.getByTestId('window-close-example.sdk-test').click();
    await expect(window).toBeHidden();
  });

  test('prefers-reduced-motion and high contrast preferences reach the document root', async ({
    page,
  }) => {
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    const reduceMotion = page.getByTestId('settings-reduce-motion');
    await reduceMotion.click();
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'true');
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'false');
    await reduceMotion.click();
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
  });

  test('macOS 26 material separation: transparent wallpaper-adaptive MenuBar, solid window body, and centered Launchpad', async ({
    page,
  }) => {
    // 1. Default MenuBar is transparent over wallpaper and adapts ink tone to wallpaper luminance
    const menubar = page.getByTestId('system-menubar');
    await expect(menubar).toHaveAttribute('data-menubar-tone', 'dark');
    const transparentBg = await menubar.evaluate((el) => getComputedStyle(el).backgroundColor);
    expect(transparentBg).toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);

    // Switching to light wallpaper (swhi-mist) switches menubar tone to light (dark ink)
    await page.getByTestId('menubar-control-center').click();
    await page.getByTestId('cc-wallpaper-swhi-mist').click();
    await expect(menubar).toHaveAttribute('data-menubar-tone', 'light');
    // Restore default dark aurora wallpaper
    await page.getByTestId('cc-wallpaper-swhi-aurora').click();
    await expect(menubar).toHaveAttribute('data-menubar-tone', 'dark');
    await page.keyboard.press('Escape');

    // High Contrast forces MenuBar to an opaque background
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'true');
    await expect
      .poll(() => menubar.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'false');
    await page.keyboard.press('Escape');

    // 2. Window body stays solid (no full-window blur) while titlebar keeps glass chrome
    await launchFromSpotlight(page, 'yanzheng', 'example.sdk-test');
    const windowMetrics = await page.getByTestId('window-example.sdk-test').evaluate((win) => {
      const outer = win.querySelector('.swhi-window-glass') as HTMLElement;
      const titlebar = win.querySelector('.swhi-titlebar-glass') as HTMLElement;
      const body = win.querySelector('.swhi-window-body') as HTMLElement;
      return {
        outerBackdrop: getComputedStyle(outer).backdropFilter,
        titlebarBackdrop: getComputedStyle(titlebar).backdropFilter,
        bodyBackdrop: getComputedStyle(body).backdropFilter,
        bodyBg: getComputedStyle(body).backgroundColor,
      };
    });
    expect(windowMetrics.outerBackdrop).toBe('none');
    expect(windowMetrics.titlebarBackdrop).not.toBe('none');
    expect(windowMetrics.bodyBackdrop).toBe('none');
    expect(windowMetrics.bodyBg).not.toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    await page.getByTestId('window-close-example.sdk-test').click();

    // 3. Launchpad centers few apps horizontally along the vertical axis
    await page.getByTestId('dock-launchpad').click();
    await expect(page.getByTestId('launchpad-grid')).toBeVisible();
    await page.waitForTimeout(300);
    const alignment = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="launchpad-grid"]') as HTMLElement | null;
      const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-launchpad-tile-index]'));
      if (!grid || tiles.length === 0) return null;
      const minLeft = Math.min(...tiles.map((t) => t.getBoundingClientRect().left));
      const maxRight = Math.max(...tiles.map((t) => t.getBoundingClientRect().right));
      const centerOfTiles = (minLeft + maxRight) / 2;
      const centerOfViewport = window.innerWidth / 2;
      return { diff: Math.abs(centerOfTiles - centerOfViewport), count: tiles.length };
    });
    expect(alignment).not.toBeNull();
    expect(alignment!.diff).toBeLessThanOrEqual(16);
    await page.keyboard.press('Escape');
  });

});
