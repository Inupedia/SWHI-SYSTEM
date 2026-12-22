import { createDefaultCollaborationRegistry } from './resource-aggregator.js';
import { buildBusinessResourceKey } from '@swhi/system-contracts';
import { describe, expect, it, vi } from 'vitest';
import {
  CollaborationProviderRegistry,
  type CollaborationResourceProvider,
  type ProviderContext,
} from './provider-registry.js';
import { fileResourceProvider, messageResourceProvider } from './providers/core-providers.js';

const dummyActor = {
  userId: '00000000-0000-4000-8000-000000000001',
  authRealm: 'local',
  roles: [],
};

describe('CollaborationProviderRegistry (R02 / C01 / C02)', () => {
  it('scopes directory lookups to the actor realm and distinguishes people by department', async () => {
    const query = vi.fn()
      .mockResolvedValueOnce({ rows: [{ dept_id: '42', name: '设计院', parent_name: '公司' }] })
      .mockResolvedValueOnce({ rows: [{ dept_id: '42', name: '设计院', parent_name: '公司' }] })
      .mockResolvedValueOnce({ rows: [{ id: dummyActor.userId, display_name: '李工', external_login: 'li', department_name: '设计院' }] });
    const ctx = {
      actor: { ...dummyActor, authRealm: 'enterprise:example' },
      pool: { query } as unknown as ProviderContext['pool'],
      isAdmin: false,
    };
    const registry = createDefaultCollaborationRegistry();
    const [dept] = await registry.search(ctx, { query: '设计', types: ['department'], limit: 8 });
    expect(dept?.ref).toMatchObject({ type: 'department', provider: 'system.platform', id: '42' });
    expect(query).toHaveBeenCalledTimes(1);
    expect(query.mock.calls[0]?.[1]).toEqual([ctx.actor.authRealm, '设计', 8]);
    expect(await registry.resolve(ctx, [dept!.ref])).toEqual([dept]);
    expect(query.mock.calls[1]?.[1]).toEqual([ctx.actor.authRealm, ['42']]);
    const [person] = await registry.search(ctx, { query: '设计', types: ['user'], limit: 25 });
    expect(person).toMatchObject({ title: '李工', subtitle: '设计院 · @li' });
    expect(query.mock.calls[2]?.[1]).toEqual([ctx.actor.authRealm, '%设计%', 25]);
  });

  it('resolves a pinned file using the configured service and signed-in identity', async () => {
    const ctx: ProviderContext = {
      pool: {} as ProviderContext['pool'],
      actor: { ...dummyActor, login: 'reader' },
      isAdmin: false,
      fileService: { baseUrl: 'https://files.test', token: 'test-token' },
    };
    const ref = { v: 1, type: 'file', provider: 'files.workspace', id: 'file1', versionId: 'v1' } as const;
    const request = vi.spyOn(globalThis, 'fetch').mockResolvedValue(Response.json({
      items: [{ ref, title: '记录.pdf', status: 'available', actions: [] }],
    }));
    try {
      const result = await fileResourceProvider.resolve(ctx, [ref]);
      expect(request).toHaveBeenCalledWith('https://files.test/api/v1/internal/collaboration/resolve', expect.objectContaining({
        headers: expect.objectContaining({ Authorization: 'Bearer test-token' }),
        body: JSON.stringify({ actor: ctx.actor, refs: [ref] }),
      }));
      expect(result.get(buildBusinessResourceKey(ref))?.title).toBe('记录.pdf');
    } finally {
      request.mockRestore();
    }
  });

  it('fans out search across matching providers, reports partial failures, logs errors, and deduplicates keys', async () => {
    const errors: Array<{ providerId: string; op: string }> = [];
    const ctx: ProviderContext = {
      pool: {} as ProviderContext['pool'],
      actor: dummyActor,
      isAdmin: false,
      onProviderError: (providerId, op) => errors.push({ providerId, op }),
    };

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

    const outcome = await registry.searchWithStatus(ctx, { query: '东江', limit: 10 });
    expect(outcome.items).toHaveLength(1);
    expect(outcome.items[0]?.ref.id).toBe('PRJ-01');
    expect(outcome.partial).toBe(true);
    expect(outcome.failedProviders).toEqual(['test.files.broken']);
    expect(errors).toEqual([{ providerId: 'test.files.broken', op: 'search' }]);
  });

  it('queries real collab_resource_relations table & columns (never collab_resource_links) and verifies resolve visibility', async () => {
    const queries: string[] = [];
    const mockPool = {
      query: vi.fn(async (sql: string) => {
        queries.push(sql);
        return {
          rows: [
            {
              target_type: 'file',
              target_id: 'node-123',
              target_provider: 'files.workspace',
              target_version_id: 'ver-456',
              target_label: '3号隧洞地质剖面图.dwg',
              project_id: 'PROJ-01',
              created_at: new Date('2026-12-20T10:00:00.000Z'),
            },
          ],
        };
      }),
    } as unknown as ProviderContext['pool'];

    const ctx: ProviderContext = { pool: mockPool, actor: dummyActor, isAdmin: false };
    const found = await fileResourceProvider.search(ctx, { query: '隧洞', limit: 10 }, 10);
    expect(found).toHaveLength(1);
    expect(found[0]?.title).toBe('3号隧洞地质剖面图.dwg');
    expect(found[0]?.ref.versionId).toBe('ver-456');
    expect(found[0]?.ref.projectId).toBe('PROJ-01');

    // Resolve an authorized ref AND an unauthorized/missing ref
    const missingRef = { v: 1 as const, type: 'message' as const, id: 'unknown-msg', provider: 'system.message' };
    const resolved = await messageResourceProvider.resolve(ctx, [missingRef]);
    const missing = resolved.get(buildBusinessResourceKey(missingRef));
    expect(missing?.status).toBe('not_found');

    for (const sql of queries) {
      expect(sql).toContain('collab_resource_relations');
      expect(sql).toContain('target_label');
      expect(sql).toContain('target_version_id');
      expect(sql).not.toContain('collab_resource_links');
      expect(sql).not.toContain('target_ref');
    }
  });

  it('surfaces partial=true and failedProviders when a configured remote provider fails instead of silently swallowing errors', async () => {
    const errors: Array<{ providerId: string; op: string }> = [];
    const mockPool = {
      query: vi.fn(async () => ({
        rows: [
          {
            target_type: 'file',
            target_id: 'fallback-node',
            target_provider: 'files.workspace',
            target_version_id: null,
            target_label: '本地降级文件.pdf',
            project_id: 'PROJ-01',
            created_at: new Date('2026-12-20T10:00:00.000Z'),
          },
        ],
      })),
    } as unknown as ProviderContext['pool'];

    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockResolvedValueOnce(new Response('service unavailable', { status: 503 }));
    try {
      const registry = new CollaborationProviderRegistry().register(fileResourceProvider);
      const outcome = await registry.searchWithStatus(
        {
          pool: mockPool,
          actor: dummyActor,
          isAdmin: false,
          remoteServices: {
            'files.workspace.resources': {
              baseUrl: 'http://file-api.internal:3003',
              token: 'provider-token-0123456789abcdef',
            },
          },
          onProviderError: (providerId, op) => errors.push({ providerId, op }),
        },
        { query: '降级', types: ['file'], limit: 10 }
      );
      expect(outcome.partial).toBe(true);
      expect(outcome.failedProviders).toEqual(['files.workspace.resources']);
      expect(errors).toEqual([{ providerId: 'files.workspace.resources', op: 'search' }]);
      expect(outcome.items).toHaveLength(1);
      expect(outcome.items[0]?.title).toBe('本地降级文件.pdf');
    } finally {
      fetchSpy.mockRestore();
    }
  });
});
