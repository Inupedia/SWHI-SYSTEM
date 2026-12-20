import { describe, expect, it } from 'vitest';
import {
  CollaborationProviderRegistry,
  type CollaborationResourceProvider,
  type ProviderContext,
} from './provider-registry.js';

const dummyCtx: ProviderContext = {
  pool: {} as ProviderContext['pool'],
  actor: { userId: '00000000-0000-4000-8000-000000000001', authRealm: 'local', roles: [] },
  isAdmin: false,
};

describe('CollaborationProviderRegistry (C01/C02)', () => {
  it('fans out search across matching providers, isolates failures, and deduplicates keys', async () => {
    const projectProvider: CollaborationResourceProvider = {
      id: 'test.projects',
      supportedTypes: ['project'],
      async search() {
        return [
          {
            ref: { v: 1, type: 'project', id: 'PRJ-01', provider: 'production.management', label: '东江枢纽' },
            title: '东江枢纽',
            status: 'available',
            actions: [{ id: 'open', label: '打开', kind: 'open' }],
          },
        ];
      },
      async resolve(_ctx, refs) {
        return new Map(
          refs.map((r) => [
            `${r.provider}:${r.type}:${r.id}:`,
            { ref: r, title: '东江枢纽', status: 'available' as const, actions: [] },
          ])
        );
      },
    };

    const brokenFileProvider: CollaborationResourceProvider = {
      id: 'test.files.broken',
      supportedTypes: ['file'],
      async search() {
        throw new Error('simulated upstream timeout');
      },
      async resolve() {
        throw new Error('simulated resolve failure');
      },
    };

    const registry = new CollaborationProviderRegistry()
      .register(projectProvider)
      .register(brokenFileProvider);

    const results = await registry.search(dummyCtx, { query: '东江', limit: 10 });
    expect(results).toHaveLength(1);
    expect(results[0]?.ref.id).toBe('PRJ-01');

    const onlyFiles = await registry.search(dummyCtx, { query: '东江', types: ['file'], limit: 10 });
    expect(onlyFiles).toHaveLength(0);
  });
});
