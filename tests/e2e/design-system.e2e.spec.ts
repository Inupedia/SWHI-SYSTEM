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
    const consoleErrors: string[] = [];
    const pageErrors: string[] = [];
    page.on('console', (msg) => {
      if (msg.type() === 'error') consoleErrors.push(msg.text());
    });
    page.on('pageerror', (err) => pageErrors.push(String(err)));

    // 1. OS-level prefers-reduced-motion: reduce (dual-source channel A)
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.getByTestId('dock-launchpad').click();
    await expect(page.getByTestId('launchpad-overlay')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('launchpad-overlay')).toBeHidden();
    await page.emulateMedia({ reducedMotion: 'no-preference' });

    // 2. Document-level data-reduce-motion="true" via Settings Accessibility tab (dual-source channel B)
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.getByTestId('settings-tab-accessibility').click();
    const reduceMotion = page.getByTestId('settings-reduce-motion');
    await reduceMotion.click();
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');

    // Verify CSS reduced-motion rule collapses transition durations cleanly
    const reducedDurationMs = await page.evaluate(() => {
      const dock = document.querySelector<HTMLElement>('[data-testid="system-dock"]');
      if (!dock) return -1;
      const raw = getComputedStyle(dock).transitionDuration.split(',')[0]?.trim() ?? '0s';
      return raw.endsWith('ms') ? parseFloat(raw) : parseFloat(raw) * 1000;
    });
    expect(reducedDurationMs).toBeLessThanOrEqual(1);

    // Open/close overlays cleanly under data-reduce-motion="true"
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('settings-window')).toBeHidden();
    await page.getByTestId('menubar-control-center').click();
    await expect(page.getByTestId('control-center-panel')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByTestId('control-center-panel')).toBeHidden();

    // High contrast + restore preferences
    await page.getByTestId('dock-settings').click();
    await expect(page.getByTestId('settings-window')).toBeVisible();
    await page.getByTestId('settings-tab-accessibility').click();
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'true');
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'false');
    const prefsRestored = page.waitForResponse(async (res) => {
      if (!res.url().includes('/me/preferences') || res.request().method() !== 'PUT' || !res.ok()) {
        return false;
      }
      const body = (await res.json().catch(() => null)) as {
        preferences?: { accessibility?: { highContrast?: boolean; reduceMotion?: boolean } };
      } | null;
      return (
        body?.preferences?.accessibility?.highContrast === false &&
        body?.preferences?.accessibility?.reduceMotion === false
      );
    });
    await reduceMotion.click();
    await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'false');
    await prefsRestored;
    expect(consoleErrors).toEqual([]);
    expect(pageErrors).toEqual([]);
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
    await page.getByTestId('settings-tab-accessibility').click();
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'true');
    await expect
      .poll(() => menubar.evaluate((el) => getComputedStyle(el).backgroundColor))
      .not.toMatch(/rgba\(0,\s*0,\s*0,\s*0\)|transparent/);
    const highContrastRestored = page.waitForResponse(async (res) => {
      if (!res.url().includes('/me/preferences') || res.request().method() !== 'PUT' || !res.ok()) {
        return false;
      }
      const body = (await res.json().catch(() => null)) as {
        preferences?: { accessibility?: { highContrast?: boolean } };
      } | null;
      return body?.preferences?.accessibility?.highContrast === false;
    });
    await page.getByTestId('settings-high-contrast').click();
    await expect(page.locator('html')).toHaveAttribute('data-high-contrast', 'false');
    await highContrastRestored;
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

    // 3. Launchpad centers outer grid canvas horizontally and anchors icons at Row 1 Col 1 in a fixed CSS Grid
    await page.getByTestId('dock-launchpad').click();
    await expect(page.getByTestId('launchpad-grid')).toBeVisible();
    await page.waitForTimeout(300);
    const alignment = await page.evaluate(() => {
      const grid = document.querySelector('[data-testid="launchpad-grid"]') as HTMLElement | null;
      const searchInput = document.querySelector('[data-testid="launchpad-overlay"] input') as HTMLElement | null;
      const tiles = Array.from(document.querySelectorAll<HTMLElement>('[data-launchpad-tile-index]'));
      if (!grid || !searchInput || tiles.length === 0) return null;
      const gridRect = grid.getBoundingClientRect();
      const searchRect = searchInput.getBoundingClientRect();
      const gridCenter = gridRect.left + gridRect.width / 2;
      const viewportCenter = window.innerWidth / 2;
      const cols = Number(grid.dataset.cols || '0');
      const tileRects = tiles.map((t) => t.getBoundingClientRect());
      let maxColDrift = 0;
      if (cols > 0) {
        for (let i = cols; i < tileRects.length; i += 1) {
          const drift = Math.abs(tileRects[i]!.left - tileRects[i % cols]!.left);
          if (drift > maxColDrift) maxColDrift = drift;
        }
      }
      return {
        display: getComputedStyle(grid).display,
        gridWidth: gridRect.width,
        centerDiff: Math.abs(gridCenter - viewportCenter),
        gridTop: gridRect.top,
        searchBottom: searchRect.bottom,
        firstTileTop: tileRects[0]!.top,
        viewportHeight: window.innerHeight,
        maxColDrift,
        count: tiles.length,
      };
    });
    expect(alignment).not.toBeNull();
    expect(alignment!.display).toBe('grid');
    expect(alignment!.gridWidth).toBeLessThanOrEqual(960 + 2);
    expect(alignment!.centerDiff).toBeLessThanOrEqual(16);
    expect(alignment!.gridTop).toBeGreaterThanOrEqual(alignment!.searchBottom);
    expect(alignment!.firstTileTop - alignment!.gridTop).toBeLessThanOrEqual(16);
    expect(alignment!.gridTop).toBeLessThan(alignment!.viewportHeight * 0.45);
    expect(alignment!.maxColDrift).toBeLessThanOrEqual(2);
    await page.keyboard.press('Escape');
  });

});

