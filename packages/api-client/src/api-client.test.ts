import { describe, expect, it, vi } from 'vitest';
import {
  createCsrfTokenStore,
  createSingleFlightReauth,
  createSwhiApiClient,
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
} from './index.js';
import { createAppFactoryApiClient } from './app-factory.js';
import { createFileApiClient } from './files.js';
import { createPlatformApiClient } from './platform.js';
import { createProductionApiClient } from './production.js';
import {
  createEnterprisePmApiClient,
  createRuoYiCondition,
  createRuoYiPageQuery,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
  unwrapRuoYiData,
  unwrapRuoYiPage,
} from './legacy/enterprise-pm.js';
import { createEnterpriseSystemApiClient } from './legacy/enterprise-system.js';
import {
  buildEnterpriseOssDownloadUrl,
  createEnterpriseResourceApiClient,
  uploadEnterpriseOssFile,
} from './legacy/enterprise-resource.js';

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

describe('@swhi/api-client legacy enterprise clients & RuoYi helpers', () => {
  const SNOWFLAKE_ENG_ID = '1890123456789012347';
  const SNOWFLAKE_PROJ_ID = '1890123456789012349';
  const SNOWFLAKE_USER_ID = '1890123456789012351';
  const SNOWFLAKE_OSS_ID = '1890123456789012353';

  it('calls enterprise-pm endpoints with RuoYi page/data unwrapping and preserves 19-digit Snowflake string IDs', async () => {
    const seen: Array<{ path: string; method: string; csrf: string | null; body: unknown }> = [];
    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      const rawBody = await request.text();
      seen.push({
        path: url.pathname,
        method: request.method,
        csrf: request.headers.get('x-csrf-token'),
        body: rawBody ? JSON.parse(rawBody) : null,
      });

      if (url.pathname === '/api/v1/ext/pm/engineering/v1/page') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '查询成功',
            current: 1,
            size: 20,
            total: 1,
            rows: [
              {
                id: SNOWFLAKE_ENG_ID,
                engineeringCode: 'GC-2026-0001',
                engineeringName: '钱塘江上游水库枢纽工程',
                engineeringType: '01',
                ossId: SNOWFLAKE_OSS_ID,
                projectCount: '2',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/pm/project/v1/add') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '操作成功',
            data: {
              id: SNOWFLAKE_PROJ_ID,
              engineeringId: SNOWFLAKE_ENG_ID,
              chiefUserId: SNOWFLAKE_USER_ID,
              projectCode: 'XM-2026-0001',
              projectName: '钱塘江上游水库可研项目',
              ossId: SNOWFLAKE_OSS_ID,
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(JSON.stringify({ code: 200, msg: '操作成功', data: null }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const csrfStore = createCsrfTokenStore('enterprise-csrf-token-abc');
    const pm = createEnterprisePmApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
    });

    const page = unwrapRuoYiPage(
      await pm.POST('/api/v1/ext/pm/engineering/v1/page', {
        body: createRuoYiPageQuery({
          pageNum: 1,
          pageSize: 20,
          conditions: [createRuoYiCondition('engineeringName', 'like', '钱塘江')],
        }),
      })
    );

    expect(page.total).toBe(1);
    expect(page.current).toBe(1);
    expect(page.size).toBe(20);
    expect(page.rows[0]?.id).toBe(SNOWFLAKE_ENG_ID);
    expect(typeof page.rows[0]?.id).toBe('string');
    expect(String(Number(SNOWFLAKE_ENG_ID))).not.toBe(SNOWFLAKE_ENG_ID);

    const created = unwrapRuoYiData(
      await pm.POST('/api/v1/ext/pm/project/v1/add', {
        body: {
          engineeringId: SNOWFLAKE_ENG_ID,
          chiefUserId: SNOWFLAKE_USER_ID,
          projectName: '钱塘江上游水库可研项目',
          constructionStage: '可行性研究',
          ossId: SNOWFLAKE_OSS_ID,
        },
      })
    );

    expect(created?.id).toBe(SNOWFLAKE_PROJ_ID);
    expect(created?.engineeringId).toBe(SNOWFLAKE_ENG_ID);
    expect(created?.chiefUserId).toBe(SNOWFLAKE_USER_ID);
    expect(created?.ossId).toBe(SNOWFLAKE_OSS_ID);

    expect(seen[0]?.csrf).toBe('enterprise-csrf-token-abc');
    expect(seen[1]?.csrf).toBe('enterprise-csrf-token-abc');
    expect(seen[1]?.body).toMatchObject({
      engineeringId: SNOWFLAKE_ENG_ID,
      chiefUserId: SNOWFLAKE_USER_ID,
    });
  });

  it('calls read-only enterprise-system dict, user/list (flat query), and dept/getDeptAndUserTree', async () => {
    const urls: string[] = [];
    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      urls.push(`${url.pathname}${url.search}`);
      expect(request.method).toBe('GET');
      expect(request.headers.get('x-csrf-token')).toBeNull();

      if (url.pathname === '/api/v1/ext/system/dict/data/type/pm_specialty') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '操作成功',
            data: [
              { dictCode: '1890123456789012361', dictLabel: '水工结构', dictValue: 'hydro', dictSort: 1 },
              { dictCode: '1890123456789012363', dictLabel: '工程地质', dictValue: 'geo', dictSort: 2 },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/system/user/list') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '查询成功',
            current: 1,
            size: 50,
            total: 1,
            rows: [
              {
                userId: SNOWFLAKE_USER_ID,
                userName: 'chenwy',
                nickName: '陈文远',
                deptId: '1890123456789012371',
                deptName: '水利设计一院',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({
          code: 200,
          msg: '操作成功',
          data: [
            {
              deptId: '1890123456789012371',
              parentId: '0',
              deptName: '水利设计一院',
              userVos: [{ userId: SNOWFLAKE_USER_ID, userName: 'chenwy', nickName: '陈文远' }],
            },
          ],
        }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const sys = createEnterpriseSystemApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
    });
    sys.csrf.set('should-not-attach-on-get');

    const dictItems = unwrapRuoYiData(
      await sys.GET('/api/v1/ext/system/dict/data/type/{dictType}', {
        params: { path: { dictType: 'pm_specialty' } },
      })
    );
    expect(dictItems).toHaveLength(2);
    expect(dictItems?.[0]?.dictCode).toBe('1890123456789012361');

    const users = unwrapRuoYiPage(
      await sys.GET('/api/v1/ext/system/user/list', {
        params: {
          query: {
            pageQuery: { pageNum: 1, pageSize: 50 },
            user: {
              deptId: '1890123456789012371',
              nickName: '陈',
              phonenumber: '',
              userName: '',
            },
          },
        },
      })
    );
    expect(users.rows[0]?.userId).toBe(SNOWFLAKE_USER_ID);
    expect(urls[1]).toContain('pageNum=1');
    expect(urls[1]).toContain('pageSize=50');
    expect(urls[1]).toContain('deptId=1890123456789012371');
    expect(urls[1]).not.toContain('pageQuery[');

    const tree = unwrapRuoYiData(await sys.GET('/api/v1/ext/system/dept/getDeptAndUserTree'));
    expect(tree?.[0]?.deptId).toBe('1890123456789012371');
    expect(tree?.[0]?.userVos?.[0]?.userId).toBe(SNOWFLAKE_USER_ID);
  });

  it('uploads OSS attachments via FormData with X-CSRF-Token without overriding multipart Content-Type', async () => {
    const captured: Array<{
      url: string;
      method: string;
      csrf: string | null;
      contentType: string | null;
      fileName?: string;
    }> = [];

    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      let fileName: string | undefined;
      if (request.method === 'POST') {
        const form = await request.formData();
        const fileEntry = form.get('file');
        if (fileEntry && typeof fileEntry !== 'string') {
          fileName = fileEntry.name;
        }
      }
      captured.push({
        url: `${url.pathname}${url.search}`,
        method: request.method,
        csrf: request.headers.get('x-csrf-token'),
        contentType: request.headers.get('content-type'),
        fileName,
      });

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '上传成功',
            data: {
              ossId: SNOWFLAKE_OSS_ID,
              fileName: 'survey-report.pdf',
              fileSize: '1024',
              url: 'https://oss.internal/survey-report.pdf',
            },
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname.startsWith('/api/v1/ext/resource/oss/listByIds/')) {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: '查询成功',
            data: [
              {
                ossId: SNOWFLAKE_OSS_ID,
                originalName: 'survey-report.pdf',
                fileName: '2026/survey-report.pdf',
                fileSuffix: '.pdf',
                fileSize: '1024',
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(new Uint8Array([0x25, 0x50, 0x44, 0x46]), {
        status: 200,
        headers: { 'content-type': 'application/pdf' },
      });
    });

    const sharedCsrf = createCsrfTokenStore('shared-csrf-upload-token');
    const resource = createEnterpriseResourceApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore: sharedCsrf,
    });

    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    const uploaded = await uploadEnterpriseOssFile(resource, blob, {
      fileName: 'survey-report.pdf',
    });

    expect(uploaded?.ossId).toBe(SNOWFLAKE_OSS_ID);
    expect(captured[0]?.method).toBe('POST');
    expect(captured[0]?.csrf).toBe('shared-csrf-upload-token');
    expect(captured[0]?.contentType).toMatch(/^multipart\/form-data;\s*boundary=/i);
    expect(captured[0]?.contentType).not.toContain('application/json');
    expect(captured[0]?.fileName).toBe('survey-report.pdf');

    const listed = unwrapRuoYiData(
      await resource.GET('/api/v1/ext/resource/oss/listByIds/{ossIds}', {
        params: { path: { ossIds: [SNOWFLAKE_OSS_ID, '1890123456789012355'] } },
      })
    );
    expect(listed?.[0]?.ossId).toBe(SNOWFLAKE_OSS_ID);
    expect(captured[1]?.url).toBe(
      `/api/v1/ext/resource/oss/listByIds/${SNOWFLAKE_OSS_ID},1890123456789012355`
    );

    const downloaded = await resource.client.GET('/api/v1/ext/resource/oss/download/{ossId}', {
      params: { path: { ossId: SNOWFLAKE_OSS_ID } },
      parseAs: 'blob',
    });
    expect(downloaded.response.status).toBe(200);
    expect(downloaded.data).toBeInstanceOf(Blob);
    expect(buildEnterpriseOssDownloadUrl(SNOWFLAKE_OSS_ID)).toBe(
      `/api/v1/ext/resource/oss/download/${SNOWFLAKE_OSS_ID}`
    );
  });

  it('handles 401 single-flight re-auth on legacy clients, 423 lock-screen, 503 UPSTREAM_NOT_CONFIGURED, and RuoYi non-200 guard', async () => {
    let callCount = 0;
    const seenUploadCsrf: Array<string | null> = [];
    const csrfStore = createCsrfTokenStore('stale-legacy-csrf');

    const mockFetch = vi.fn(async (request: Request) => {
      callCount += 1;
      const url = new URL(request.url);

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        seenUploadCsrf.push(request.headers.get('x-csrf-token'));
        expect(request.headers.get('content-type')).toMatch(/^multipart\/form-data;\s*boundary=/i);
      }

      // First two concurrent calls return 401 (e.g. translated from RuoYi code 401)
      if (callCount <= 2) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_UNAUTHORIZED',
              message: 'Enterprise upstream session unauthorized',
              requestId: `req-401-${callCount}`,
              upstreamCode: 401,
            },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        return new Response(
          JSON.stringify({ code: 200, msg: 'ok', data: { ossId: SNOWFLAKE_OSS_ID, fileName: 'retry.pdf' } }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/pm/engineering/v1/page') {
        return new Response(
          JSON.stringify({ code: 200, msg: 'ok', rows: [], total: 0, current: 1, size: 20 }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/pm/project/v1/details') {
        return new Response(
          JSON.stringify({
            error: { code: 'SESSION_LOCKED', message: 'Platform session is locked', requestId: 'req-423' },
          }),
          { status: 423, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/system/dept/getDeptAndUserTree') {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_NOT_CONFIGURED',
              message: 'Enterprise upstream gateway is not configured for this service',
              requestId: 'req-503',
            },
          }),
          { status: 503, headers: { 'content-type': 'application/json' } }
        );
      }

      return new Response(
        JSON.stringify({ code: 500, msg: '上游业务异常：工程名称重复' }),
        { status: 200, headers: { 'content-type': 'application/json' } }
      );
    });

    const refreshSession = vi.fn(async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
      csrfStore.set('refreshed-legacy-csrf');
      return true;
    });
    const onUnauthorized = createSingleFlightReauth(refreshSession);

    const pm = createEnterprisePmApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      onUnauthorized,
    });
    const sys = createEnterpriseSystemApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      onUnauthorized,
    });
    const resource = createEnterpriseResourceApiClient({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      onUnauthorized,
    });

    const [pageResult, uploadResult] = await Promise.all([
      pm.POST('/api/v1/ext/pm/engineering/v1/page', { body: createRuoYiPageQuery() }),
      uploadEnterpriseOssFile(resource, new Blob(['data'], { type: 'application/pdf' }), {
        fileName: 'retry.pdf',
      }),
    ]);

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(unwrapRuoYiPage(pageResult).rows).toEqual([]);
    expect(uploadResult?.ossId).toBe(SNOWFLAKE_OSS_ID);
    expect(seenUploadCsrf).toEqual(['stale-legacy-csrf', 'refreshed-legacy-csrf']);

    // 423 lock-screen error
    const lockedRes = await pm.POST('/api/v1/ext/pm/project/v1/details', {
      body: { conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_PROJ_ID)] },
    });
    let lockedErr: unknown;
    try {
      unwrapRuoYiData(lockedRes);
    } catch (err) {
      lockedErr = err;
    }
    expect(lockedErr).toBeInstanceOf(SwhiApiError);
    expect(isEnterpriseSessionLockedError(lockedErr)).toBe(true);
    expect(isEnterpriseUnauthorizedError(lockedErr)).toBe(false);
    expect((lockedErr as SwhiApiError).status).toBe(423);
    expect((lockedErr as SwhiApiError).code).toBe('SESSION_LOCKED');

    // 503 UPSTREAM_NOT_CONFIGURED
    const unconfiguredRes = await sys.GET('/api/v1/ext/system/dept/getDeptAndUserTree');
    let unconfiguredErr: unknown;
    try {
      unwrapRuoYiData(unconfiguredRes);
    } catch (err) {
      unconfiguredErr = err;
    }
    expect(unconfiguredErr).toBeInstanceOf(SwhiApiError);
    expect(isEnterpriseUpstreamUnavailableError(unconfiguredErr)).toBe(true);
    expect((unconfiguredErr as SwhiApiError).status).toBe(503);
    expect((unconfiguredErr as SwhiApiError).code).toBe('UPSTREAM_NOT_CONFIGURED');

    // Defensive RuoYi HTTP 200 + code !== 200 guard
    const bizErrRes = await pm.POST('/api/v1/ext/pm/engineering/v1/add', {
      body: { engineeringName: '重复工程' },
    });
    let bizErr: unknown;
    try {
      unwrapRuoYiData(bizErrRes);
    } catch (err) {
      bizErr = err;
    }
    expect(bizErr).toBeInstanceOf(SwhiApiError);
    expect((bizErr as SwhiApiError).status).toBe(502);
    expect((bizErr as SwhiApiError).code).toBe('UPSTREAM_BUSINESS_ERROR');
    expect((bizErr as SwhiApiError).message).toBe('上游业务异常：工程名称重复');
    expect((bizErr as SwhiApiError).details?.upstreamCode).toBe(500);
  });
});
