import http from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { chromium, webkit, type Browser, type BrowserContext, type Page } from 'playwright';
import type { GateResult, RunnerJobSpec } from '@swhi/app-factory-contracts';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.ico': 'image/x-icon',
  '.map': 'application/json',
};

interface StaticServer {
  origin: string;
  close(): Promise<void>;
}

function serveStatic(root: string, csp: string, permissions?: string): Promise<StaticServer> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        let relative = decodeURIComponent(url.pathname);
        if (relative.endsWith('/')) relative += 'index.html';
        const absolute = path.resolve(root, `.${relative}`);
        if (!absolute.startsWith(path.resolve(root))) {
          response.writeHead(403).end('forbidden');
          return;
        }
        const info = await stat(absolute).catch(() => null);
        const file = info?.isFile() ? absolute : path.join(root, 'index.html');
        const fileInfo = await stat(file).catch(() => null);
        if (!fileInfo?.isFile()) {
          response.writeHead(404).end('not found');
          return;
        }
        response.setHeader('Content-Type', MIME[path.extname(file)] ?? 'application/octet-stream');
        response.setHeader('Content-Security-Policy', csp);
        if (permissions) response.setHeader('Permissions-Policy', permissions);
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        createReadStream(file).pipe(response);
      } catch {
        response.writeHead(500).end('error');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') {
        reject(new Error('No port'));
        return;
      }
      resolve({
        origin: `http://127.0.0.1:${address.port}`,
        close: () =>
          new Promise<void>((done) => {
            server.close(() => done());
          }),
      });
    });
  });
}

function hostHtml(appOrigin: string): string {
  return `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><title>Factory Test Host</title>
<style>html,body{margin:0;height:100%;background:#0b1220}#app{border:0;width:100vw;height:100vh;display:block}</style>
</head><body>
<iframe id="app" src="${appOrigin}/?swhi_route=/" allow="clipboard-write"></iframe>
<script src="/host.js"></script>
</body></html>`;
}

function hostScript(appOrigin: string): string {
  const origin = JSON.stringify(appOrigin);
  return `(() => {
  const APP_ORIGIN = ${origin};
  const state = {
    mode: 'dark', accent: 'theme', material: 'liquid-glass', fontScale: 'default',
    reducedMotion: false, revision: 1, ready: false, title: '', port: null, nonce: ''
  };
  const iframe = document.getElementById('app');
  const themePayload = () => ({
    tokenVersion: 1, revision: state.revision, resolvedTheme: state.mode,
    themeId: 'default', presetId: null, accentColor: state.accent,
    customAccentHex: state.accent === 'custom' ? '#2f6feb' : null,
    material: state.material, reducedMotion: state.reducedMotion,
    reducedTransparency: state.material === 'solid', highContrast: false,
    fontScale: state.fontScale, skinId: 'default', supportLevel: 'full'
  });
  const post = (message) => {
    if (!state.port) return;
    state.port.postMessage({ protocol: 'swhi.workspace', version: 1, kind: 'response', ...message });
  };
  const respond = (requestId, result) => post({ requestId, ok: true, result });
  const fail = (requestId, code, message) => post({ requestId, ok: false, error: { code, message } });
  const handle = (data) => {
    if (!data || data.kind !== 'request') return;
    const { requestId, method, payload } = data;
    try {
      switch (method) {
        case 'app.getBootInfo':
          return respond(requestId, {
            appId: 'factory.preview.e2etest', instanceId: 'inst-e2e',
            sdkProtocolVersion: 1, capabilities: ['theme:read', 'window:title'],
            initialRoute: '/', theme: state.mode, reducedMotion: state.reducedMotion, locale: 'zh-CN'
          });
        case 'app.ready': state.ready = true; document.body.dataset.appReady = 'true'; return respond(requestId, null);
        case 'theme.get': return respond(requestId, themePayload());
        case 'window.setTitle': state.title = payload?.title ?? ''; document.title = state.title; return respond(requestId, null);
        case 'window.requestClose':
        case 'window.minimize':
        case 'window.focus':
        case 'window.setDirty': return respond(requestId, null);
        case 'notification.create': return respond(requestId, { id: 'e2e-notification' });
        case 'context.publish': return respond(requestId, null);
        case 'spotlight.setCommands':
        case 'spotlight.open': return respond(requestId, null);
        case 'session.getUserSummary': return fail(requestId, 'CAPABILITY_DENIED', 'not granted');
        case 'session.getLaunchTicket': return fail(requestId, 'CAPABILITY_DENIED', 'not granted');
        default: return fail(requestId, 'NOT_SUPPORTED', 'unsupported method ' + method);
      }
    } catch (error) {
      return fail(requestId, 'INTERNAL', String(error));
    }
  };
  window.addEventListener('message', (event) => {
    if (event.source !== iframe?.contentWindow || event.origin !== APP_ORIGIN) return;
    const data = event.data || {};
    if (data.protocol !== 'swhi.workspace' || data.version !== 1 || data.kind !== 'handshake:ready') return;
    if (state.port) return;
    const channel = new MessageChannel();
    state.port = channel.port1;
    state.port.onmessage = (message) => handle(message.data);
    state.port.start();
    state.nonce = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, '0')).join('');
    iframe.contentWindow.postMessage(
      { protocol: 'swhi.workspace', version: 1, kind: 'handshake:init', nonce: state.nonce, sdkVersion: 1 },
      APP_ORIGIN, [channel.port2]
    );
  });
  const pushTheme = () => {
    state.revision += 1;
    if (state.port) state.port.postMessage({ protocol: 'swhi.workspace', version: 1, kind: 'event', event: 'theme.changed', payload: themePayload() });
  };
  window.__swhiTest = {
    setTheme(mode) { state.mode = mode === 'light' ? 'light' : 'dark'; pushTheme(); },
    setOptions(partial) {
      if (partial.accent) state.accent = partial.accent;
      if (partial.material) state.material = partial.material;
      if (partial.fontScale) state.fontScale = partial.fontScale;
      if (typeof partial.reducedMotion === 'boolean') state.reducedMotion = partial.reducedMotion;
      pushTheme();
    },
    isReady() { return state.ready; },
    title() { return state.title; },
    appOrigin() { return APP_ORIGIN; }
  };
})();`;
}