interface ControlMeasurement {
  slot: string;
  label: string;
  height: number;
  width?: number;
  top?: number;
}

interface ToolbarReport {
  ariaLabel: string;
  controls: ControlMeasurement[];
  minHeight: number;
  maxHeight: number;
  spread: number;
  rowCount: number;
}

interface UnifiedGeometryReport {
  rootFontSizePx: number;
  toolbars: ToolbarReport[];
  headerActions: ControlMeasurement[];
  canvasRgb: [number, number, number];
  sidebarTokenRgb: [number, number, number];
  sidebarCompositedRgb: [number, number, number];
  headerMode: string | null;
  headerHeight: number | null;
  headerCompositedRgb: [number, number, number] | null;
  searchInputs: Array<{
    textContrast: number;
    iconContrast: number;
    placeholderContrast: number;
  }>;
}

async function measureUnifiedGeometry(page: Page): Promise<UnifiedGeometryReport> {
  return page.evaluate(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 1;
    canvas.height = 1;
    const ctx = canvas.getContext('2d')!;

    function parseCssColor(color: string): [number, number, number, number] {
      ctx.clearRect(0, 0, 1, 1);
      ctx.fillStyle = 'rgba(0, 0, 0, 0)';
      ctx.fillStyle = color;
      ctx.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
      return [r ?? 0, g ?? 0, b ?? 0, (a ?? 0) / 255];
    }

    function resolveTokenRgb(varExpr: string): [number, number, number] {
      const probe = document.createElement('span');
      probe.style.position = 'fixed';
      probe.style.visibility = 'hidden';
      probe.style.backgroundColor = varExpr;
      document.body.appendChild(probe);
      const raw = getComputedStyle(probe).backgroundColor;
      probe.remove();
      const [r, g, b] = parseCssColor(raw);
      return [r, g, b];
    }

    function compositeOver(
      fg: [number, number, number, number],
      bg: [number, number, number]
    ): [number, number, number] {
      const a = fg[3];
      return [
        Math.round(fg[0] * a + bg[0] * (1 - a)),
        Math.round(fg[1] * a + bg[1] * (1 - a)),
        Math.round(fg[2] * a + bg[2] * (1 - a)),
      ];
    }

    function relativeLuminance([r, g, b]: [number, number, number]): number {
      const toLinear = (channel: number) => {
        const s = channel / 255;
        return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
      };
      return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
    }

    function contrastRatio(a: [number, number, number], b: [number, number, number]): number {
      const l1 = relativeLuminance(a);
      const l2 = relativeLuminance(b);
      const lighter = Math.max(l1, l2);
      const darker = Math.min(l1, l2);
      return Number(((lighter + 0.05) / (darker + 0.05)).toFixed(2));
    }

    function isVisible(el: HTMLElement): boolean {
      const style = getComputedStyle(el);
      if (style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0') {
        return false;
      }
      const rect = el.getBoundingClientRect();
      return rect.width > 0 && rect.height > 0;
    }

    const rootFontSizePx = parseFloat(getComputedStyle(document.documentElement).fontSize);
    const stageEl = document.querySelector<HTMLElement>('main.macos-stage-surface') ?? document.body;
    const stageRgba = parseCssColor(getComputedStyle(stageEl).backgroundColor);
    const canvasRgb: [number, number, number] = [stageRgba[0], stageRgba[1], stageRgba[2]];

    const sidebarTokenRgb = resolveTokenRgb('var(--sidebar)');
    const sidebarEl = document.querySelector<HTMLElement>('aside.macos-sidebar-glass, aside[data-slot="sidebar"]');
    const sidebarCompositedRgb = sidebarEl
      ? compositeOver(parseCssColor(getComputedStyle(sidebarEl).backgroundColor), canvasRgb)
      : sidebarTokenRgb;

    const headerEl = document.querySelector<HTMLElement>('[data-slot="app-shell-header"]');
    const headerMode = headerEl?.getAttribute('data-header-mode') ?? null;
    const headerHeight = headerEl ? Number(headerEl.getBoundingClientRect().height.toFixed(2)) : null;
    const headerCompositedRgb = headerEl
      ? compositeOver(parseCssColor(getComputedStyle(headerEl).backgroundColor), canvasRgb)
      : null;

    const controlSelector = [
      '[data-slot="input-group"]',
      '[data-slot="select-trigger"]',
      '[data-slot="segmented-control"]',
      '[data-slot="split-button"]',
      '[data-slot="button"]',
      '[data-icon-button]',
    ].join(', ');

    const toolbars: ToolbarReport[] = [];
    for (const toolbar of document.querySelectorAll<HTMLElement>('[data-slot="page-toolbar"]')) {
      if (!isVisible(toolbar)) continue;
      const seen = new Set<HTMLElement>();
      const controls: ControlMeasurement[] = [];
      for (const el of toolbar.querySelectorAll<HTMLElement>(controlSelector)) {
        if (seen.has(el) || !isVisible(el)) continue;
        // Skip internal buttons nested inside composite controls (SplitButton, InputGroup, SegmentedControl).
        if (
          el.getAttribute('data-slot') === 'button' &&
          (el.closest('[data-slot="split-button"]') ||
            el.closest('[data-slot="input-group"]') ||
            el.closest('[data-slot="segmented-control"]'))
        ) {
          continue;
        }
        seen.add(el);
        const rect = el.getBoundingClientRect();
        controls.push({
          slot: el.hasAttribute('data-icon-button')
            ? 'icon-button'
            : (el.getAttribute('data-slot') ?? el.tagName.toLowerCase()),
          label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 32),
          height: Number(rect.height.toFixed(2)),
          width: Number(rect.width.toFixed(2)),
          top: Number(rect.top.toFixed(2)),
        });
      }
      if (controls.length > 0) {
        const heights = controls.map((c) => c.height);
        const minHeight = Math.min(...heights);
        const maxHeight = Math.max(...heights);
        const rows: number[] = [];
        for (const c of controls) {
          const cy = (c.top ?? 0) + c.height / 2;
          if (!rows.some((rowCy) => Math.abs(rowCy - cy) <= 12)) {
            rows.push(cy);
          }
        }
        toolbars.push({
          ariaLabel: toolbar.getAttribute('aria-label') ?? '',
          controls,
          minHeight,
          maxHeight,
          spread: Number((maxHeight - minHeight).toFixed(2)),
          rowCount: rows.length,
        });
      }
    }

    const headerActions: ControlMeasurement[] = [];
    for (const container of document.querySelectorAll<HTMLElement>('[data-slot="page-header"] [data-slot="page-header-actions"]')) {
      if (!isVisible(container)) continue;
      const seen = new Set<HTMLElement>();
      for (const el of container.querySelectorAll<HTMLElement>('[data-slot="split-button"], [data-slot="button"], [data-icon-button]')) {
        if (seen.has(el) || !isVisible(el)) continue;
        if (el.getAttribute('data-slot') === 'button' && el.closest('[data-slot="split-button"]')) {
          continue;
        }
        seen.add(el);
        headerActions.push({
          slot: el.hasAttribute('data-icon-button')
            ? 'icon-button'
            : (el.getAttribute('data-slot') ?? el.tagName.toLowerCase()),
          label: (el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 32),
          height: Number(el.getBoundingClientRect().height.toFixed(2)),
        });
      }
    }

    const searchInputs: UnifiedGeometryReport['searchInputs'] = [];
    for (const group of document.querySelectorAll<HTMLElement>('[data-search-input]')) {
      if (!isVisible(group)) continue;
      const bgRgb = compositeOver(parseCssColor(getComputedStyle(group).backgroundColor), canvasRgb);
      const inputEl = group.querySelector<HTMLInputElement>('input');
      const iconEl = group.querySelector<SVGElement>('svg');
      const textRgb = inputEl
        ? compositeOver(parseCssColor(getComputedStyle(inputEl).color), bgRgb)
        : canvasRgb;
      const iconRgb = iconEl
        ? compositeOver(parseCssColor(getComputedStyle(iconEl).color), bgRgb)
        : textRgb;
      const placeholderRgb = inputEl
        ? compositeOver(parseCssColor(getComputedStyle(inputEl, '::placeholder').color), bgRgb)
        : textRgb;
      searchInputs.push({
        textContrast: contrastRatio(textRgb, bgRgb),
        iconContrast: contrastRatio(iconRgb, bgRgb),
        placeholderContrast: contrastRatio(placeholderRgb, bgRgb),
      });
    }

    return {
      rootFontSizePx,
      toolbars,
      headerActions,
      canvasRgb,
      sidebarTokenRgb,
      sidebarCompositedRgb,
      headerMode,
      headerHeight,
      headerCompositedRgb,
      searchInputs,
    };
  });
}

