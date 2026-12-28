// @vitest-environment jsdom
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RPC_PROTOCOL,
  RPC_VERSION,
  type GrantedApp,
  type SpotlightCommandResultPayload,
} from '@swhi/system-contracts';
import { SystemUIProvider } from '@swhi/system-ui';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import { EmbeddedAppHost } from '../application-host/EmbeddedAppHost';
import type { WorkspaceController, WorkspaceRuntimeSnapshot } from '../services/workspace-controller';
import {
  createMockWorkspaceController,
  type MockWorkspaceOptions,
} from '../test-utils/mock-workspace';
import {
  defaultSpotlightRegistry,
  registerSpotlightWindowExecutor,
  resetSpotlightWindowExecutors,
} from './command-dispatcher';
import { SpotlightOverlay } from './SpotlightOverlay';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function makeInteractiveApp(): GrantedApp {
  return {
    manifest: {
      schemaVersion: 1,
      id: 'im.message',
      version: '1.0.0',
      name: '消息协作',
      description: '内部消息',
      aliases: ['消息', 'message'],
      icon: 'icon:message',
      category: 'communication',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5199/',
      allowedOrigins: ['http://127.0.0.1:5199'],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 960,
        defaultHeight: 640,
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
      capabilities: ['window:title', 'navigation:receive'],
      spotlightCommands: [
        {
          id: 'view-unread',
          title: '查看未读消息',
          keywords: ['未读'],
          route: '/unread',
          requiredPermission: 'im:message:read',
        },
      ],
      sdkVersion: { min: 1, max: 1 },
    },
    grantedCapabilities: ['window:title', 'navigation:receive'],
    grantedPermissions: ['im:message:read', 'im:message:send'],
    enabled: true,
    revision: 1,
  };
}

