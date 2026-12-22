import fs from 'node:fs';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import path from 'node:path';
import { build as esbuild } from 'esbuild';
import { expect, test } from '@playwright/test';

const ROOT_DIR = path.resolve(import.meta.dirname, '../..');
const SYSTEM_DIST_DIR = path.join(ROOT_DIR, 'apps/system/dist');
const SDK_DIST_ENTRY = path.join(ROOT_DIR, 'packages/system-sdk/dist/index.js');

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.woff2': 'font/woff2',
};

// Minimal 1x1 transparent PNG
const TRANSPARENT_PNG = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=',
  'base64'
);

async function bundleRealCompiledSdk(): Promise<string> {
  if (!fs.existsSync(SDK_DIST_ENTRY)) {
    throw new Error(
      `Missing compiled SDK at ${SDK_DIST_ENTRY}. Run "pnpm --filter @swhi/system-sdk build" first.`
    );
  }
  const result = await esbuild({
    entryPoints: [SDK_DIST_ENTRY],
    bundle: true,
    format: 'esm',
    platform: 'browser',
    write: false,
  });
  const text = result.outputFiles?.[0]?.text;
  if (!text) throw new Error('Failed to bundle @swhi/system-sdk for browser E2E');
  return text;
}

interface MockServers {
  hostOrigin: string;
  appOrigin: string;
  setSessionStatus: (status: 'authenticated' | 'locked') => void;
  setAppEntryPath: (entryPath: string) => void;
  releaseHeldImages: () => void;
  getDocRequests: () => string[];
  clearDocRequests: () => void;
  resetState: () => void;
  close: () => Promise<void>;
}

async function startDualOriginServers(): Promise<MockServers> {
  if (!fs.existsSync(path.join(SYSTEM_DIST_DIR, 'index.html'))) {
    throw new Error(
      `Missing production build at ${SYSTEM_DIST_DIR}. Run "pnpm --filter @swhi/system build" first.`
    );
  }

  const bundledSdkCode = await bundleRealCompiledSdk();
  let sessionStatus: 'authenticated' | 'locked' = 'authenticated';
  let appEntryPath = '/';
  const heldResponses = new Set<http.ServerResponse>();
  const docRequests: string[] = [];
  let failOnceCounter = 0;

  // Server B: Cross-origin App origin serving the REAL compiled `@swhi/system-sdk` + test pages
  const appServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (url.pathname === '/sdk.js') {
      res.writeHead(200, { 'Content-Type': 'application/javascript; charset=utf-8' });
      res.end(bundledSdkCode);
      return;
    }

    if (url.pathname === '/hang-image') {
      // Intentionally holds response open until releaseHeldImages() or disconnect
      res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
      heldResponses.add(res);
      req.on('close', () => {
        heldResponses.delete(res);
      });
      return;
    }

    if (url.pathname === '/delayed-image') {
      const timer = setTimeout(() => {
        if (!res.writableEnded) {
          res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'no-store' });
          res.end(TRANSPARENT_PNG);
        }
      }, 300);
      req.on('close', () => clearTimeout(timer));
      return;
    }

    docRequests.push(req.url ?? '/');

    if (url.pathname === '/probe-l-busy-dirty') {
      // Probe L: unmodified compiled SDK, dirty=true, user types into #note, hanging image,
      // 250ms synchronous busy task on load.
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe L Busy Dirty</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <input id="note" data-testid="dirty-note" type="text" value="" />
    <button id="btn-go-non-sdk" type="button">Go Non-SDK</button>
    <img id="hold" src="/hang-image" alt="hold" />
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      window.addEventListener('load', () => {
        setTimeout(() => {
          const start = performance.now();
          while (performance.now() - start < 250) {}
        }, 0);
      });
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      routeEl.textContent = boot.initialRoute;
      await client.window.setDirty(true, 'unsaved-note');
      client.navigation.onOpenRoute((route) => {
        routeEl.textContent = route;
      });
      document.getElementById('btn-go-non-sdk').addEventListener('click', () => {
        window.location.href = '/non-sdk';
      });
      document.querySelector('[data-testid="app-status"]').textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/probe-m-busy-880') {
      // Probe M: unmodified compiled SDK, hanging image, 880ms busy main thread after load
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe M Busy 880ms</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <div data-testid="doc-marker"></div>
    <img id="hold" src="/hang-image" alt="hold" />
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const marker = 'alive-' + Math.random().toString(36).slice(2, 10);
      window.__DOC_MARKER = marker;
      document.querySelector('[data-testid="doc-marker"]').textContent = marker;
      window.addEventListener('load', () => {
        setTimeout(() => {
          const start = performance.now();
          while (performance.now() - start < 880) {}
        }, 0);
      });
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      routeEl.textContent = boot.initialRoute;
      client.navigation.onOpenRoute((route) => {
        routeEl.textContent = route;
      });
      await client.spotlight.setCommands([
        { id: 'busy-nav', title: '繁忙文档动态命令', mode: 'navigate', route: '/busy-ok', keywords: ['busy'] },
      ]);
      document.querySelector('[data-testid="app-status"]').textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/probe-g-cold-start') {
      // Probe G: unmodified compiled SDK delayed 1.8s on cold start
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe G Slow Cold Start</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const routeEl = document.querySelector('[data-testid="app-route"]');
      setTimeout(async () => {
        const client = await createWorkspaceClient({ handshakeTimeoutMs: 10000 });
        const boot = await client.app.getBootInfo();
        routeEl.textContent = boot.initialRoute;
        client.navigation.onOpenRoute((route) => {
          routeEl.textContent = route;
        });
        document.querySelector('[data-testid="app-status"]').textContent = 'ready';
      }, 1800);
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/probe-h-fail-once') {
      // Probe H: first load rejects handshake ACK immediately (-> failed), subsequent loads succeed via real SDK
      failOnceCounter += 1;
      const shouldFail = failOnceCounter === 1;
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      if (shouldFail) {
        res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe H Fail First</title></head>
  <body>
    <div data-testid="app-status">failing</div>
    <script>
      window.addEventListener('message', (event) => {
        if (!event.data || event.data.kind !== 'handshake:init') return;
        const port = event.ports && event.ports[0];
        if (!port) return;
        port.start();
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'handshake:ack',
          nonce: event.data.nonce,
          ok: false,
          error: { code: 'UNSUPPORTED_VERSION', message: 'Simulated initial failure' },
        });
      });
      window.parent.postMessage({ protocol: 'swhi.workspace', version: 1, kind: 'handshake:ready' }, '*');
    </script>
  </body>
