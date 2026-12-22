import http from 'node:http';
import { createReadStream } from 'node:fs';
import { mkdir, realpath, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import {
  chromium,
  webkit,
  type Browser,
  type BrowserContext,
  type FrameLocator,
  type Locator,
  type Page,
} from 'playwright';
import type { AcceptanceCriteria, AcceptanceCriterion, AcceptanceTarget, GateResult, RunnerJobSpec } from './types.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

interface StaticServer { origin: string; close(): Promise<void> }
interface Screenshot {
  id: string;
  relativePath: string;
  theme: 'light' | 'dark';
  viewport: string;
  scale: string;
  variant: string;
}
interface TestResult { id: string; title: string; status: 'pass' | 'fail' | 'skip'; durationMs: number; detail: string; screenshot?: string }
export interface QaReportLike {
  schemaVersion: 1; engine: 'chromium' | 'webkit'; browserVersion: string;
  viewport: { width: number; height: number; deviceScaleFactor: number }; origin: string;
  version: string; artifactSha256: string; startedAt: string; finishedAt: string;
  results: TestResult[]; passed: number; failed: number; skipped: number; screenshots: string[];
}

function serveStatic(root: string, csp: string): Promise<StaticServer> {
  return new Promise((resolve, reject) => {
    const server = http.createServer(async (request, response) => {
      try {
        const url = new URL(request.url ?? '/', 'http://127.0.0.1');
        const rootReal = await realpath(root);
        const requested = path.resolve(rootReal, `.${decodeURIComponent(url.pathname)}`);
        const relative = path.relative(rootReal, requested);
        if (relative.startsWith('..') || path.isAbsolute(relative)) {
          response.writeHead(403).end('forbidden'); return;
        }
        const resolved = await realpath(requested).catch(() => '');
        const resolvedRelative = resolved ? path.relative(rootReal, resolved) : '';
        const safeResolved = resolved && !resolvedRelative.startsWith('..') && !path.isAbsolute(resolvedRelative)
          ? resolved : '';
        const info = safeResolved ? await stat(safeResolved).catch(() => null) : null;
        const fallback = path.join(rootReal, 'index.html');
        const file = info?.isFile() ? safeResolved : fallback;
        const fileInfo = await stat(file).catch(() => null);
        if (!fileInfo?.isFile()) { response.writeHead(404).end('not found'); return; }
        response.setHeader('Content-Type', MIME[path.extname(file)] ?? 'application/octet-stream');
        response.setHeader('Content-Security-Policy', csp);
        response.setHeader('Cache-Control', 'no-store');
        response.setHeader('X-Content-Type-Options', 'nosniff');
        createReadStream(file).pipe(response);
      } catch { response.writeHead(500).end('error'); }
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      if (!address || typeof address === 'string') { reject(new Error('No static server port')); return; }
      resolve({ origin: `http://127.0.0.1:${address.port}`, close: () => new Promise<void>((done) => server.close(() => done())) });
    });
  });
}

function hostHtml(appOrigin: string): string {
  return `<!doctype html><html lang="zh-CN"><head><meta charset="utf-8"><title>SWHI QA Host</title>
<style>html,body{margin:0;min-height:100%;background:#10141b}#app{border:0;width:100vw;height:100vh;display:block}</style></head>
<body><iframe id="app" title="Generated application" src="${appOrigin}/?swhi_route=/"></iframe><script src="/host.js"></script></body></html>`;
}

function hostScript(appOrigin: string): string {
  return `(() => {
  const APP_ORIGIN = ${JSON.stringify(appOrigin)};
  const state = { mode:'dark', accent:'theme', customAccentHex:null, material:'liquid-glass', fontScale:'default', reducedMotion:false, reducedTransparency:false, highContrast:false, revision:1, ready:false, title:'', port:null };
  const iframe = document.getElementById('app');
  const themePayload = () => ({ tokenVersion:3, revision:state.revision, resolvedTheme:state.mode, themeId:'panda',
    accentColor:state.accent, customAccentHex:state.accent==='custom'?state.customAccentHex:null, material:state.material, density:'regular', immersion:{petEnabled:true,frameMascotEnabled:true,cursorEnabled:true,themedEmojiEnabled:true}, reducedMotion:state.reducedMotion,
    reducedTransparency:state.reducedTransparency, highContrast:state.highContrast, fontScale:state.fontScale, supportLevel:'full' });
  const post = message => state.port && state.port.postMessage({ protocol:'swhi.workspace', version:1, kind:'response', ...message });
  const respond = (requestId,result) => post({requestId,ok:true,result});
  const fail = (requestId,code,message) => post({requestId,ok:false,error:{code,message}});
  const handle = data => {
    if (!data || data.kind!=='request') return;
    const {requestId,method,payload}=data;
    try { switch(method) {
      case 'app.getBootInfo': return respond(requestId,{appId:'factory.preview.qa',instanceId:'qa-instance',sdkProtocolVersion:1,capabilities:['theme:read','window:title'],initialRoute:'/',theme:state.mode,reducedMotion:state.reducedMotion,locale:'zh-CN'});
      case 'app.ready': state.ready=true; document.body.dataset.appReady='true'; return respond(requestId,null);
      case 'theme.get': return respond(requestId,themePayload());
      case 'window.setTitle': state.title=payload?.title??''; document.title=state.title; return respond(requestId,null);
      case 'window.requestClose': case 'window.minimize': case 'window.focus': case 'window.setDirty': case 'context.publish': return respond(requestId,null);
      case 'notification.create': return respond(requestId,{id:'qa-notification'});
      case 'spotlight.setCommands': case 'spotlight.open': return respond(requestId,null);
      case 'session.getUserSummary': case 'session.getLaunchTicket': return fail(requestId,'CAPABILITY_DENIED','not granted');
      default: return fail(requestId,'NOT_SUPPORTED','unsupported method '+method);
    }} catch(error) { return fail(requestId,'INTERNAL',String(error)); }
  };
  window.addEventListener('message',event=>{
    if(event.source!==iframe?.contentWindow||event.origin!==APP_ORIGIN) return;
    const data=event.data||{};
    if(data.protocol!=='swhi.workspace'||data.version!==1||data.kind!=='handshake:ready'||state.port) return;
    const channel=new MessageChannel(); state.port=channel.port1; state.port.onmessage=message=>handle(message.data); state.port.start();
    iframe.contentWindow.postMessage({protocol:'swhi.workspace',version:1,kind:'handshake:init',nonce:Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,'0')).join(''),sdkVersion:1},APP_ORIGIN,[channel.port2]);
  });
  const push=()=>{state.revision++; if(state.port) state.port.postMessage({protocol:'swhi.workspace',version:1,kind:'event',event:'theme.changed',payload:themePayload()});};
  const reset=()=>{Object.assign(state,{mode:'dark',accent:'theme',customAccentHex:null,material:'liquid-glass',fontScale:'default',reducedMotion:false,reducedTransparency:false,highContrast:false});push();};
  window.__swhiTest={isReady:()=>state.ready,setTheme:mode=>{state.mode=mode==='light'?'light':'dark';push();},setOptions:options=>{Object.assign(state,options);push();},reset};
})();`;
}

function startHostServer(appOrigin: string): Promise<StaticServer> {
  const csp = `default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; frame-src ${appOrigin};`;
  return new Promise((resolve, reject) => {
    const server = http.createServer((request, response) => {
      if (request.url === '/' || request.url?.startsWith('/?')) {
        response.setHeader('Content-Type','text/html; charset=utf-8'); response.setHeader('Content-Security-Policy',csp); response.end(hostHtml(appOrigin));
      } else if (request.url?.startsWith('/host.js')) {
        response.setHeader('Content-Type','text/javascript; charset=utf-8'); response.setHeader('Content-Security-Policy',csp); response.end(hostScript(appOrigin));
      } else response.writeHead(404).end('not found');
    });
    server.on('error',reject); server.listen(0,'127.0.0.1',()=>{
      const address=server.address(); if(!address||typeof address==='string'){reject(new Error('No QA host port'));return;}
      resolve({origin:`http://127.0.0.1:${address.port}`,close:()=>new Promise<void>(done=>server.close(()=>done()))});
    });
  });
}

function targetLocator(frame: FrameLocator, target: AcceptanceTarget): Locator {
  switch (target.by) {
    case 'role': return frame.getByRole(target.role as never, { name: target.name, exact: true });
    case 'label': return frame.getByLabel(target.value, { exact: true });
    case 'text': return frame.getByText(target.value, { exact: false });
    case 'testId': return frame.getByTestId(target.value);
    case 'placeholder': return frame.getByPlaceholder(target.value, { exact: true });
  }
  throw new Error('Unsupported acceptance target');
}

async function waitForReady(page: Page): Promise<void> {
  await page.waitForFunction(() => (window as unknown as { __swhiTest?: { isReady(): boolean } }).__swhiTest?.isReady() === true, undefined, { timeout: 12_000 });
  await page.frameLocator('#app').locator('body').waitFor({ state: 'visible', timeout: 5_000 });
}

function textMatches(actual: string, expected: string, match: 'contains' | 'exact' | 'regex'): boolean {
  if (match === 'exact') return actual.trim() === expected.trim();
  if (match === 'regex') return new RegExp(expected).test(actual);
  return actual.includes(expected);
}

export function parseNumber(raw: string): number {
  const normalized = raw.trim().replace(/\u2212/g, '-');
  // A numeric assertion targets a scalar, not the first number in arbitrary text.
  // Accept ordinary decimals, scientific notation and correctly grouped thousands.
  if (!/^[-+]?(?:(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d*)?|\.\d+)(?:[eE][-+]?\d+)?$/.test(normalized)) {
    throw new Error(`Expected a single numeric value in ${JSON.stringify(raw.slice(0, 120))}`);
  }
  const value = Number(normalized.replace(/,/g, ''));
  if (!Number.isFinite(value)) throw new Error(`Non-finite numeric value in ${JSON.stringify(raw.slice(0, 120))}`);
  return value;
}

async function readField(locator: Locator, field: 'text' | 'value'): Promise<string> {
  if (field === 'text') return locator.innerText({ timeout: 2_000 });
  return locator
    .inputValue({ timeout: 2_000 })
    .catch(async () => (await locator.getAttribute('value', { timeout: 2_000 })) ?? '');
}

async function pollUntil<T>(
  timeoutMs: number,
  checkFn: () => Promise<{ ok: true; value: T } | { ok: false; message: string }>
): Promise<T> {
  const deadline = Date.now() + timeoutMs;
  let lastMessage = 'Assertion timed out';
  while (true) {
    try {
      const outcome = await checkFn();
      if (outcome.ok) return outcome.value;
      lastMessage = outcome.message;
    } catch (error) {
      lastMessage = error instanceof Error ? error.message : String(error);
    }
    if (Date.now() >= deadline) {
      throw new Error(lastMessage);
    }
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}

async function runStep(page: Page, step: AcceptanceCriterion['verification']['steps'][number]): Promise<string> {
  if (step.action === 'reload') {
    await page.reload({ waitUntil: 'domcontentloaded' });
    await waitForReady(page);
    return 'reloaded host and generated app';
  }
  if (step.action === 'wait') {
    const duration = Math.min(Math.max(50, step.durationMs), 2_000);
    await page.waitForTimeout(duration);
    return `waited ${duration}ms`;
  }
  const frame = page.frameLocator('#app');
  const timeout = Math.min(step.timeoutMs ?? 2_000, 5_000);
  if (step.action === 'holdKey') {
    if (step.target) {
      await targetLocator(frame, step.target).focus({ timeout }).catch(async () => {
        await targetLocator(frame, step.target!).click({ timeout });
      });
    }
    const duration = Math.min(Math.max(50, step.durationMs ?? 250), 1_500);
    await page.keyboard.down(step.value);
    try {
      await page.waitForTimeout(duration);
    } finally {
      await page.keyboard.up(step.value);
    }
    return `held ${step.value} for ${duration}ms`;
  }
  const locator = targetLocator(frame, step.target);
  switch (step.action) {
    case 'click': await locator.click({ timeout }); return 'clicked target';
    case 'fill': await locator.fill(step.value, { timeout }); return 'filled target';
    case 'press': await locator.press(step.value, { timeout }); return `pressed ${step.value}`;
    case 'select': {
      const tagName = await locator.evaluate((element) => element.tagName.toLowerCase()).catch(() => '');
      if (tagName === 'select') {
        await locator.selectOption({ label: step.value }, { timeout }).catch(async () => {
          await locator.selectOption(step.value, { timeout });
        });
      } else {
        // @swhi/system-ui Select is a Radix combobox, not a native <select>.
        await locator.click({ timeout });
        const escaped = step.value.replace(/["\\]/g, '\\$&');
        const byValue = frame.locator(`[role="option"][data-value="${escaped}"]`);
        if ((await byValue.count()) > 0) {
          await byValue.click({ timeout });
        } else {
          const byName = frame.getByRole('option', { name: step.value, exact: true });
          await byName.click({ timeout });
        }
      }
      return `selected ${JSON.stringify(step.value)}`;
    }
    case 'check': {
      try {
        await locator.setChecked(step.checked, { timeout });
      } catch {
        const current = (await locator.getAttribute('aria-checked', { timeout })) === 'true';
        if (current !== step.checked) await locator.click({ timeout });
      }
      return `set checked=${step.checked}`;
    }
    case 'expectVisible': await locator.waitFor({ state: 'visible', timeout }); return 'target visible';
    case 'expectHidden': await locator.waitFor({ state: 'hidden', timeout }); return 'target hidden';
    case 'expectText': {
      await locator.waitFor({ state: 'visible', timeout });
      return pollUntil(timeout, async () => {
        const text = await readField(locator, 'text');
        if (textMatches(text, step.value, step.match)) {
          return { ok: true, value: `text ${step.match} ${JSON.stringify(step.value)}` };
        }
        return {
          ok: false,
          message: `Expected text ${step.match} ${JSON.stringify(step.value)}; received ${JSON.stringify(text.slice(0, 300))}`,
        };
      });
    }
    case 'expectValue': {
      await locator.waitFor({ state: 'visible', timeout });
      return pollUntil(timeout, async () => {
        const value = await readField(locator, 'value');
        if (textMatches(value, step.value, step.match)) {
          return { ok: true, value: `value ${step.match} ${JSON.stringify(step.value)}` };
        }
        return {
          ok: false,
          message: `Expected value ${step.match} ${JSON.stringify(step.value)}; received ${JSON.stringify(value.slice(0, 300))}`,
        };
      });
    }
    case 'expectCount': {
      return pollUntil(timeout, async () => {
        const count = await locator.count();
        if (count === step.value) return { ok: true, value: `count matched ${count}` };
        return { ok: false, message: `Expected ${step.value} matches; received ${count}` };
      });
    }
    case 'expectEqual': {
      await locator.waitFor({ state: 'visible', timeout });
      return pollUntil(timeout, async () => {
        const actual = await readField(locator, step.field);
        if (actual.trim() === step.value.trim()) {
          return { ok: true, value: `exact ${step.field} matched` };
        }
        return {
          ok: false,
          message: `Expected exact ${step.field} ${JSON.stringify(step.value)}; received ${JSON.stringify(actual.slice(0, 300))}`,
        };
      });
    }
    case 'expectNumber': {
      await locator.waitFor({ state: 'visible', timeout });
      return pollUntil(timeout, async () => {
        const actual = parseNumber(await readField(locator, step.field));
        if (Math.abs(actual - step.value) <= step.tolerance) {
          return { ok: true, value: `number ${actual} matched ${step.value} ± ${step.tolerance}` };
        }
        return { ok: false, message: `Expected number ${step.value} ± ${step.tolerance}; received ${actual}` };
      });
    }
    case 'expectAttribute': {
      await locator.waitFor({ state: 'attached', timeout });
      return pollUntil(timeout, async () => {
        const actual = (await locator.getAttribute(step.attribute, { timeout: 1_000 })) ?? '';
        if (textMatches(actual, step.value, step.match)) {
          return { ok: true, value: `attribute ${step.attribute} ${step.match} ${JSON.stringify(step.value)}` };
        }
        return {
          ok: false,
          message: `Expected attribute ${step.attribute} ${step.match} ${JSON.stringify(step.value)}; received ${JSON.stringify(actual.slice(0, 300))}`,
        };
      });
    }
  }
  throw new Error('Unsupported acceptance action');
}

interface CaptureOptions {
  theme: 'light' | 'dark';
  viewport: string;
  fontScale?: 'compact' | 'default' | 'large';
  highContrast?: boolean;
  accent?: string;
  material?: 'solid' | 'liquid-glass' | 'frosted';
  label?: string;
}

async function capture(
  page: Page,
  screenshotsDir: string,
  engine: string,
  options: CaptureOptions
): Promise<Screenshot> {
  const [width, height] = options.viewport.split('x').map(Number);
  await page.setViewportSize({ width: width ?? 960, height: height ?? 680 });
  await page.evaluate((value) => {
    (window as unknown as { __swhiTest: { setOptions(options: Record<string, unknown>): void } }).__swhiTest.setOptions(value);
  }, {
    mode: options.theme,
    fontScale: options.fontScale ?? 'default',
    highContrast: options.highContrast ?? false,
    accent: options.accent ? 'custom' : 'theme',
    customAccentHex: options.accent ?? null,
    material: options.material ?? 'liquid-glass',
  });
  await page.waitForTimeout(220);
  const variant = [
    options.label ?? '',
    options.theme,
    options.fontScale && options.fontScale !== 'default' ? `font-${options.fontScale}` : '',
    options.highContrast ? 'high-contrast' : '',
    options.accent && options.accent !== 'theme' ? 'accent' : '',
    options.material && options.material !== 'liquid-glass' ? `material-${options.material}` : '',
  ].filter(Boolean).join('-');
  const id = `${engine}-${variant}-${options.viewport}`;
  const relativePath = `screenshots/${id}.png`;
  await page.screenshot({ path: path.join(screenshotsDir, `${id}.png`), fullPage: false });
  return {
    id,
    relativePath,
    theme: options.theme,
    viewport: options.viewport,
    scale: options.fontScale ?? 'default',
    variant,
  };
}

async function check(page: Page, result: TestResult, execute: () => Promise<string>): Promise<void> {
  const started = Date.now();
  try { result.detail = await execute(); result.status = 'pass'; }
  catch (error) { result.status = 'fail'; result.detail = (error instanceof Error ? error.message : String(error)).slice(0, 700); }
  result.durationMs = Date.now() - started;
}

export interface QaRunOptions {
  distPath: string; artifactDir: string; spec: RunnerJobSpec; criteria: AcceptanceCriteria;
  headless: boolean; distSha256: string; signal?: AbortSignal;
  engines?: Array<'chromium' | 'webkit'>;
}
export interface QaOutcome { reports: QaReportLike[]; screenshots: Screenshot[]; gates: GateResult[]; summary: string }

const RESERVED_IDS = new Set([
  'SYS-01', 'SYS-02', 'SYS-03', 'SYS-04', 'SYS-05', 'SYS-06',
  'CSP-01', 'SDK-01', 'AF-14', 'UI-MATRIX',
]);

const UI_MATRIX_IDS = ['SYS-02', 'SYS-03', 'SYS-04', 'SYS-05', 'SYS-06'] as const;

export async function runHiddenQa(options: QaRunOptions): Promise<QaOutcome> {
  const { distPath, artifactDir, spec, criteria } = options;
  if (criteria.criteria.some((criterion) => RESERVED_IDS.has(criterion.id))) throw new Error('Acceptance criteria use a reserved trusted QA id');
  if (options.signal?.aborted) throw new Error('QA cancelled before browser launch');
  const screenshotsDir = path.join(artifactDir, 'screenshots');
  await mkdir(screenshotsDir, { recursive: true });
  const appCsp = "default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors http://127.0.0.1:*;";
  const appServer = await serveStatic(distPath, appCsp);
  const hostServer = await startHostServer(appServer.origin);
  const reports: QaReportLike[] = [];
  const screenshots: Screenshot[] = [];
  const engines = options.engines ?? (['chromium', 'webkit'] as const);
  try {
    for (const engine of engines) {
      if (options.signal?.aborted) throw new Error('QA cancelled');
      const startedAt = new Date().toISOString();
      let browser: Browser | null = null;
      let browserContext: BrowserContext | null = null;
      const results: TestResult[] = [];
      const engineShots: Screenshot[] = [];
      const consoleErrors: string[] = [];
      try {
        browser = engine === 'chromium'
          ? await chromium.launch({ headless: options.headless, chromiumSandbox: false })
          : await webkit.launch({ headless: options.headless });
        browserContext = await browser.newContext({ viewport: { width: 960, height: 680 }, colorScheme: 'dark' });
        const page = await browserContext.newPage();
        page.on('pageerror', (error) => consoleErrors.push(error.message));
        page.on('console', (message) => { if (message.type() === 'error') consoleErrors.push(message.text()); });
        await page.goto(`${hostServer.origin}/`, { waitUntil: 'domcontentloaded' });
        await waitForReady(page);
        const frame = page.frameLocator('#app');

        const readyResult: TestResult = { id: 'SYS-01', title: 'SDK host handshake', status: 'fail', durationMs: 0, detail: '' };
        await check(page, readyResult, async () => {
          if (!(await page.evaluate(() => (window as unknown as { __swhiTest: { isReady(): boolean } }).__swhiTest.isReady()))) {
            throw new Error('Host did not receive SDK ready');
          }
          return 'Host completed SDK ready handshake';
        });
        results.push(readyResult);

        const themeResult: TestResult = { id: 'SYS-03', title: 'Light and dark appearance', status: 'fail', durationMs: 0, detail: '' };
        await check(page, themeResult, async () => {
          const setTheme = (mode: 'light' | 'dark') => page.evaluate((value) => (window as unknown as { __swhiTest: { setTheme(mode: string): void } }).__swhiTest.setTheme(value), mode);
          await setTheme('light'); await page.waitForTimeout(160);
          const light = await frame.locator('html').getAttribute('data-theme');
          const surface = await frame.locator('#root').evaluate((root) => {
            const first = root.firstElementChild as HTMLElement | null;
            const pick = (element: Element | null) =>
              element ? getComputedStyle(element).backgroundColor : 'rgba(0, 0, 0, 0)';
            return { root: pick(first ?? root), body: pick(document.body) };
          });
          await setTheme('dark'); await page.waitForTimeout(160);
          const dark = await frame.locator('html').getAttribute('data-theme');
          if (light !== 'light' || dark !== 'dark') throw new Error(`Expected shared theme adapter light/dark; received ${light}/${dark}`);
          const parse = (color: string) => {
            const match = color.match(/rgba?\(([^)]+)\)/);
            if (!match) return null;
            const parts = (match[1] ?? '').split(',').map((part) => Number(part.trim()));
            const [r, g, b, a = 1] = parts;
            if (![r, g, b].every((value) => Number.isFinite(value))) return null;
            return { luminance: 0.299 * (r ?? 0) + 0.587 * (g ?? 0) + 0.114 * (b ?? 0), alpha: a ?? 1 };
          };
          const opaqueLight = [surface.root, surface.body]
            .map(parse)
            .some((value) => value && value.alpha > 0.5 && value.luminance > 140);
          if (!opaqueLight) {
            throw new Error(`Light theme has no opaque light app surface (root=${surface.root}, body=${surface.body})`);
          }
          return 'Shared adapter applied light and dark themes without reload; light surface is opaque';
        });
        results.push(themeResult);

        const dimensionsResult: TestResult = { id: 'SYS-04', title: 'Font scale, accent, material and high contrast', status: 'fail', durationMs: 0, detail: '' };
        await check(page, dimensionsResult, async () => {
          const read = () => frame.locator('html').evaluate((element) => {
            const style = getComputedStyle(element);
            return {
              theme: element.getAttribute('data-theme'),
              fontScale: element.getAttribute('data-font-scale'),
              material: element.getAttribute('data-material'),
              highContrast: element.getAttribute('data-high-contrast'),
              reduceTransparency: element.getAttribute('data-reduce-transparency'),
              actionPrimary: style.getPropertyValue('--swhi-color-action-primary').trim(),
              bodyFontSize: getComputedStyle(document.body).fontSize,
            };
          });
          const baseline = await read();
          await page.evaluate(() => (window as unknown as { __swhiTest: { setOptions(options: Record<string, unknown>): void } }).__swhiTest.setOptions({
            highContrast: true, fontScale: 'large', accent: 'custom', customAccentHex: '#0a84ff', material: 'solid', reducedMotion: true, reducedTransparency: true,
          }));
          await page.waitForTimeout(220);
          const changed = await read();
          if (changed.fontScale !== 'large') throw new Error(`Expected data-font-scale=large; received ${changed.fontScale}`);
          if (changed.material !== 'solid') throw new Error(`Expected data-material=solid; received ${changed.material}`);
          if (changed.highContrast !== 'true') throw new Error(`Expected data-high-contrast=true; received ${changed.highContrast}`);
          if (changed.reduceTransparency !== 'true') throw new Error(`Expected data-reduce-transparency=true; received ${changed.reduceTransparency}`);
          if (!changed.actionPrimary || changed.actionPrimary === baseline.actionPrimary) {
            throw new Error(`Accent token did not change (${baseline.actionPrimary} -> ${changed.actionPrimary})`);
          }
          await page.evaluate(() => (window as unknown as { __swhiTest: { reset(): void } }).__swhiTest.reset());
          await page.waitForTimeout(160);
          return `theme dimensions applied; font ${baseline.bodyFontSize} -> ${changed.bodyFontSize}; accent ${baseline.actionPrimary} -> ${changed.actionPrimary}`;
        });
        results.push(dimensionsResult);

        const controlsResult: TestResult = { id: 'SYS-06', title: 'Interactive controls have accessible names', status: 'fail', durationMs: 0, detail: '' };
        await check(page, controlsResult, async () => {
          const controls = await frame.locator('button, input, select, textarea, a[href], [role="button"], [role="checkbox"], [role="tab"], [role="switch"]').evaluateAll((elements) => {
            const visible = (element: Element): boolean => {
              const rect = element.getBoundingClientRect();
              const style = getComputedStyle(element);
              return rect.width > 0 && rect.height > 0 && style.visibility !== 'hidden' && style.display !== 'none';
            };
            const nameOf = (element: Element): string => {
              const html = element as HTMLElement;
              const aria = html.getAttribute('aria-label')?.trim();
              if (aria) return aria;
              const labelledBy = html.getAttribute('aria-labelledby');
              if (labelledBy) {
                const text = labelledBy.split(/\s+/).map((id) => document.getElementById(id)?.textContent?.trim() ?? '').join(' ').trim();
                if (text) return text;
              }
              const labels = (html as HTMLInputElement).labels;
              if (labels && labels.length > 0) {
                const text = Array.from(labels).map((label) => label.textContent?.trim() ?? '').join(' ').trim();
                if (text) return text;
              }
              const title = html.getAttribute('title')?.trim();
              if (title) return title;
              const text = html.textContent?.trim();
              if (text) return text;
              return html.getAttribute('placeholder')?.trim() ?? '';
            };
            return elements
              .filter((element) => visible(element))
              .map((element) => ({ tag: element.tagName.toLowerCase(), name: nameOf(element).slice(0, 80) }));
          });
          const unnamed = controls.filter((control) => !control.name);
          if (controls.length === 0) throw new Error('No visible interactive control found in the generated app');
          if (unnamed.length > 0) {
            throw new Error(`${unnamed.length}/${controls.length} visible controls lack accessible names: ${unnamed.slice(0, 4).map((control) => control.tag).join(', ')}`);
          }
          return `${controls.length} visible controls have accessible names`;
        });
        results.push(controlsResult);

        const keyboardResult: TestResult = { id: 'SYS-05', title: 'Keyboard focus reaches a visible control', status: 'fail', durationMs: 0, detail: '' };
        await check(page, keyboardResult, async () => {
          await frame.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
          for (let attempt = 1; attempt <= 8; attempt += 1) {
            await page.keyboard.press('Tab');
            await page.waitForTimeout(60);
            const focus = await frame.locator('body').evaluate(() => {
              const element = document.activeElement as HTMLElement | null;
              if (!element || element === document.body) return null;
              const style = getComputedStyle(element);
              const rect = element.getBoundingClientRect();
              return {
                tag: element.tagName.toLowerCase(),
                role: element.getAttribute('role'),
                visible: rect.width > 0 && rect.height > 0,
                outlineWidth: parseFloat(style.outlineWidth || '0'),
                outlineStyle: style.outlineStyle,
                boxShadow: style.boxShadow,
                focusVisible: element.matches(':focus-visible'),
              };
            });
            if (!focus || !focus.visible) continue;
            const interactive = ['button', 'a', 'input', 'select', 'textarea'].includes(focus.tag) || Boolean(focus.role);
            if (!interactive) continue;
            const hasRing = (focus.outlineWidth > 0 && focus.outlineStyle !== 'none') || (focus.boxShadow && focus.boxShadow !== 'none');
            if (!hasRing) throw new Error(`Focused ${focus.tag} has no visible focus ring`);
            return `Tab reached ${focus.tag}${focus.role ? `[role=${focus.role}]` : ''} with a visible focus ring`;
          }
          throw new Error('Tab did not reach a visible interactive control within 8 presses');
        });
        results.push(keyboardResult);

        const responsive: TestResult = { id: 'SYS-02', title: 'Minimum window and responsive overflow', status: 'fail', durationMs: 0, detail: '' };
        await check(page, responsive, async () => {
          const viewports = [[400, 320], [480, 360], [1024, 720], [1440, 900], [1920, 1080]] as const;
          const failures: string[] = [];
          for (const [width, height] of viewports) {
            await page.setViewportSize({ width, height });
            const overflow = await frame.locator('html').evaluate((element) => ({ scrollWidth: element.scrollWidth, clientWidth: element.clientWidth }));
            if (overflow.scrollWidth > overflow.clientWidth + 1) failures.push(`${width}x${height} overflow ${overflow.scrollWidth}/${overflow.clientWidth}`);
          }
          await page.setViewportSize({ width: 960, height: 680 });
          if (failures.length) throw new Error(failures.join('; '));
          return 'No horizontal overflow at 400x320, 480x360, 1024x720, 1440x900, or 1920x1080';
        });
        results.push(responsive);

        await page.evaluate(() => (window as unknown as { __swhiTest: { reset(): void } }).__swhiTest.reset());
        await page.setViewportSize({ width: 960, height: 680 });
        await page.waitForTimeout(160);

        const captureSet: CaptureOptions[] = [
          { theme: 'dark', viewport: '960x680' },
          { theme: 'light', viewport: '960x680' },
          { theme: 'light', viewport: '400x320' },
        ];
        if (engine === 'chromium') {
          captureSet.push(
            { theme: 'light', viewport: '1440x900', material: 'frosted', fontScale: 'compact' },
            { theme: 'dark', viewport: '960x680', fontScale: 'large' },
            { theme: 'light', viewport: '960x680', highContrast: true, accent: '#0a84ff', material: 'solid' }
          );
        }
        for (const captureOptions of captureSet) {
          if (options.signal?.aborted) throw new Error('QA cancelled');
          engineShots.push(await capture(page, screenshotsDir, engine, captureOptions));
        }
        await page.setViewportSize({ width: 960, height: 680 });
        await page.evaluate(() => (window as unknown as { __swhiTest: { reset(): void } }).__swhiTest.reset());
        await page.waitForTimeout(160);

        let populatedCaptured = false;
        for (const criterion of criteria.criteria) {
          if (options.signal?.aborted) throw new Error('QA cancelled');
          const result: TestResult = { id: criterion.id, title: criterion.statement.slice(0, 160), status: 'fail', durationMs: 0, detail: '' };
          await check(page, result, async () => {
            // Every criterion is an independent scenario. Generated apps persist
            // product data, so start from a clean app origin instead of inheriting
            // the previous criterion's tasks.
            await page.frameLocator('#app').locator('body').evaluate(() => {
              try { localStorage.clear(); sessionStorage.clear(); } catch { /* ignore */ }
            });
            await page.reload({ waitUntil: 'domcontentloaded' });
            await waitForReady(page);
            const steps: string[] = [];
            for (const step of criterion.verification.steps) {
              if (options.signal?.aborted) throw new Error('QA cancelled');
              steps.push(await runStep(page, step));
            }
            return steps.join('; ');
          });
          results.push(result);
          if (!populatedCaptured && result.status === 'pass') {
            // Capture an active populated state (data rows, active canvas/game, or visible result panel).
            const populatedCount = await frame
              .locator(
                '[data-testid="task-row"], [data-testid^="task-row-"], [data-testid^="task-item"], [data-testid="record-row"], [data-testid="game-canvas"], [data-game-state="playing"], canvas'
              )
              .count()
              .catch(() => 0);
            if (populatedCount > 0) {
              populatedCaptured = true;
              engineShots.push(
                await capture(page, screenshotsDir, engine, {
                  theme: 'dark', viewport: '960x680', label: 'populated',
                })
              );
              engineShots.push(
                await capture(page, screenshotsDir, engine, {
                  theme: 'light', viewport: '960x680', label: 'populated',
                })
              );
              await page.evaluate(() => (window as unknown as { __swhiTest: { reset(): void } }).__swhiTest.reset());
              await page.waitForTimeout(160);
            }
          }
        }

        const cspResult: TestResult = { id: 'CSP-01', title: 'CSP and script runtime', status: 'fail', durationMs: 0, detail: '' };
        await check(page, cspResult, async () => {
          const runtimeErrors = consoleErrors.filter((message) => !/favicon|Failed to load resource.*404/i.test(message));
          if (runtimeErrors.length) throw new Error(runtimeErrors.slice(0, 4).join('; '));
          return 'No browser script or CSP errors';
        });
        results.push(cspResult);

        const sdkResult: TestResult = { id: 'SDK-01', title: 'SDK handshake remains active', status: 'fail', durationMs: 0, detail: '' };
        await check(page, sdkResult, async () => {
          if (!(await page.evaluate(() => (window as unknown as { __swhiTest: { isReady(): boolean } }).__swhiTest.isReady()))) {
            throw new Error('SDK ready state was lost');
          }
          return 'Host is connected and app.ready remains active';
        });
        results.push(sdkResult);

        const report: QaReportLike = {
          schemaVersion: 1,
          engine,
          browserVersion: browser.version(),
          viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
          origin: appServer.origin,
          version: spec.version,
          artifactSha256: options.distSha256,
          startedAt,
          finishedAt: new Date().toISOString(),
          results,
          passed: results.filter((result) => result.status === 'pass').length,
          failed: results.filter((result) => result.status === 'fail').length,
          skipped: results.filter((result) => result.status === 'skip').length,
          screenshots: engineShots.map((shot) => shot.relativePath),
        };
        reports.push(report);
        screenshots.push(...engineShots);
        await writeFile(path.join(artifactDir, `qa-report-${engine}.json`), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      } catch (error) {
        const detail = (error instanceof Error ? error.message : String(error)).slice(0, 800);
        const report: QaReportLike = {
          schemaVersion: 1,
          engine,
          browserVersion: browser?.version() ?? 'unknown',
          viewport: { width: 960, height: 680, deviceScaleFactor: 1 },
          origin: appServer.origin,
          version: spec.version,
          artifactSha256: options.distSha256,
          startedAt,
          finishedAt: new Date().toISOString(),
          results: [{
            id: 'SYS-00', title: `${engine} QA execution`, status: 'fail', durationMs: 0, detail,
          }],
          passed: 0,
          failed: 1,
          skipped: 0,
          screenshots: engineShots.map((shot) => shot.relativePath),
        };
        reports.push(report);
        await writeFile(path.join(artifactDir, `qa-report-${engine}.json`), `${JSON.stringify(report, null, 2)}\n`, 'utf8');
      } finally {
        await browserContext?.close().catch(() => {});
        await browser?.close().catch(() => {});
      }
    }
  } finally {
    await hostServer.close();
    await appServer.close();
  }
  const everyEnginePass = (id: string) => reports.length === 2 && reports.every((report) => report.results.some((result) => result.id === id && result.status === 'pass'));
  const uiMatrixPassed = UI_MATRIX_IDS.every(everyEnginePass);
  const gates: GateResult[] = [
    {
      id: 'AF-14',
      status: reports.length === 2 && reports.every((report) => report.failed === 0) ? 'pass' : 'fail',
      detail: `通用验收标准与可信 QA 在 ${reports.length}/2 浏览器中通过`,
      evidence: reports.map((report) => `qa-report-${report.engine}.json`),
    },
    {
      id: 'UI-MATRIX',
      status: uiMatrixPassed ? 'pass' : 'fail',
      detail: uiMatrixPassed
        ? '系统 UI 矩阵在 Chromium 与 WebKit 通过：主题、字体缩放、强调色、材质、高对比度、最小窗口、键盘焦点、可访问名称'
        : `系统 UI 矩阵未通过：${UI_MATRIX_IDS.filter((id) => !everyEnginePass(id)).join(', ')}`,
      evidence: reports.map((report) => `qa-report-${report.engine}.json`),
    },
    {
      id: 'CSP-01',
      status: everyEnginePass('CSP-01') ? 'pass' : 'fail',
      detail: '浏览器运行期无脚本/CSP 错误',
      evidence: reports.map((report) => `qa-report-${report.engine}.json`),
    },
    {
      id: 'SDK-01',
      status: everyEnginePass('SDK-01') && everyEnginePass('SYS-01') ? 'pass' : 'fail',
      detail: '在隔离 Host 中完成 SDK 握手与 app.ready',
      evidence: reports.map((report) => `qa-report-${report.engine}.json`),
    },
  ];
  return {
    reports,
    screenshots,
    gates,
    summary: reports.map((report) => `${report.engine}: ${report.passed} passed, ${report.failed} failed`).join('; '),
  };
}
