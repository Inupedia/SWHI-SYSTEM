import { describe, expect, it, vi } from 'vitest';
import { createCollaborationClient } from './index.js';

describe('@swhi/system-sdk collaboration module', () => {
  it('searches resources and creates tasks with CSRF header', async () => {
    const calls: Array<{ url: string; method?: string; headers?: Record<string, string> }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({
        url,
        method: init?.method,
        headers: init?.headers as Record<string, string>,
      });
      if (url.endsWith('/resources/search')) {
        return new Response(
          JSON.stringify({
            items: [
              {
                ref: { v: 1, type: 'user', id: '11111111-1111-4111-8111-111111111111', provider: 'system.platform' },
                title: '地质专业李工',
                status: 'available',
                actions: [],
              },
            ],
          }),
          { status: 200 }
        );
      }
      if (url.endsWith('/tasks')) {
        return new Response(
          JSON.stringify({
            item: {
              id: '22222222-2222-4222-8222-222222222222',
              title: '隧洞设计条件复核',
              description: '',
              status: 'open',
              priority: 'high',
              creatorUserId: '11111111-1111-4111-8111-111111111111',
              linkedResources: [],
              createdAt: '2026-12-20T09:00:00.000Z',
              updatedAt: '2026-12-20T09:00:00.000Z',
            },
          }),
          { status: 201 }
        );
      }
      return new Response(JSON.stringify({ items: [] }), { status: 200 });
    });

    const collab = createCollaborationClient({
      baseUrl: '/api/v1/collaboration',
      getCsrfToken: () => 'csrf-token-1234567890',
      fetchImpl: fetchImpl as unknown as typeof fetch,
    });

    const searchRes = await collab.searchResources({ query: '李工', types: ['user'] });
    expect(searchRes.items).toHaveLength(1);
    expect(searchRes.items[0]?.title).toBe('地质专业李工');

    const task = await collab.createTask({
      title: '隧洞设计条件复核',
      priority: 'high',
    });
    expect(task.id).toBe('22222222-2222-4222-8222-222222222222');
    expect(calls[1]?.headers?.['x-csrf-token']).toBe('csrf-token-1234567890');
  });
});
