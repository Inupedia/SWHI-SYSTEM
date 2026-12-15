import { describe, expect, it, vi } from 'vitest';
import {
  createCsrfTokenStore,
  createSwhiApiClient,
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
} from './index.js';
import { createAppFactoryApiClient } from './app-factory.js';
import { createFileApiClient } from './files.js';
import { createPlatformApiClient } from './platform.js';
import { createProductionApiClient } from './production.js';

interface TestPaths {
  '/api/v1/items': {
    get: {
      parameters: { query?: { search?: string } };
      responses: {
        200: { content: { 'application/json': { items: string[] } } };
      };
    };
    post: {
      requestBody: { content: { 'application/json': { name: string } } };
      responses: {
        200: { content: { 'application/json': { id: string; name: string } } };
      };
    };
    put: {
      requestBody: { content: { 'application/json': { name: string } } };
      responses: {
        200: { content: { 'application/json': { updated: boolean } } };
      };
    };
    patch: {
      requestBody: { content: { 'application/json': { name: string } } };
      responses: {
        200: { content: { 'application/json': { patched: boolean } } };
      };
    };
    delete: {
      responses: {
        200: { content: { 'application/json': { deleted: boolean } } };
      };
    };
  };
  '/api/v1/export': {
    get: {
      responses: {
        200: { content: { 'text/csv': string } };
      };
    };
  };
  '/api/v1/binary': {
    get: {
      responses: {
        200: { content: { 'application/octet-stream': Blob } };
      };
    };
  };
  '/api/v1/auth/me': {
    get: {
      responses: {
        200: { content: { 'application/json': { authenticated: boolean } } };
      };
    };
  };
}

