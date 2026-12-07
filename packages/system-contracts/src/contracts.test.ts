import { describe, expect, it } from 'vitest';
import {
  AppManifestSchema,
  SafeRelativeRouteSchema,
  RpcRequestEnvelopeSchema,
  RPC_PROTOCOL,
  RPC_VERSION,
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
});
