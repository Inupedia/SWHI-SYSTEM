#!/usr/bin/env node
/**
 * Reproducible real-browser performance & integration baseline for InupediaOS / SWHI System + Production Management.
 * Measures:
 *  - Multi-round P50/P95 cold start & unload-restore timings
 *  - Real OS Chromium process-tree RSS memory (Browser + Host Renderer + Production Management OOPIF) via `ps`
 *  - Host CDP JS Heap & DOM nodes
 *  - Idle CPU% snapshot across the Chromium process tree
 *  - 15-round repeated open/close memory leak check (both JS Heap and OS RSS)
 *  - ADR-011 Launch Ticket auth + forceVerify, Fix 2 real server DTO (`data-list-source="api"`),
 *    and ADR-012 Provider Gateway widgets/todos while Production Management is closed.
 *
 * Usage:
 *   SWHI_SYSTEM_URL=http://<host>:3080 SWHI_TEST_LOGIN=admin SWHI_TEST_PASSWORD=... node scripts/perf-production-management-baseline.mjs
 */
import { execFileSync } from 'node:child_process';
import { chromium } from '@playwright/test';

const SYSTEM_URL = (process.env.SWHI_SYSTEM_URL || '').replace(/\/+$/, '');
const LOGIN = process.env.SWHI_TEST_LOGIN || 'admin';
const PASSWORD = process.env.SWHI_TEST_PASSWORD || '';
const PERF_ROUNDS = Math.max(3, Number(process.env.PERF_ROUNDS || 5));
const LEAK_CYCLES = Math.max(15, Number(process.env.LEAK_CYCLES || 15));

if (!SYSTEM_URL || !PASSWORD) {
  console.error('Usage: SWHI_SYSTEM_URL=http://<host>:3080 SWHI_TEST_PASSWORD=<pwd> node scripts/perf-production-management-baseline.mjs');
  process.exit(1);
}

function percentile(values, p) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((p / 100) * sorted.length) - 1));
  return sorted[idx];
}

function sampleChromiumProcessTree(runTag) {
  if (!runTag) return { processCount: 0, totalRssMB: 0, totalCpuPercent: 0 };
  try {
    const raw = execFileSync('ps', ['-axo', 'pid=,ppid=,rss=,pcpu=,command='], { encoding: 'utf8' });
    const rows = raw
      .split('\n')
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const match = line.match(/^(\d+)\s+(\d+)\s+(\d+)\s+([\d.]+)\s+(.*)$/);
        if (!match) return null;
        return {
          pid: Number(match[1]),
          ppid: Number(match[2]),
          rssKB: Number(match[3]) || 0,
          pcpu: Number(match[4]) || 0,
          command: match[5] || '',
        };
      })
      .filter(Boolean);

    const tree = new Set();
    for (const r of rows) {
      if (r.command.includes(runTag)) {
        tree.add(r.pid);
      }
    }
    let grew = true;
    while (grew) {
      grew = false;
      for (const r of rows) {
        if (!tree.has(r.pid) && tree.has(r.ppid)) {
          tree.add(r.pid);
          grew = true;
        }
      }
    }

    let rssKB = 0;
    let pcpu = 0;
    let count = 0;
    for (const r of rows) {
      if (tree.has(r.pid)) {
        rssKB += r.rssKB;
        pcpu += r.pcpu;
        count += 1;
      }
    }
    return {
      processCount: count,
      totalRssMB: Number((rssKB / 1024).toFixed(2)),
      totalCpuPercent: Number(pcpu.toFixed(1)),
    };
  } catch {
    return { processCount: 0, totalRssMB: 0, totalCpuPercent: 0 };
  }
}

async function sampleHostMetrics(cdp, page, runTag) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  const map = Object.fromEntries(metrics.map((m) => [m.name, m.value]));
  const iframeCount = await page.locator('iframe').count();
  const proc = sampleChromiumProcessTree(runTag);
  return {
    jsHeapUsedMB: Number(((map.JSHeapUsedSize ?? 0) / (1024 * 1024)).toFixed(2)),
    jsHeapTotalMB: Number(((map.JSHeapTotalSize ?? 0) / (1024 * 1024)).toFixed(2)),
    domNodes: Math.round(map.Nodes ?? 0),
    documents: Math.round(map.Documents ?? 0),
    iframeCount,
    chromiumProcessCount: proc.processCount,
    chromiumTotalRssMB: proc.totalRssMB,
    chromiumCpuPercent: proc.totalCpuPercent,
  };
}