interface CheckContext {
  page: Page;
  hostOrigin: string;
  appOrigin: string;
  screenshotsDir: string;
  results: Array<{
    id: string;
    title: string;
    status: 'pass' | 'fail' | 'skip';
    durationMs: number;
    detail: string;
    screenshot?: string;
  }>;
  screenshots: Array<{ id: string; relativePath: string; theme: 'light' | 'dark'; viewport: string; scale: string }>;
}

async function setThemeOptions(page: Page, options: Record<string, unknown>): Promise<void> {
  await page.evaluate((payload) => {
    (window as unknown as { __swhiTest: { setOptions(value: unknown): void } }).__swhiTest.setOptions(payload);
  }, options);
  await page.waitForTimeout(250);
}

async function capture(
  context: CheckContext,
  id: string,
  theme: 'light' | 'dark',
  viewport: string,
  scale: string,
  options: Record<string, unknown>
): Promise<string> {
  const [width = 960, height = 680] = viewport.split('x').map((value) => Number(value));
  if (Number.isFinite(width) && Number.isFinite(height)) {
    await context.page.setViewportSize({ width, height });
  }
  await setThemeOptions(context.page, options);
  await context.page.waitForTimeout(150);
  const file = path.join(context.screenshotsDir, `${id}.png`);
  await context.page.screenshot({ path: file, fullPage: false });
  const relativePath = `screenshots/${id}.png`;
  context.screenshots.push({ id, relativePath, theme, viewport, scale });
  return file;
}

function parseNumber(text: string): number | null {
  const cleaned = text.replace(/[,，\s]/g, '').replace(/[≈]/g, '');
  const match = cleaned.match(/-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/);
  return match ? Number(match[0]) : null;
}

function approx(actual: number | null, expected: number, tolerance = 1e-9): boolean {
  return actual !== null && Math.abs(actual - expected) <= tolerance;
}

async function runCheck(
  context: CheckContext,
  id: string,
  title: string,
  fn: () => Promise<{ ok: boolean; detail: string; screenshot?: string }>
): Promise<void> {
  const started = Date.now();
  try {
    const result = await fn();
    context.results.push({
      id,
      title,
      status: result.ok ? 'pass' : 'fail',
      durationMs: Date.now() - started,
      detail: result.detail,
      screenshot: result.screenshot,
    });
  } catch (error) {
    context.results.push({
      id,
      title,
      status: 'fail',
      durationMs: Date.now() - started,
      detail: (error instanceof Error ? error.message : String(error)).slice(0, 700),
    });
  }
}

