import { describe, expect, it } from 'vitest';
import {
  AdminUpsertAppRequestSchema,
  AppManifestSchema,
  RedeemLaunchTicketRequestSchema,
  SafeRelativeRouteSchema,
  RpcRequestEnvelopeSchema,
  RPC_PROTOCOL,
  RPC_VERSION,
  TodoItemSchema,
  UserPreferencesSchema,
  WorkspaceContextRefSchema,
} from './index.js';

describe('@swhi/system-contracts', () => {
  const validManifest = {
    schemaVersion: 1 as const,
    id: 'example.sdk-test',
    version: '0.1.0',
    name: 'SDK 验证应用',
    description: '开发测试专用',
    icon: 'icon:terminal',
    category: 'testing' as const,
    entry: 'http://127.0.0.1:5174/',
    allowedOrigins: ['http://127.0.0.1:5174'],
    defaultRoute: '/',
    window: { defaultMode: 'normal' as const, minWidth: 480, minHeight: 320, singleton: true },
    capabilities: ['window:title' as const, 'theme:read' as const],
    sdkVersion: { min: 1, max: 1 },
  };

  it('accepts a valid AppManifest', () => {
    const parsed = AppManifestSchema.parse(validManifest);
    expect(parsed.id).toBe('example.sdk-test');
    expect(parsed.window.resizable).toBe(true);
  });

  it('accepts a namespaced widget at the maximum app and local ID lengths', () => {
    const appId = 'a'.repeat(64);
    const widgetId = `${appId}.${'w'.repeat(64)}`;
    const widget = {
      id: widgetId,
      title: '项目数',
      rendererKind: 'metric',
      allowedSizes: ['sm'],
      defaultSize: 'sm',
      dataProviderKey: 'project-count',
    };
    expect(AdminUpsertAppRequestSchema.safeParse({
      manifest: { ...validManifest, id: appId, widgets: [widget] },
    }).success).toBe(true);
    expect(UserPreferencesSchema.safeParse({
      widgets: { items: [{ instanceId: 'some-widget', widgetId, order: 0 }] },
    }).success).toBe(true);
  });

  it('rejects manifest whose entry origin is not in allowedOrigins', () => {
    const res = AppManifestSchema.safeParse({
      ...validManifest,
      entry: 'https://evil.example.com/',
    });
    expect(res.success).toBe(false);
  });

  it('rejects unsafe schemes, open redirects, and path traversal in routes', () => {
    for (const bad of [
      'javascript:alert(1)',
      'data:text/html,<h1>x</h1>',
      '//evil.example.com/path',
      '/../etc/passwd',
      'http://evil.example.com',
      '/ok\nInjected',
    ]) {
      expect(SafeRelativeRouteSchema.safeParse(bad).success).toBe(false);
    }
    expect(SafeRelativeRouteSchema.safeParse('/projects/123?tab=overview').success).toBe(true);
  });

  it('validates RPC request envelope strictly', () => {
    const ok = RpcRequestEnvelopeSchema.safeParse({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'request',
      requestId: 'req-1',
      method: 'window.setTitle',
      payload: { title: '测试标题' },
    });
    expect(ok.success).toBe(true);

    const bad = RpcRequestEnvelopeSchema.safeParse({
      protocol: 'wrong',
      version: 1,
      kind: 'request',
      requestId: 'req-1',
      method: 'window.setTitle',
    });
    expect(bad.success).toBe(false);
  });

  it('provides safe default UserPreferences', () => {
    const prefs = UserPreferencesSchema.parse({});
    expect(prefs.theme).toBe('dark');
    expect(prefs.dock.position).toBe('bottom');
    expect(prefs.widgets.items.length).toBeGreaterThan(0);
  });

  it('bounds WorkspaceContextRef attributes', () => {
    expect(
      WorkspaceContextRefSchema.safeParse({
        type: 'example.record',
        id: 'rec-1',
        label: '测试记录',
      }).success
    ).toBe(true);
    const tooMany: Record<string, string> = {};
    for (let i = 0; i < 15; i++) tooMany[`k${i}`] = 'v';
    expect(
      WorkspaceContextRefSchema.safeParse({
        type: 'example.record',
        id: 'rec-1',
        attributes: tooMany,
      }).success
    ).toBe(false);
  });

  it('enforces explicit AppTrustMode and sandbox compatibility invariants (P0-03)', () => {
    const parsed = AppManifestSchema.parse(validManifest);
    expect(parsed.trustMode).toBe('trusted_internal');
    expect(parsed.sandbox.allowSameOrigin).toBe(true);

    // Contradictory: trusted_internal with opaque sandbox (allowSameOrigin: false) MUST fail
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'trusted_internal',
        sandbox: { allowSameOrigin: false, allowForms: true },
      }).success
    ).toBe(false);

    // restricted_external cannot declare capabilities or allowSameOrigin
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'restricted_external',
        sandbox: { allowSameOrigin: false, allowForms: true },
        capabilities: ['theme:read'],
      }).success
    ).toBe(false);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'restricted_external',
        sandbox: { allowSameOrigin: false, allowForms: true },
        capabilities: [],
      }).success
    ).toBe(true);

    // external_link cannot declare SDK capabilities
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'external_link',
        capabilities: ['window:title'],
      }).success
    ).toBe(false);
    expect(
      AppManifestSchema.safeParse({
        ...validManifest,
        trustMode: 'external_link',
        capabilities: [],
      }).success
    ).toBe(true);
  });

  it('validates launch ticket and unified TodoProvider contracts (P0-02, P1-03)', () => {
    expect(
      RedeemLaunchTicketRequestSchema.safeParse({
        ticket: 'a'.repeat(48),
        appId: 'example.sdk-test',
        audienceOrigin: 'https://s01.apps.example.internal',
      }).success
    ).toBe(true);

    expect(
      TodoItemSchema.safeParse({
        id: 'todo-1',
        providerId: 's01.production',
        appId: 's01.production',
        externalId: 'TASK-1024',
        title: '校审图纸批次 #12',
        status: 'pending',
        priority: 'high',
        sourceLabel: 'S01 生产管理',
        deepLink: { appId: 's01.production', route: '/projects/p1/tasks/1024' },
        updatedAt: new Date().toISOString(),
      }).success
    ).toBe(true);

    // Unsafe deepLink route in Todo must be rejected
    expect(
      TodoItemSchema.safeParse({
        id: 'todo-bad',
        providerId: 's01.production',
        appId: 's01.production',
        externalId: 'TASK-999',
        title: '非法跳转',
        status: 'pending',
        sourceLabel: 'S01',
        deepLink: { appId: 's01.production', route: '//evil.example.com/phish' },
        updatedAt: new Date().toISOString(),
      }).success
    ).toBe(false);
  });
});