async function main() {
  const browserPid = `--swhi-perf-run=${process.pid}-${Date.now()}`;
  const browser = await chromium.launch({ headless: true, args: [browserPid] });
  const context = await browser.newContext({ viewport: { width: 1512, height: 920 } });
  const page = await context.newPage();
  const cdp = await context.newCDPSession(page);
  await cdp.send('Performance.enable');

  const consoleErrors = [];
  const pageErrors = [];
  const productionApiCalls = [];
  page.on('console', (m) => {
    if (m.type() === 'error') consoleErrors.push(m.text());
  });
  page.on('pageerror', (e) => pageErrors.push(String(e)));
  page.on('response', (res) => {
    const url = res.url();
    if (url.includes(':3082/api/v1/')) {
      productionApiCalls.push({ url: url.replace(/^https?:\/\/[^/]+/, ''), status: res.status() });
    }
  });

  // 1. Login & measure empty desktop baseline + verify InupediaOS branding
  await page.goto(SYSTEM_URL, { waitUntil: 'networkidle' });
  const pageTitle = await page.title();
  const hasFaviconLink = await page.locator('link[rel="icon"][href="/favicon.svg"]').count();
  await page.locator('input[type="text"], input[name="login"]').first().fill(LOGIN);
  await page.locator('input[type="password"]').fill(PASSWORD);
  await page.locator('button[type="submit"]').click();
  await page.waitForTimeout(1500);

  const hasInupediaMenu = await page.getByRole('button', { name: /InupediaOS/ }).count();

  const existingClose = page.locator('[data-testid^="window-close-"]');
  while ((await existingClose.count()) > 0) {
    await existingClose.first().click();
    await page.waitForTimeout(300);
  }
  await page.waitForTimeout(800);
  const emptyDesktop = await sampleHostMetrics(cdp, page, browserPid);

  // 2. Verify ADR-012 Remote Provider Gateway (Widget + Todos) WHILE PRODUCTION MANAGEMENT IS CLOSED
  const providerCheck = await page.evaluate(async () => {
    const [widgetRes, todoRes] = await Promise.all([
      fetch('/api/v1/me/widgets/production.management.summary/data', { credentials: 'include' }),
      fetch('/api/v1/me/todos?status=open', { credentials: 'include' }),
    ]);
    const widget = widgetRes.ok ? await widgetRes.json() : { errorStatus: widgetRes.status };
    const todos = todoRes.ok ? await todoRes.json() : { errorStatus: todoRes.status };
    return { widgetStatus: widgetRes.status, widget, todoStatus: todoRes.status, todos };
  });

  const iframeEl = page.locator('iframe[src*=":3082"]').first();
  const frame = page.frameLocator('iframe[src*=":3082"]').first();

  // 3. Multi-round Cold Start & Restore measurements (P50 / P95)
  const coldStartSdkSamples = [];
  const coldStartBffAuthSamples = [];
  const restoreFromUnloadSamples = [];
  let projectsNavMs = 0;
  let projectsListSource = null;
  let pmActiveWorkbench = null;
  let pmActiveProjects = null;
  let pmIdleMinimized = null;
  let pmUnloaded = null;
  let pmRestored = null;

  for (let round = 0; round < PERF_ROUNDS; round++) {
    await page.getByRole('button', { name: /启动台|Launchpad|应用启动器/ }).first().click();
    await page.waitForTimeout(300);
    const tStart = Date.now();
    await page.getByText('生产项目管理').first().click();

    await iframeEl.waitFor({ state: 'visible', timeout: 15000 });
    await frame.getByTestId('production-management-system-connected').waitFor({ state: 'visible', timeout: 15000 });
    coldStartSdkSamples.push(Date.now() - tStart);

    await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
    coldStartBffAuthSamples.push(Date.now() - tStart);

    if (round === 0) {
      await page.waitForTimeout(600);
      pmActiveWorkbench = await sampleHostMetrics(cdp, page, browserPid);

      const tProjects = Date.now();
      await frame.getByRole('link', { name: '全部项目' }).first().click();
      await frame.getByText('23 个授权项目').waitFor({ state: 'visible', timeout: 10000 });
      await page.waitForTimeout(600);
      projectsNavMs = Date.now() - tProjects;
      projectsListSource = await frame
        .locator('section[aria-label="项目浏览与筛选"]')
        .getAttribute('data-list-source');
      pmActiveProjects = await sampleHostMetrics(cdp, page, browserPid);

      // Minimize -> Idle state (wait 2s for idle CPU settle)
      await page.getByTestId('window-minimize-production.management').click();
      await page.waitForTimeout(2000);
      pmIdleMinimized = await sampleHostMetrics(cdp, page, browserPid);

      // Unload via Dock right-click -> "挂起释放内存"
      const dockTile = page.getByTestId('dock-app-production.management');
      await dockTile.click({ button: 'right' });
      await page.getByTestId('dock-suspend-production.management').click();
      await page.waitForTimeout(1000);
      pmUnloaded = await sampleHostMetrics(cdp, page, browserPid);

      // Restore from Unloaded
      const tRestore = Date.now();
      await dockTile.click();
      await iframeEl.waitFor({ state: 'visible', timeout: 15000 });
      await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
      restoreFromUnloadSamples.push(Date.now() - tRestore);
      await page.waitForTimeout(600);
      pmRestored = await sampleHostMetrics(cdp, page, browserPid);
    } else {
      // Measure unload-restore on rounds 1..N-1 too
      const dockTile = page.getByTestId('dock-app-production.management');
      await dockTile.click({ button: 'right' });
      await page.getByTestId('dock-suspend-production.management').click();
      await page.waitForTimeout(500);
      const tRestore = Date.now();
      await dockTile.click();
      await iframeEl.waitFor({ state: 'visible', timeout: 15000 });
      await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
      restoreFromUnloadSamples.push(Date.now() - tRestore);
    }

    await page.getByTestId('window-close-production.management').click();
    await page.waitForTimeout(450);
  }

  // 4. 15-round repeated open/close memory leak check (Host JS Heap + OS Chromium RSS)
  const leakCheckpoints = [];
  for (let i = 1; i <= LEAK_CYCLES; i++) {
    await page.getByRole('button', { name: /启动台|Launchpad|应用启动器/ }).first().click();
    await page.waitForTimeout(220);
    await page.getByText('生产项目管理').first().click();
    await frame.getByText('SWHI 统一认证').waitFor({ state: 'visible', timeout: 15000 });
    if (i === 1 || i === 5 || i === 10 || i === LEAK_CYCLES) {
      await page.waitForTimeout(350);
      const openSnap = await sampleHostMetrics(cdp, page, browserPid);
      await page.getByTestId('window-close-production.management').click();
      await page.waitForTimeout(450);
      const closedSnap = await sampleHostMetrics(cdp, page, browserPid);
      leakCheckpoints.push({
        cycle: i,
        openJsHeapMB: openSnap.jsHeapUsedMB,
        openChromiumRssMB: openSnap.chromiumTotalRssMB,
        closedJsHeapMB: closedSnap.jsHeapUsedMB,
        closedChromiumRssMB: closedSnap.chromiumTotalRssMB,
      });
    } else {
      await page.getByTestId('window-close-production.management').click();
      await page.waitForTimeout(250);
    }
  }

  const report = {
    measuredAt: new Date().toISOString(),
    config: { perfRounds: PERF_ROUNDS, leakCycles: LEAK_CYCLES },
    timingsMs: {
      coldStartSdk: {
        samples: coldStartSdkSamples,
        p50: percentile(coldStartSdkSamples, 50),
        p95: percentile(coldStartSdkSamples, 95),
      },
      coldStartBffAuth: {
        samples: coldStartBffAuthSamples,
        p50: percentile(coldStartBffAuthSamples, 50),
        p95: percentile(coldStartBffAuthSamples, 95),
      },
      restoreFromUnload: {
        samples: restoreFromUnloadSamples,
        p50: percentile(restoreFromUnloadSamples, 50),
        p95: percentile(restoreFromUnloadSamples, 95),
      },
      projectsNavMs,
    },
    metrics: {
      emptyDesktop,
      pmActiveWorkbench,
      pmActiveProjects,
      pmIdleMinimized,
      pmUnloaded,
      pmRestored,
      leakCheckpoints,
    },
    verifications: {
      pageTitle,
      hasFaviconLink: hasFaviconLink > 0,
      hasInupediaMenu: hasInupediaMenu > 0,
      projectsListSource,
      adr012WidgetWhilePmClosed: {
        status: providerCheck.widgetStatus,
        value: providerCheck.widget?.data?.value ?? null,
        delta: providerCheck.widget?.data?.delta ?? null,
      },
      adr012TodosWhilePmClosed: {
        status: providerCheck.todoStatus,
        itemCount: Array.isArray(providerCheck.todos?.items) ? providerCheck.todos.items.length : 0,
        providers: providerCheck.todos?.providers ?? [],
      },
      adr011AndP001ApiCallCount: productionApiCalls.length,
      sampleApiCalls: productionApiCalls.slice(0, 10),
      unloadedIframeCount: pmUnloaded?.iframeCount ?? -1,
      consoleErrors,
      pageErrors,
    },
  };

  console.log(JSON.stringify(report, null, 2));

  const hasProjectsCall = productionApiCalls.some((c) => c.url.startsWith('/api/v1/projects') && c.status === 200);
  const hasRedeemOrMe = productionApiCalls.some(
    (c) => (c.url.startsWith('/api/v1/auth/redeem-ticket') || c.url.startsWith('/api/v1/auth/me')) && c.status === 200
  );

  await browser.close();

  if (
    providerCheck.widgetStatus !== 200 ||
    providerCheck.todoStatus !== 200 ||
    !hasProjectsCall ||
    !hasRedeemOrMe ||
    projectsListSource !== 'api' ||
    !report.verifications.hasFaviconLink ||
    !report.verifications.hasInupediaMenu ||
    (pmUnloaded?.iframeCount ?? -1) !== 0 ||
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