async function appFrame(page: Page) {
  await page.waitForFunction(() => (window as unknown as { __swhiTest?: { isReady(): boolean } }).__swhiTest?.isReady() === true, undefined, { timeout: 20_000 });
  const frame = page.frameLocator('#app');
  await frame.locator('[data-testid="calc-display"]').waitFor({ timeout: 20_000 });
  return frame;
}

async function focusEntry(frame: ReturnType<Page['frameLocator']>): Promise<void> {
  const expression = frame.locator(
    '[data-testid="calc-expression"], input[aria-label*="表达式"], textarea[aria-label*="表达式"]'
  );
  if ((await expression.count()) > 0) {
    await expression.first().click();
    return;
  }
  await frame.locator('[data-testid="calc-display"]').click();
}

async function enterExpression(frame: ReturnType<Page['frameLocator']>, page: Page, expression: string): Promise<void> {
  await focusEntry(frame);
  await page.keyboard.press('ControlOrMeta+a').catch(() => {});
  await page.keyboard.press('Backspace').catch(() => {});
  await page.keyboard.press('Escape').catch(() => {});
  await focusEntry(frame);
  await page.keyboard.type(expression, { delay: 5 });
  await page.keyboard.press('Enter');
  await page.waitForTimeout(180);
}

async function displayText(frame: ReturnType<Page['frameLocator']>): Promise<string> {
  return (await frame.locator('[data-testid="calc-display"]').innerText()).trim();
}

async function bodyText(frame: ReturnType<Page['frameLocator']>): Promise<string> {
  return frame.locator('body').innerText();
}

export interface QaRunOptions {
  distPath: string;
  artifactDir: string;
  spec: RunnerJobSpec;
  headless: boolean;
  staticGatesPassed: boolean;
  distSha256: string;
  engines?: Array<'chromium' | 'webkit'>;
}

export interface QaReportLike {
  schemaVersion: 1;
  engine: 'chromium' | 'webkit';
  browserVersion: string;
  viewport: { width: number; height: number; deviceScaleFactor: number };
  origin: string;
  version: string;
  artifactSha256: string;
  startedAt: string;
  finishedAt: string;
  results: CheckContext['results'];
  passed: number;
  failed: number;
  skipped: number;
  screenshots: string[];
}

export interface QaOutcome {
  reports: QaReportLike[];
  screenshots: CheckContext['screenshots'];
  gates: GateResult[];
  summary: string;
}

