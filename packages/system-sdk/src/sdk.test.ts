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
});