</html>`);
      } else {
        res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe H Recovered</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      routeEl.textContent = boot.initialRoute;
      client.navigation.onOpenRoute((route) => {
        routeEl.textContent = route;
      });
      document.querySelector('[data-testid="app-status"]').textContent = 'ready';
    </script>
  </body>
</html>`);
      }
      return;
    }

    if (url.pathname === '/probe-p-revoke') {
      // Probe P & I: unmodified compiled SDK, hanging image, targetless draft command,
      // 230ms busy task on load that immediately calls setCommands([]) before yielding!
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe P Revoke During Probe</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <div data-testid="exec-calls">[]</div>
    <div data-testid="revoke-ack">no</div>
    <button id="btn-reregister" type="button">Reregister Draft</button>
    <img id="hold" src="/hang-image" alt="hold" />
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const calls = [];
      const callsEl = document.querySelector('[data-testid="exec-calls"]');
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const revokeAckEl = document.querySelector('[data-testid="revoke-ack"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      routeEl.textContent = boot.initialRoute;
      client.navigation.onOpenRoute((route) => {
        routeEl.textContent = route;
      });
      client.spotlight.onExecuteCommand(async (inv) => {
        calls.push(inv.input?.text ?? '');
        callsEl.textContent = JSON.stringify(calls);
        return { status: 'draft_ready', route: '/draft-ok', message: '草稿已生成' };
      });
      async function registerDraft() {
        await client.spotlight.setCommands([
          {
            id: 'quick-memo',
            title: '快速备忘草稿',
            mode: 'draft',
            keywords: ['备忘', 'memo'],
            input: { placeholder: '输入备忘…', submitLabel: '提交备忘', maxLength: 200, required: true },
          },
        ]);
      }
      await registerDraft();
      window.addEventListener('load', () => {
        setTimeout(() => {
          const start = performance.now();
          while (performance.now() - start < 230) {}
          void client.spotlight.setCommands([]).then(() => {
            revokeAckEl.textContent = 'yes';
          });
        }, 0);
      });
      document.getElementById('btn-reregister').addEventListener('click', () => {
        void registerDraft();
      });
      document.querySelector('[data-testid="app-status"]').textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/probe-d-dynamic-nav') {
      // Probe D: hanging image, real compiled SDK, dynamic navigate command + nav to /non-sdk
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Probe D Dynamic Nav</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <button id="btn-reload-non-sdk" type="button">Go Non-SDK</button>
    <img id="hold" src="/hang-image" alt="hold" />
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      routeEl.textContent = boot.initialRoute;
      client.navigation.onOpenRoute((route) => {
        routeEl.textContent = route;
      });
      await client.spotlight.setCommands([
        { id: 'dyn-target-nav', title: '动态目标页', mode: 'navigate', route: '/dyn-target', keywords: ['动态目标'] },
      ]);
      document.getElementById('btn-reload-non-sdk').addEventListener('click', () => {
        window.location.href = '/non-sdk';
      });
      document.querySelector('[data-testid="app-status"]').textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/probe-legacy-hang') {
      // Probes B & N: Legacy V0 SDK (no supportsLivenessPing) with hanging image + nav to /non-sdk
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Legacy SDK Hang</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="app-route">/</div>
    <button id="btn-legacy-open-spotlight" type="button">Legacy Open Spotlight</button>
    <button id="btn-reload-non-sdk" type="button">Go Non-SDK</button>
    <img id="hold" src="/hang-image" alt="hold" />
    <script>
      let activePort = null;
      const routeEl = document.querySelector('[data-testid="app-route"]');
      window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.kind !== 'handshake:init') return;
        const port = event.ports && event.ports[0];
        if (!port) return;
        activePort = port;
        port.onmessage = (evt) => {
          const msg = evt.data;
          if (msg && msg.kind === 'event' && msg.event === 'navigation.openRoute' && msg.payload) {
            routeEl.textContent = msg.payload.route;
          }
          if (msg && msg.kind === 'response' && msg.requestId === 'legacy-boot' && msg.ok && msg.result) {
            routeEl.textContent = msg.result.initialRoute;
          }
        };
        port.start();
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'handshake:ack',
          nonce: data.nonce,
          ok: true,
        });
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'request',
          requestId: 'legacy-ready',
          method: 'app.ready',
        });
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'request',
          requestId: 'legacy-boot',
          method: 'app.getBootInfo',
        });
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'request',
          requestId: 'legacy-cmds',
          method: 'spotlight.setCommands',
          payload: {
            commands: [{ id: 'legacy-old', title: '旧版目标页', keywords: ['old', '旧版'], route: '/old' }],
          },
        });
        document.querySelector('[data-testid="app-status"]').textContent = 'ready';
      });
      document.getElementById('btn-legacy-open-spotlight').addEventListener('click', () => {
        if (activePort) {
          activePort.postMessage({
            protocol: 'swhi.workspace',
            version: 1,
            kind: 'request',
            requestId: 'legacy-open-' + Date.now(),
            method: 'spotlight.open',
          });
        }
      });
      document.getElementById('btn-reload-non-sdk').addEventListener('click', () => {
        window.location.href = '/non-sdk';
      });
      window.parent.postMessage({ protocol: 'swhi.workspace', version: 1, kind: 'handshake:ready' }, '*');
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/non-sdk') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Non-SDK Page</title></head>
  <body><div data-testid="non-sdk-page">Loaded page without SWHI SDK</div></body>