describe('@swhi/api-client CSRF store & middleware', () => {
  it('stores, trims, and clears CSRF tokens in memory', () => {
    const store = createCsrfTokenStore('  initial-token  ');
    expect(store.get()).toBe('initial-token');

    store.set('   ');
    expect(store.get()).toBeNull();

    store.set('rotated-token');
    expect(store.get()).toBe('rotated-token');

    store.clear();
    expect(store.get()).toBeNull();
  });

  it('injects X-CSRF-Token on POST/PUT/PATCH/DELETE and omits it on GET', async () => {
    const seen: Array<{ method: string; csrf: string | null; credentials: RequestCredentials }> = [];
    const mockFetch = vi.fn(async (request: Request) => {
      seen.push({
        method: request.method,
        csrf: request.headers.get('x-csrf-token'),
        credentials: request.credentials,
      });
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });
    api.csrf.set('csrf-secret-token-123456');

    await api.GET('/api/v1/items');
    await api.POST('/api/v1/items', { body: { name: 'a' } });
    await api.PUT('/api/v1/items', { body: { name: 'b' } });
    await api.PATCH('/api/v1/items', { body: { name: 'c' } });
    await api.DELETE('/api/v1/items');

    expect(seen).toEqual([
      { method: 'GET', csrf: null, credentials: 'include' },
      { method: 'POST', csrf: 'csrf-secret-token-123456', credentials: 'include' },
      { method: 'PUT', csrf: 'csrf-secret-token-123456', credentials: 'include' },
      { method: 'PATCH', csrf: 'csrf-secret-token-123456', credentials: 'include' },
      { method: 'DELETE', csrf: 'csrf-secret-token-123456', credentials: 'include' },
    ]);
  });

  it('preserves explicit caller-supplied X-CSRF-Token header without overwriting', async () => {
    let seenHeader: string | null = null;
    const mockFetch = vi.fn(async (request: Request) => {
      seenHeader = request.headers.get('x-csrf-token');
      return new Response(JSON.stringify({ id: '1', name: 'x' }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });
    api.csrf.set('store-token-value');

    await api.POST('/api/v1/items', {
      body: { name: 'x' },
      headers: { 'X-CSRF-Token': 'explicit-override-token' },
    });

    expect(seenHeader).toBe('explicit-override-token');
  });
});

describe('@swhi/api-client SwhiApiError & unwrapApiResponse', () => {
  it('normalizes standard SWHI error envelope including fieldErrors, requestId, and sibling fields', () => {
    const rawBody = {
      error: {
        code: 'CONFLICT_REVISION',
        message: 'Revision mismatch',
        requestId: 'req-abc-123',
        fieldErrors: {
          title: ['Title is required'],
          dates: ['End date must be after start date'],
        },
        retryable: true,
      },
      currentRevision: 42,
    };
    const response = new Response(JSON.stringify(rawBody), {
      status: 409,
      headers: { 'content-type': 'application/json' },
    });

    const err = toSwhiApiError(rawBody, response);
    expect(err).toBeInstanceOf(SwhiApiError);
    expect(err.status).toBe(409);
    expect(err.code).toBe('CONFLICT_REVISION');
    expect(err.message).toBe('Revision mismatch');
    expect(err.requestId).toBe('req-abc-123');
    expect(err.fieldErrors).toEqual({
      title: ['Title is required'],
      dates: ['End date must be after start date'],
    });
    expect(err.details).toEqual({ currentRevision: 42, retryable: true });
    expect(err.rawBody).toEqual(rawBody);
  });

  it('falls back cleanly for non-JSON text responses and x-request-id header', () => {
    const response = new Response('<html>502 Bad Gateway</html>', {
      status: 502,
      statusText: 'Bad Gateway',
      headers: { 'x-request-id': 'hdr-req-99' },
    });

    const err = toSwhiApiError('<html>502 Bad Gateway</html>', response, {
      fallbackMessage: 'Upstream unavailable',
    });
    expect(err.status).toBe(502);
    expect(err.code).toBe('HTTP_502');
    expect(err.message).toBe('Upstream unavailable');
    expect(err.requestId).toBe('hdr-req-99');
    expect(err.rawBody).toBe('<html>502 Bad Gateway</html>');
  });

  it('wraps network failures with status 0 and NETWORK_ERROR code', () => {
    const cause = new TypeError('Failed to fetch');
    const err = toSwhiApiError(cause, undefined, { networkMessage: 'Backend offline' });
    expect(err.status).toBe(0);
    expect(err.code).toBe('NETWORK_ERROR');
    expect(err.message).toBe('Backend offline');
    expect(err.cause).toBe(cause);
  });

  it('unwrapApiResponse returns data on 2xx and throws mapped error on failure', async () => {
    const mockFetch = vi
      .fn<(_: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response(JSON.stringify({ items: ['alpha'] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      )
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            error: { code: 'FORBIDDEN', message: 'Access denied', requestId: 'req-403' },
          }),
          { status: 403, headers: { 'content-type': 'application/json' } }
        )
      );

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });

    const okRes = await api.GET('/api/v1/items');
    expect(unwrapApiResponse(okRes)).toEqual({ items: ['alpha'] });

    const errRes = await api.GET('/api/v1/items');
    expect(() => unwrapApiResponse(errRes)).toThrowError(SwhiApiError);
    try {
      unwrapApiResponse(errRes);
    } catch (caught) {
      expect(caught).toBeInstanceOf(SwhiApiError);
      const apiErr = caught as SwhiApiError;
      expect(apiErr.status).toBe(403);
      expect(apiErr.code).toBe('FORBIDDEN');
      expect(apiErr.requestId).toBe('req-403');
    }
  });
});