function createReactiveMockWorkspace(
  configureCore?: MockWorkspaceOptions['configureCore']
) {
  const { core, controller: baseController, snapshot: initialSnapshot } =
    createMockWorkspaceController({ configureCore });
  let currentSnapshot: WorkspaceRuntimeSnapshot = { ...initialSnapshot };
  const listeners = new Set<() => void>();

  const controller = {
    ...baseController,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    getSnapshot: () => currentSnapshot,
    getThemePayloadForApp: () => ({
      tokenVersion: 3,
      revision: 1,
      resolvedTheme: 'light' as const,
      themeId: 'panda',
      accentColor: 'theme' as const,
      material: 'liquid-glass' as const,
      density: 'regular' as const,
      immersion: { frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      fontScale: 'default' as const,
      supportLevel: 'full' as const,
    }),
  } as unknown as WorkspaceController;

  const patchSnapshot = (partial: Partial<WorkspaceRuntimeSnapshot>) => {
    currentSnapshot = { ...currentSnapshot, ...partial };
    listeners.forEach((l) => l());
  };

  return { core, controller, patchSnapshot };
}

function setNativeInputValue(input: HTMLInputElement, value: string): void {
  const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set;
  setter?.call(input, value);
  input.dispatchEvent(new Event('input', { bubbles: true }));
}

describe('SpotlightOverlay & EmbeddedAppHost DOM interactions (P1-2, P1-3, P2-1)', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    resetSpotlightWindowExecutors();
    if (!window.matchMedia) {
      Object.defineProperty(window, 'matchMedia', {
        writable: true,
        value: vi.fn().mockImplementation((query: string) => ({
          matches: query.includes('prefers-reduced-motion'),
          media: query,
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
        })),
      });
    }
    if (typeof globalThis.ResizeObserver === 'undefined') {
      globalThis.ResizeObserver = class {
        observe() {}
        unobserve() {}
        disconnect() {}
      } as unknown as typeof ResizeObserver;
    }
    if (!HTMLElement.prototype.scrollIntoView) {
      HTMLElement.prototype.scrollIntoView = vi.fn();
    }
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    resetSpotlightWindowExecutors();
  });

  it('aborts in-flight submit on Back/Close and prevents stale receipts from clobbering launchpad or a reopened draft (P1-3)', async () => {
    const app = makeInteractiveApp();
    let winId = '';
    let instId = '';
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message');
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      instId = launched.value.instance.id;
      c.markAppReady(instId);
      c.setWindowCommands(winId, [
        {
          id: 'send-group-message',
          title: '发送消息',
          mode: 'draft',
          requiredPermission: 'im:message:send',
          target: { id: 'group-a', type: 'project-group', label: '项目一群' },
        },
      ]);
      c.setOverlay('spotlight');
    });

    const pendingCalls: Array<{
      invocationId: string;
      aborted: boolean;
      resolve: (res: SpotlightCommandResultPayload) => void;
    }> = [];

    registerSpotlightWindowExecutor(
      winId,
      instId,
      1,
      (invocation, opts) => {
        const signal = typeof opts === 'object' ? opts.signal : undefined;
        return new Promise((resolve) => {
          const rec = {
            invocationId: invocation.invocationId,
            aborted: false,
            resolve,
          };
          pendingCalls.push(rec);
          signal?.addEventListener(
            'abort',
            () => {
              rec.aborted = true;
            },
            { once: true }
          );
        });
      },
      'dom-bridge-token-1'
    );

    act(() => {
      root.render(
        <SystemUIProvider toaster={false}>
          <WorkspaceProvider controller={controller}>
            <SpotlightOverlay />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    // Click dynamic draft item -> enters draft composer
    const draftOption = container.querySelector<HTMLElement>(
      `[data-testid="spotlight-item-app-cmd:im.message:${winId}:send-group-message"]`
    );
    expect(draftOption).not.toBeNull();
    act(() => {
      draftOption!.click();
    });

    const input = container.querySelector<HTMLInputElement>('[data-testid="spotlight-command-input"]');
    expect(input).not.toBeNull();
    act(() => {
      setNativeInputValue(input!, '第一次草稿');
    });

    // Submit draft -> input freezes (readOnly) while awaiting
    const submitBtn = container.querySelector<HTMLButtonElement>(
      '[data-testid="spotlight-command-submit"]'
    );
    act(() => {
      submitBtn!.click();
    });
    expect(pendingCalls).toHaveLength(1);
    expect(input!.readOnly).toBe(true);

    // Click Back while call 1 is in flight -> immediately aborts call 1
    const backBtn = container.querySelector<HTMLButtonElement>('[data-testid="spotlight-draft-back"]');
    act(() => {
      backBtn!.click();
    });
    expect(pendingCalls[0]!.aborted).toBe(true);

    // Reopen draft composer and type a NEW draft
    const draftOption2 = container.querySelector<HTMLElement>(
      `[data-testid="spotlight-item-app-cmd:im.message:${winId}:send-group-message"]`
    );
    act(() => {
      draftOption2!.click();
    });
    const input2 = container.querySelector<HTMLInputElement>('[data-testid="spotlight-command-input"]');
    act(() => {
      setNativeInputValue(input2!, '重新打开后的新草稿');
    });

    // Now delayed failure from call 1 resolves -> MUST NOT clobber new draft or inject stale error
    await act(async () => {
      pendingCalls[0]!.resolve({
        invocationId: pendingCalls[0]!.invocationId,
        status: 'rejected',
        code: 'REJECTED',
        message: '旧回执错误不应污染新草稿',
      });
      await Promise.resolve();
    });
    expect(input2!.value).toBe('重新打开后的新草稿');
    expect(container.querySelector('[data-testid="spotlight-execution-error"]')).toBeNull();

    // Submit call 2, then close Spotlight & open `launchpad` -> delayed success MUST NOT overwrite launchpad!
    const submitBtn2 = container.querySelector<HTMLButtonElement>(
      '[data-testid="spotlight-command-submit"]'
    );
    act(() => {
      submitBtn2!.click();
    });
    expect(pendingCalls).toHaveLength(2);

    act(() => {
      core.setOverlay('launchpad');
    });
    expect(pendingCalls[1]!.aborted).toBe(true);
    expect(core.getState().activeOverlay).toBe('launchpad');

    await act(async () => {
      pendingCalls[1]!.resolve({
        invocationId: pendingCalls[1]!.invocationId,
        status: 'draft_ready',
        route: '/groups/group-a',
        targetId: 'group-a',
        targetType: 'project-group',
        targetLabel: '项目一群',
      });
      await Promise.resolve();
    });
    expect(core.getState().activeOverlay).toBe('launchpad');
  });

  it('exits Spotlight, clears draft, aborts in-flight calls, and stops intercepting Enter on cross-tab lock (P2-1)', () => {
    const app = makeInteractiveApp();
    let winId = '';
    const { core, controller, patchSnapshot } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message');
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      c.markAppReady(launched.value.instance.id);
      c.setWindowCommands(winId, [
        {
          id: 'send-group-message',
          title: '发送消息',
          mode: 'draft',
          requiredPermission: 'im:message:send',
          target: { id: 'group-a', type: 'project-group', label: '项目一群' },
        },
      ]);
      c.setOverlay('spotlight');
    });

    act(() => {
      root.render(
        <SystemUIProvider toaster={false}>
          <WorkspaceProvider controller={controller}>
            <SpotlightOverlay />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    // Open draft composer and enter text
    const draftOption = container.querySelector<HTMLElement>(
      `[data-testid="spotlight-item-app-cmd:im.message:${winId}:send-group-message"]`
    );
    act(() => {
      draftOption!.click();
    });
    const input = container.querySelector<HTMLInputElement>('[data-testid="spotlight-command-input"]');
    act(() => {
      setNativeInputValue(input!, '锁屏前未提交草稿');
    });
    expect(input!.value).toBe('锁屏前未提交草稿');

    // Cross-tab lock transitions session.status to `locked`
    act(() => {
      patchSnapshot({
        session: {
          ...controller.getSnapshot().session!,
          status: 'locked',
          lockedAt: '2026-12-15T00:00:00.000Z',
        },
      });
    });

    // Spotlight must immediately exit and release activeOverlay
    expect(core.getState().activeOverlay).toBe('none');
    expect(container.querySelector('[data-testid="spotlight-overlay"]')).toBeNull();

    // Pressing Enter on LockScreen MUST NOT be intercepted by Spotlight
    const enterEvent = new KeyboardEvent('keydown', { key: 'Enter', cancelable: true, bubbles: true });
    window.dispatchEvent(enterEvent);
    expect(enterEvent.defaultPrevented).toBe(false);

    // Unlocking & re-opening Spotlight must NOT restore the pre-lock draft text
    act(() => {
      patchSnapshot({
        session: {
          ...controller.getSnapshot().session!,
          status: 'authenticated',
          lockedAt: null,
        },
      });
      core.setOverlay('spotlight');
    });
    expect(container.querySelector('[data-testid="spotlight-draft-composer"]')).toBeNull();
    expect(container.querySelector('[data-testid="spotlight-input"]')).not.toBeNull();
  });

  it('EmbeddedAppHost preserves initial fast-handshake load and clears commands/executor on non-SDK reload (P1-2)', async () => {
    const app = makeInteractiveApp();
    let winId = '';
    let instId = '';
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message');
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      instId = launched.value.instance.id;
    });

    const win = core.getState().windows[winId]!;
    act(() => {
      root.render(
        <SystemUIProvider toaster={false}>
          <WorkspaceProvider controller={controller}>
            <EmbeddedAppHost win={win} grantedApp={app} />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    const iframe = container.querySelector<HTMLIFrameElement>(
      '[data-testid="app-host-iframe-im.message"]'
    );
    expect(iframe).not.toBeNull();

    // Capture the transferred MessagePort when Host initiates handshake
    let transferredPort: MessagePort | null = null;
    let initNonce = '';
    const fakeIframeWindow = {
      postMessage: vi.fn((msg: { kind?: string; nonce?: string }, _origin: string, transfer?: Transferable[]) => {
        if (msg.kind === 'handshake:init' && msg.nonce && transfer?.[0]) {
          initNonce = msg.nonce;
          transferredPort = transfer[0] as MessagePort;
        }
      }),
    };
    Object.defineProperty(iframe!, 'contentWindow', {
      configurable: true,
      value: fakeIframeWindow,
    });

    // Order B: iframe sends `handshake:ready` BEFORE first `onLoad`
    const initialToken = defaultSpotlightRegistry.getBridgeToken(winId, instId);
    expect(initialToken).toBeTruthy();

    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'http://127.0.0.1:5199',
          source: fakeIframeWindow as unknown as Window,
          data: { protocol: RPC_PROTOCOL, version: RPC_VERSION, kind: 'handshake:ready' },
        })
      );
    });
    expect(transferredPort).not.toBeNull();

    // Complete handshake + app.ready + spotlight.setCommands
    transferredPort!.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: initNonce,
      ok: true,
    });
    transferredPort!.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'r-ready',
      method: 'app.ready',
    });
    transferredPort!.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'r-cmds',
      method: 'spotlight.setCommands',
      payload: {
        commands: [
          {
            id: 'send-group-message',
            title: '发送消息',
            mode: 'draft',
            target: { id: 'group-a', type: 'project-group', label: '项目一群' },
          },
        ],
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(core.getState().windowCommands[winId]).toHaveLength(1);

    // First `onLoad` fires AFTER fast handshake -> MUST preserve live bridge & commands!
    act(() => {
      iframe!.dispatchEvent(new Event('load'));
    });
    expect(core.getState().windowCommands[winId]).toHaveLength(1);
    expect(defaultSpotlightRegistry.getBridgeToken(winId, instId)).toBe(initialToken);

    // Second `onLoad` fires WITHOUT `handshake:ready` (reload into non-SDK document) ->
    // MUST immediately purge old commands and rotate to a brand-new bridgeToken!
    act(() => {
      iframe!.dispatchEvent(new Event('load'));
    });
    expect(core.getState().windowCommands[winId]).toBeUndefined();
    const rotatedToken = defaultSpotlightRegistry.getBridgeToken(winId, instId);
    expect(rotatedToken).toBeTruthy();
    expect(rotatedToken).not.toBe(initialToken);
    expect(defaultSpotlightRegistry.getConnectionState(winId, instId)).toBe('DISCONNECTED');
  });

  it('EmbeddedAppHost detects interrupted initial load via bounded liveness probe and replaces in-flight un-ACKed handshake on Doc 2 ready (P1-2)', async () => {
    const app = makeInteractiveApp();
    let winId = '';
    let instId = '';
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message');
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      instId = launched.value.instance.id;
    });

    const win = core.getState().windows[winId]!;
    act(() => {
      root.render(
        <SystemUIProvider toaster={false}>
          <WorkspaceProvider controller={controller}>
            <EmbeddedAppHost win={win} grantedApp={app} />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
    });

    const iframe = container.querySelector<HTMLIFrameElement>(
      '[data-testid="app-host-iframe-im.message"]'
    )!;
    const initMessages: Array<{ nonce: string; clientConnectionId?: string; port: MessagePort }> = [];
    const fakeIframeWindow = {
      postMessage: vi.fn(
        (
          msg: { kind?: string; nonce?: string; clientConnectionId?: string },
          _origin: string,
          transfer?: Transferable[]
        ) => {
          if (msg.kind === 'handshake:init' && msg.nonce && transfer?.[0]) {
            initMessages.push({
              nonce: msg.nonce,
              clientConnectionId: msg.clientConnectionId,
              port: transfer[0] as MessagePort,
            });
          }
        }
      ),
    };
    Object.defineProperty(iframe, 'contentWindow', {
      configurable: true,
      value: fakeIframeWindow,
    });

    // Path B: Doc 1 sends `handshake:ready` (conn-1) -> receives init, does NOT send ACK ->
    // Doc 2 immediately sends ONE `handshake:ready` (conn-2) BEFORE any `load` fires.
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'http://127.0.0.1:5199',
          source: fakeIframeWindow as unknown as Window,
          data: {
            protocol: RPC_PROTOCOL,
            version: RPC_VERSION,
            kind: 'handshake:ready',
            clientConnectionId: 'conn-doc-1',
          },
        })
      );
    });
    expect(initMessages).toHaveLength(1);
    expect(initMessages[0]?.clientConnectionId).toBe('conn-doc-1');

    // Duplicate from same conn-1 is ignored
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'http://127.0.0.1:5199',
          source: fakeIframeWindow as unknown as Window,
          data: {
            protocol: RPC_PROTOCOL,
            version: RPC_VERSION,
            kind: 'handshake:ready',
            clientConnectionId: 'conn-doc-1',
          },
        })
      );
    });
    expect(initMessages).toHaveLength(1);

    // Doc 2 sends a single `handshake:ready` (conn-doc-2) -> MUST NOT be dropped!
    act(() => {
      window.dispatchEvent(
        new MessageEvent('message', {
          origin: 'http://127.0.0.1:5199',
          source: fakeIframeWindow as unknown as Window,
          data: {
            protocol: RPC_PROTOCOL,
            version: RPC_VERSION,
            kind: 'handshake:ready',
            clientConnectionId: 'conn-doc-2',
          },
        })
      );
    });
    expect(initMessages).toHaveLength(2);
    expect(initMessages[1]?.clientConnectionId).toBe('conn-doc-2');

    // Doc 2 completes handshake with supportsLivenessPing=true, app.ready, and registers command (still NO `load` yet!)
    const doc2Init = initMessages[1]!;
    doc2Init.port.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: doc2Init.nonce,
      ok: true,
      supportsLivenessPing: true,
    });
    doc2Init.port.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'r-ready-2',
      method: 'app.ready',
    });
    doc2Init.port.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'r-cmds-2',
      method: 'spotlight.setCommands',
      payload: {
        commands: [
          {
            id: 'send-group-message',
            title: '发送消息',
            mode: 'draft',
            target: { id: 'group-a', type: 'project-group', label: '项目一群' },
          },
        ],
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(core.getState().windowCommands[winId]).toHaveLength(1);
    const tokenBeforeInterruptedLoad = defaultSpotlightRegistry.getBridgeToken(winId, instId);

    // Path A: First `onLoad` fires from `/non-sdk` (Doc 2 was unloaded before its own `load`, so port does NOT answer ping)
    act(() => {
      iframe.dispatchEvent(new Event('load'));
    });

    // Wait past two-phase bounded probe timeout (400ms PROBING + 900ms UNRESPONSIVE = 1300ms) ->
    // old commands MUST be purged and bridge rotated to DISCONNECTED!
    await act(async () => {
      await new Promise((r) => setTimeout(r, 1500));
    });
    expect(core.getState().windowCommands[winId]).toBeUndefined();
    expect(defaultSpotlightRegistry.getBridgeToken(winId, instId)).not.toBe(
      tokenBeforeInterruptedLoad
    );
    expect(defaultSpotlightRegistry.getConnectionState(winId, instId)).toBe('DISCONNECTED');
  });

  it('prevents windowCommandEpochs leak across 10 real EmbeddedAppHost mount -> Core closeWindow -> React unmount cycles', () => {
    const app = makeInteractiveApp();
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
    });

    for (let i = 0; i < 10; i += 1) {
      const launched = core.launchApp('im.message');
      if (!launched.ok) throw new Error(`launch ${i} failed`);
      const win = launched.value.window;
      core.setWindowCommands(win.id, [{ id: 'nav-1', title: '命令', route: '/a' }]);

      const hostContainer = document.createElement('div');
      document.body.appendChild(hostContainer);
      const hostRoot = createRoot(hostContainer);

      act(() => {
        hostRoot.render(
          <SystemUIProvider toaster={false}>
            <WorkspaceProvider controller={controller}>
              <EmbeddedAppHost win={win} grantedApp={app} />
            </WorkspaceProvider>
          </SystemUIProvider>
        );
      });

      // Realistic shutdown order: Core closes window FIRST, then React unmounts EmbeddedAppHost!
      act(() => {
        core.closeWindow(win.id, { force: true });
      });
      act(() => {
        hostRoot.unmount();
      });
      hostContainer.remove();
    }

    expect(Object.keys(core.getState().windows)).toHaveLength(0);
    expect(Object.keys(core.getState().windowCommandEpochs ?? {})).toHaveLength(0);
  });

  it('Probe H: EmbeddedAppHost mounts new iframe key synchronously on retryApp & unload recovery (no double GET)', () => {
    const app = makeInteractiveApp();
    let winId = '';
    let instId = '';
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message', { route: '/' });
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      instId = launched.value.instance.id;
    });

    const renderHost = () => {
      const currentWin = core.getState().windows[winId]!;
      act(() => {
        root.render(
          <SystemUIProvider toaster={false}>
            <WorkspaceProvider controller={controller}>
              <EmbeddedAppHost win={currentWin} grantedApp={app} />
            </WorkspaceProvider>
          </SystemUIProvider>
        );
      });
    };

    renderHost();
    const initialIframe = container.querySelector<HTMLIFrameElement>(
      '[data-testid="app-host-iframe-im.message"]'
    );
    expect(initialIframe?.getAttribute('src')).toContain('-0');

    // Fail -> retryApp('/unread') -> single render produces '-1' with swhi_route=%2Funread directly!
    core.markAppFailed(instId, 'TIMEOUT', 'failed');
    renderHost();
    expect(container.querySelector('[data-testid="app-host-iframe-im.message"]')).toBeNull();

    core.retryApp(instId, { route: '/unread' });
    const observedSrcs: string[] = [];
    const mo = new MutationObserver(() => {
      const frame = container.querySelector<HTMLIFrameElement>(
        '[data-testid="app-host-iframe-im.message"]'
      );
      if (frame?.src) observedSrcs.push(frame.src);
    });
    mo.observe(container, { childList: true, subtree: true, attributes: true, attributeFilter: ['src'] });

    renderHost();
    mo.disconnect();
    const retriedIframe = container.querySelector<HTMLIFrameElement>(
      '[data-testid="app-host-iframe-im.message"]'
    );
    expect(retriedIframe?.getAttribute('src')).toContain('-1');
    expect(retriedIframe?.getAttribute('src')).toContain('swhi_route=%2Funread');
    // Must NEVER briefly mount old '-0' key before '-1'
    expect(observedSrcs.every((src) => src.includes('-1'))).toBe(true);
  });

  it('SpotlightOverlay surfaces dirty reload confirmation and legacy UNVERIFIED recovery actions cleanly', async () => {
    const app = makeInteractiveApp();
    let winId = '';
    let instId = '';
    const { core, controller } = createReactiveMockWorkspace((c) => {
      c.registerCatalog([app]);
      const launched = c.launchApp('im.message');
      if (!launched.ok) throw new Error('launch failed');
      winId = launched.value.window.id;
      instId = launched.value.instance.id;
      c.markAppReady(instId);
      c.setWindowDirty(winId, true);
      c.setOverlay('spotlight');
    });

    // Register a DISCONNECTED bridge on a dirty window
    registerSpotlightWindowExecutor(
      winId,
      instId,
      1,
      async () => ({ invocationId: 'x', status: 'rejected', code: 'INSTANCE_CLOSED' }),
      'dirty-disc-token',
      { getConnectionState: () => 'DISCONNECTED' }
    );

    const runSpotlightAiMock = vi.fn(async () => ({
      requestId: 'req-dirty-1',
      model: 'deepseek-chat',
      content: '为您打开未读消息列表',
      steps: [],
      outputs: [],
      clientActions: [],
      legacyAction: {
        appId: 'im.message',
        appName: '消息协作',
        commandId: 'view-unread',
        source: 'manifest' as const,
        mode: 'navigate' as const,
        title: '查看未读消息',
        route: '/unread',
      },
      usage: { modelCalls: 1, inputTokens: 10, outputTokens: 8, totalTokens: 18 },
    }));
    const controllerWithAi = {
      ...controller,
      api: {
        ...controller.api,
        getAiAvailability: vi.fn(async () => ({
          configured: true,
          appEnabled: true,
          supportsVision: false,
          supportsReasoning: false,
          provider: 'deepseek',
          providerLabel: 'DeepSeek',
          defaultModel: 'deepseek-chat',
        })),
        runSpotlightAi: runSpotlightAiMock,
      },
    } as unknown as WorkspaceController;

    await act(async () => {
      root.render(
        <SystemUIProvider toaster={false}>
          <WorkspaceProvider controller={controllerWithAi}>
            <SpotlightOverlay />
          </WorkspaceProvider>
        </SystemUIProvider>
      );
      await Promise.resolve();
    });

    // Static 应用快捷入口 items are never listed directly in Spotlight
    expect(
      container.querySelector('[data-testid="spotlight-item-manifest-cmd:im.message:view-unread"]')
    ).toBeNull();

    const searchInput = container.querySelector<HTMLInputElement>('[data-testid="spotlight-input"]')!;
    await act(async () => {
      setNativeInputValue(searchInput, '打开未读消息');
      await Promise.resolve();
    });

    const aiTriggerBtn = container.querySelector<HTMLButtonElement>('[data-testid="spotlight-ai-trigger"]')!;
    await act(async () => {
      aiTriggerBtn.click();
      await Promise.resolve();
    });

    const aiConfirmBtn = container.querySelector<HTMLButtonElement>('[data-testid="spotlight-ai-confirm"]')!;
    expect(aiConfirmBtn).not.toBeNull();

    await act(async () => {
      aiConfirmBtn.click();
      await Promise.resolve();
    });

    // Must keep Spotlight open, NOT reload dirty window, and render explicit confirmation button in modal
    expect(core.getState().activeOverlay).toBe('spotlight');
    expect(core.getState().windows[winId]?.mountVersion).toBe(0);
    const confirmBtn = document.body.querySelector<HTMLButtonElement>(
      '[data-testid="spotlight-confirm-dirty-reload"]'
    );
    expect(confirmBtn).not.toBeNull();

    // Clicking explicit confirmation reloads cleanly
    await act(async () => {
      confirmBtn!.click();
      await Promise.resolve();
    });
    expect(core.getState().windows[winId]?.mountVersion).toBe(1);
    expect(core.getState().windows[winId]?.route).toBe('/unread');
    expect(core.getState().activeOverlay).toBe('none');
  });
});
