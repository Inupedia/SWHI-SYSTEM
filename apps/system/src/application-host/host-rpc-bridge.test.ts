import { describe, expect, it, vi } from 'vitest';
import type { GrantedApp } from '@swhi/system-contracts';
import { RPC_PROTOCOL, RPC_VERSION } from '@swhi/system-contracts';
import {
  HostRpcBridge,
  resolveHandshakeReadyAction,
  resolveIframeLoadTransition,
  type HostBridgeHandlers,
} from './host-rpc-bridge';
import { FILES_WORKSPACE_APP_ID, FilesIntentRouter } from './files-intent-router';

function makeGrantedApp(grantedCapabilities: GrantedApp['grantedCapabilities']): GrantedApp {
  return {
    manifest: {
      schemaVersion: 1,
      id: 'example.sdk-test',
      version: '0.1.0',
      name: 'SDK 验证应用',
      description: 'test',
      aliases: [],
      icon: 'icon:terminal',
      category: 'testing',
      trustMode: 'trusted_internal',
      entry: 'http://127.0.0.1:5174/',
      allowedOrigins: ['http://127.0.0.1:5174'],
      defaultRoute: '/',
      window: {
        defaultMode: 'normal',
        defaultWidth: 800,
        defaultHeight: 540,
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
      capabilities: [
        'window:title',
        'window:control',
        'theme:read',
        'notification:create',
        'context:write',
        'session:summary',
      ],
      sdkVersion: { min: 1, max: 1 },
    },
    grantedCapabilities,
    enabled: true,
    revision: 1,
  };
}

function makeHandlers(): HostBridgeHandlers {
  return {
    getTheme: () => ({
      tokenVersion: 3,
      revision: 1,
      resolvedTheme: 'dark',
      themeId: 'panda',
      accentColor: 'theme',
      material: 'liquid-glass',
      density: 'regular',
      immersion: { petEnabled: true, frameMascotEnabled: true, cursorEnabled: true, themedEmojiEnabled: true },
      reducedMotion: false,
      reducedTransparency: false,
      highContrast: false,
      fontScale: 'default',
      supportLevel: 'full',
    }),
    getUserSummary: () => ({ id: '11111111-1111-4111-8111-111111111111', displayName: '张敏', login: 'alice' }),
    getCurrentRoute: () => '/',
    onReady: vi.fn(),
    onHandshakeFailed: vi.fn(),
    onSetTitle: vi.fn(),
    onRequestClose: vi.fn(),
    onMinimize: vi.fn(),
    onFocus: vi.fn(),
    onSetDirty: vi.fn(),
    onCreateNotification: vi.fn(async () => ({ id: '22222222-2222-4222-8222-222222222222' })),
    onPublishContext: vi.fn(),
  };
}

function sendAndWait(port: MessagePort, msg: unknown): Promise<Record<string, unknown>> {
  const expectedRequestId =
    msg && typeof msg === 'object' && 'requestId' in msg
      ? (msg as { requestId?: string }).requestId
      : undefined;
  return new Promise((resolve) => {
    const onMsg = (e: MessageEvent) => {
      const data = e.data as Record<string, unknown>;
      if (expectedRequestId && data.requestId !== expectedRequestId) return;
      port.removeEventListener('message', onMsg);
      resolve(data);
    };
    port.addEventListener('message', onMsg);
    port.start?.();
    port.postMessage(msg);
  });
}

describe('HostRpcBridge — Adversarial RPC & Port Revocation Tests (T14, T15)', () => {
  it('validates window message source & exact origin strictly (T14)', () => {
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title']),
      instanceId: 'inst-1',
      windowId: 'win-1',
      handlers: makeHandlers(),
    });
    const fakeIframeWindow = { tag: 'iframe' };
    const otherWindow = { tag: 'other' };

    expect(
      bridge.validateWindowMessageSource(fakeIframeWindow, fakeIframeWindow, 'http://127.0.0.1:5174')
    ).toBe(true);
    expect(
      bridge.validateWindowMessageSource(otherWindow, fakeIframeWindow, 'http://127.0.0.1:5174')
    ).toBe(false);
    expect(
      bridge.validateWindowMessageSource(fakeIframeWindow, fakeIframeWindow, 'https://evil.example.com')
    ).toBe(false);
    bridge.dispose();
  });

  it('rejects wrong nonce on handshake:ack and times out unresponsive iframes (T14, T19)', async () => {
    const handlers = makeHandlers();
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title']),
      instanceId: 'inst-1',
      windowId: 'win-1',
      handlers,
      handshakeTimeoutMs: 50,
    });

    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: '0'.repeat(48), // wrong nonce
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(handlers.onHandshakeFailed).toHaveBeenCalledWith('UNAUTHORIZED', expect.any(String));
    expect(bridge.isDisposed()).toBe(true);
    ch.port2.close();

    // Unresponsive iframe triggers TIMEOUT
    const handlers2 = makeHandlers();
    const bridge2 = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title']),
      instanceId: 'inst-2',
      windowId: 'win-2',
      handlers: handlers2,
      handshakeTimeoutMs: 40,
    });
    const fakeTarget = { postMessage: vi.fn() };
    bridge2.initiateHandshake(fakeTarget);
    // Must use exact targetOrigin, never '*'
    expect(fakeTarget.postMessage).toHaveBeenCalledWith(
      expect.objectContaining({ kind: 'handshake:init', nonce: bridge2.nonce }),
      'http://127.0.0.1:5174',
      expect.any(Array)
    );
    await new Promise((r) => setTimeout(r, 70));
    expect(handlers2.onHandshakeFailed).toHaveBeenCalledWith('TIMEOUT', expect.any(String));
  });

  it('rejects pre-handshake requests, wrong version, oversized payloads, ungranted capabilities, and revoked port calls (T14, T15)', async () => {
    const handlers = makeHandlers();
    // Grant ONLY window:title and theme:read (NOT session:summary or context:write)
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title', 'theme:read']),
      instanceId: 'inst-1',
      windowId: 'win-1',
      handlers,
      maxRequestsPer10s: 20,
    });

    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);

    // Request BEFORE handshake -> UNAUTHORIZED
    const preResp = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'pre-1',
      method: 'theme.get',
    });
    expect(preResp.ok).toBe(false);
    expect((preResp.error as { code: string }).code).toBe('UNAUTHORIZED');

    // Complete valid handshake
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(bridge.isHandshakeComplete()).toBe(true);

    // Wrong protocol version -> UNSUPPORTED_VERSION
    const badVer = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: 99,
      kind: 'request',
      requestId: 'ver-1',
      method: 'theme.get',
    });
    expect(badVer.ok).toBe(false);
    expect((badVer.error as { code: string }).code).toBe('UNSUPPORTED_VERSION');

    // Oversized payload > 64 KiB -> PAYLOAD_TOO_LARGE
    const huge = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'big-1',
      method: 'window.setTitle',
      payload: { title: 'x'.repeat(70_000) },
    });
    expect(huge.ok).toBe(false);
    expect((huge.error as { code: string }).code).toBe('PAYLOAD_TOO_LARGE');

    // Ungranted capability -> CAPABILITY_DENIED
    const denied = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'cap-1',
      method: 'session.getUserSummary',
    });
    expect(denied.ok).toBe(false);
    expect((denied.error as { code: string }).code).toBe('CAPABILITY_DENIED');

    // Granted capability succeeds
    const allowed = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'ok-1',
      method: 'window.setTitle',
      payload: { title: '合法标题' },
    });
    expect(allowed.ok).toBe(true);
    expect(handlers.onSetTitle).toHaveBeenCalledWith('合法标题');

    // Dispose (simulating window close / logout) -> subsequent RPC over stale port must NOT mutate state (T15)
    bridge.dispose();
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'stale-1',
      method: 'window.setTitle',
      payload: { title: '幽灵修改' },
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(handlers.onSetTitle).toHaveBeenCalledTimes(1);
    ch.port2.close();
  });

  it('reclaims MessagePort, listeners, and handshake timers across 50 consecutive open/close cycles (T25)', async () => {
    for (let i = 0; i < 50; i++) {
      const handlers = makeHandlers();
      const bridge = new HostRpcBridge({
        grantedApp: makeGrantedApp(['window:title']),
        instanceId: `inst-cycle-${i}`,
        windowId: `win-cycle-${i}`,
        handlers,
        handshakeTimeoutMs: 500,
      });
      const ch = new MessageChannel();
      bridge.attachPortForTesting(ch.port1);
      ch.port2.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'handshake:ack',
        nonce: bridge.nonce,
        ok: true,
      });
      const res = await sendAndWait(ch.port2, {
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'request',
        requestId: `req-${i}`,
        method: 'window.setTitle',
        payload: { title: `Cycle ${i}` },
      });
      expect(res.ok).toBe(true);
      bridge.dispose();
      ch.port2.close();
      expect(bridge.isDisposed()).toBe(true);
    }
  });

  it('dispatches factory host actions only for factory.workspace without capability grants', async () => {
    const handlers = {
      ...makeHandlers(),
      onFactoryRefreshCatalog: vi.fn(async () => {}),
      onFactoryOpenPreview: vi.fn(async () => {}),
    };
    const workspaceApp = makeGrantedApp([]);
    workspaceApp.manifest.id = 'factory.workspace';
    workspaceApp.manifest.name = 'App Factory';

    const bridge = new HostRpcBridge({
      grantedApp: workspaceApp,
      instanceId: 'inst-factory',
      windowId: 'win-factory',
      handlers,
    });
    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));

    const refresh = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'factory-refresh-1',
      method: 'factory.refreshCatalog',
    });
    expect(refresh.ok).toBe(true);
    expect(handlers.onFactoryRefreshCatalog).toHaveBeenCalledTimes(1);

    const preview = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'factory-preview-1',
      method: 'factory.openPreview',
      payload: { previewId: '44444444-4444-4444-8444-444444444444' },
    });
    expect(preview.ok).toBe(true);
    expect(handlers.onFactoryOpenPreview).toHaveBeenCalledWith({
      previewId: '44444444-4444-4444-8444-444444444444',
    });

    const invalidPreview = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'factory-preview-bad',
      method: 'factory.openPreview',
      payload: { previewId: 'not-a-uuid' },
    });
    expect(invalidPreview.ok).toBe(false);
    expect((invalidPreview.error as { code: string }).code).toBe('INVALID_ARGUMENT');

    // Locked/frozen bridges must deny factory actions even for factory.workspace.
    bridge.setFrozen(true);
    const frozen = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'factory-frozen',
      method: 'factory.refreshCatalog',
    });
    expect(frozen.ok).toBe(false);
    expect((frozen.error as { code: string }).code).toBe('UNAUTHORIZED');
    expect(handlers.onFactoryRefreshCatalog).toHaveBeenCalledTimes(1);

    bridge.dispose();
    ch.port2.close();
  });

  it('denies factory host actions to non-factory app windows', async () => {
    const handlers = {
      ...makeHandlers(),
      onFactoryRefreshCatalog: vi.fn(async () => {}),
      onFactoryOpenPreview: vi.fn(async () => {}),
    };
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title', 'theme:read']),
      instanceId: 'inst-other',
      windowId: 'win-other',
      handlers,
    });
    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));

    for (const requestId of ['other-refresh', 'other-preview']) {
      const response = await sendAndWait(ch.port2, {
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'request',
        requestId,
        method: requestId === 'other-refresh' ? 'factory.refreshCatalog' : 'factory.openPreview',
        payload:
          requestId === 'other-preview'
            ? { previewId: '55555555-5555-4555-8555-555555555555' }
            : undefined,
      });
      expect(response.ok).toBe(false);
      expect((response.error as { code: string }).code).toBe('UNAUTHORIZED');
    }
    expect(handlers.onFactoryRefreshCatalog).not.toHaveBeenCalled();
    expect(handlers.onFactoryOpenPreview).not.toHaveBeenCalled();

    bridge.dispose();
    ch.port2.close();
  });

  it('freezes RPC while session is locked and resumes cleanly after unlock (P0-04)', async () => {
    const handlers = makeHandlers();
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title']),
      instanceId: 'inst-lock',
      windowId: 'win-lock',
      generation: 2,
      sessionEpoch: 5,
      handlers,
    });
    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);

    // Complete handshake
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));

    // Freeze on lock screen -> RPC must be rejected with UNAUTHORIZED without calling handler
    bridge.setFrozen(true);
    expect(bridge.isFrozen()).toBe(true);
    const frozenRes = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'locked-1',
      method: 'window.setTitle',
      payload: { title: '锁屏期间越权改标题' },
    });
    expect(frozenRes.ok).toBe(false);
    expect((frozenRes.error as { code: string }).code).toBe('UNAUTHORIZED');
    expect(handlers.onSetTitle).not.toHaveBeenCalled();

    // Unfreeze on unlock -> RPC succeeds
    bridge.setFrozen(false);
    const resumedRes = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'unlocked-1',
      method: 'window.setTitle',
      payload: { title: '解锁后合法标题' },
    });
    expect(resumedRes.ok).toBe(true);
    expect(handlers.onSetTitle).toHaveBeenCalledWith('解锁后合法标题');

    bridge.dispose();
    ch.port2.close();
  });

  it('invokes Spotlight commands over MessagePort, rejects forged invocationIds, and aborts on freeze/dispose', async () => {
    const handlers = makeHandlers();
    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['navigation:receive']),
      instanceId: 'inst-spot',
      windowId: 'win-spot',
      handlers,
    });
    const ch = new MessageChannel();
    bridge.attachPortForTesting(ch.port1);

    // Handshake + app.ready
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));
    const readyRes = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'ready-1',
      method: 'app.ready',
    });
    expect(readyRes.ok).toBe(true);

    // Forged spotlight.commandResult with unknown invocationId is rejected
    const forgedRes = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'forged-1',
      method: 'spotlight.commandResult',
      payload: {
        invocationId: 'spot-unknown',
        status: 'draft_ready',
      },
    });
    expect(forgedRes.ok).toBe(false);
    expect((forgedRes.error as { code: string }).code).toBe('INVALID_ARGUMENT');

    // Legitimate round-trip invocation
    const onAppEvent = (e: MessageEvent) => {
      const msg = e.data as { kind?: string; event?: string; payload?: { invocationId?: string } };
      if (msg.kind === 'event' && msg.event === 'spotlight.executeCommand' && msg.payload?.invocationId) {
        ch.port2.postMessage({
          protocol: RPC_PROTOCOL,
          version: RPC_VERSION,
          kind: 'request',
          requestId: `res-${msg.payload.invocationId}`,
          method: 'spotlight.commandResult',
          payload: {
            invocationId: msg.payload.invocationId,
            status: 'draft_ready',
            route: '/groups/g1',
            targetId: 'g1',
            targetType: 'group',
            targetLabel: '项目群 1',
          },
        });
      }
    };
    ch.port2.addEventListener('message', onAppEvent);
    ch.port2.start?.();

    const roundTrip = await bridge.invokeSpotlightCommand({
      invocationId: 'spot-live-1',
      commandId: 'send-message',
      mode: 'draft',
      input: { text: '你好' },
      target: { id: 'g1', type: 'group', label: '项目群 1' },
    });
    expect(roundTrip).toMatchObject({
      invocationId: 'spot-live-1',
      status: 'draft_ready',
      route: '/groups/g1',
    });

    // Freezing mid-flight aborts pending invocation cleanly with SESSION_LOCKED
    ch.port2.removeEventListener('message', onAppEvent);
    const pendingFreeze = bridge.invokeSpotlightCommand(
      {
        invocationId: 'spot-live-2',
        commandId: 'send-message',
        mode: 'draft',
        input: { text: '锁屏中断' },
      },
      2000
    );
    bridge.setFrozen(true);
    expect(await pendingFreeze).toMatchObject({
      invocationId: 'spot-live-2',
      status: 'rejected',
      code: 'SESSION_LOCKED',
    });

    // Unfreeze to verify AbortSignal cancellation, timeout, duplicate receipt rejection, and in-flight dispose
    bridge.setFrozen(false);

    // P2-4: Duplicate receipt for an already-settled invocationId is rejected with INVALID_ARGUMENT
    const duplicateReceipt = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'dup-res-1',
      method: 'spotlight.commandResult',
      payload: {
        invocationId: 'spot-live-1',
        status: 'draft_ready',
        targetId: 'g1',
      },
    });
    expect(duplicateReceipt.ok).toBe(false);
    expect((duplicateReceipt.error as { code: string }).code).toBe('INVALID_ARGUMENT');

    // P1-3: AbortSignal aborts pending invocation immediately and sends best-effort cancel notice
    const cancelEvents: Array<{ invocationId: string; reason: string }> = [];
    const onCancelCapture = (e: MessageEvent) => {
      const msg = e.data as {
        kind?: string;
        event?: string;
        payload?: { invocationId: string; reason: string };
      };
      if (msg.kind === 'event' && msg.event === 'spotlight.cancelCommand' && msg.payload) {
        cancelEvents.push(msg.payload);
      }
    };
    ch.port2.addEventListener('message', onCancelCapture);
    const abortController = new AbortController();
    const pendingAbort = bridge.invokeSpotlightCommand(
      {
        invocationId: 'spot-abort-1',
        commandId: 'send-message',
        mode: 'draft',
        input: { text: '返回取消' },
      },
      { timeoutMs: 2000, signal: abortController.signal }
    );
    abortController.abort();
    expect(await pendingAbort).toMatchObject({
      invocationId: 'spot-abort-1',
      status: 'rejected',
      code: 'REJECTED',
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(cancelEvents).toContainEqual({ invocationId: 'spot-abort-1', reason: 'aborted' });

    // P1-3: Timeout settles with TIMEOUT and sends best-effort cancel notice
    const timedOut = await bridge.invokeSpotlightCommand(
      {
        invocationId: 'spot-timeout-1',
        commandId: 'send-message',
        mode: 'draft',
        input: { text: '超时测试' },
      },
      { timeoutMs: 30 }
    );
    expect(timedOut).toMatchObject({
      invocationId: 'spot-timeout-1',
      status: 'rejected',
      code: 'TIMEOUT',
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(cancelEvents).toContainEqual({ invocationId: 'spot-timeout-1', reason: 'timeout' });
    ch.port2.removeEventListener('message', onCancelCapture);

    // P1-3: Direct in-flight dispose() (without prior freeze) settles pending invocation with INSTANCE_CLOSED
    const pendingDispose = bridge.invokeSpotlightCommand(
      {
        invocationId: 'spot-dispose-1',
        commandId: 'send-message',
        mode: 'draft',
        input: { text: '在途销毁测试' },
      },
      { timeoutMs: 5000 }
    );
    bridge.dispose();
    expect(await pendingDispose).toMatchObject({
      invocationId: 'spot-dispose-1',
      status: 'rejected',
      code: 'INSTANCE_CLOSED',
    });

    ch.port2.close();
  });

  it('assigns non-reusable bridgeTokens and distinguishes initial load from non-SDK reload (P1-2)', () => {
    const bridgeA = new HostRpcBridge({
      grantedApp: makeGrantedApp(['navigation:receive']),
      instanceId: 'inst-same',
      windowId: 'win-same',
      generation: 1,
      handlers: makeHandlers(),
    });
    const bridgeB = new HostRpcBridge({
      grantedApp: makeGrantedApp(['navigation:receive']),
      instanceId: 'inst-same',
      windowId: 'win-same',
      generation: 1,
      handlers: makeHandlers(),
    });
    expect(bridgeA.bridgeToken).not.toBe(bridgeB.bridgeToken);
    bridgeA.dispose();
    bridgeB.dispose();

    // Order B with current SDK (supportsLivenessPing=true): probe liveness
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'READY',
        supportsLivenessPing: true,
      })
    ).toBe('probe_liveness');

    // Order B with legacy SDK (supportsLivenessPing=false): mark UNVERIFIED instead of blind keep_live
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'READY',
        supportsLivenessPing: false,
      })
    ).toBe('mark_unverified');

    // Another load while probe or unresponsive is already in flight -> mark_disconnected immediately
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'PROBING',
        supportsLivenessPing: true,
      })
    ).toBe('mark_disconnected');
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'UNRESPONSIVE',
        supportsLivenessPing: true,
      })
    ).toBe('mark_disconnected');

    // Order A: initial onLoad fires BEFORE handshake (STARTING) -> arm timeout
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'STARTING',
        supportsLivenessPing: true,
      })
    ).toBe('arm_timeout');

    // Reload without handshake:ready (second onLoad on same bridge) -> MUST mark_disconnected
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: true,
        connectionState: 'READY',
        supportsLivenessPing: true,
      })
    ).toBe('mark_disconnected');

    // Reload after bridge was disposed or disconnected -> MUST mark_disconnected
    expect(
      resolveIframeLoadTransition({
        loadSeenForCurrentBridge: false,
        connectionState: 'DISPOSED',
        supportsLivenessPing: true,
      })
    ).toBe('mark_disconnected');

    // Handshake:ready decision rules (P1-2 Path B: in-flight ACK replaced by new doc ready)
    expect(
      resolveHandshakeReadyAction({
        bridgeDisposed: false,
        handshakeComplete: false,
        handshakeInitiated: false,
        connectionState: 'STARTING',
        incomingConnectionId: 'conn-1',
      })
    ).toBe('use_current');
    expect(
      resolveHandshakeReadyAction({
        bridgeDisposed: false,
        handshakeComplete: false,
        handshakeInitiated: false,
        connectionState: 'DISCONNECTED',
        incomingConnectionId: 'conn-1',
      })
    ).toBe('rotate_bridge');
    expect(
      resolveHandshakeReadyAction({
        bridgeDisposed: false,
        handshakeComplete: false,
        handshakeInitiated: true,
        connectionState: 'STARTING',
        currentConnectionId: 'conn-1',
        incomingConnectionId: 'conn-1',
      })
    ).toBe('ignore_duplicate');
    expect(
      resolveHandshakeReadyAction({
        bridgeDisposed: false,
        handshakeComplete: false,
        handshakeInitiated: true,
        connectionState: 'STARTING',
        currentConnectionId: 'conn-1',
        incomingConnectionId: 'conn-2',
      })
    ).toBe('rotate_bridge');
    expect(
      resolveHandshakeReadyAction({
        bridgeDisposed: false,
        handshakeComplete: false,
        handshakeInitiated: true,
        connectionState: 'STARTING',
        currentConnectionId: undefined,
        incomingConnectionId: undefined,
      })
    ).toBe('rotate_bridge');
  });

  it('implements explicit lifecycle state machine: STARTING queue, two-phase PROBING/UNRESPONSIVE late-pong recovery, DISCONNECTED, and legacy UNVERIFIED promotion', async () => {
    const stateHistory: string[] = [];
    const onLivenessRecovered = vi.fn();
    const onConfirmedDisconnected = vi.fn();

    const bridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['navigation:receive']),
      instanceId: 'inst-probe',
      windowId: 'win-probe',
      handlers: {
        ...makeHandlers(),
        onConnectionStateChange: (s) => stateHistory.push(s),
        onLivenessRecovered,
        onConfirmedDisconnected,
      },
    });

    // 1. Cold start begins in STARTING and queues navigation.openRoute even before MessageChannel attaches (Probe G)
    expect(bridge.getConnectionState()).toBe('STARTING');
    expect(bridge.sendEvent('navigation.openRoute', { route: '/unread' })).toBe(true);

    const ch = new MessageChannel();
    const receivedEvents: Array<{ event: string; payload: unknown }> = [];
    const seenProbeIds: string[] = [];
    let autoReplyPong = true;
    const onPortMsg = (e: MessageEvent) => {
      const msg = e.data as { kind?: string; probeId?: string; event?: string; payload?: unknown };
      if (msg.kind === 'event' && msg.event) {
        receivedEvents.push({ event: msg.event, payload: msg.payload });
      }
      if (msg.kind === 'ping' && msg.probeId) {
        seenProbeIds.push(msg.probeId);
        if (autoReplyPong) {
          ch.port2.postMessage({
            protocol: RPC_PROTOCOL,
            version: RPC_VERSION,
            kind: 'pong',
            probeId: msg.probeId,
          });
        }
      }
    };
    ch.port2.addEventListener('message', onPortMsg);
    ch.port2.start?.();

    bridge.attachPortForTesting(ch.port1);
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: bridge.nonce,
      ok: true,
      supportsLivenessPing: true,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(bridge.getConnectionState()).toBe('READY');
    expect(bridge.supportsLivenessPing()).toBe(true);

    // app.ready flushes the queued cold-start route
    const readyRes = await sendAndWait(ch.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'ready-flush-1',
      method: 'app.ready',
    });
    expect(readyRes.ok).toBe(true);
    await new Promise((r) => setTimeout(r, 20));
    expect(receivedEvents).toContainEqual({
      event: 'navigation.openRoute',
      payload: { route: '/unread' },
    });

    // 2. Phase-1 fast pong recovers PROBING -> READY (Probe L)
    const fastProbe = bridge.startLivenessProbe({ initialTimeoutMs: 120, confirmTimeoutMs: 250 });
    expect(bridge.getConnectionState()).toBe('PROBING');
    expect(await fastProbe).toBe('READY');
    expect(bridge.getConnectionState()).toBe('READY');
    expect(onLivenessRecovered).toHaveBeenCalledTimes(1);

    // 3. Phase-1 timeout enters UNRESPONSIVE WITHOUT closing port; late same-gen pong #1 recovers UNRESPONSIVE -> READY (Probe M)!
    autoReplyPong = false;
    seenProbeIds.length = 0;
    const slowProbe = bridge.startLivenessProbe({ initialTimeoutMs: 50, confirmTimeoutMs: 200 });
    expect(bridge.getConnectionState()).toBe('PROBING');

    // invokeSpotlightCommand MUST synchronously reject while PROBING (never await probe inside bridge!)
    const duringProbe = await bridge.invokeSpotlightCommand({
      invocationId: 'spot-during-probe',
      commandId: 'cmd',
      mode: 'draft',
      input: { text: 'blocked' },
    });
    expect(duringProbe).toMatchObject({ status: 'rejected', code: 'INSTANCE_UNAVAILABLE' });

    expect(await slowProbe).toBe('UNRESPONSIVE');
    expect(bridge.getConnectionState()).toBe('UNRESPONSIVE');
    expect(onConfirmedDisconnected).not.toHaveBeenCalled();
    expect(seenProbeIds.length).toBeGreaterThanOrEqual(1);

    // Send LATE same-generation pong for probe #1 while in UNRESPONSIVE -> MUST recover to READY!
    ch.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'pong',
      probeId: seenProbeIds[0],
    });
    await new Promise((r) => setTimeout(r, 25));
    expect(bridge.getConnectionState()).toBe('READY');
    expect(onLivenessRecovered).toHaveBeenCalledTimes(2);
    expect(onConfirmedDisconnected).not.toHaveBeenCalled();

    // 4. Both Phase-1 and Phase-2 expire without pong -> transitions UNRESPONSIVE -> DISCONNECTED
    const deadProbe = bridge.startLivenessProbe({ initialTimeoutMs: 40, confirmTimeoutMs: 60 });
    expect(await deadProbe).toBe('UNRESPONSIVE');
    await new Promise((r) => setTimeout(r, 90));
    expect(bridge.getConnectionState()).toBe('DISCONNECTED');
    expect(onConfirmedDisconnected).toHaveBeenCalledTimes(1);

    bridge.dispose();
    expect(bridge.getConnectionState()).toBe('DISPOSED');
    ch.port2.removeEventListener('message', onPortMsg);
    ch.port2.close();

    // 5. Legacy SDK (!supportsLivenessPing): markUnverified keeps port alive; subsequent valid RPC promotes UNVERIFIED -> READY
    const legacyBridge = new HostRpcBridge({
      grantedApp: makeGrantedApp(['window:title', 'navigation:receive']),
      instanceId: 'inst-legacy',
      windowId: 'win-legacy',
      handlers: makeHandlers(),
    });
    const chLegacy = new MessageChannel();
    legacyBridge.attachPortForTesting(chLegacy.port1);
    chLegacy.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: legacyBridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(legacyBridge.supportsLivenessPing()).toBe(false);
    expect(legacyBridge.getConnectionState()).toBe('READY');

    legacyBridge.markUnverified();
    expect(legacyBridge.getConnectionState()).toBe('UNVERIFIED');
    // Default route event blocked while UNVERIFIED; explicit allowUnverified override permitted
    expect(legacyBridge.sendEvent('navigation.openRoute', { route: '/a' })).toBe(false);

    // Valid authenticated RPC from legacy SDK proves liveness -> promotes UNVERIFIED -> READY
    const rpcRes = await sendAndWait(chLegacy.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'legacy-alive-1',
      method: 'spotlight.open',
    });
    expect(rpcRes.ok).toBe(true);
    expect(legacyBridge.getConnectionState()).toBe('READY');

    legacyBridge.dispose();
    chLegacy.port2.close();
    expect(stateHistory).toContain('PROBING');
    expect(stateHistory).toContain('UNRESPONSIVE');
    expect(stateHistory).toContain('DISCONNECTED');
  });

  it('enforces files:* capabilities, files.workspace-only broker settlement, and full files.* RPC routing', async () => {
    const fileId = '11111111-1111-4111-8111-111111111111';
    const versionId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const launchedRoutes: string[] = [];

    const router = new FilesIntentRouter({
      host: {
        isFilesWorkspaceEnabled: () => true,
        launchFilesWorkspace: (route) => {
          launchedRoutes.push(route);
          return { ok: true };
        },
        notifyFilesWorkspaceIfOpen: vi.fn(),
      },
      createSessionId: () => 'bridge-intent-1',
    });

    // 1. Caller WITHOUT files:* capabilities is denied with CAPABILITY_DENIED
    const deniedApp = makeGrantedApp(['window:title']);
    const deniedBridge = new HostRpcBridge({
      grantedApp: deniedApp,
      instanceId: 'inst-denied',
      windowId: 'win-denied',
      handlers: {
        ...makeHandlers(),
        onFilesPick: (input) =>
          router.startPick({ callerAppId: deniedApp.manifest.id, callerInstanceId: 'inst-denied' }, input),
        onFilesOpen: ({ ref }) => router.openReference('open', ref),
        onFilesPreview: ({ ref }) => router.openReference('preview', ref),
        onFilesReveal: ({ ref }) => router.openReference('reveal', ref),
        onFilesIntentResolve: (payload) => router.resolvePickIntent(deniedApp.manifest.id, payload),
        onFilesIntentCancel: (payload) => router.cancelPickIntent(deniedApp.manifest.id, payload),
      },
    });
    const chDenied = new MessageChannel();
    deniedBridge.attachPortForTesting(chDenied.port1);
    chDenied.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: deniedBridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));

    const deniedPick = await sendAndWait(chDenied.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-pick-denied',
      method: 'files.pick',
      payload: { purpose: 'reference' },
    });
    expect(deniedPick).toMatchObject({
      ok: false,
      error: { code: 'CAPABILITY_DENIED' },
    });

    const deniedResolve = await sendAndWait(chDenied.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-resolve-unauth',
      method: 'files.intent.resolve',
      payload: {
        intentSessionId: 'bridge-intent-1',
        refs: [{ v: 1, resourceId: fileId, revision: { mode: 'pinned', versionId } }],
      },
    });
    expect(deniedResolve).toMatchObject({
      ok: false,
      error: { code: 'UNAUTHORIZED' },
    });

    deniedBridge.dispose();
    chDenied.port2.close();

    // 2. Authorized caller + files.workspace broker complete a full submission pick & reference actions
    const callerApp: GrantedApp = {
      ...makeGrantedApp(['files:pick', 'files:open', 'files:preview', 'files:reveal']),
      manifest: {
        ...makeGrantedApp([]).manifest,
        id: 'production.management',
      },
    };
    const brokerApp: GrantedApp = {
      ...makeGrantedApp(['window:title']),
      manifest: {
        ...makeGrantedApp([]).manifest,
        id: FILES_WORKSPACE_APP_ID,
      },
    };

    const callerBridge = new HostRpcBridge({
      grantedApp: callerApp,
      instanceId: 'inst-caller',
      windowId: 'win-caller',
      handlers: {
        ...makeHandlers(),
        onFilesPick: (input) =>
          router.startPick(
            { callerAppId: callerApp.manifest.id, callerInstanceId: 'inst-caller' },
            input
          ),
        onFilesOpen: ({ ref }) => router.openReference('open', ref),
        onFilesPreview: ({ ref }) => router.openReference('preview', ref),
        onFilesReveal: ({ ref }) => router.openReference('reveal', ref),
      },
    });
    const brokerBridge = new HostRpcBridge({
      grantedApp: brokerApp,
      instanceId: 'inst-files',
      windowId: 'win-files',
      handlers: {
        ...makeHandlers(),
        onFilesIntentResolve: (payload) =>
          router.resolvePickIntent(brokerApp.manifest.id, payload),
        onFilesIntentCancel: (payload) =>
          router.cancelPickIntent(brokerApp.manifest.id, payload),
      },
    });

    const chCaller = new MessageChannel();
    const chBroker = new MessageChannel();
    callerBridge.attachPortForTesting(chCaller.port1);
    brokerBridge.attachPortForTesting(chBroker.port1);
    chCaller.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: callerBridge.nonce,
      ok: true,
    });
    chBroker.port2.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'handshake:ack',
      nonce: brokerBridge.nonce,
      ok: true,
    });
    await new Promise((r) => setTimeout(r, 15));

    // Caller initiates submission pick
    const pickResponsePromise = sendAndWait(chCaller.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-pick-1',
      method: 'files.pick',
      payload: { purpose: 'submission', multiple: false, accept: ['.pdf'] },
    });
    await new Promise((r) => setTimeout(r, 15));
    expect(launchedRoutes[0]).toBe(
      '/?mode=picker&intentSessionId=bridge-intent-1&purpose=submission&multiple=0&accept=.pdf'
    );

    // Broker attempts to resolve submission with latest ref -> rejected INVALID_ARGUMENT
    const badResolve = await sendAndWait(chBroker.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'broker-resolve-bad',
      method: 'files.intent.resolve',
      payload: {
        intentSessionId: 'bridge-intent-1',
        refs: [{ v: 1, resourceId: fileId, revision: { mode: 'latest' } }],
      },
    });
    expect(badResolve).toMatchObject({
      ok: false,
      error: { code: 'INVALID_ARGUMENT' },
    });

    // Broker resolves with valid PinnedFileRef -> succeeds and resolves caller
    const goodResolve = await sendAndWait(chBroker.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'broker-resolve-ok',
      method: 'files.intent.resolve',
      payload: {
        intentSessionId: 'bridge-intent-1',
        refs: [{ v: 1, resourceId: fileId, revision: { mode: 'pinned', versionId } }],
      },
    });
    expect(goodResolve).toMatchObject({ ok: true });

    const pickResponse = await pickResponsePromise;
    expect(pickResponse).toMatchObject({
      ok: true,
      result: {
        status: 'selected',
        refs: [{ v: 1, resourceId: fileId, revision: { mode: 'pinned', versionId } }],
      },
    });

    // Caller calls open, preview, reveal -> safe relative routes dispatched
    const openRes = await sendAndWait(chCaller.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-open-1',
      method: 'files.open',
      payload: { ref: { v: 1, resourceId: fileId, revision: { mode: 'latest' } } },
    });
    const previewRes = await sendAndWait(chCaller.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-preview-1',
      method: 'files.preview',
      payload: { ref: { v: 1, resourceId: fileId, revision: { mode: 'pinned', versionId } } },
    });
    const revealRes = await sendAndWait(chCaller.port2, {
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'files-reveal-1',
      method: 'files.reveal',
      payload: { ref: { v: 1, resourceId: fileId, revision: { mode: 'latest' } } },
    });
    expect(openRes.ok).toBe(true);
    expect(previewRes.ok).toBe(true);
    expect(revealRes.ok).toBe(true);
    expect(launchedRoutes.slice(1)).toEqual([
      `/?mode=open&resourceId=${fileId}&revisionMode=latest`,
      `/?mode=preview&resourceId=${fileId}&revisionMode=pinned&versionId=${versionId}`,
      `/?mode=reveal&resourceId=${fileId}&revisionMode=latest`,
    ]);

    callerBridge.dispose();
    brokerBridge.dispose();
    chCaller.port2.close();
    chBroker.port2.close();
  });

});