describe('@swhi/api-client single-flight 401 reauth middleware', () => {
  it('deduplicates concurrent 401 refreshes, replays POST bodies, and attaches refreshed CSRF token', async () => {
    let csrfCounter = 0;
    const seenPosts: Array<{ body: string; csrf: string | null }> = [];
    let attempt = 0;

    const mockFetch = vi.fn(async (request: Request) => {
      attempt += 1;
      const bodyText = request.method === 'POST' ? await request.text() : '';
      if (request.method === 'POST') {
        seenPosts.push({ body: bodyText, csrf: request.headers.get('x-csrf-token') });
      }
      // First 2 concurrent calls return 401; retried calls return 200
      if (attempt <= 2) {
        return new Response(
          JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Expired', requestId: `r${attempt}` } }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }
      if (request.method === 'POST') {
        return new Response(JSON.stringify({ id: 'created-1', name: 'saved' }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });
      }
      return new Response(JSON.stringify({ items: ['refreshed'] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const csrfStore = createCsrfTokenStore('stale-csrf-token');
    const onUnauthorized = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 15));
      csrfCounter += 1;
      csrfStore.set(`fresh-csrf-token-${csrfCounter}`);
      return true;
    });

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      onUnauthorized,
    });

    const [getRes, postRes] = await Promise.all([
      api.GET('/api/v1/items'),
      api.POST('/api/v1/items', { body: { name: 'saved' } }),
    ]);

    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(unwrapApiResponse(getRes)).toEqual({ items: ['refreshed'] });
    expect(unwrapApiResponse(postRes)).toEqual({ id: 'created-1', name: 'saved' });
    expect(seenPosts).toEqual([
      { body: JSON.stringify({ name: 'saved' }), csrf: 'stale-csrf-token' },
      { body: JSON.stringify({ name: 'saved' }), csrf: 'fresh-csrf-token-1' },
    ]);
  });

  it('retries at most once when retry still responds 401', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'Still expired', requestId: 'r1' } }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    });
    const onUnauthorized = vi.fn(async () => true);

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      onUnauthorized,
    });

    const res = await api.GET('/api/v1/items');
    expect(res.response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it('skips reauth for /auth/* paths by default and when onUnauthorized returns false', async () => {
    const mockFetch = vi.fn(async () => {
      return new Response(
        JSON.stringify({ error: { code: 'UNAUTHENTICATED', message: 'No session', requestId: 'r1' } }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    });
    const onUnauthorized = vi.fn(async () => false);

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      onUnauthorized,
    });

    const authRes = await api.GET('/api/v1/auth/me');
    expect(authRes.response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(0);

    const itemRes = await api.GET('/api/v1/items');
    expect(itemRes.response.status).toBe(401);
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });
});

