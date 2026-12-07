#!/usr/bin/env node
/**
 * Reproducible real-browser performance & integration baseline for SWHI System + S01 (Phase 2.1).
 * Measures real Chromium CDP metrics (JS Heap, DOM nodes, cold start, Active/Idle/Unloaded reclamation,
 * repeated open/close cycle) and verifies ADR-011 Launch Ticket auth, P0-01 server-side paginated projects API,
 * and ADR-012 Provider Gateway widgets/todos while S01 is closed.
 *
 * Usage:
 *   SWHI_SYSTEM_URL=http://<host>:3080 SWHI_TEST_LOGIN=admin SWHI_TEST_PASSWORD=... node scripts/perf-s01-baseline.mjs
 */
import { chromium } from '@playwright/test';

const SYSTEM_URL = (process.env.SWHI_SYSTEM_URL || '').replace(/\/+$/, '');
const LOGIN = process.env.SWHI_TEST_LOGIN || 'admin';
const PASSWORD = process.env.SWHI_TEST_PASSWORD || '';

if (!SYSTEM_URL || !PASSWORD) {
  console.error('Usage: SWHI_SYSTEM_URL=http://<host>:3080 SWHI_TEST_PASSWORD=<pwd> node scripts/perf-s01-baseline.mjs');
  process.exit(1);
}

async function sampleHostMetrics(cdp, page) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  const iframeCount = await page.locator('iframe').count();
  return {
    jsHeapUsedMB: Number(((map.JSHeapUsedSize ?? 0) / (1024 * 1024)).toFixed(2)),
    jsHeapTotalMB: Number(((map.JSHeapTotalSize ?? 0) / (1024 * 1024)).toFixed(2)),
    domNodes: Math.round(map.Nodes ?? 0),
    documents: Math.round(map.Documents ?? 0),
    iframeCount,
  };
}

