import { describe, expect, it } from 'vitest';
import { AppManifestSchema } from '@swhi/system-contracts';
import {
  FactoryGeneratedAppIdSchema,
  FactoryPreviewDescriptorSchema,
  FactoryPublishRequestSchema,
  assessPreviewDescriptor,
  validateFactoryManifest,
} from './factory-schemas.js';
import {
  decideOperationReplay,
  decideRevisionCas,
  type OperationRow,
} from './publisher-service.js';

const ASSIGNED_ORIGIN = 'https://3110.factory.example.internal';
const ENTRY = `${ASSIGNED_ORIGIN}/releases/1.0.0/index.html`;
const APP_ID = 'factory.generated.calc-01';

function makeManifest(overrides: Record<string, unknown> = {}) {
  return AppManifestSchema.parse({
    schemaVersion: 1,
    id: APP_ID,
    version: '1.0.0',
    name: '科学计算器',
    description: 'trusted generated app',
    aliases: [],
    icon: 'icon:tools',
    category: 'utilities',
    trustMode: 'trusted_internal',
    entry: ENTRY,
    allowedOrigins: [ASSIGNED_ORIGIN],
    defaultRoute: '/',
    capabilities: ['theme:read', 'window:title'],
    sdkVersion: { min: 1, max: 1 },
    ...overrides,
  });
}

describe('factory publisher schemas & semantic validation (AF-S5)', () => {
  it('accepts only the factory.generated.* namespace with strict ids', () => {
    expect(FactoryGeneratedAppIdSchema.safeParse(APP_ID).success).toBe(true);
    expect(FactoryGeneratedAppIdSchema.safeParse('factory.generated.ab').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse('factory.generated.Calc-01').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse('factory.workspace').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse('other.app').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse('factory.generated.calc 01').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse('factory.generated.calc/01').success).toBe(false);
    expect(FactoryGeneratedAppIdSchema.safeParse(`factory.generated.${'a'.repeat(50)}`).success).toBe(
      false
    );
  });

  it('accepts a minimal trusted manifest and rejects namespace/capability/origin violations', () => {
    const manifest = makeManifest();
    expect(validateFactoryManifest(APP_ID, manifest, [ASSIGNED_ORIGIN])).toMatchObject({
      ok: true,
    });

    expect(
      validateFactoryManifest('factory.generated.other-01', manifest, [ASSIGNED_ORIGIN]).code
    ).toBe('ID_MISMATCH');

    expect(
      validateFactoryManifest(
        APP_ID,
        makeManifest({ trustMode: 'external_link', capabilities: [] }),
        [ASSIGNED_ORIGIN]
      ).code
    ).toBe('UNSUPPORTED_TRUST_MODE');

    expect(
      validateFactoryManifest(APP_ID, makeManifest({ category: 'testing' }), [ASSIGNED_ORIGIN])
        .code
    ).toBe('TESTING_APP_FORBIDDEN');

    expect(
      validateFactoryManifest(
        APP_ID,
        makeManifest({ capabilities: ['theme:read', 'notification:create'] }),
        [ASSIGNED_ORIGIN]
      ).code
    ).toBe('CAPABILITY_NOT_ALLOWED');

    expect(
      validateFactoryManifest(
        APP_ID,
        makeManifest({
          allowedOrigins: [ASSIGNED_ORIGIN, 'https://3111.factory.example.internal'],
        }),
        [ASSIGNED_ORIGIN, 'https://3111.factory.example.internal']
      ).code
    ).toBe('ORIGIN_POLICY_VIOLATION');

    expect(validateFactoryManifest(APP_ID, manifest, ['https://9999.factory.example.internal']).code)
      .toBe('ORIGIN_NOT_ALLOWLISTED');
  });

  it('rejects non-factory ids and manifest.id mismatches at the request envelope', () => {
    const manifest = makeManifest();
    const base = {
      appId: APP_ID,
      manifest,
      enabled: true,
      userId: '11111111-1111-4111-8111-111111111111',
      expectedRevision: 0,
      operationId: 'op-publish-0001',
    };
    expect(FactoryPublishRequestSchema.safeParse(base).success).toBe(true);

    expect(
      FactoryPublishRequestSchema.safeParse({ ...base, appId: 'factory.workspace' }).success
    ).toBe(false);
    expect(
      FactoryPublishRequestSchema.safeParse({
        ...base,
        manifest: { ...manifest, id: 'factory.generated.other-01' },
      }).success
    ).toBe(false);
    expect(
      FactoryPublishRequestSchema.safeParse({ ...base, unexpected: true }).success
    ).toBe(false);
    expect(
      FactoryPublishRequestSchema.safeParse({ ...base, expectedRevision: -1 }).success
    ).toBe(false);
  });

  it('validates preview descriptors as ready, unexpired, same-origin, and minimal-capability', () => {
    const descriptor = {
      previewId: '11111111-1111-4111-8111-111111111111',
      creationId: '22222222-2222-4222-8222-222222222222',
      versionId: '33333333-3333-4333-8333-333333333333',
      appId: 'factory.preview.abcdefgh',
      title: '科学计算器预览',
      version: '1.0.0',
      stage: 'release',
      status: 'ready',
      origin: ASSIGNED_ORIGIN,
      entry: `${ASSIGNED_ORIGIN}/previews/abc/index.html#swhi_gateway=ticket`,
      capabilities: ['theme:read', 'window:title'],
      window: {},
      trustMode: 'trusted_internal',
      artifactSha256: 'a'.repeat(64),
      expiresAt: new Date(Date.now() + 60_000).toISOString(),
    };
    const parsed = FactoryPreviewDescriptorSchema.safeParse(descriptor);
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;

    expect(assessPreviewDescriptor(parsed.data, descriptor.previewId)).toBe('ok');
    expect(
      assessPreviewDescriptor(parsed.data, '99999999-9999-4999-8999-999999999999')
    ).toBe('invalid');
    expect(
      assessPreviewDescriptor(parsed.data, descriptor.previewId, Date.now() + 120_000)
    ).toBe('unavailable');
    expect(
      assessPreviewDescriptor({ ...parsed.data, status: 'revoked' }, descriptor.previewId)
    ).toBe('unavailable');
    expect(
      assessPreviewDescriptor(
        { ...parsed.data, entry: 'https://evil.example.com/preview/index.html' },
        descriptor.previewId
      )
    ).toBe('invalid');
    expect(
      assessPreviewDescriptor(
        { ...parsed.data, capabilities: ['notification:create'] },
        descriptor.previewId
      )
    ).toBe('invalid');

    expect(
      FactoryPreviewDescriptorSchema.safeParse({
        ...descriptor,
        stage: 'prototype',
      }).success
    ).toBe(true);

    expect(
      FactoryPreviewDescriptorSchema.safeParse({
        ...descriptor,
        appId: 'factory.generated.calc-01',
      }).success
    ).toBe(false);
  });
});