describe('@swhi/api-client parseAs escape hatches & typed production client', () => {
  it('supports parseAs text and blob via the exposed openapi-fetch client', async () => {
    const mockFetch = vi
      .fn<(_: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        new Response('id,name\n1,Project A\n', {
          status: 200,
          headers: { 'content-type': 'text/csv; charset=utf-8' },
        })
      )
      .mockResolvedValueOnce(
        new Response(new Uint8Array([1, 2, 3, 4]), {
          status: 200,
          headers: { 'content-type': 'application/octet-stream' },
        })
      );

    const api = createSwhiApiClient<TestPaths>({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });

    const csvRes = await api.client.GET('/api/v1/export', { parseAs: 'text' });
    expect(csvRes.data).toBe('id,name\n1,Project A\n');

    const blobRes = await api.client.GET('/api/v1/binary', { parseAs: 'blob' });
    expect(blobRes.data).toBeInstanceOf(Blob);
    expect(blobRes.data?.size).toBe(4);
  });

  it('creates a typed production API client bound to production-api OpenAPI paths', async () => {
    const capturedRequests: Request[] = [];
    const mockFetch = vi.fn(async (request: Request) => {
      capturedRequests.push(request);
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/projects/proj-1') {
        return new Response(
          JSON.stringify({
            project: {
              id: 'proj-1',
              code: 'P-001',
              name: 'Test Reservoir',
              type: '水库工程',
              region: '杭州市',
              basin: '钱塘江流域',
              owner_name: '浙江省水利厅',
              contract_ref: 'HT-001',
              lead_id: 'lead-1',
              lead_name: '陈文远',
              status: '进行中',
              current_stage_id: 'stage-1',
              description: 'desc',
              updated_at: '2026-12-07T08:00:00Z',
            },
            stages: [],
            milestones: [],
            taskCompletion: { ratio: 50, label: '50%' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ valid: true, issues: [] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const prod = createProductionApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });
    prod.csrf.set('prod-csrf-token-abcdef123456');

    const detail = unwrapApiResponse(
      await prod.GET('/api/v1/projects/{projectId}', {
        params: { path: { projectId: 'proj-1' } },
      })
    );
    expect(detail.project.code).toBe('P-001');

    const validation = unwrapApiResponse(
      await prod.POST('/api/v1/rules/validate-plan', {
        body: { nodes: [] },
      })
    );
    expect(validation).toEqual({ valid: true, issues: [] });

    expect(capturedRequests[0]?.headers.get('x-csrf-token')).toBeNull();
    expect(capturedRequests[1]?.headers.get('x-csrf-token')).toBe('prod-csrf-token-abcdef123456');
  });

  it('creates a typed platform API client and preserves 409 currentRevision sibling metadata', async () => {
    const capturedRequests: Request[] = [];
    const mockFetch = vi.fn(async (request: Request) => {
      capturedRequests.push(request);
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/auth/session') {
        return new Response(
          JSON.stringify({
            status: 'authenticated',
            user: {
              id: '00000000-0000-4000-8000-000000000001',
              login: 'alice',
              displayName: 'Alice',
              roles: ['employee'],
              status: 'active',
            },
            csrfToken: 'platform-csrf-token-123456',
            expiresAt: '2026-12-16T00:00:00.000Z',
            lockedAt: null,
            serverTime: '2026-12-15T00:00:00.000Z',
            timezone: 'Asia/Shanghai',
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(
        JSON.stringify({
          error: {
            code: 'PREFERENCES_CONFLICT',
            message: 'Preferences revision conflict',
            requestId: 'req-pref-409',
          },
          currentRevision: 7,
        }),
        { status: 409, headers: { 'content-type': 'application/json' } }
      );
    });

    const platform = createPlatformApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });

    const session = unwrapApiResponse(await platform.GET('/api/v1/auth/session'));
    expect(session.status).toBe('authenticated');
    if (session.csrfToken) {
      platform.csrf.set(session.csrfToken);
    }

    const conflictResult = await platform.PUT('/api/v1/me/preferences', {
      body: {
        expectedRevision: 6,
        preferences: {
          theme: 'light',
          themeId: 'default',
          accentColor: 'theme',
          wallpaperId: 'swhi-aurora',
        },
      },
    });

    let caughtError: SwhiApiError | undefined;
    try {
      unwrapApiResponse(conflictResult);
    } catch (err) {
      caughtError = err as SwhiApiError;
    }

    expect(caughtError).toBeInstanceOf(SwhiApiError);
    expect(caughtError?.status).toBe(409);
    expect(caughtError?.code).toBe('PREFERENCES_CONFLICT');
    expect(caughtError?.requestId).toBe('req-pref-409');
    expect(caughtError?.details?.currentRevision).toBe(7);
    expect(capturedRequests[1]?.headers.get('x-csrf-token')).toBe('platform-csrf-token-123456');
  });

  it('creates a typed app-factory API client bound to app-factory OpenAPI paths', async () => {
    const capturedRequests: Request[] = [];
    const mockFetch = vi.fn(async (request: Request) => {
      capturedRequests.push(request);
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/app-factory/session') {
        return new Response(
          JSON.stringify({
            authenticated: true,
            enabled: true,
            csrfToken: 'factory-csrf-token-123456',
            grantedCapabilities: [],
            platformSessionId: 'ps-1',
            businessSessionId: 'bs-1',
            user: { id: 'u1', username: 'alice', displayName: 'Alice', role: 'USER' },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const factory = createAppFactoryApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });

    const session = unwrapApiResponse(await factory.GET('/api/v1/app-factory/session'));
    expect(session.authenticated).toBe(true);
    factory.csrf.set(session.csrfToken);

    const logout = unwrapApiResponse(await factory.POST('/api/v1/app-factory/auth/logout'));
    expect(logout.ok).toBe(true);
    expect(capturedRequests[1]?.headers.get('x-csrf-token')).toBe('factory-csrf-token-123456');
  });

  it('creates a typed file API client bound to file-api OpenAPI paths', async () => {
    const capturedRequests: Request[] = [];
    const mockFetch = vi.fn(async (request: Request) => {
      capturedRequests.push(request);
      const url = new URL(request.url);
      if (url.pathname === '/api/v1/auth/me') {
        return new Response(
          JSON.stringify({
            authenticated: true,
            csrfToken: 'files-csrf-token-123456',
            businessSessionId: '00000000-0000-4000-8000-000000000001',
            user: {
              id: '00000000-0000-4000-8000-000000000002',
              username: 'alice',
              displayName: 'Alice',
              role: 'USER',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const files = createFileApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });

    const me = unwrapApiResponse(await files.GET('/api/v1/auth/me'));
    expect(me.authenticated).toBe(true);
    if (me.authenticated) {
      files.csrf.set(me.csrfToken);
    }

    const logout = unwrapApiResponse(await files.POST('/api/v1/auth/logout'));
    expect(logout.ok).toBe(true);
    expect(capturedRequests[1]?.headers.get('x-csrf-token')).toBe('files-csrf-token-123456');
  });
});
