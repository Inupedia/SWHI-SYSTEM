import { describe, expect, it } from 'vitest';
import {
  buildTransientPreviewApp,
  parseAppAccessEntry,
  parseFactoryPreviewDescriptor,
} from './factory-preview';

const ORIGIN = 'https://3110.factory.example.internal';
const ENTRY = `${ORIGIN}/previews/abc/index.html#swhi_gateway=one-time-ticket`;

function makeDescriptor(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    previewId: '11111111-1111-4111-8111-111111111111',
    creationId: '22222222-2222-4222-8222-222222222222',
    versionId: '33333333-3333-4333-8333-333333333333',
    appId: 'factory.preview.abcdefgh',
    title: '科学计算器预览',
    version: '1.0.0',
    status: 'ready',
    origin: ORIGIN,
    entry: ENTRY,
    capabilities: ['theme:read', 'window:title'],
    window: {},
    trustMode: 'trusted_internal',
    artifactSha256: 'a'.repeat(64),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...overrides,
  };
}

describe('factory preview descriptors (AF-S4)', () => {
  it('builds a namespaced transient app from a trusted descriptor', () => {
    const descriptor = parseFactoryPreviewDescriptor(makeDescriptor({ stage: 'release' }));
    const app = buildTransientPreviewApp(descriptor);

    expect(descriptor.stage).toBe('release');
    expect(app.manifest.id).toBe('factory.preview.abcdefgh');
    expect(app.manifest.id.startsWith('factory.preview.')).toBe(true);
    expect(app.manifest.name).toBe('科学计算器预览');
    expect(app.manifest.category).toBe('utilities');
    expect(app.manifest.trustMode).toBe('trusted_internal');
    expect(app.manifest.entry).toBe(ENTRY);
    expect(app.manifest.entry).toContain('#swhi_gateway=');
    expect(app.manifest.allowedOrigins).toEqual([ORIGIN]);
    expect(app.manifest.capabilities).toEqual(['theme:read', 'window:title']);
    expect(app.manifest.sandbox).toEqual({ allowSameOrigin: true, allowForms: true });
    expect(app.grantedCapabilities).toEqual(['theme:read', 'window:title']);
    expect(app.enabled).toBe(true);

    const prototypeDescriptor = parseFactoryPreviewDescriptor(makeDescriptor({ stage: 'prototype' }));
    expect(prototypeDescriptor.stage).toBe('prototype');
  });

  it('rejects expired, revoked, mixed-origin, over-capable, and non-preview descriptors', () => {
    expect(() =>
      parseFactoryPreviewDescriptor(
        makeDescriptor({ expiresAt: new Date(Date.now() - 1_000).toISOString() })
      )
    ).toThrow(/过期/);

    expect(() =>
      parseFactoryPreviewDescriptor(makeDescriptor({ status: 'revoked' }))
    ).toThrow(/不可用/);

    expect(() =>
      parseFactoryPreviewDescriptor(
        makeDescriptor({ entry: 'https://evil.example.com/previews/abc/index.html' })
      )
    ).toThrow(/Origin/);

    expect(() =>
      parseFactoryPreviewDescriptor(
        makeDescriptor({ capabilities: ['theme:read', 'notification:create'] })
      )
    ).toThrow(/能力/);

    expect(() =>
      parseFactoryPreviewDescriptor(
        makeDescriptor({ appId: 'factory.generated.calc-01' })
      )
    ).toThrow(/描述符/);

    expect(() =>
      parseFactoryPreviewDescriptor(makeDescriptor({ entry: 'javascript:alert(1)' }))
    ).toThrow(/描述符/);
  });

  it('validates access entries against the app exact origin allowlist', () => {
    const entry = `${ORIGIN}/releases/1.0.0/index.html#swhi_gateway=ticket`;
    expect(parseAppAccessEntry(entry, [ORIGIN])).toBe(entry);
    expect(() => parseAppAccessEntry(entry, ['https://3111.factory.example.internal'])).toThrow(
      /Origin/
    );
    expect(() => parseAppAccessEntry('not a url', [ORIGIN])).toThrow(/无效/);
  });
});