</html>`);
      return;
    }

    if (url.pathname === '/stall-ack-then-nav') {
      // P1-2 Path B: Doc 1 sends handshake:ready, receives handshake:init, does NOT send ACK,
      // and immediately navigates to /doc2-sdk!
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Doc 1 Stall ACK</title></head>
  <body>
    <div data-testid="doc-id">doc1</div>
    <script>
      window.addEventListener('message', (event) => {
        if (event.data && event.data.kind === 'handshake:init') {
          window.location.href = '/doc2-sdk';
        }
      });
      window.parent.postMessage({
        protocol: 'swhi.workspace',
        version: 1,
        kind: 'handshake:ready',
        clientConnectionId: 'doc1-stalled-conn',
      }, '*');
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/doc2-sdk') {
      // P1-2 Path B Doc 2: real compiled SDK sends a SINGLE handshake:ready before its own load
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Doc 2 Real SDK</title></head>
  <body>
    <div data-testid="doc-id">doc2</div>
    <div data-testid="app-status">booting</div>
    <img src="/delayed-image" alt="slow" />
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const statusEl = document.querySelector('[data-testid="app-status"]');
      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      await client.spotlight.setCommands([
        {
          id: 'doc2-ready-cmd',
          title: 'Doc2 动态命令',
          mode: 'navigate',
          route: '/doc2-ready',
          keywords: ['doc2'],
        },
      ]);
      statusEl.textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/legacy-sdk') {
      // Legacy V0 SDK: NO clientConnectionId on handshake:ready, NO supportsLivenessPing on ack,
      // NO ping/pong responder, slow image so handshake completes BEFORE first load!
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Legacy SDK</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="doc-load-fired">no</div>
    <img src="/delayed-image" alt="slow" />
    <script>
      window.addEventListener('load', () => {
        document.querySelector('[data-testid="doc-load-fired"]').textContent = 'yes';
      });
      window.addEventListener('message', (event) => {
        const data = event.data;
        if (!data || data.kind !== 'handshake:init') return;
        const port = event.ports[0];
        if (!port) return;
        port.start();
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'handshake:ack',
          nonce: data.nonce,
          ok: true,
        });
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'request',
          requestId: 'legacy-ready',
          method: 'app.ready',
        });
        port.postMessage({
          protocol: 'swhi.workspace',
          version: 1,
          kind: 'request',
          requestId: 'legacy-cmds',
          method: 'spotlight.setCommands',
          payload: {
            commands: [{ id: 'legacy-v0-cmd', title: '旧版导航命令', keywords: ['legacy'], route: '/legacy' }],
          },
        });
        document.querySelector('[data-testid="app-status"]').textContent = 'ready';
      });
      window.parent.postMessage({ protocol: 'swhi.workspace', version: 1, kind: 'handshake:ready' }, '*');
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/delayed-sdk') {
      // Order A: `load` fires FIRST, then real compiled SDK connects 150ms AFTER `window.onload`
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Delayed SDK (load before ready)</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="doc-load-fired">no</div>
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      window.addEventListener('load', () => {
        document.querySelector('[data-testid="doc-load-fired"]').textContent = 'yes';
        setTimeout(async () => {
          const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
          await client.spotlight.setCommands([
            { id: 'order-a-cmd', title: '后握手动态命令', route: '/order-a', keywords: ['ordera'] },
          ]);
          document.querySelector('[data-testid="app-status"]').textContent = 'ready';
        }, 150);
      });
    </script>
  </body>
</html>`);
      return;
    }

    if (url.pathname === '/late-bind-sdk') {
      // P1-3 real compiled SDK: subscribes onCancelCommand + setCommands BEFORE binding onExecuteCommand
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Late Bind SDK</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="handler-invocations">[]</div>
    <button id="btn-bind-late-handler" type="button">Bind onExecuteCommand Late</button>
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      const statusEl = document.querySelector('[data-testid="app-status"]');
      const invocationsEl = document.querySelector('[data-testid="handler-invocations"]');
      const receivedTexts = [];

      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      client.spotlight.onCancelCommand(() => {});
      await client.spotlight.setCommands([
        {
          id: 'send-group-message',
          title: '发送消息',
          mode: 'draft',
          requiredPermission: 'im:message:send',
          target: { id: 'group-water-01', type: 'project-group', label: '引江补汉工程项目群' },
          input: { placeholder: '输入草稿…', submitLabel: '生成草稿并确认', maxLength: 500, required: true },
        },
      ]);

      document.getElementById('btn-bind-late-handler').addEventListener('click', () => {
        client.spotlight.onExecuteCommand(async (inv) => {
          receivedTexts.push(inv.input?.text ?? '');
          invocationsEl.textContent = JSON.stringify(receivedTexts);
          return {
            status: 'draft_ready',
            route: '/groups/group-water-01',
            targetId: inv.target?.id,
            targetType: inv.target?.type,
            targetLabel: inv.target?.label,
          };
        });
      });

      statusEl.textContent = 'ready';
    </script>
  </body>
</html>`);
      return;
    }

    // Default `/`, `/slow-load` (hanging image), and `/slow-load-then-complete` (300ms image)
    const imgTag =
      url.pathname === '/slow-load'
        ? '<img src="/hang-image" alt="hanging" />'
        : url.pathname === '/slow-load-then-complete'
          ? '<img src="/delayed-image" alt="delayed" />'
          : '';
    const autoEnterGroupA = url.pathname === '/slow-load-then-complete';

    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    res.end(`<!doctype html>
<html>
  <head><meta charset="utf-8"><title>Real SDK Cross-Origin Message Fixture</title></head>
  <body>
    <div data-testid="app-status">booting</div>
    <div data-testid="doc-load-fired">no</div>
    <div data-testid="app-route">/</div>
    <div data-testid="app-route-history"></div>
    <div data-testid="app-drafts">[]</div>
    <button id="btn-group-a" type="button">Enter Group A</button>
    <button id="btn-group-b" type="button">Enter Group B</button>
    <button id="btn-open-spotlight" type="button">Open Spotlight via SDK</button>
    <button id="btn-mode-normal" type="button">Normal Receipt Mode</button>
    <button id="btn-mode-omit-type" type="button">Omit TargetType Mode</button>
    <button id="btn-mode-wrong-type" type="button">Wrong TargetType Mode</button>
    <button id="btn-reload-non-sdk" type="button">Reload Non-SDK</button>
    ${imgTag}
    <script type="module">
      import { createWorkspaceClient } from '/sdk.js';
      window.addEventListener('load', () => {
        document.querySelector('[data-testid="doc-load-fired"]').textContent = 'yes';
      });

      const routeHistory = [];
      const drafts = [];
      let receiptMode = 'normal';
      const groups = {
        'group-water-01': { id: 'group-water-01', name: '引江补汉工程项目群' },
        'group-flood-02': { id: 'group-flood-02', name: '防汛应急调度群' },
      };

      const statusEl = document.querySelector('[data-testid="app-status"]');
      const routeEl = document.querySelector('[data-testid="app-route"]');
      const historyEl = document.querySelector('[data-testid="app-route-history"]');
      const draftsEl = document.querySelector('[data-testid="app-drafts"]');

      function recordRoute(route) {
        routeHistory.push(route);
        routeEl.textContent = route;
        historyEl.textContent = JSON.stringify(routeHistory);
      }

      const client = await createWorkspaceClient({ handshakeTimeoutMs: 5000 });
      const boot = await client.app.getBootInfo();
      recordRoute(boot.initialRoute);

      client.navigation.onOpenRoute((route) => {
        recordRoute(route);
      });

      client.spotlight.onExecuteCommand(async (inv) => {
        const target = inv.target && groups[inv.target.id];
        if (!target) {
          return { status: 'rejected', code: 'TARGET_INVALID', message: '目标群无效' };
        }
        if (receiptMode === 'omit-target-type') {
          return {
            status: 'draft_ready',
            route: '/other-kind/same-id',
            targetId: target.id,
            targetLabel: target.name,
          };
        }
        if (receiptMode === 'wrong-target-type') {
          return {
            status: 'draft_ready',
            route: '/other-kind/same-id',
            targetId: target.id,
            targetType: 'direct-chat',
            targetLabel: target.name,
          };
        }
        drafts.push({
          invocationId: inv.invocationId,
          groupId: target.id,
          text: inv.input?.text,
          status: 'awaiting_confirmation',
        });
        draftsEl.textContent = JSON.stringify(drafts);
        return {
          status: 'draft_ready',
          route: '/groups/' + target.id,
          targetId: target.id,
          targetType: 'project-group',
          targetLabel: target.name,
          message: '已在「' + target.name + '」生成消息草稿',
        };
      });

      async function enterGroup(groupId) {
        const g = groups[groupId];
        recordRoute('/groups/' + g.id);
        await client.spotlight.setCommands([
          {
            id: 'send-group-message',
            title: '发送消息',
            subtitle: '向「' + g.name + '」撰写消息草稿',
            group: '当前项目群',
            keywords: ['发送', '发消息', g.name],
            mode: 'draft',
            route: '/groups/' + g.id,
            requiredPermission: 'im:message:send',
            target: { id: g.id, type: 'project-group', label: g.name },
            targetPolicy: 'lock-and-revalidate',
            input: { placeholder: '输入消息草稿…', submitLabel: '生成草稿并确认', maxLength: 500, required: true },
          },
        ]);
      }

      document.getElementById('btn-group-a').addEventListener('click', () => void enterGroup('group-water-01'));
      document.getElementById('btn-group-b').addEventListener('click', () => void enterGroup('group-flood-02'));
      document.getElementById('btn-open-spotlight').addEventListener('click', () => void client.spotlight.open());
      document.getElementById('btn-mode-normal').addEventListener('click', () => { receiptMode = 'normal'; });
      document.getElementById('btn-mode-omit-type').addEventListener('click', () => { receiptMode = 'omit-target-type'; });
      document.getElementById('btn-mode-wrong-type').addEventListener('click', () => { receiptMode = 'wrong-target-type'; });
      document.getElementById('btn-reload-non-sdk').addEventListener('click', () => { window.location.href = '/non-sdk'; });

      if (${autoEnterGroupA ? 'true' : 'false'}) {
        await enterGroup('group-water-01');
      }
      statusEl.textContent = 'ready';
    </script>
  </body>
</html>`);
  });

  await new Promise<void>((resolve) => appServer.listen(0, '127.0.0.1', resolve));
  const appPort = (appServer.address() as AddressInfo).port;
  const appOrigin = `http://127.0.0.1:${appPort}`;

  let prefRevision = 1;
  let storedPrefs = {
    theme: 'light',
    themeId: 'panda',
    accentColor: 'theme',
    customAccentHex: null,
    material: 'liquid-glass',
    density: 'regular',
    fontScale: 'default',
    immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
    dock: {
      pinnedAppIds: ['im.message'],
      iconSize: 56,
      magnification: true,
      autoHide: false,
      position: 'bottom',
      minimizeEffect: 'scale',
    },
    launchpad: {
      appOrder: [],
    },
    widgets: { items: [] },
    accessibility: {
      reduceMotion: true,
      reduceTransparency: false,
      highContrast: false,
    },
    windowRestore: [],
  };

  // Server A: Host origin serving real production `apps/system/dist` + test-only mock `/api/v1/*`
  const hostServer = http.createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://127.0.0.1');

    if (url.pathname.startsWith('/api/v1/')) {
      const sendJson = (status: number, body: unknown) => {
        res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify(body));
      };

      if (url.pathname === '/api/v1/auth/session' && req.method === 'GET') {
        sendJson(200, {
          status: sessionStatus,
          user: {
            id: '11111111-1111-4111-8111-111111111111',
            login: 'tester',
            displayName: '联调测试员',
            roles: ['employee'],
            status: 'active',
          },
          expiresAt: '2027-01-01T00:00:00.000Z',
          lockedAt: sessionStatus === 'locked' ? new Date().toISOString() : null,
          csrfToken: 'e2e-csrf-token-1234567890',
          serverTime: new Date().toISOString(),
          timezone: 'Asia/Shanghai',
        });
        return;
      }

      if (url.pathname === '/api/v1/me/apps' && req.method === 'GET') {
        sendJson(200, {
          apps: [
            {
              manifest: {
                schemaVersion: 1,
                id: 'im.message',
                version: '1.0.0',
                name: '消息协作',
                description: '跨域 iframe 联调测试应用',
                aliases: ['消息', 'message', 'im'],
                icon: 'icon:message',
                category: 'communication',
                trustMode: 'trusted_internal',
                entry: `${appOrigin}${appEntryPath}`,
                allowedOrigins: [appOrigin],
                defaultRoute: '/',
                window: {
                  defaultMode: 'normal',
                  defaultWidth: 880,
                  defaultHeight: 560,
                  minWidth: 480,
                  minHeight: 320,
                  singleton: true,
                  resizable: true,
                  maximizable: true,
                },
                sandbox: { allowSameOrigin: true, allowForms: true },
                appearance: {
                  support: 'full',
                  tokenVersion: 1,
                  supportedModes: ['light', 'dark'],
                  supportsDensity: true,
                },
                widgets: [],
                capabilities: ['window:title', 'window:control', 'theme:read', 'navigation:receive', 'context:write'],
                spotlightCommands: [
                  {
                    id: 'view-unread',
                    title: '查看未读消息',
                    subtitle: '进入未读消息列表',
                    group: '消息',
                    keywords: ['未读', 'unread', '消息'],
                    mode: 'navigate',
                    route: '/unread',
                    requiredPermission: 'im:message:read',
                  },
                ],
                sdkVersion: { min: 1, max: 1 },
              },
              grantedCapabilities: ['window:title', 'window:control', 'theme:read', 'navigation:receive', 'context:write'],
              grantedPermissions: ['im:message:read', 'im:message:send'],
              enabled: true,
              revision: 1,
            },
          ],
        });
        return;
      }

      if (url.pathname === '/api/v1/me/preferences' && req.method === 'GET') {
        sendJson(200, {
          schemaVersion: 1,
          revision: prefRevision,
          preferences: storedPrefs,
          updatedAt: new Date().toISOString(),
        });
        return;
      }

      if (url.pathname === '/api/v1/me/preferences' && req.method === 'PUT') {
        let rawBody = '';
        req.on('data', (chunk) => {
          rawBody += String(chunk);
        });
        req.on('end', () => {
          try {
            const parsed = JSON.parse(rawBody) as { preferences?: typeof storedPrefs };
            if (parsed.preferences) storedPrefs = parsed.preferences;
          } catch {
            // ignore
          }
          prefRevision += 1;
          sendJson(200, {
            schemaVersion: 1,
            revision: prefRevision,
            preferences: storedPrefs,
            updatedAt: new Date().toISOString(),
          });
        });
        return;
      }

      if (url.pathname === '/api/v1/me/notifications' && req.method === 'GET') {
        sendJson(200, { items: [], unreadCount: 0, nextCursor: null });
        return;
      }

      if (url.pathname === '/api/v1/me/widgets' && req.method === 'GET') {
        sendJson(200, { widgets: [] });
        return;
      }

      sendJson(404, { error: { code: 'NOT_FOUND', message: url.pathname } });
      return;
    }

    const cleanPath = url.pathname === '/' ? '/index.html' : url.pathname;
    let filePath = path.join(SYSTEM_DIST_DIR, cleanPath);
    if (!fs.existsSync(filePath) || fs.statSync(filePath).isDirectory()) {
      filePath = path.join(SYSTEM_DIST_DIR, 'index.html');
    }
    const ext = path.extname(filePath);
    res.writeHead(200, { 'Content-Type': MIME_TYPES[ext] ?? 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
  });

  await new Promise<void>((resolve) => hostServer.listen(0, '127.0.0.1', resolve));
  const hostPort = (hostServer.address() as AddressInfo).port;
  const hostOrigin = `http://127.0.0.1:${hostPort}`;

  return {
    hostOrigin,
    appOrigin,
    setSessionStatus: (next) => {
      sessionStatus = next;
    },
    setAppEntryPath: (next) => {
      appEntryPath = next;
    },
    releaseHeldImages: () => {
      for (const r of Array.from(heldResponses)) {
        try {
          if (!r.writableEnded) {
            r.end(TRANSPARENT_PNG);
          }
        } catch {
          // ignore
        }
      }
      heldResponses.clear();
    },
    getDocRequests: () => [...docRequests],
    clearDocRequests: () => {
      docRequests.length = 0;
    },
    resetState: () => {
      sessionStatus = 'authenticated';
      appEntryPath = '/';
      storedPrefs = { ...storedPrefs, windowRestore: [] };
      prefRevision += 1;
      docRequests.length = 0;
      failOnceCounter = 0;
    },
    close: async () => {
      for (const r of heldResponses) {
        try {
          r.destroy();
        } catch {
          // ignore
        }
      }
      heldResponses.clear();
      await Promise.all([
        new Promise<void>((resolve) => hostServer.close(() => resolve())),
        new Promise<void>((resolve) => appServer.close(() => resolve())),
      ]);
    },
  };
}