describe('factory publisher idempotency & revision CAS decisions (AF-S5)', () => {
  const operation: OperationRow = {
    action: 'publish',
    app_id: APP_ID,
    user_id: '11111111-1111-4111-8111-111111111111',
    revision: 4,
  };

  it('replays the recorded revision only for the same action/app/user/operation', () => {
    expect(decideOperationReplay(null, 'publish', APP_ID, operation.user_id)).toEqual({
      kind: 'apply',
    });
    expect(decideOperationReplay(operation, 'publish', APP_ID, operation.user_id)).toEqual({
      kind: 'replay',
      revision: 4,
    });
    expect(
      decideOperationReplay(operation, 'unpublish', APP_ID, operation.user_id)
    ).toEqual({ kind: 'conflict' });
    expect(
      decideOperationReplay(operation, 'publish', 'factory.generated.other-01', operation.user_id)
    ).toEqual({ kind: 'conflict' });
    expect(
      decideOperationReplay(operation, 'publish', APP_ID, '99999999-9999-4999-8999-999999999999')
    ).toEqual({ kind: 'conflict' });
  });

  it('treats a missing app row as revision 0 and reports the current revision on conflict', () => {
    expect(decideRevisionCas(null, 0)).toEqual({ ok: true });
    expect(decideRevisionCas(null, 1)).toEqual({ ok: false, currentRevision: 0 });
    expect(decideRevisionCas(3, 3)).toEqual({ ok: true });
    expect(decideRevisionCas(3, 2)).toEqual({ ok: false, currentRevision: 3 });
  });
});
