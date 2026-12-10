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
import type { AcceptanceCriteria, AcceptanceCriterion, GateResult, RunnerJobSpec } from './types.js';

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.ico': 'image/x-icon',
};

interface StaticServer { origin: string; close(): Promise<void> }
interface Screenshot { id: string; relativePath: string; theme: 'light' | 'dark'; viewport: string; scale: string }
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
  const state = { mode:'dark', accent:'theme', material:'liquid-glass', fontScale:'default', reducedMotion:false, revision:1, ready:false, title:'', port:null };
  const iframe = document.getElementById('app');
  const themePayload = () => ({ tokenVersion:1, revision:state.revision, resolvedTheme:state.mode, themeId:'default', presetId:null,
    accentColor:state.accent, customAccentHex:null, material:state.material, reducedMotion:state.reducedMotion,
    reducedTransparency:state.material==='solid', highContrast:false, fontScale:state.fontScale, skinId:'default', supportLevel:'full' });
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
  window.__swhiTest={isReady:()=>state.ready,setTheme:mode=>{state.mode=mode==='light'?'light':'dark';push();},setOptions:options=>{Object.assign(state,options);push();}};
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

function targetLocator(frame: FrameLocator, target: AcceptanceCriterion['verification']['steps'][number]['target']): Locator {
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

async function runStep(frame: FrameLocator, step: AcceptanceCriterion['verification']['steps'][number]): Promise<string> {
  const locator = targetLocator(frame, step.target);
  const timeout = Math.min(step.timeoutMs ?? 2_000, 5_000);
  switch (step.action) {
    case 'click': await locator.click({ timeout }); return 'clicked target';
    case 'fill': await locator.fill(step.value, { timeout }); return 'filled target';
    case 'press': await locator.press(step.value, { timeout }); return `pressed ${step.value}`;
    case 'expectVisible': await locator.waitFor({ state: 'visible', timeout }); return 'target visible';
    case 'expectText': {
      await locator.waitFor({ state: 'visible', timeout });
      const text = await locator.innerText({ timeout });
      if (!text.includes(step.value)) throw new Error(`Expected text ${JSON.stringify(step.value)}; received ${JSON.stringify(text.slice(0, 300))}`);
      return `text matched ${JSON.stringify(step.value)}`;
    }
    case 'expectValue': {
      await locator.waitFor({ state: 'visible', timeout });
      const value = await locator
        .inputValue({ timeout })
        .catch(async () => (await locator.getAttribute('value', { timeout })) ?? '');
      if (!value.includes(step.value)) throw new Error(`Expected value ${JSON.stringify(step.value)}; received ${JSON.stringify(value.slice(0, 300))}`);
      return `value matched ${JSON.stringify(step.value)}`;
    }
    case 'expectCount': {
      const count = await locator.count();
      if (count !== step.value) throw new Error(`Expected ${step.value} matches; received ${count}`);
      return `count matched ${count}`;
    }
  }
  throw new Error('Unsupported acceptance action');
}

async function capture(page: Page, screenshotsDir: string, engine: string, theme: 'light' | 'dark', viewport: string): Promise<Screenshot> {
  const [width,height] = viewport.split('x').map(Number);
  await page.setViewportSize({ width: width ?? 960, height: height ?? 680 });
  if (theme === 'light') await page.evaluate(() => (window as unknown as { __swhiTest:{setTheme(mode:string):void} }).__swhiTest.setTheme('light'));
  else await page.evaluate(() => (window as unknown as { __swhiTest:{setTheme(mode:string):void} }).__swhiTest.setTheme('dark'));
  await page.waitForTimeout(150);
  const id = `${engine}-${theme}-${viewport}`;
  const relativePath = `screenshots/${id}.png`;
  await page.screenshot({ path:path.join(screenshotsDir,`${id}.png`), fullPage:false });
  return { id, relativePath, theme, viewport, scale:'default' };
}

async function check(page: Page, result: TestResult, execute: () => Promise<string>): Promise<void> {
  const started = Date.now();
  try { result.detail = await execute(); result.status = 'pass'; }
  catch(error) { result.status='fail'; result.detail=(error instanceof Error?error.message:String(error)).slice(0,700); }
  result.durationMs=Date.now()-started;
}

export interface QaRunOptions {
  distPath: string; artifactDir: string; spec: RunnerJobSpec; criteria: AcceptanceCriteria;
  headless: boolean; distSha256: string; signal?: AbortSignal;
  engines?: Array<'chromium'|'webkit'>;
}
export interface QaOutcome { reports: QaReportLike[]; screenshots: Screenshot[]; gates: GateResult[]; summary: string }

const RESERVED_IDS = new Set(['SYS-01','SYS-02','SYS-03','CSP-01','SDK-01','AF-14']);

export async function runHiddenQa(options: QaRunOptions): Promise<QaOutcome> {
  const { distPath, artifactDir, spec, criteria } = options;
  if (criteria.criteria.some(criterion => RESERVED_IDS.has(criterion.id))) throw new Error('Acceptance criteria use a reserved trusted QA id');
  if (options.signal?.aborted) throw new Error('QA cancelled before browser launch');
  const screenshotsDir=path.join(artifactDir,'screenshots'); await mkdir(screenshotsDir,{recursive:true});
  const appOriginHolder={value:''};
  const appCsp="default-src 'self'; script-src 'self' 'unsafe-eval'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'none'; object-src 'none'; base-uri 'none'; frame-ancestors http://127.0.0.1:*;";
  const appServer=await serveStatic(distPath,appCsp); appOriginHolder.value=appServer.origin;
  const hostServer=await startHostServer(appServer.origin);
  const reports:QaReportLike[]=[]; const screenshots:Screenshot[]=[];
  const engines=options.engines??(['chromium','webkit'] as const);
  try {
    for(const engine of engines){
      if(options.signal?.aborted) throw new Error('QA cancelled');
      const startedAt=new Date().toISOString(); let browser:Browser|null=null; let browserContext:BrowserContext|null=null;
      const results:TestResult[]=[]; const engineShots:Screenshot[]=[]; const consoleErrors:string[]=[];
      try {
        browser=engine==='chromium'?await chromium.launch({headless:options.headless,chromiumSandbox:false}):await webkit.launch({headless:options.headless});
        browserContext=await browser.newContext({viewport:{width:960,height:680},colorScheme:'dark'});
        const page=await browserContext.newPage();
        page.on('pageerror',error=>consoleErrors.push(error.message));
        page.on('console',message=>{if(message.type()==='error')consoleErrors.push(message.text());});
        await page.goto(`${hostServer.origin}/`,{waitUntil:'domcontentloaded'}); await waitForReady(page);
        const frame=page.frameLocator('#app');
        const readyResult:TestResult={id:'SYS-01',title:'SDK host handshake',status:'fail',durationMs:0,detail:''};
        await check(page,readyResult,async()=> (await page.evaluate(()=> (window as unknown as {__swhiTest:{isReady():boolean}}).__swhiTest.isReady()))?'Host completed SDK ready handshake':'Host did not receive SDK ready');
        results.push(readyResult);
        const themeResult:TestResult={id:'SYS-03',title:'Shared theme adapter updates appearance',status:'fail',durationMs:0,detail:''};
        await check(page,themeResult,async()=>{
          const setTheme=(mode:'light'|'dark')=>page.evaluate(value=>(window as unknown as {__swhiTest:{setTheme(mode:string):void}}).__swhiTest.setTheme(value),mode);
          await setTheme('light'); await page.waitForTimeout(120);
          const light=await page.frameLocator('#app').locator('html').getAttribute('data-theme');
          await setTheme('dark'); await page.waitForTimeout(120);
          const dark=await page.frameLocator('#app').locator('html').getAttribute('data-theme');
          if(light!=='light'||dark!=='dark') throw new Error(`Expected shared theme adapter light/dark; received ${light}/${dark}`);
          return 'Shared adapter applied light and dark themes without reload';
        }); results.push(themeResult);
        const initial=await capture(page,screenshotsDir,engine,'dark','960x680'); engineShots.push(initial);
        const light=await capture(page,screenshotsDir,engine,'light','960x680'); engineShots.push(light);
        const responsive:TestResult={id:'SYS-02',title:'Responsive viewport and horizontal overflow',status:'fail',durationMs:0,detail:''};
        await check(page,responsive,async()=>{
          const viewports=[[480,360],[960,680],[1280,800]] as const; const failures:string[]=[];
          for(const [width,height] of viewports){
            await page.setViewportSize({width,height});
            const overflow=await frame.locator('html').evaluate(element=>({scrollWidth:element.scrollWidth,clientWidth:element.clientWidth}));
            if(overflow.scrollWidth>overflow.clientWidth+1) failures.push(`${width}x${height} overflow ${overflow.scrollWidth}/${overflow.clientWidth}`);
          }
          await page.setViewportSize({width:960,height:680});
          if(failures.length) throw new Error(failures.join('; '));
          return 'No horizontal overflow at 480x360, 960x680, or 1280x800';
        }); results.push(responsive);
        for(const criterion of criteria.criteria){
          if(options.signal?.aborted) throw new Error('QA cancelled');
          const result:TestResult={id:criterion.id,title:criterion.statement,status:'fail',durationMs:0,detail:''};
          await check(page,result,async()=>{
            await page.reload({waitUntil:'domcontentloaded'}); await waitForReady(page);
            const criterionFrame=page.frameLocator('#app'); const steps:string[]=[];
            for(const step of criterion.verification.steps){
              if(options.signal?.aborted) throw new Error('QA cancelled');
              steps.push(await runStep(criterionFrame,step));
            }
            return steps.join('; ');
          });
          results.push(result);
        }
        const cspResult:TestResult={id:'CSP-01',title:'CSP and script runtime',status:'fail',durationMs:0,detail:''};
        await check(page,cspResult,async()=>{
          const runtimeErrors=consoleErrors.filter(message=>!/favicon|Failed to load resource.*404/i.test(message));
          if(runtimeErrors.length) throw new Error(runtimeErrors.slice(0,4).join('; ')); return 'No browser script or CSP errors';
        }); results.push(cspResult);
        const sdkResult:TestResult={id:'SDK-01',title:'SDK handshake remains active',status:'fail',durationMs:0,detail:''};
        await check(page,sdkResult,async()=> (await page.evaluate(()=> (window as unknown as {__swhiTest:{isReady():boolean}}).__swhiTest.isReady()))?'Host is connected and app.ready remains active':'SDK ready state was lost'); results.push(sdkResult);
        const report:QaReportLike={schemaVersion:1,engine,browserVersion:browser.version(),viewport:{width:960,height:680,deviceScaleFactor:1},origin:appServer.origin,version:spec.version,artifactSha256:options.distSha256,startedAt,finishedAt:new Date().toISOString(),results,passed:results.filter(result=>result.status==='pass').length,failed:results.filter(result=>result.status==='fail').length,skipped:results.filter(result=>result.status==='skip').length,screenshots:engineShots.map(shot=>shot.relativePath)};
        reports.push(report); screenshots.push(...engineShots);
        await writeFile(path.join(artifactDir,`qa-report-${engine}.json`),`${JSON.stringify(report,null,2)}\n`,'utf8');
      } catch(error){
        const detail=(error instanceof Error?error.message:String(error)).slice(0,800);
        const report:QaReportLike={schemaVersion:1,engine,browserVersion:browser?.version()??'unknown',viewport:{width:960,height:680,deviceScaleFactor:1},origin:appServer.origin,version:spec.version,artifactSha256:options.distSha256,startedAt,finishedAt:new Date().toISOString(),results:[{id:'SYS-00',title:`${engine} QA execution`,status:'fail',durationMs:0,detail}],passed:0,failed:1,skipped:0,screenshots:engineShots.map(shot=>shot.relativePath)};
        reports.push(report); await writeFile(path.join(artifactDir,`qa-report-${engine}.json`),`${JSON.stringify(report,null,2)}\n`,'utf8');
      } finally { await browserContext?.close().catch(()=>{}); await browser?.close().catch(()=>{}); }
    }
  } finally { await hostServer.close(); await appServer.close(); }
  const everyEnginePass=(id:string)=>reports.length===2&&reports.every(report=>report.results.some(result=>result.id===id&&result.status==='pass'));
  const gates:GateResult[]=[
    {id:'AF-14',status:reports.length===2&&reports.every(report=>report.failed===0)?'pass':'fail',detail:`通用验收标准与可信 QA 在 ${reports.length}/2 浏览器中通过`,evidence:reports.map(report=>`qa-report-${report.engine}.json`)},
    {id:'CSP-01',status:everyEnginePass('CSP-01')?'pass':'fail',detail:'浏览器运行期无脚本/CSP 错误',evidence:reports.map(report=>`qa-report-${report.engine}.json`)},
    {id:'SDK-01',status:everyEnginePass('SDK-01')&&everyEnginePass('SYS-01')?'pass':'fail',detail:'在隔离 Host 中完成 SDK 握手与 app.ready',evidence:reports.map(report=>`qa-report-${report.engine}.json`)},
  ];
  return {reports,screenshots,gates,summary:reports.map(report=>`${report.engine}: ${report.passed} passed, ${report.failed} failed`).join('; ')};
}