test.describe('Real Browser + Real Compiled SDK + Cross-Origin Iframe Spotlight V1 Acceptance', () => {
  let servers: MockServers;

  test.beforeAll(async () => {
    servers = await startDualOriginServers();
  });

  test.afterAll(async () => {
    await servers?.close();
  });

  test.beforeEach(() => {
    servers.resetState();
  });

  test('Flow 1: static wake-up, same-route re-dispatch, target-locked draft, P2-4 strict targetType, P1-5 reconnect-period /unread recovery, and P2-1 cross-tab lock', async ({
    page,
  }) => {
    expect(servers.hostOrigin).not.toBe(servers.appOrigin);

    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    // 1. Static manifest discovery before launch -> Ctrl+K, search "查看未读消息", Enter
    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await expect(page.getByTestId('spotlight-item-manifest-cmd:im.message:view-unread')).toBeVisible();
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');

    // 2. App enters Project Group A internally -> legacy spotlight.open() + same-route re-dispatch
    await frame.locator('#btn-group-a').click();
    await expect(frame.getByTestId('app-route')).toHaveText('/groups/group-water-01');
    await frame.locator('#btn-open-spotlight').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
    await expect(frame.getByTestId('app-route-history')).toHaveText(
      JSON.stringify(['/unread', '/groups/group-water-01', '/unread'])
    );

    // 3. P2-4 counterexamples in real Chromium: omit targetType & wrong targetType MUST be rejected without navigating
    await frame.locator('#btn-group-a').click();
    await frame.locator('#btn-mode-omit-type').click();
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]').click();
    await page.getByTestId('spotlight-command-input').fill('缺targetType反例');
    await page.getByTestId('spotlight-command-input').press('Enter');
    await expect(page.getByTestId('spotlight-execution-error')).toContainText('targetId/targetType');
    await expect(page.getByTestId('spotlight-draft-composer')).toBeVisible();
    await expect(frame.getByTestId('app-route')).toHaveText('/groups/group-water-01');

    await frame.locator('#btn-mode-wrong-type').evaluate((el) => (el as HTMLButtonElement).click());
    await page.getByTestId('spotlight-command-input').fill('错targetType反例');
    await page.getByTestId('spotlight-command-input').press('Enter');
    await expect(page.getByTestId('spotlight-execution-error')).toContainText('targetId/targetType');
    await expect(frame.getByTestId('app-route')).toHaveText('/groups/group-water-01');

    // Switch back to normal receipt mode + mid-input switch to Group B -> locks A, warns, delivers strictly to A
    await frame.locator('#btn-mode-normal').evaluate((el) => (el as HTMLButtonElement).click());
    await page.getByTestId('spotlight-command-input').fill('真实浏览器跨域锁定目标草稿');
    await frame.locator('#btn-group-b').evaluate((el) => (el as HTMLButtonElement).click());
    await expect(page.getByTestId('spotlight-target-warning')).toContainText('防汛应急调度群');
    await expect(page.getByTestId('spotlight-locked-target')).toContainText('引江补汉工程项目群');
    await page.getByTestId('spotlight-command-input').press('Enter');
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0);
    await expect(frame.getByTestId('app-drafts')).toContainText('"groupId":"group-water-01"');
    await expect(frame.getByTestId('app-drafts')).toContainText('真实浏览器跨域锁定目标草稿');
    await expect(frame.getByTestId('app-drafts')).not.toContainText('group-flood-02');

    // 4. P1-5 counterexample: navigate to `/non-sdk`, then IMMEDIATELY (during reconnect window before 25s timeout)
    //    choose static "查看未读消息" -> MUST NOT stay stuck on /non-sdk; MUST recover back to `/unread`!
    await frame.locator('#btn-reload-non-sdk').click();
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(0);

    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await expect(page.getByTestId('spotlight-item-manifest-cmd:im.message:view-unread')).toBeVisible();
    await page.keyboard.press('Enter');

    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');

    // 5. P2-1: Cross-tab lock while Spotlight is open -> exits immediately, LockScreen shows, Enter not intercepted
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
    servers.setSessionStatus('locked');
    await page.evaluate(() => {
      const ch = new BroadcastChannel('swhi:system:sync:v1');
      ch.postMessage({ type: 'session.locked', timestamp: Date.now() });
      ch.close();
    });
    await expect(page.getByTestId('lock-screen-card')).toBeVisible();
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0);
    const defaultPrevented = await page.evaluate(() => {
      const evt = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
      window.dispatchEvent(evt);
      return evt.defaultPrevented;
    });
    expect(defaultPrevented).toBe(false);
  });

  test('Flow 2 (P1-2 Path A): interrupted initial load with hanging subresource purges dynamic commands within ~350ms and recovers via static /unread; both normal initial load orders & legacy SDK survive', async ({
    page,
  }) => {
    // 2a. Interrupted initial load: hanging image keeps Doc 1 at `interactive`, handshake + Group A commands complete,
    //     then iframe navigates to `/non-sdk` (first load event Host sees!) -> liveness probe purges commands fast!
    servers.setAppEntryPath('/slow-load');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('doc-load-fired')).toHaveText('no');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');

    // Enter Group A while Doc 1 is still `interactive` (`doc-load-fired === 'no'`)
    await frame.locator('#btn-group-a').click();
    await expect(frame.getByTestId('app-route')).toHaveText('/groups/group-water-01');
    await expect(frame.getByTestId('doc-load-fired')).toHaveText('no');

    // Confirm dynamic "发送消息" is registered while Doc 1 has NOT fired `load`
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);
    await page.keyboard.press('Escape');

    // Navigate Doc 1 to `/non-sdk` before Doc 1's `load` ever completes
    await frame.locator('#btn-reload-non-sdk').click();
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    // Dynamic command MUST be purged rapidly (< 2s, via ~350ms liveness probe, NOT stuck 25s!)
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(0, {
      timeout: 2_500,
    });

    // Choose static "查看未读消息" -> recovers cleanly onto `/unread`
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');

    // 2b. Normal Order B (ready before load, 300ms delayed image finishes load) -> liveness ping succeeds, commands stay alive!
    servers.resetState();
    servers.setAppEntryPath('/slow-load-then-complete');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('doc-load-fired')).toHaveText('yes');
    await page.waitForTimeout(500); // Past probe window
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);

    // 2c. Normal Order A (load fires BEFORE ready) -> handshake completes cleanly
    servers.resetState();
    servers.setAppEntryPath('/delayed-sdk');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('doc-load-fired')).toHaveText('yes');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('后握手动态命令');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);

    // 2d. Legacy SDK (no clientConnectionId, no supportsLivenessPing, ready before load) -> stays alive after load!
    servers.resetState();
    servers.setAppEntryPath('/legacy-sdk');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();
    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('doc-load-fired')).toHaveText('yes');
    await page.waitForTimeout(500);
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('旧版导航命令');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);
  });

  test('Flow 3 (P1-2 Path B): Doc 1 stalls without ACK and navigates to Doc 2; Doc 2 single ready before load completes handshake cleanly', async ({
    page,
  }) => {
    servers.setAppEntryPath('/stall-ack-then-nav');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('doc-id')).toHaveText('doc2');
    await expect(frame.getByTestId('app-status')).toHaveText('ready', { timeout: 6_000 });

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('Doc2 动态命令');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);
  });

  test('Flow 4 (P1-3 real compiled SDK): submitting before onExecuteCommand is bound fails fast with HANDLER_NOT_REGISTERED and late binding never replays stale input', async ({
    page,
  }) => {
    servers.setAppEntryPath('/late-bind-sdk');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');

    // Submit "旧输入" BEFORE onExecuteCommand is bound -> MUST fail fast with HANDLER_NOT_REGISTERED (not buffered!)
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]').click();
    await page.getByTestId('spotlight-command-input').fill('旧输入');
    await page.getByTestId('spotlight-command-input').press('Enter');
    await expect(page.getByTestId('spotlight-execution-error')).toContainText('未注册');

    // Escape out of draft composer, then late-bind onExecuteCommand for the first time
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await frame.locator('#btn-bind-late-handler').click();
    await page.waitForTimeout(200);

    // Late-bound business handler MUST have received ZERO calls (never replayed "旧输入")
    await expect(frame.getByTestId('handler-invocations')).toHaveText('[]');

    // Subsequent fresh submission succeeds cleanly and delivers ONLY "新合法输入"
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('发送消息');
    await page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]').click();
    await page.getByTestId('spotlight-command-input').fill('新合法输入');
    await page.getByTestId('spotlight-command-input').press('Enter');
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0);
    await expect(frame.getByTestId('handler-invocations')).toHaveText(JSON.stringify(['新合法输入']));
  });

  test('Flow 5 (Probe L & dirty protection): busy dirty iframe during first load is NEVER remounted; genuine disconnect requires dirty confirmation', async ({
    page,
  }) => {
    servers.setAppEntryPath('/probe-l-busy-dirty');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await frame.getByTestId('dirty-note').fill('未保存');
    await expect(frame.getByTestId('dirty-note')).toHaveValue('未保存');

    // Open Spotlight and pre-select static "查看未读消息"
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await expect(page.getByTestId('spotlight-item-manifest-cmd:im.message:view-unread')).toBeVisible();

    // Observe Host iframe load, release hanging image -> 250ms busy task -> press Enter ~40ms after Host load
    await page.evaluate(() => {
      (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = false;
      document
        .querySelector('[data-testid="app-host-iframe-im.message"]')
        ?.addEventListener('load', () => {
          (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = true;
        }, { once: true });
    });
    servers.releaseHeldImages();
    await page.waitForFunction(
      () => (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired === true
    );
    await page.waitForTimeout(35);
    await page.keyboard.press('Enter');

    // MUST settle back to READY, keep document count === 1, preserve '未保存', and deliver /unread!
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0, { timeout: 3_000 });
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
    await expect(frame.getByTestId('dirty-note')).toHaveValue('未保存');
    expect(servers.getDocRequests().filter((u) => u.startsWith('/probe-l-busy-dirty'))).toHaveLength(1);

    // Now navigate to /non-sdk (genuinely DISCONNECTED while win.dirty === true) -> static command MUST ask confirmation!
    await frame.locator('#btn-go-non-sdk').click();
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('spotlight-execution-error')).toContainText('未保存');
    await expect(page.getByTestId('spotlight-confirm-dirty-reload')).toBeVisible();
    // Still on /non-sdk until explicit confirmation
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    // Click explicit confirmation -> recovers to /unread
    await page.getByTestId('spotlight-confirm-dirty-reload').click();
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
  });

  test('Flow 6 (Probe M): 880ms busy main thread after load recovers via UNRESPONSIVE -> READY without purging dynamic commands or replacing iframe', async ({
    page,
  }) => {
    servers.setAppEntryPath('/probe-m-busy-880');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    const initialMarker = await frame.getByTestId('doc-marker').textContent();
    expect(initialMarker).toBeTruthy();

    servers.releaseHeldImages();
    // Wait past Phase-1 (400ms) and past the 880ms busy task + late pong recovery (~1.5s)
    await page.waitForTimeout(1_600);

    // Same document, same memory marker, doc count === 1, dynamic command STILL alive!
    expect(servers.getDocRequests().filter((u) => u.startsWith('/probe-m-busy-880'))).toHaveLength(1);
    await expect(frame.getByTestId('doc-marker')).toHaveText(initialMarker!);

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('繁忙文档动态命令');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-route')).toHaveText('/busy-ok');
  });

  test('Flow 7 (Probes G & H): delayed 1.8s cold start never remounts on repeated static nav, and failed/unloaded recovery fires 1 GET per recovery', async ({
    page,
  }) => {
    // 7a. Probe G: delayed 1.8s cold start, select static "查看未读消息" twice during STARTING
    servers.setAppEntryPath('/probe-g-cold-start');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    // Repeat static navigation while still STARTING
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await page.waitForTimeout(300);

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready', { timeout: 6_000 });
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
    expect(servers.getDocRequests().filter((u) => u.startsWith('/probe-g-cold-start'))).toHaveLength(1);

    // 7b. Probe H: failed handshake -> static retryApp fires strictly ONE new GET (1 -> 2, not 1 -> 3!)
    servers.resetState();
    servers.setAppEntryPath('/probe-h-fail-once');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('app-host-failed-im.message')).toBeVisible();
    expect(servers.getDocRequests().filter((u) => u.startsWith('/probe-h-fail-once'))).toHaveLength(1);

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
    expect(servers.getDocRequests().filter((u) => u.startsWith('/probe-h-fail-once'))).toHaveLength(2);
  });

  test('Flow 8 (Probes P & I): withdrawing command during first-load probe wait delivers ZERO calls to onExecuteCommand, then fresh command succeeds', async ({
    page,
  }) => {
    servers.setAppEntryPath('/probe-p-revoke');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');

    // Open draft composer and fill '旧输入'
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('快速备忘草稿');
    await page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]').click();
    await page.getByTestId('spotlight-command-input').fill('旧输入');

    // Release hanging image -> subpage runs 230ms busy task then calls setCommands([]) -> submit during PROBING
    await page.evaluate(() => {
      (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = false;
      document
        .querySelector('[data-testid="app-host-iframe-im.message"]')
        ?.addEventListener('load', () => {
          (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = true;
        }, { once: true });
    });
    servers.releaseHeldImages();
    await page.waitForFunction(
      () => (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired === true
    );
    await page.waitForTimeout(35);
    await page.keyboard.press('Enter');

    await expect(frame.getByTestId('revoke-ack')).toHaveText('yes', { timeout: 3_000 });
    await expect(page.getByTestId('spotlight-execution-error')).toContainText('撤销', { timeout: 3_000 });
    await page.waitForTimeout(200);
    // CRITICAL: onExecuteCommand MUST have received ZERO calls!
    await expect(frame.getByTestId('exec-calls')).toHaveText('[]');

    // Exit Spotlight, re-register command, and verify fresh input '新输入' works cleanly
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await frame.locator('#btn-reregister').click();
    await page.waitForTimeout(100);

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('快速备忘草稿');
    await page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]').click();
    await page.getByTestId('spotlight-command-input').fill('新输入');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0);
    await expect(frame.getByTestId('exec-calls')).toHaveText(JSON.stringify(['新输入']));
  });

  test('Flow 9 (Probe D & Probes B/N): dynamic nav during interrupted load never fakes success; legacy SDK stays alive when healthy and offers explicit recovery when interrupted', async ({
    page,
  }) => {
    // 9a. Probe D: dynamic navigate selected while hanging image navigates to /non-sdk -> NO false success!
    servers.setAppEntryPath('/probe-d-dynamic-nav');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    const frame = page.frameLocator('[data-testid="app-host-iframe-im.message"]');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');

    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('动态目标页');
    await expect(page.locator('[data-testid^="spotlight-item-app-cmd:im.message:"]')).toHaveCount(1);

    await page.evaluate(() => {
      (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = false;
      document
        .querySelector('[data-testid="app-host-iframe-im.message"]')
        ?.addEventListener('load', () => {
          (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired = true;
        }, { once: true });
    });
    await frame.locator('#btn-reload-non-sdk').evaluate((el) => (el as HTMLButtonElement).click());
    await page.waitForFunction(
      () => (window as unknown as { __hostLoadFired?: boolean }).__hostLoadFired === true
    );
    await page.waitForTimeout(15);
    await page.keyboard.press('Enter');

    // Within 600ms, Spotlight MUST remain open with an explicit error (NEVER close pretending success!)
    await page.waitForTimeout(550);
    await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
    await expect(page.getByTestId('spotlight-execution-error')).toBeVisible();
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    // 9b. Probes B & N: Legacy SDK (!supportsLivenessPing)
    // First verify normal legacy SDK (load completes -> spotlight.open() promotes UNVERIFIED -> READY -> navigate /old works)
    servers.resetState();
    servers.setAppEntryPath('/probe-legacy-hang');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    servers.releaseHeldImages();
    await page.waitForTimeout(150);
    // Legacy app calls spotlight.open() after load -> proves liveness (UNVERIFIED -> READY) -> dynamic /old works!
    await frame.locator('#btn-legacy-open-spotlight').click();
    await page.getByTestId('spotlight-input').fill('旧版目标页');
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('spotlight-overlay')).toHaveCount(0);
    await expect(frame.getByTestId('app-route')).toHaveText('/old');

    // Now test interrupted legacy SDK navigated to /non-sdk before first load -> UNVERIFIED explicit recovery!
    servers.resetState();
    servers.setAppEntryPath('/probe-legacy-hang');
    await page.goto(`${servers.hostOrigin}/desktop`);
    await expect(page.getByTestId('desktop-shell')).toBeVisible();

    await page.keyboard.press('Control+k');
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');
    await expect(frame.getByTestId('app-status')).toHaveText('ready');

    // Navigate to /non-sdk during hanging image -> Host sees first load -> marks UNVERIFIED
    await frame.locator('#btn-reload-non-sdk').click();
    await expect(frame.getByTestId('non-sdk-page')).toBeVisible();

    // Select static "查看未读消息" -> MUST NOT silently close Spotlight; offers explicit legacy reload recovery!
    await page.locator('[data-overlay-trigger="spotlight"]').click();
    await page.getByTestId('spotlight-input').fill('查看未读消息');
    await page.keyboard.press('Enter');

    await expect(page.getByTestId('spotlight-overlay')).toBeVisible();
    await expect(page.getByTestId('spotlight-execution-error')).toContainText('旧版 SDK');
    await expect(page.getByTestId('spotlight-legacy-reload')).toBeVisible();

    // Clicking explicit recovery button reloads cleanly onto /unread
    await page.getByTestId('spotlight-legacy-reload').click();
    await expect(frame.getByTestId('app-status')).toHaveText('ready');
    await expect(frame.getByTestId('app-route')).toHaveText('/unread');
  });
});