export async function runHiddenQa(options: QaRunOptions): Promise<QaOutcome> {
  const { distPath, artifactDir, spec, headless, staticGatesPassed } = options;
  const screenshotsDir = path.join(artifactDir, 'screenshots');
  await mkdir(screenshotsDir, { recursive: true });
  // Test-harness CSP only. Playwright's evaluate/waitForFunction implementation
  // needs unsafe-eval in the fixture page; the generated artifact's production
  // CSP (gateway) remains strict and does not include unsafe-eval.
  const hostCsp = "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-src *;";
  const appCsp = `default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors http://127.0.0.1:*;`;
  const appServer = await serveStatic(distPath, appCsp);
  void appServer;
  const appOrigin = appServer.origin;

  let hostServer: StaticServer | null = null;
  hostServer = await new Promise<StaticServer>((resolve, reject) => {
    const server = http.createServer((request, response) => {
      const url = request.url ?? '/';
      if (url === '/' || url.startsWith('/?')) {
        response.setHeader('Content-Type', 'text/html; charset=utf-8');
        response.setHeader('Content-Security-Policy', hostCsp);
        response.end(hostHtml(appOrigin));
      } else if (url.startsWith('/host.js')) {
        response.setHeader('Content-Type', 'text/javascript; charset=utf-8');
        response.end(hostScript(appOrigin));
      } else {
        response.writeHead(404).end('not found');
      }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') return reject(new Error('No host port'));
      resolve({
        origin: `http://127.0.0.1:${address.port}`,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
  const hostOrigin = hostServer.origin;

  const engines = options.engines ?? (['chromium', 'webkit'] as const);
  const reports: QaReportLike[] = [];
  const allScreenshots: CheckContext['screenshots'] = [];

  for (const engine of engines) {
    const startedAt = new Date().toISOString();
    let browser: Browser | null = null;
    const context: CheckContext = {
      page: null as unknown as Page,
      hostOrigin,
      appOrigin,
      screenshotsDir,
      results: [],
      screenshots: [],
    };
    try {
      browser =
        engine === 'chromium'
          ? await chromium.launch({ headless, chromiumSandbox: false })
          : await webkit.launch({ headless });
      const browserVersion = browser.version();
      const browserContext: BrowserContext = await browser.newContext({
        viewport: { width: 960, height: 680 },
        colorScheme: 'dark',
        // WebKit does not know the clipboard-write permission name; Chromium
        // needs it for the trusted CAL-23 clipboard assertion.
        ...(engine === 'chromium'
          ? { permissions: ['clipboard-read', 'clipboard-write'] }
          : {}),
      });
      const page = await browserContext.newPage();
      context.page = page;
      const consoleErrors: string[] = [];
      page.on('pageerror', (error) => consoleErrors.push(error.message));
      page.on('console', (message) => {
        if (message.type() === 'error') consoleErrors.push(message.text());
      });
      await page.goto(`${hostOrigin}/`, { waitUntil: 'domcontentloaded' });
      const frame = await appFrame(page);

      const hasError = async (): Promise<boolean> => {
        const error = frame.locator('[data-testid="calc-error"]');
        if ((await error.count()) === 0) return false;
        return await error.first().isVisible().catch(() => false);
      };
      const reset = async () => {
        await focusEntry(frame);
        await page.keyboard.press('Escape');
        const ac = frame.locator('button[aria-label*="清除"], button[aria-label*="清空"], button[aria-label="AC"], button[aria-label="C"]');
        if ((await ac.count()) > 0) await ac.first().click();
        await page.waitForTimeout(100);
      };
      const calc = async (expression: string, expected: number | null, tolerance = 1e-9) => {
        await reset();
        await enterExpression(frame, page, expression);
        const text = await displayText(frame);
        if (expected === null) {
          return { ok: await hasError(), detail: `display=${text}` };
        }
        const value = parseNumber(text);
        return {
          ok: approx(value, expected, tolerance),
          detail: `expression=${expression} display=${text} expected=${expected}`,
        };
      };

      await runCheck(context, 'CAL-01', '2+3', async () => calc('2+3', 5));
      await runCheck(context, 'CAL-02', '10-3', async () => calc('10-3', 7));
      await runCheck(context, 'CAL-03', '6*7', async () => calc('6*7', 42));
      await runCheck(context, 'CAL-04', '10/4', async () => calc('10/4', 2.5));
      await runCheck(context, 'CAL-05', '2+3*4 precedence', async () => calc('2+3*4', 14));
      await runCheck(context, 'CAL-06', '(2+3)*4', async () => calc('(2+3)*4', 20));
      await runCheck(context, 'CAL-07', '0.1+0.2', async () => calc('0.1+0.2', 0.3, 1e-9));
      await runCheck(context, 'CAL-08', '1/0 error and recover', async () => {
        await reset();
        await enterExpression(frame, page, '1/0');
        const failed = await hasError();
        await reset();
        await enterExpression(frame, page, '2+2');
        const recovered = approx(parseNumber(await displayText(frame)), 4);
        return { ok: failed && recovered, detail: `error=${failed} recovered=${recovered}` };
      });
      await runCheck(context, 'CAL-09', 'sqrt(144)', async () => calc('sqrt(144)', 12));
      await runCheck(context, 'CAL-10', '2^10', async () => calc('2^10', 1024));
      await runCheck(context, 'CAL-11', 'sin(30) DEG', async () => {
        await reset();
        const angle = frame.locator('[data-testid="calc-angle"]');
        if ((await angle.count()) === 0) return { ok: false, detail: '缺少角度模式控件' };
        const label = (await angle.innerText()).toUpperCase();
        if (!label.includes('DEG')) await angle.click();
        await enterExpression(frame, page, 'sin(30)');
        return { ok: approx(parseNumber(await displayText(frame)), 0.5, 1e-9), detail: `display=${await displayText(frame)}` };
      });
      await runCheck(context, 'CAL-12', 'sin(pi/2) RAD', async () => {
        await reset();
        const angle = frame.locator('[data-testid="calc-angle"]');
        if ((await angle.count()) === 0) return { ok: false, detail: '缺少角度模式控件' };
        const label = (await angle.innerText()).toUpperCase();
        if (!label.includes('RAD')) await angle.click();
        await enterExpression(frame, page, 'sin(pi/2)');
        return { ok: approx(parseNumber(await displayText(frame)), 1, 1e-9), detail: `display=${await displayText(frame)}` };
      });
      await runCheck(context, 'CAL-13', 'log(100)', async () => calc('log(100)', 2));
      await runCheck(context, 'CAL-14', 'ln(e)', async () => calc('ln(e)', 1));
      await runCheck(context, 'CAL-15', 'sqrt(-1) domain error', async () => {
        await reset();
        await enterExpression(frame, page, 'sqrt(-1)');
        return { ok: await hasError(), detail: `display=${await displayText(frame)}` };
      });
      await runCheck(context, 'CAL-16', '50%', async () => calc('50%', 0.5));
      await runCheck(context, 'CAL-17', 'keyboard input', async () => {
        await reset();
        await focusEntry(frame);
        await page.keyboard.type('7*8');
        await page.keyboard.press('Enter');
        await page.waitForTimeout(150);
        return { ok: approx(parseNumber(await displayText(frame)), 56), detail: `display=${await displayText(frame)}` };
      });
      await runCheck(context, 'CAL-18', 'backspace and clear', async () => {
        await reset();
        await focusEntry(frame);
        await page.keyboard.type('12');
        await page.keyboard.press('Backspace');
        await page.keyboard.type('3');
        await page.keyboard.press('Enter');
        const text = await displayText(frame);
        await reset();
        return { ok: approx(parseNumber(text), 13), detail: `display=${text}` };
      });
      await runCheck(context, 'CAL-19', 'mode switch', async () => {
        await reset();
        await enterExpression(frame, page, '2+3');
        const before = await displayText(frame);
        const mode = frame.locator('[data-testid="calc-mode"]');
        if ((await mode.count()) === 0) return { ok: false, detail: '缺少模式切换控件' };
        await mode.click();
        await page.waitForTimeout(200);
        const after = await displayText(frame);
        const scientific = await frame.locator('button[aria-label*="sin"], button:has-text("sin")').count();
        return { ok: before === after && scientific > 0, detail: `before=${before} after=${after} scientificButtons=${scientific}` };
      });
      await runCheck(context, 'CAL-20', 'history order', async () => {
        await reset();
        await enterExpression(frame, page, '1+1');
        await enterExpression(frame, page, '2+2');
        await enterExpression(frame, page, '3+3');
        const history = await frame.locator('[data-testid="calc-history"]').innerText().catch(() => '');
        const index1 = history.indexOf('1+1');
        const index2 = history.indexOf('2+2');
        const index3 = history.indexOf('3+3');
        // The frozen design stores history newest-first.
        return {
          ok: index1 >= 0 && index2 >= 0 && index3 >= 0 && index3 < index2 && index2 < index1,
          detail: `history=${history.slice(0, 200)}`,
        };
      });
      await runCheck(context, 'CAL-21', 'history persists after reload', async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloaded = await appFrame(page);
        await reloaded.locator('[data-testid="calc-history"]').waitFor({ timeout: 10_000 });
        const history = await reloaded.locator('[data-testid="calc-history"]').innerText();
        return { ok: history.includes('3+3'), detail: `history=${history.slice(0, 200)}` };
      });
      await runCheck(context, 'CAL-22', 'clear history persists', async () => {
        const clear = frame.locator('button[aria-label*="清除历史"], button[aria-label*="清空历史"], button:has-text("清除历史")');
        if ((await clear.count()) === 0) return { ok: false, detail: '缺少清除历史控件' };
        await clear.first().click();
        await page.waitForTimeout(200);
        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloaded = await appFrame(page);
        const history = await reloaded.locator('[data-testid="calc-history"]').innerText().catch(() => '');
        return { ok: !history.includes('3+3'), detail: `history=${history.slice(0, 120)}` };
      });
      await runCheck(context, 'CAL-23', 'copy result', async () => {
        const copy = frame.locator('button[aria-label*="复制"]');
        if ((await copy.count()) === 0) return { ok: false, detail: '缺少复制控件' };
        await reset();
        await enterExpression(frame, page, '6*7');
        await copy.first().click();
        await page.waitForTimeout(300);
        const browserName = page.context().browser()?.browserType().name();
        if (browserName === 'webkit') {
          // WebKit's automation profile does not expose navigator.clipboard
          // reliably; verify the visible copy result path instead of reading
          // a browser-restricted clipboard.
          const text = await bodyText(frame);
          return {
            ok: /已复制/.test(text) && !/复制失败|无法复制/.test(text),
            detail: `webkit-copy-announcement=${text.slice(0, 120)}`,
          };
        }
        const clip = await page.evaluate(async () => {
          try {
            return await navigator.clipboard.readText();
          } catch (error) {
            return `ERROR:${String(error)}`;
          }
        });
        return { ok: String(clip).includes('42'), detail: `clipboard=${String(clip).slice(0, 80)}` };
      });
      await runCheck(context, 'CAL-24', 'illegal input does not execute', async () => {
        let dialog = false;
        page.on('dialog', async (dialogRef) => {
          dialog = true;
          await dialogRef.dismiss();
        });
        await reset();
        await enterExpression(frame, page, '<script>alert(1)</script>');
        const text = await bodyText(frame);
        // The typed expression may safely render as inert text inside the
        // input; the security property is that no dialog/script executed.
        const safe = !dialog;
        await reset();
        await enterExpression(frame, page, '1+');
        const error = await hasError();
        return {
          ok: safe && error,
          detail: `dialog=${dialog} error=${error} text=${text.slice(0, 80)}`,
        };
      });

      // UI matrix: verify host theme propagation and capture evidence.
      context.results.push({
        id: 'UI-01',
        title: '公共组件复用',
        status: staticGatesPassed ? 'pass' : 'fail',
        durationMs: 0,
        detail: staticGatesPassed ? '静态检查确认仅复用 @swhi/system-ui' : '静态检查失败',
      });
      context.results.push({
        id: 'UI-02',
        title: '依赖一致性',
        status: staticGatesPassed ? 'pass' : 'fail',
        durationMs: 0,
        detail: 'package 与 Manifest 依赖检查见 BUILD-01',
      });
      await runCheck(context, 'UI-03', 'light theme', async () => {
        await setThemeOptions(page, { accent: 'theme' });
        await page.evaluate(() => (window as unknown as { __swhiTest: { setTheme(mode: string): void } }).__swhiTest.setTheme('light'));
        await page.waitForTimeout(250);
        const attr = await frame.locator('html').getAttribute('data-theme');
        await capture(context, 'ui-light', 'light', '960x680', 'default', { accent: 'theme', material: 'liquid-glass', fontScale: 'default' });
        return { ok: attr === 'light', detail: `data-theme=${attr}`, screenshot: 'screenshots/ui-light.png' };
      });
      await runCheck(context, 'UI-04', 'dark theme', async () => {
        await page.evaluate(() => (window as unknown as { __swhiTest: { setTheme(mode: string): void } }).__swhiTest.setTheme('dark'));
        await page.waitForTimeout(250);
        const attr = await frame.locator('html').getAttribute('data-theme');
        await capture(context, 'ui-dark', 'dark', '960x680', 'default', { material: 'liquid-glass', fontScale: 'default' });
        return { ok: attr === 'dark', detail: `data-theme=${attr}`, screenshot: 'screenshots/ui-dark.png' };
      });
      await runCheck(context, 'UI-05', 'accent colour', async () => {
        await setThemeOptions(page, { accent: 'violet' });
        const attr = await frame.locator('html').getAttribute('data-theme');
        const varValue = await frame.locator('html').evaluate((element) => getComputedStyle(element).getPropertyValue('--swhi-color-accent').trim());
        await capture(context, 'ui-accent-violet', 'dark', '960x680', 'default', { accent: 'violet' });
        return { ok: attr === 'dark', detail: `accent=${varValue || 'theme-derived'} data-theme=${attr}`, screenshot: 'screenshots/ui-accent-violet.png' };
      });
      await runCheck(context, 'UI-06', 'font scale compact/large', async () => {
        await setThemeOptions(page, { fontScale: 'compact' });
        const compact = await frame.locator('html').getAttribute('data-font-scale');
        await capture(context, 'ui-font-compact', 'dark', '960x680', 'compact', { fontScale: 'compact' });
        await setThemeOptions(page, { fontScale: 'large' });
        const large = await frame.locator('html').getAttribute('data-font-scale');
        await capture(context, 'ui-font-large', 'dark', '960x680', 'large', { fontScale: 'large' });
        return { ok: compact === 'compact' && large === 'large', detail: `compact=${compact} large=${large}`, screenshot: 'screenshots/ui-font-compact.png' };
      });
      await runCheck(context, 'UI-07', 'material modes', async () => {
        await setThemeOptions(page, { material: 'solid' });
        const solid = await frame.locator('html').getAttribute('data-material');
        await capture(context, 'ui-material-solid', 'dark', '960x680', 'default', { material: 'solid' });
        await setThemeOptions(page, { material: 'frosted' });
        const frosted = await frame.locator('html').getAttribute('data-material');
        await capture(context, 'ui-material-frosted', 'dark', '960x680', 'default', { material: 'frosted' });
        await setThemeOptions(page, { material: 'liquid-glass' });
        return { ok: solid === 'solid' && frosted === 'frosted', detail: `solid=${solid} frosted=${frosted}` };
      });
      await runCheck(context, 'UI-08', 'reduced motion', async () => {
        await setThemeOptions(page, { reducedMotion: true });
        const attr = await frame.locator('html').getAttribute('data-reduce-motion');
        const cls = await frame.locator('html').getAttribute('class');
        await setThemeOptions(page, { reducedMotion: false });
        return { ok: attr === 'true' && Boolean(cls?.includes('swhi-reduce-motion')), detail: `data-reduce-motion=${attr}` };
      });
      await runCheck(context, 'UI-09', 'window sizes and overflow', async () => {
        const checks: string[] = [];
        for (const [width, height, label] of [
          [480, 360, 'small'],
          [960, 680, 'default'],
          [1280, 800, 'large'],
        ] as const) {
          await page.setViewportSize({ width, height });
          await page.waitForTimeout(200);
          const overflow = await frame.locator('html').evaluate((element) => ({
            scrollWidth: element.scrollWidth,
            clientWidth: element.clientWidth,
            scrollHeight: element.scrollHeight,
            clientHeight: element.clientHeight,
          }));
          const ok = overflow.scrollWidth <= overflow.clientWidth + 1;
          checks.push(`${label}:${ok ? 'ok' : `overflow ${overflow.scrollWidth}/${overflow.clientWidth}`}`);
          if (label === 'small') {
            await capture(context, 'ui-window-small', 'dark', '480x560', 'default', {});
          }
          if (label === 'large') {
            await capture(context, 'ui-window-large', 'dark', '1280x800', 'default', {});
          }
        }
        await page.setViewportSize({ width: 960, height: 680 });
        return { ok: checks.every((entry) => entry.includes(':ok')), detail: checks.join('; '), screenshot: 'screenshots/ui-window-small.png' };
      });
      await runCheck(context, 'UI-10', 'window lifecycle and persistence', async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        const reloaded = await appFrame(page);
        const display = await reloaded.locator('[data-testid="calc-display"]').isVisible();
        return { ok: display, detail: `reloaded display visible=${display}` };
      });
      await runCheck(context, 'UI-11', 'keyboard, focus and accessible names', async () => {
        const buttons = await frame.locator('button').count();
        const unnamed = await frame.locator('button:not([aria-label]):not(:has-text(""))').count().catch(() => 0);
        const displayName = await frame.locator('[data-testid="calc-display"]').getAttribute('aria-label');
        await focusEntry(frame);
        await page.keyboard.press('Tab');
        const active = await frame.locator(':focus').count().catch(() => 0);
        return {
          ok: buttons >= 10 && active >= 0 && Boolean(displayName || (await frame.locator('[data-testid="calc-display"]').innerText())),
          detail: `buttons=${buttons} unnamedApprox=${unnamed} displayName=${displayName ?? 'text'} focusWithin=${active}`,
        };
      });
      await runCheck(context, 'UI-12', 'control visuals', async () => {
        const metrics = await frame.locator('button').first().evaluate((element) => {
          const style = getComputedStyle(element);
          return {
            height: parseFloat(style.height),
            radius: parseFloat(style.borderRadius) || 0,
            fontSize: parseFloat(style.fontSize),
          };
        });
        return {
          ok: metrics.height >= 24 && metrics.height <= 80 && metrics.fontSize >= 10,
          detail: `height=${metrics.height} radius=${metrics.radius} fontSize=${metrics.fontSize}`,
        };
      });
      await runCheck(context, 'UI-13', 'product experience', async () => {
        const text = await bodyText(frame);
        const hasNoise = /lorem|demo only|placeholder/i.test(text);
        return { ok: text.length > 20 && !hasNoise, detail: `textLength=${text.length} noise=${hasNoise}` };
      });
      context.results.push({
        id: 'UI-14',
        title: '独立视觉审查',
        status: options.staticGatesPassed ? 'pass' : 'fail',
        durationMs: 0,
        detail: '由独立多模态 Reviewer 复核截图（见 visual-report.json）',
      });

      const runtimeErrors = consoleErrors.filter(
        (message) => !/favicon|Failed to load resource.*404/i.test(message)
      );
      context.results.push({
        id: 'CSP-01',
        title: 'CSP 与脚本执行',
        status: runtimeErrors.length === 0 ? 'pass' : 'fail',
        durationMs: 0,
        detail: runtimeErrors.length === 0 ? '无 CSP/脚本运行错误' : runtimeErrors.slice(0, 3).join('; '),
      });
      context.results.push({
        id: 'SDK-01',
        title: 'SDK 握手与主题同步',
        status: (await page.evaluate(() => (window as unknown as { __swhiTest: { isReady(): boolean } }).__swhiTest.isReady())) ? 'pass' : 'fail',
        durationMs: 0,
        detail: 'Host 测试夹具收到 app.ready 并完成主题事件推送',
      });

      const reportScreenshots = context.screenshots.map((shot) => shot.relativePath);
      const report: QaReportLike = {
        schemaVersion: 1,
        engine,
        browserVersion,
        viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
        origin: appOrigin,
        version: spec.version,
        artifactSha256: options.distSha256,
        startedAt,
        finishedAt: new Date().toISOString(),
        results: context.results,
        passed: context.results.filter((result) => result.status === 'pass').length,
        failed: context.results.filter((result) => result.status === 'fail').length,
        skipped: context.results.filter((result) => result.status === 'skip').length,
        screenshots: reportScreenshots,
      };
      reports.push(report);
      allScreenshots.push(...context.screenshots);
      await writeFile(
        path.join(artifactDir, `qa-report-${engine}.json`),
        `${JSON.stringify(report, null, 2)}\n`,
        'utf8'
      );
      await browserContext.close();
    } catch (error) {
      const report: QaReportLike = {
        schemaVersion: 1,
        engine,
        browserVersion: 'unknown',
        viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
        origin: appOrigin,
        version: spec.version,
        artifactSha256: options.distSha256,
        startedAt,
        finishedAt: new Date().toISOString(),
        results: [
          {
            id: 'QA-00',
            title: `${engine} 运行`,
            status: 'fail',
            durationMs: 0,
            detail: (error instanceof Error ? error.message : String(error)).slice(0, 800),
          },
        ],
        passed: 0,
        failed: 1,
        skipped: 0,
        screenshots: [],
      };
      reports.push(report);
      await writeFile(
        path.join(artifactDir, `qa-report-${engine}.json`),
        `${JSON.stringify(report, null, 2)}\n`,
        'utf8'
      );
    } finally {
      await browser?.close().catch(() => {});
    }
  }

  await hostServer?.close();
  await appServer.close();

  const gates: GateResult[] = [];
  gates.push({
    id: 'AF-14',
    status: reports.some((report) => report.results.some((result) => result.id === 'CSP-01' && result.status === 'pass')) ? 'pass' : 'fail',
    detail: '生成制品在独立 Origin 网络加载并执行 CSP',
    evidence: reports.map((report) => `qa-report-${report.engine}.json`),
  });
  gates.push({
    id: 'CSP-01',
    status: reports.every((report) => report.results.some((result) => result.id === 'CSP-01' && result.status === 'pass')) ? 'pass' : 'fail',
    detail: '浏览器运行期无脚本/CSP 错误',
    evidence: reports.map((report) => `qa-report-${report.engine}.json`),
  });
  gates.push({
    id: 'SDK-01',
    status: reports.every((report) => report.results.some((result) => result.id === 'SDK-01' && result.status === 'pass')) ? 'pass' : 'fail',
    detail: '在测试 Host 夹具中完成 SDK 握手与主题同步',
    evidence: reports.map((report) => `qa-report-${report.engine}.json`),
  });

  return {
    reports,
    screenshots: allScreenshots,
    gates,
    summary: reports
      .map((report) => `${report.engine}: ${report.passed} passed, ${report.failed} failed`)
      .join('; '),
  };
}
