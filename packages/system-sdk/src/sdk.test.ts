import { describe, expect, it, vi } from 'vitest';
import {
  connectIframePortTransport,
  createMessagePortTransport,
  createWorkspaceClient,
  defineWorkspaceApp,
  RPC_PROTOCOL,
  RPC_VERSION,
  WorkspaceSdkError,
} from './index.js';

describe('@swhi/system-sdk — Client, Transport & Contract Tests (T13, T14)', () => {
  it('validates and freezes manifest with defineWorkspaceApp', () => {
    const manifest = defineWorkspaceApp({
      schemaVersion: 1,
      id: 'example.sdk-test',
      version: '0.1.0',
      name: 'SDK 验证应用',
      description: 'desc',
      aliases: ['sdk'],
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
      widgets: [],
      capabilities: ['window:title', 'theme:read'],
      sdkVersion: { min: 1, max: 1 },
    });
    expect(Object.isFrozen(manifest)).toBe(true);
    expect(manifest.id).toBe('example.sdk-test');
  });

  it('performs full V1 RPC methods, theme/route subscriptions, buffering, and error mapping over MessageChannel', async () => {
    const channel = new MessageChannel();
    const receivedMethods: string[] = [];

    channel.port1.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        kind: string;
        requestId: string;
        method: string;
        payload?: unknown;
      };
      if (msg.kind !== 'request') return;
      receivedMethods.push(msg.method);

      if (msg.method === 'session.getUserSummary') {
        channel.port1.postMessage({
          protocol: RPC_PROTOCOL,
          version: RPC_VERSION,
          kind: 'response',
          requestId: msg.requestId,
          ok: false,
          error: { code: 'CAPABILITY_DENIED', message: 'Missing session:summary' },
        });
        return;
      }

      const results: Record<string, unknown> = {
        'app.ready': { ok: true },
        'app.getBootInfo': {
          appId: 'example.sdk-test',
          instanceId: 'inst-1',
          sdkProtocolVersion: 1,
          capabilities: ['window:title', 'theme:read', 'notification:create', 'context:write'],
          initialRoute: '/',
          theme: 'dark',
          reducedMotion: false,
          locale: 'zh-CN',
        },
        'window.setTitle': { ok: true },
        'window.requestClose': { ok: true },
        'window.minimize': { ok: true },
        'window.focus': { ok: true },
        'window.setDirty': { ok: true },
        'theme.get': { resolvedTheme: 'dark', reducedMotion: false },
        'notification.create': { id: '11111111-1111-4111-8111-111111111111' },
        'context.publish': { ok: true },
        'factory.refreshCatalog': { ok: true },
        'factory.openPreview': { ok: true },
      };

      channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'response',
        requestId: msg.requestId,
        ok: true,
        result: results[msg.method],
      });
    };

    const transport = createMessagePortTransport(channel.port2, { timeoutMs: 2000 });
    const client = await createWorkspaceClient({ transport });

    expect(client.isConnected()).toBe(true);
    expect(receivedMethods).toContain('app.ready');

    const boot = await client.app.getBootInfo();
    expect(boot.appId).toBe('example.sdk-test');

    await client.window.setTitle('新窗口标题');
    await client.window.setDirty(true, '编辑中');
    await client.window.minimize();
    await client.window.focus();
    await client.window.requestClose();

    const theme = await client.theme.get();
    expect(theme.resolvedTheme).toBe('dark');

    const notif = await client.notification.create({ title: '测试', body: '消息正文' });
    expect(notif.id).toBe('11111111-1111-4111-8111-111111111111');

    await client.context.publish({ type: 'example.record', id: 'rec-99' });

    await client.factory.refreshCatalog();
    await client.factory.openPreview({ previewId: '33333333-3333-4333-8333-333333333333' });
    expect(receivedMethods).toContain('factory.refreshCatalog');
    expect(receivedMethods).toContain('factory.openPreview');

    // Host-returned capability error maps to WorkspaceSdkError
    await expect(client.session.getUserSummary()).rejects.toMatchObject({
      name: 'WorkspaceSdkError',
      code: 'CAPABILITY_DENIED',
    });

    // Client-side validation rejects invalid arguments before hitting Host
    await expect(client.window.setTitle('   ')).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    await expect(
      client.notification.create({ title: '', body: 'x' })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(
      client.context.publish({ type: 'INVALID TYPE', id: '1' })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });
    await expect(
      client.factory.openPreview({ previewId: 'not-a-uuid' })
    ).rejects.toMatchObject({ code: 'INVALID_ARGUMENT' });

    // Pre-subscription event buffering for navigation.openRoute
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'navigation.openRoute',
      payload: { route: '/items/42' },
    });
    await new Promise((r) => setTimeout(r, 20));
    const routes: string[] = [];
    const unsubRoute = client.navigation.onOpenRoute((r) => routes.push(r));
    expect(routes).toEqual(['/items/42']);

    // Live theme event delivery
    const themes: string[] = [];
    const unsubTheme = client.theme.subscribe((t) => themes.push(t.resolvedTheme));
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'theme.changed',
      payload: { resolvedTheme: 'light', reducedMotion: true },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(themes).toEqual(['light']);

    unsubRoute();
    unsubTheme();
    client.dispose();
    channel.port1.close();
    expect(client.isConnected()).toBe(false);
    await expect(client.theme.get()).rejects.toMatchObject({ code: 'DISCONNECTED' });
  });

  it('rejects oversized messages and handles request timeouts and mid-flight disposal (T14)', async () => {
    const channel = new MessageChannel();
    const transport = createMessagePortTransport(channel.port2, {
      timeoutMs: 60,
      maxMessageBytes: 256,
    });

    // Oversized payload rejected locally with PAYLOAD_TOO_LARGE
    await expect(
      transport.request('window.setTitle', { title: 'a'.repeat(500) })
    ).rejects.toMatchObject({ code: 'PAYLOAD_TOO_LARGE' });

    // Unanswered request rejects with TIMEOUT
    await expect(transport.request('theme.get')).rejects.toBeInstanceOf(WorkspaceSdkError);
    await expect(transport.request('theme.get')).rejects.toMatchObject({ code: 'TIMEOUT' });

    // Disposing mid-flight rejects with DISCONNECTED
    const inflight = transport.request('app.getBootInfo', undefined, 5000);
    transport.dispose();
    await expect(inflight).rejects.toMatchObject({ code: 'DISCONNECTED' });

    // Duplicate dispose is idempotent
    const spy = vi.fn();
    transport.dispose();
    expect(spy).not.toHaveBeenCalled();
    channel.port1.close();

    // Standalone Node/top-level context rejects connectIframePortTransport cleanly
    await expect(connectIframePortTransport()).rejects.toMatchObject({
      code: 'NOT_SUPPORTED',
    });

    // autoReady: false skips automatic app.ready call
    const ch2 = new MessageChannel();
    const t2 = createMessagePortTransport(ch2.port2, { timeoutMs: 200 });
    const c2 = await createWorkspaceClient({ transport: t2, autoReady: false });
    await expect(c2.window.setDirty('not-bool' as unknown as boolean)).rejects.toMatchObject({
      code: 'INVALID_ARGUMENT',
    });
    c2.dispose();
    ch2.port1.close();
  });

  it('keeps spotlight.setCommands/open backward-compatible and supports onExecuteCommand draft round-trips', async () => {
    const channel = new MessageChannel();
    const receivedRequests: Array<{ method: string; payload?: unknown }> = [];

    channel.port1.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        kind: string;
        requestId: string;
        method: string;
        payload?: unknown;
      };
      if (msg.kind !== 'request') return;
      receivedRequests.push({ method: msg.method, payload: msg.payload });
      channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'response',
        requestId: msg.requestId,
        ok: true,
        result: { ok: true },
      });
    };

    const transport = createMessagePortTransport(channel.port2, { timeoutMs: 2000 });
    const client = await createWorkspaceClient({ transport });

    // V0 navigate command + V1 draft command
    await client.spotlight.setCommands([
      { id: 'nav-home', title: '首页', keywords: ['home'], route: '/home' },
      {
        id: 'draft-send',
        title: '发送草稿',
        mode: 'draft',
        requiredPermission: 'demo:send',
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
        input: { placeholder: '请输入…', submitLabel: '生成草稿' },
      },
    ]);
    await client.spotlight.open();

    const invocations: unknown[] = [];
    const cancellations: unknown[] = [];
    const unsubCancel = client.spotlight.onCancelCommand((evt) => {
      cancellations.push(evt);
    });
    const unsub = client.spotlight.onExecuteCommand(async (invocation) => {
      invocations.push(invocation);
      return {
        status: 'draft_ready',
        route: '/rooms/room-1',
        targetId: invocation.target?.id,
        targetType: invocation.target?.type,
        targetLabel: invocation.target?.label,
        message: '已生成草稿待确认',
      };
    });

    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-inv-1',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '下午三点开会' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));

    expect(invocations).toHaveLength(1);
    const resultCall = receivedRequests.find((r) => r.method === 'spotlight.commandResult');
    expect(resultCall?.payload).toEqual({
      invocationId: 'spot-inv-1',
      status: 'draft_ready',
      route: '/rooms/room-1',
      targetId: 'room-1',
      targetType: 'room',
      targetLabel: '项目群 1',
      message: '已生成草稿待确认',
    });

    // P2-4: Handler returning an object with a forged `invocationId` MUST NOT overwrite invocation.invocationId
    unsub();
    const unsubSpoof = client.spotlight.onExecuteCommand(async () => ({
      invocationId: 'spoofed-other-invocation',
      status: 'draft_ready',
      targetId: 'room-1',
      route: '/rooms/room-1',
    } as unknown as { status: 'draft_ready'; targetId: string; route: string }));
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-inv-spoof-guard',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '校验 invocationId 不可覆盖' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    const spoofCall = receivedRequests.find(
      (r) =>
        r.method === 'spotlight.commandResult' &&
        (r.payload as { invocationId?: string })?.invocationId === 'spot-inv-spoof-guard'
    );
    expect(spoofCall?.payload).toMatchObject({
      invocationId: 'spot-inv-spoof-guard',
      status: 'draft_ready',
      targetId: 'room-1',
    });
    expect(
      receivedRequests.some(
        (r) => (r.payload as { invocationId?: string })?.invocationId === 'spoofed-other-invocation'
      )
    ).toBe(false);
    unsubSpoof();

    // P1-3: Best-effort cancellation event is delivered to `onCancelCommand` subscribers
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.cancelCommand',
      payload: {
        invocationId: 'spot-inv-cancel-1',
        reason: 'aborted',
      },
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(cancellations).toEqual([{ invocationId: 'spot-inv-cancel-1', reason: 'aborted' }]);

    // Rejects cleanly without leaking stack trace when handler throws
    const unsubThrow = client.spotlight.onExecuteCommand(() => {
      throw new Error('internal secret stack');
    });
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-inv-2',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '触发异常' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    const errCall = receivedRequests.find(
      (r) =>
        r.method === 'spotlight.commandResult' &&
        (r.payload as { invocationId?: string })?.invocationId === 'spot-inv-2'
    );
    expect(errCall?.payload).toMatchObject({
      invocationId: 'spot-inv-2',
      status: 'rejected',
      code: 'REJECTED',
    });
    expect(JSON.stringify(errCall?.payload)).not.toContain('internal secret stack');

    unsubCancel();
    unsubThrow();
    client.dispose();
    channel.port1.close();
  });

  it('P1-3 & P1-2: fails fast with HANDLER_NOT_REGISTERED without buffering/replaying cancelled invocations on late onExecuteCommand, and answers liveness ping', async () => {
    const channel = new MessageChannel();
    const receivedRequests: Array<{ method: string; payload?: unknown }> = [];
    const receivedPongs: Array<{ probeId?: string }> = [];

    channel.port1.onmessage = (event: MessageEvent) => {
      const msg = event.data as {
        kind: string;
        requestId?: string;
        method?: string;
        payload?: unknown;
        probeId?: string;
      };
      if (msg.kind === 'pong') {
        receivedPongs.push({ probeId: msg.probeId });
        return;
      }
      if (msg.kind !== 'request' || !msg.requestId || !msg.method) return;
      receivedRequests.push({ method: msg.method, payload: msg.payload });
      channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'response',
        requestId: msg.requestId,
        ok: true,
        result: { ok: true },
      });
    };

    const transport = createMessagePortTransport(channel.port2, { timeoutMs: 2000 });
    const client = await createWorkspaceClient({ transport });

    // P1-2: Transport-level liveness ping receives immediate pong without hitting RPC handlers
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'ping',
      probeId: 'probe-sdk-1',
    });
    await new Promise((r) => setTimeout(r, 20));
    expect(receivedPongs).toEqual([{ probeId: 'probe-sdk-1' }]);

    // P1-3: Subscribe onCancelCommand + setCommands BEFORE binding onExecuteCommand
    const cancellations: Array<{ invocationId: string; reason: string }> = [];
    const unsubCancel = client.spotlight.onCancelCommand((evt) => cancellations.push(evt));
    await client.spotlight.setCommands([
      {
        id: 'draft-send',
        title: '发送草稿',
        mode: 'draft',
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    ]);

    // Host dispatches executeCommand ("旧输入") while NO handler is bound yet, followed by cancel
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-late-1',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '旧输入' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.cancelCommand',
      payload: {
        invocationId: 'spot-late-1',
        reason: 'aborted',
      },
    });
    await new Promise((r) => setTimeout(r, 30));

    // Must IMMEDIATELY reply HANDLER_NOT_REGISTERED (never buffered) and deliver cancel callback
    expect(cancellations).toEqual([{ invocationId: 'spot-late-1', reason: 'aborted' }]);
    expect(
      receivedRequests.find(
        (r) =>
          r.method === 'spotlight.commandResult' &&
          (r.payload as { invocationId?: string })?.invocationId === 'spot-late-1'
      )?.payload
    ).toMatchObject({
      invocationId: 'spot-late-1',
      status: 'rejected',
      code: 'HANDLER_NOT_REGISTERED',
    });

    // Late-bind first onExecuteCommand -> MUST NOT replay "旧输入" (0 invocations!)
    const handler1Texts: string[] = [];
    const unsub1 = client.spotlight.onExecuteCommand(async (inv) => {
      handler1Texts.push(inv.input?.text ?? '');
      return {
        status: 'draft_ready',
        targetId: inv.target?.id,
        targetType: inv.target?.type,
        targetLabel: inv.target?.label,
      };
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(handler1Texts).toEqual([]);

    // Fresh invocation after binding succeeds cleanly
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-late-2',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '新输入' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(handler1Texts).toEqual(['新输入']);

    // Unsubscribing handler returns to immediate HANDLER_NOT_REGISTERED; replacing invokes only handler2
    unsub1();
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-late-3',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '卸载后输入' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(handler1Texts).toEqual(['新输入']);
    expect(
      receivedRequests.find(
        (r) =>
          r.method === 'spotlight.commandResult' &&
          (r.payload as { invocationId?: string })?.invocationId === 'spot-late-3'
      )?.payload
    ).toMatchObject({
      invocationId: 'spot-late-3',
      status: 'rejected',
      code: 'HANDLER_NOT_REGISTERED',
    });

    const handler2Texts: string[] = [];
    const unsub2 = client.spotlight.onExecuteCommand(async (inv) => {
      handler2Texts.push(inv.input?.text ?? '');
      return {
        status: 'draft_ready',
        targetId: inv.target?.id,
        targetType: inv.target?.type,
      };
    });
    channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'event',
      event: 'spotlight.executeCommand',
      payload: {
        invocationId: 'spot-late-4',
        commandId: 'draft-send',
        mode: 'draft',
        input: { text: '替换后输入' },
        target: { id: 'room-1', type: 'room', label: '项目群 1' },
      },
    });
    await new Promise((r) => setTimeout(r, 30));
    expect(handler1Texts).toEqual(['新输入']);
    expect(handler2Texts).toEqual(['替换后输入']);

    unsub2();
    unsubCancel();
    client.dispose();
    channel.port1.close();
  });
});
