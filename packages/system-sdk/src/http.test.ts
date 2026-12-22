import { describe, expect, it, vi } from 'vitest';
import { BusinessSessionHttpError, createBusinessSessionHttpClient } from './http.js';

describe('@swhi/system-sdk/http BusinessSessionHttpClient', () => {
  it('redeems launch ticket, caches CSRF token, and sends X-CSRF-Token on mutations only', async () => {
    const calls: Array<{ url: string; init?: RequestInit }> = [];
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      calls.push({ url, init });
      if (url.endsWith('/api/v1/auth/redeem-ticket')) {
        return Response.json({
          authenticated: true,
          user: { id: 'u1', login: 'alice', displayName: 'Alice', roles: [] },
          csrfToken: 'csrf-secret-token-123',
          expiresAt: '2026-12-31T00:00:00.000Z',
        });
      }
      if (url.endsWith('/api/v1/items')) {
        return Response.json({ ok: true });
      }
      return new Response(null, { status: 404 });
    });

    const client = createBusinessSessionHttpClient({ fetchImpl: fetchImpl as unknown as typeof fetch });
    const session = await client.redeemLaunchTicket('launch-ticket-1234567890');
    expect(session.csrfToken).toBe('csrf-secret-token-123');
    expect(client.getCsrfToken()).toBe('csrf-secret-token-123');

    await client.requestJson('/api/v1/items', { method: 'GET' });
    await client.requestJson('/api/v1/items', { method: 'POST', body: { title: 'hello' } });

    const getHeaders = calls[1]?.init?.headers as Record<string, string>;
    const postHeaders = calls[2]?.init?.headers as Record<string, string>;
    expect(getHeaders['X-CSRF-Token']).toBeUndefined();
    expect(postHeaders['X-CSRF-Token']).toBe('csrf-secret-token-123');
    expect(calls[2]?.init?.credentials).toBe('include');
  });

  it('clears CSRF and invokes lifecycle hooks on 401 and 423 responses', async () => {
    const onUnauthorized = vi.fn();
    const onLocked = vi.fn();
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 'SESSION_LOCKED', message: 'Locked' } }),
          { status: 423, headers: { 'content-type': 'application/json' } }
        )
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({ error: { code: 'UNAUTHORIZED', message: 'Expired' } }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        )
      );

    const client = createBusinessSessionHttpClient({
      fetchImpl: fetchImpl as unknown as typeof fetch,
      onUnauthorized,
      onLocked,
    });
    client.setCsrfToken('active-csrf');

    await expect(client.requestJson('/api/v1/protected', { method: 'POST', body: {} })).rejects.toThrow(
      BusinessSessionHttpError
    );
    expect(onLocked).toHaveBeenCalledTimes(1);
    expect(client.getCsrfToken()).toBe('active-csrf');

    await expect(client.requestJson('/api/v1/protected', { method: 'GET' })).rejects.toMatchObject({
      status: 401,
      code: 'UNAUTHORIZED',
    });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(client.getCsrfToken()).toBeNull();
  });
});