async function main() {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1512, height: 920 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const consoleErrors = [];
  const pageErrors = [];
  const s01ApiCalls = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes(':3082/api/v1/')) {
      s01ApiCalls.push({ url: url.replace(/^https?:\/\/[^/]+/, ''), status: res.status() });
    }
  });

  // 1. Login & measure empty desktop baseline
  await page.goto(SYSTEM_URL, { waitUntil: 'networkidle' });
  await page.locator('input[type="text"], input[name="login"]').first().fill(LOGIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1500);

  // Close any open window to get pure empty desktop baseline
  const existingClose = page.locator('[data-testid^="window-close-"]');
  while ((await existingClose.count()) > 0) {
    await existingClose.first().click();
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(600);
  const emptyDesktop = await sampleHostMetrics(cdp, page);

  // 2. Verify ADR-012 Remote Provider Gateway (Widget + Todos) WHILE S01 IS CLOSED!
  const providerCheck = await page.evaluate(async () => {
    const [widgetRes, todoRes] = await Promise.all([
      fetch('/api/v1/me/widgets/s01.production.summary/data', { credentials: 'include' }),
      fetch('/api/v1/me/todos?status=open', { credentials: 'include' }),
    ]);
    const widget = widgetRes.ok ? await widgetRes.json() : { errorStatus: widgetRes.status };
    const todos = todoRes.ok ? await todoRes.json() : { errorStatus: todoRes.status };
    return { widgetStatus: widgetRes.status, widget, todoStatus: todoRes.status, todos };
  });

  // 3. Cold-launch S01 & measure cold start + Launch Ticket BFF Auth (ADR-011)
  await page.getByRole('button', { name: /启动台|Launchpad|应用启动器/ }).first().click();
  await page.waitForTimeout(350);
  const tStart = Date.now();
  await page.getByText('生产项目管理').first().click();

  const iframeEl = page.locator('iframe[src*=":3082"]').first();
  await iframeEl.waitFor({ state: 'visible', timeout: 15000 });
  const frame = page.frameLocator('iframe[src*=":3082"]').first();
  await frame.getByTestId('s01-system-connected').waitFor({ state: 'visible', timeout: 15000 });
  const coldStartSdkMs = Date.now() - tStart;

  // Wait for real Launch Ticket BFF auth badge ("SWHI 统一认证")
  await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
  const coldStartBffAuthMs = Date.now() - tStart;
  await page.waitForTimeout(500);
  const s01ActiveWorkbench = await sampleHostMetrics(cdp, page);

  // 4. Navigate to Projects -> verify P0-01 real paginated SQL API call
  const tProjects = Date.now();
  await frame.getByRole('link', { name: '全部项目' }).first().click();
  await frame.getByText('23 个授权项目').waitFor({ state: 'visible', timeout: 10000 });
  await page.waitForTimeout(600);
  const projectsNavMs = Date.now() - tProjects;
  const s01ActiveProjects = await sampleHostMetrics(cdp, page);

  // 5. Minimize S01 -> Idle state
  await page.getByTestId('window-minimize-s01.production').click();
  await page.waitForTimeout(500);
  const s01IdleMinimized = await sampleHostMetrics(cdp, page);

  // 6. Unload S01 via Dock right-click -> "挂起释放内存" -> verify iframe DOM removed & memory reclaimed
  const dockTile = page.getByTestId('dock-app-s01.production');
  await dockTile.click({ button: 'right' });
  await page.getByTestId('dock-suspend-s01.production').click();
  await page.waitForTimeout(600);
  const s01Unloaded = await sampleHostMetrics(cdp, page);

  // 7. Restore S01 from Unloaded -> verify clean remount directly to /projects & re-auth via cookie
  const tRestore = Date.now();
  await dockTile.click();
  await iframeEl.waitFor({ state: 'visible', timeout: 15000 });
  await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
  await page.waitForTimeout(500);
  const restoreFromUnloadMs = Date.now() - tRestore;
  const s01Restored = await sampleHostMetrics(cdp, page);

  // 8. Repeated open/close cycle (3 rounds) leak check
  const cycleHeaps = [];
  for (let i = 0; i < 3; i++) {
    await page.getByTestId('window-close-s01.production').click();
    await page.waitForTimeout(450);
    await page.getByRole('button', { name: /启动台|Launchpad|应用启动器/ }).first().click();
    await page.waitForTimeout(300);
    await page.getByText('生产项目管理').first().click();
    await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
    await page.waitForTimeout(400);
    cycleHeaps.push((await sampleHostMetrics(cdp, page)).jsHeapUsedMB);
  }

  // Leave desktop tidy
  await page.getByTestId('window-close-s01.production').click();
  await page.waitForTimeout(400);

  const report = {
    measuredAt: new Date().toISOString(),
    timingsMs: {
      coldStartSdkMs,
      coldStartBffAuthMs,
      projectsNavMs,
      restoreFromUnloadMs,
    },
    metrics: {
      emptyDesktop,
      s01ActiveWorkbench,
      s01ActiveProjects,
      s01IdleMinimized,
      s01Unloaded,
      s01Restored,
      repeatedOpenCloseHeapsMB: cycleHeaps,
    },
    verifications: {
      adr012WidgetWhileS01Closed: {
        status: providerCheck.widgetStatus,
        value: providerCheck.widget?.data?.value ?? null,
        delta: providerCheck.widget?.data?.delta ?? null,
      },
      adr012TodosWhileS01Closed: {
        status: providerCheck.todoStatus,
        itemCount: Array.isArray(providerCheck.todos?.items) ? providerCheck.todos.items.length : 0,
        providers: providerCheck.todos?.providers ?? [],
      },
      adr011AndP001ApiCalls: s01ApiCalls,
      unloadedIframeCount: s01Unloaded.iframeCount,
      consoleErrors,
      pageErrors,
    },
  };

  console.log(JSON.stringify(report, null, 2));

  const hasProjectsCall = s01ApiCalls.some((c) => c.url.startsWith('/api/v1/projects') && c.status === 200);
  const hasRedeemOrMe = s01ApiCalls.some(
    (c) => (c.url === '/api/v1/auth/redeem-ticket' || c.url === '/api/v1/auth/me') && c.status === 200
  );

  await browser.close();

  if (
    providerCheck.widgetStatus !== 200 ||
    providerCheck.todoStatus !== 200 ||
    !hasProjectsCall ||
    !hasRedeemOrMe ||
    s01Unloaded.iframeCount !== 0 ||
    consoleErrors.length > 0 ||
    pageErrors.length > 0
  ) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