async function isReachable(url: string): Promise<boolean> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2000);
    const res = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    return res.status < 500;
  } catch {
    return false;
  }
}

async function setThemeMode(page: Page, mode: 'light' | 'dark') {
  await page.emulateMedia({ colorScheme: mode });
  await page.waitForTimeout(150);
  // If the page is not bound to matchMedia (e.g. static fixture), synchronize class & clear stale inline tokens.
  const current = await page.evaluate(() => document.documentElement.getAttribute('data-theme'));
  if (current !== mode) {
    await page.evaluate((nextMode) => {
      const html = document.documentElement;
      for (const prop of Array.from(html.style)) {
        if (prop.startsWith('--swhi-')) html.style.removeProperty(prop);
      }
      html.classList.toggle('dark', nextMode === 'dark');
      html.setAttribute('data-theme', nextMode);
    }, mode);
    await page.waitForTimeout(150);
  }
}

test.describe('Unified SDK geometry & surface gates', () => {
  const targets = [
    {
      name: 'apps/files',
      url: process.env.FILES_APP_URL ?? 'http://127.0.0.1:5176',
      requireSearchContrast: true,
    },
    {
      name: 'apps/app-factory',
      url: process.env.FACTORY_APP_URL ?? 'http://127.0.0.1:5177',
      requireSearchContrast: true,
    },
    {
      name: 'apps/production-management',
      url: process.env.PRODUCTION_MANAGEMENT_APP_URL ?? 'http://127.0.0.1:5177',
      requireSearchContrast: false,
    },
  ] as const;

  for (const target of targets) {
    test(`${target.name}: toolbar & PageHeader height parity (36px), unified canvas/sidebar/header, and SearchInput WCAG contrast`, async ({
      page,
    }) => {
      const reachable = await isReachable(target.url);
      test.skip(!reachable, `${target.name} standalone server not running at ${target.url}`);

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(target.url, { waitUntil: 'networkidle' });
      await expect(page.locator('[data-slot="app-shell-header"]')).toBeVisible({ timeout: 15_000 });
      await setThemeMode(page, 'light');

      const light = await measureUnifiedGeometry(page);

      // 1. Standard 16px root font scale -> 36px toolbar & PageHeader action parity (±0.5px)
      expect(light.rootFontSizePx).toBeCloseTo(16, 1);
      for (const toolbar of light.toolbars) {
        expect(
          toolbar.rowCount,
          `${target.name} toolbar (${toolbar.ariaLabel}) wrapped into ${toolbar.rowCount} rows at 1440px: ${JSON.stringify(toolbar.controls)}`
        ).toBe(1);
        expect(
          toolbar.spread,
          `${target.name} toolbar (${toolbar.ariaLabel}) height mismatch: ${JSON.stringify(toolbar.controls)}`
        ).toBeLessThanOrEqual(0.5);
        for (const control of toolbar.controls) {
          expect(
            Math.abs(control.height - 36),
            `${target.name} toolbar control ${control.slot} (${control.label}) height=${control.height}px`
          ).toBeLessThanOrEqual(0.5);
          if (control.slot === 'input-group' && control.width !== undefined) {
            expect(
              control.width,
              `${target.name} toolbar SearchInput (${control.label}) crushed to ${control.width}px`
            ).toBeGreaterThanOrEqual(160);
          }
        }
      }
      for (const action of light.headerActions) {
        expect(
          Math.abs(action.height - 36),
          `${target.name} PageHeader action ${action.slot} (${action.label}) height=${action.height}px`
        ).toBeLessThanOrEqual(0.5);
      }

      // 2. Unified Light canvas (#ffffff), macOS neutral sidebar (#f5f5f7), and docked 56px frosted-white header
      expect(light.canvasRgb).toEqual([255, 255, 255]);
      expect(light.sidebarTokenRgb).toEqual([245, 245, 247]);
      expect(light.headerMode).toBe('docked');
      expect(light.headerHeight).not.toBeNull();
      expect(Math.abs((light.headerHeight ?? 0) - 56)).toBeLessThanOrEqual(0.5);
      expect(light.headerCompositedRgb).toEqual([255, 255, 255]);

      // 3. Light mode SearchInput WCAG AA contrast (>= 4.5:1)
      if (target.requireSearchContrast && light.searchInputs.length > 0) {
        for (const search of light.searchInputs) {
          expect(search.textContrast, `${target.name} light SearchInput text contrast`).toBeGreaterThanOrEqual(4.5);
          expect(search.iconContrast, `${target.name} light SearchInput icon contrast`).toBeGreaterThanOrEqual(4.5);
        }
      }

      // 4. Unified Dark neutral charcoal canvas (#1c1c1e) and sidebar (#232325) + Dark SearchInput contrast
      await setThemeMode(page, 'dark');
      const dark = await measureUnifiedGeometry(page);
      expect(dark.canvasRgb).toEqual([28, 28, 30]);
      expect(dark.sidebarTokenRgb).toEqual([35, 35, 37]);
      if (target.requireSearchContrast && dark.searchInputs.length > 0) {
        for (const search of dark.searchInputs) {
          expect(search.textContrast, `${target.name} dark SearchInput text contrast`).toBeGreaterThanOrEqual(4.5);
          expect(search.iconContrast, `${target.name} dark SearchInput icon contrast`).toBeGreaterThanOrEqual(4.5);
        }
      }
    });

    test(`${target.name}: sidebar collapse/expand icon stability (<=1.5px), 180deg chevron, rapid double-toggle & dual-source reduced motion`, async ({
      page,
    }) => {
      const reachable = await isReachable(target.url);
      test.skip(!reachable, `${target.name} standalone server not running at ${target.url}`);

      const consoleErrors: string[] = [];
      const pageErrors: string[] = [];
      page.on('console', (msg) => {
        if (msg.type() === 'error') consoleErrors.push(msg.text());
      });
      page.on('pageerror', (err) => pageErrors.push(String(err)));

      await page.setViewportSize({ width: 1440, height: 900 });
      await page.goto(target.url, { waitUntil: 'networkidle' });
      const toggle = page.locator('[data-slot="app-shell-sidebar-toggle"]');
      await expect(toggle).toBeVisible({ timeout: 15_000 });

      const readSidebarSnapshot = () =>
        page.evaluate(() => {
          const sidebar = document.querySelector<HTMLElement>('aside[data-slot="sidebar"]');
          const toggleBtn = document.querySelector<HTMLElement>('[data-slot="app-shell-sidebar-toggle"]');
          const chevron = toggleBtn?.querySelector<SVGElement>('svg');
          const icons = Array.from(
            document.querySelectorAll<HTMLElement>('aside[data-slot="sidebar"] [data-slot="app-shell-nav-item"]')
          )
            .filter((el) => {
              const style = getComputedStyle(el);
              const rect = el.getBoundingClientRect();
              return style.display !== 'none' && style.visibility !== 'hidden' && rect.width > 0 && rect.height > 0;
            })
            .map((item, idx) => {
              const svg = item.querySelector<SVGElement>('svg');
              const rect = svg ? svg.getBoundingClientRect() : item.getBoundingClientRect();
              return {
                idx,
                testId: item.getAttribute('data-testid') ?? `nav-${idx}`,
                x: Number(rect.left.toFixed(2)),
                y: Number(rect.top.toFixed(2)),
              };
            });
          return {
            width: sidebar ? Number(sidebar.getBoundingClientRect().width.toFixed(2)) : 0,
            expanded: toggleBtn?.getAttribute('aria-expanded'),
            chevronRotate: chevron ? getComputedStyle(chevron).rotate : '',
            chevronTransform: chevron ? getComputedStyle(chevron).transform : '',
            chevronHasRotate180: chevron ? chevron.classList.contains('rotate-180') : false,
            icons,
          };
        });

      // Ensure starting from expanded state
      const initial = await readSidebarSnapshot();
      if (initial.expanded === 'false') {
        await toggle.click();
        await page.waitForTimeout(380);
      }

      const expandedSnap = await readSidebarSnapshot();
      expect(expandedSnap.expanded).toBe('true');
      expect(expandedSnap.width).toBeGreaterThanOrEqual(238);
      expect(expandedSnap.width).toBeLessThanOrEqual(242);
      expect(expandedSnap.icons.length).toBeGreaterThan(0);

      // Collapse and verify <=1.5px horizontal & vertical icon shift + 180deg chevron rotation
      await toggle.click();
      await page.waitForTimeout(380);
      const collapsedSnap = await readSidebarSnapshot();
      expect(collapsedSnap.expanded).toBe('false');
      expect(collapsedSnap.width).toBeGreaterThanOrEqual(62);
      expect(collapsedSnap.width).toBeLessThanOrEqual(66);
      expect(collapsedSnap.chevronHasRotate180).toBe(true);
      expect(
        collapsedSnap.chevronRotate === '180deg' ||
          /matrix\(-1,\s*0,\s*0,\s*-1,\s*0,\s*0\)/.test(collapsedSnap.chevronTransform),
        `expected 180deg chevron rotation, got rotate=${collapsedSnap.chevronRotate} transform=${collapsedSnap.chevronTransform}`
      ).toBe(true);
      expect(collapsedSnap.icons.length).toBe(expandedSnap.icons.length);

      for (let i = 0; i < expandedSnap.icons.length; i += 1) {
        const before = expandedSnap.icons[i]!;
        const after = collapsedSnap.icons[i]!;
        expect(
          Math.abs(after.x - before.x),
          `${target.name} icon ${before.testId} horizontal shift (${before.x} -> ${after.x})`
        ).toBeLessThanOrEqual(1.5);
        expect(
          Math.abs(after.y - before.y),
          `${target.name} icon ${before.testId} vertical shift (${before.y} -> ${after.y})`
        ).toBeLessThanOrEqual(1.5);
      }

      // Rapid double-toggle interruptibility: click expand then collapse 60ms later -> settles cleanly at collapsed
      await toggle.click();
      await page.waitForTimeout(60);
      await toggle.click();
      await page.waitForTimeout(420);
      const recoveredSnap = await readSidebarSnapshot();
      expect(recoveredSnap.expanded).toBe('false');
      expect(recoveredSnap.width).toBeGreaterThanOrEqual(62);
      expect(recoveredSnap.width).toBeLessThanOrEqual(66);

      // Dual-source reduced motion check: OS prefers-reduced-motion AND document.documentElement.dataset.reduceMotion
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await page.waitForTimeout(50);
      await toggle.click();
      await page.waitForTimeout(120);
      const osReducedExpanded = await readSidebarSnapshot();
      expect(osReducedExpanded.expanded).toBe('true');
      expect(osReducedExpanded.width).toBeGreaterThanOrEqual(238);
      await page.emulateMedia({ reducedMotion: 'no-preference' });
      // Allow standalone matchMedia listeners to flush before explicitly enabling document-level reduced motion.
      await page.waitForTimeout(80);

      await page.evaluate(() => {
        document.documentElement.dataset.reduceMotion = 'true';
      });
      await expect(page.locator('html')).toHaveAttribute('data-reduce-motion', 'true');
      await toggle.click();
      await page.waitForTimeout(120);
      const dataAttrReducedCollapsed = await readSidebarSnapshot();
      expect(dataAttrReducedCollapsed.expanded).toBe('false');
      expect(dataAttrReducedCollapsed.width).toBeGreaterThanOrEqual(62);
      expect(dataAttrReducedCollapsed.width).toBeLessThanOrEqual(66);
      await page.evaluate(() => {
        delete document.documentElement.dataset.reduceMotion;
      });
      await toggle.click();
      await page.waitForTimeout(380);

      expect(consoleErrors).toEqual([]);
      expect(pageErrors).toEqual([]);
    });
  }
});
