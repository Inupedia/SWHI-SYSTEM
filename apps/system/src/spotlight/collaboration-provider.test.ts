import { describe, expect, it, vi } from 'vitest';
import {
  mapResourceTypeToSpotlightProvider,
  searchCollaborationSpotlightHits,
} from './collaboration-provider';

describe('Spotlight collaboration resource provider', () => {
  it('maps BusinessResourceType to canonical SpotlightProviderId sections', () => {
    expect(mapResourceTypeToSpotlightProvider('user')).toBe('people');
    expect(mapResourceTypeToSpotlightProvider('file')).toBe('files');
    expect(mapResourceTypeToSpotlightProvider('message')).toBe('messages');
    expect(mapResourceTypeToSpotlightProvider('app')).toBe('apps');
    expect(mapResourceTypeToSpotlightProvider('task')).toBe('projects');
  });

  it('queries /api/v1/collaboration/resources/search and converts results into executable Spotlight hits', async () => {
    const opened: unknown[] = [];
    const fetchImpl = vi.fn(async () =>
      new Response(
        JSON.stringify({
          items: [
            {
              ref: {
                v: 1,
                type: 'task',
                id: '44444444-4444-4444-8444-444444444444',
                provider: 'system.collaboration',
                projectId: 'proj-ydjm',
                label: '3号隧洞设计条件复核',
              },
              title: '3号隧洞设计条件复核',
              subtitle: '状态: open · 优先级: high',
              status: 'available',
              actions: [{ id: 'open', label: '查看任务', kind: 'open' }],
            },
          ],
        }),
        { status: 200 }
      )
    );

    const hits = await searchCollaborationSpotlightHits({
      query: '隧洞',
      onOpenResource: (ref) => opened.push(ref),
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    expect(hits).toHaveLength(1);
    expect(hits[0]?.providerId).toBe('projects');
    expect(hits[0]?.title).toBe('3号隧洞设计条件复核');
    hits[0]?.execute();
    expect(opened).toHaveLength(1);
  });
});
