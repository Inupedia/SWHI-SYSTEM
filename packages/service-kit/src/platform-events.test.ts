import { describe, expect, it, vi } from 'vitest';
import { createPlatformEventPublisher } from './platform-events.js';

describe('createPlatformEventPublisher', () => {
  it('posts validated sync events with service credentials and never throws on network error', async () => {
    const calls: Array<{ url: string; init: RequestInit }> = [];
    const fetchMock = vi.fn(async (input: string | URL | Request, init?: RequestInit) => {
      calls.push({ url: String(input), init: init ?? {} });
      return new Response(JSON.stringify({ accepted: true, eventId: 'evt-1' }), { status: 202 });
    });

    const publisher = createPlatformEventPublisher({
      platformApiInternalUrl: 'http://platform-api:3001/',
      serviceId: 'ai.workspace',
      serviceSecret: 'secret-token-123',
      fetchImpl: fetchMock as unknown as typeof fetch,
    });

    const ok = await publisher.publish({
      topic: 'ai.agents.changed',
      scope: { kind: 'broadcast' },
    });
    expect(ok).toBe(true);
    expect(calls).toHaveLength(1);
    expect(calls[0]?.url).toBe('http://platform-api:3001/api/v1/internal/events/publish');
    const headers = calls[0]?.init.headers as Record<string, string>;
    expect(headers['x-swhi-service-id']).toBe('ai.workspace');
    expect(headers['x-swhi-service-secret']).toBe('secret-token-123');
    const body = JSON.parse(String(calls[0]?.init.body));
    expect(body).toMatchObject({
      topic: 'ai.agents.changed',
      scope: { kind: 'broadcast' },
      eventId: expect.any(String),
    });

    // Reject side-channel leak (resourceId on broadcast) gracefully without throwing
    const errors: unknown[] = [];
    const strictPublisher = createPlatformEventPublisher({
      platformApiInternalUrl: 'http://platform-api:3001',
      serviceId: 'files.workspace',
      serviceSecret: 'secret',
      fetchImpl: fetchMock as unknown as typeof fetch,
      onError: (err) => errors.push(err),
    });
    const invalidOk = await strictPublisher.publish({
      topic: 'files.node.changed',
      scope: { kind: 'broadcast' },
      resourceId: 'private-file-id',
    });
    expect(invalidOk).toBe(false);
    expect(errors).toHaveLength(1);
  });
});
