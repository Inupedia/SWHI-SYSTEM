import { describe, expect, it, vi } from 'vitest';
import { createCsrfTokenStore } from '../csrf.js';
import { SwhiApiError } from '../error.js';
import { createPlatformSdk } from '../platform.js';
import { createSingleFlightReauth } from '../reauth.js';
import {
  createEnterpriseSdk,
  createRuoYiCondition,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
} from './index.js';

const SNOWFLAKE_ENG_ID = '1890123456789012347';
const SNOWFLAKE_USER_ID = '1890123456789012351';
const SNOWFLAKE_OSS_ID = '1890123456789012361';

describe('Generated Enterprise Legacy SDK & RuoYiTransport', () => {
  it('calls generated PM, System (with flat query serialization), and Resource SDK methods with lossless Snowflake IDs', async () => {
    const requests: Array<{
      method: string;
      path: string;
      search: string;
      csrf: string | null;
      body: unknown;
    }> = [];

    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      const isMultipart = (request.headers.get('content-type') ?? '').startsWith(
        'multipart/form-data'
      );
      const rawText = isMultipart ? '' : await request.text();
      requests.push({
        method: request.method,
        path: url.pathname,
        search: url.search,
        csrf: request.headers.get('x-csrf-token'),
        body: rawText ? JSON.parse(rawText) : null,
      });

      const json = (payload: unknown) =>
        new Response(JSON.stringify(payload), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        });

      switch (url.pathname) {
        case '/api/v1/ext/pm/engineering/v1/page':
          return json({
            code: 200,
            msg: 'ok',
            current: 1,
            size: 10,
            total: 1,
            rows: [{ id: SNOWFLAKE_ENG_ID, engineeringName: '钱塘江枢纽工程' }],
          });
        case '/api/v1/ext/pm/project/v1/delete':
          return json({ code: 200, msg: 'ok' });
        case '/api/v1/ext/system/dict/data/type/pm_specialty':
          return json({
            code: 200,
            msg: 'ok',
            data: [{ dictCode: '101', dictLabel: '水工', dictValue: 'hydraulic' }],
          });
        case '/api/v1/ext/system/user/list':
          return json({
            code: 200,
            msg: 'ok',
            current: 1,
            size: 20,
            total: 1,
            rows: [{ userId: SNOWFLAKE_USER_ID, nickName: '林致远', deptId: '100' }],
          });
        case '/api/v1/ext/system/dept/getDeptAndUserTree':
          return json({
            code: 200,
            msg: 'ok',
            data: [{ id: '100', label: '设计一院', children: [] }],
          });
        case '/api/v1/ext/resource/oss/upload':
          expect(request.headers.get('content-type')).toMatch(
            /^multipart\/form-data;\s*boundary=/i
          );
          return json({
            code: 200,
            msg: 'ok',
            data: { ossId: SNOWFLAKE_OSS_ID, fileName: 'spec.pdf' },
          });
        case `/api/v1/ext/resource/oss/listByIds/${SNOWFLAKE_OSS_ID}`:
          return json({
            code: 200,
            msg: 'ok',
            data: [{ ossId: SNOWFLAKE_OSS_ID, originalName: 'spec.pdf' }],
          });
        case `/api/v1/ext/resource/oss/download/${SNOWFLAKE_OSS_ID}`:
          return new Response(new Blob(['pdf-bytes'], { type: 'application/pdf' }), {
            status: 200,
            headers: { 'content-type': 'application/pdf' },
          });
        default:
          return new Response('Not Found', { status: 404 });
      }
    });

    const csrfStore = createCsrfTokenStore('sdk-csrf-token');
    const sdk = createEnterpriseSdk({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
    });

    const page = await sdk.pm.engineering.page({
      pageSize: 10,
      conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_ENG_ID)],
    });
    expect(page.total).toBe(1);
    expect(page.rows[0]?.id).toBe(SNOWFLAKE_ENG_ID);
    expect(requests[0]).toMatchObject({
      method: 'POST',
      path: '/api/v1/ext/pm/engineering/v1/page',
      csrf: 'sdk-csrf-token',
      body: {
        pageNum: 1,
        pageSize: 10,
        sortField: 'createTime',
        sortType: 'desc',
        conditions: [{ field: 'id', operator: 'eq', value: SNOWFLAKE_ENG_ID }],
      },
    });

    await sdk.pm.project.delete({
      conditions: [createRuoYiCondition('id', 'eq', SNOWFLAKE_ENG_ID)],
    });

    const dicts = await sdk.system.dict.dataTypeByDictType({ dictType: 'pm_specialty' });
    expect(dicts).toHaveLength(1);
    expect(dicts[0]?.dictValue).toBe('hydraulic');

    const userPage = await sdk.system.user.list({
      user: { deptId: '100', nickName: '林致远', phonenumber: '', userName: '' },
      pageQuery: { pageNum: 1, pageSize: 20 },
    });
    expect(userPage.rows[0]?.userId).toBe(SNOWFLAKE_USER_ID);
    const userReq = requests.find((r) => r.path === '/api/v1/ext/system/user/list');
    expect(userReq?.csrf).toBeNull();
    expect(userReq?.search).toContain('deptId=100');
    expect(userReq?.search).toContain('pageSize=20');

    const tree = await sdk.system.dept.getDeptAndUserTree();
    expect(tree[0]?.label).toBe('设计一院');

    const uploaded = await sdk.resource.uploadFile(
      new Blob(['hello'], { type: 'application/pdf' }),
      'spec.pdf'
    );
    expect(uploaded?.ossId).toBe(SNOWFLAKE_OSS_ID);
    expect(sdk.resource.getDownloadUrl(SNOWFLAKE_OSS_ID)).toBe(
      `http://localhost/api/v1/ext/resource/oss/download/${SNOWFLAKE_OSS_ID}`
    );

    const listed = await sdk.resource.oss.listByIds({ ossIds: [SNOWFLAKE_OSS_ID] });
    expect(listed[0]?.ossId).toBe(SNOWFLAKE_OSS_ID);

    const downloaded = await sdk.resource.oss.downloadByOssId({ ossId: SNOWFLAKE_OSS_ID });
    expect(downloaded).toBeInstanceOf(Blob);
    expect(await downloaded.text()).toBe('pdf-bytes');
  });

  it('handles 401 single-flight reauth with multipart replay, 423 lock, 503 unavailable, and RuoYi non-200 guard', async () => {
    let callCount = 0;
    const seenUploadCsrf: Array<string | null> = [];
    const csrfStore = createCsrfTokenStore('stale-legacy-csrf');

    const mockFetch = vi.fn(async (request: Request) => {
      callCount += 1;
      const url = new URL(request.url);

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        seenUploadCsrf.push(request.headers.get('x-csrf-token'));
        expect(request.headers.get('content-type')).toMatch(
          /^multipart\/form-data;\s*boundary=/i
        );
      }

      if (callCount <= 2) {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_UNAUTHORIZED',
              message: 'Enterprise upstream session unauthorized',
              upstreamCode: 401,
            },
          }),
          { status: 401, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/resource/oss/upload') {
        return new Response(
          JSON.stringify({
            code: 200,
            msg: 'ok',
            data: { ossId: SNOWFLAKE_OSS_ID, fileName: 'retry.pdf' },
          }),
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
            error: { code: 'SESSION_LOCKED', message: 'Platform session is locked' },
          }),
          { status: 423, headers: { 'content-type': 'application/json' } }
        );
      }

      if (url.pathname === '/api/v1/ext/system/dept/getDeptAndUserTree') {
        return new Response(
          JSON.stringify({
            error: {
              code: 'UPSTREAM_NOT_CONFIGURED',
              message: 'Enterprise upstream gateway is not configured',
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

    const sdk = createEnterpriseSdk({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      onUnauthorized: createSingleFlightReauth(refreshSession),
    });

    const [pageRes, uploadRes] = await Promise.all([
      sdk.pm.engineering.page(),
      sdk.resource.uploadFile(new Blob(['data'], { type: 'application/pdf' }), 'retry.pdf'),
    ]);

    expect(refreshSession).toHaveBeenCalledTimes(1);
    expect(pageRes.rows).toEqual([]);
    expect(uploadRes?.ossId).toBe(SNOWFLAKE_OSS_ID);
    expect(seenUploadCsrf).toEqual(['stale-legacy-csrf', 'refreshed-legacy-csrf']);

    let lockedErr: unknown;
    try {
      await sdk.pm.project.details({ conditions: [createRuoYiCondition('id', 'eq', '1')] });
    } catch (err) {
      lockedErr = err;
    }
    expect(isEnterpriseSessionLockedError(lockedErr)).toBe(true);

    let unavailableErr: unknown;
    try {
      await sdk.system.dept.getDeptAndUserTree();
    } catch (err) {
      unavailableErr = err;
    }
    expect(isEnterpriseUpstreamUnavailableError(unavailableErr)).toBe(true);

    await expect(
      sdk.pm.engineering.add({ engineeringName: '重复工程' })
    ).rejects.toMatchObject({
      status: 502,
      code: 'UPSTREAM_BUSINESS_ERROR',
      message: '上游业务异常：工程名称重复',
    });
  });

  it('clears CSRF on final 401 and routes both network and HTTP errors through mapError', async () => {
    class CustomAppError extends Error {
      constructor(
        readonly status: number,
        readonly code: string,
        message: string
      ) {
        super(message);
      }
    }

    const csrfStore = createCsrfTokenStore('stale-token');
    let mode: 'http401' | 'network' = 'http401';

    const mockFetch = vi.fn(async () => {
      if (mode === 'network') {
        throw new TypeError('Failed to fetch');
      }
      return new Response(
        JSON.stringify({ error: { code: 'UPSTREAM_UNAUTHORIZED', message: 'Expired' } }),
        { status: 401, headers: { 'content-type': 'application/json' } }
      );
    });

    const sdk = createEnterpriseSdk({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore,
      mapError: (err: SwhiApiError) => {
        expect(isEnterpriseUnauthorizedError(err) || err.status === 0).toBe(true);
        return new CustomAppError(err.status, err.code, err.message);
      },
    });

    await expect(sdk.pm.engineering.page()).rejects.toMatchObject({
      status: 401,
      code: 'UPSTREAM_UNAUTHORIZED',
    });
    expect(csrfStore.get()).toBeNull();

    mode = 'network';
    await expect(
      sdk.system.dept.getDeptAndUserTree({ networkMessage: '自定义网络断开提示' })
    ).rejects.toMatchObject({
      status: 0,
      code: 'NETWORK_ERROR',
      message: '自定义网络断开提示',
    });
  });

  it('restricts generated enterprise-resource SDK strictly to the 4 allowlisted OSS operations', () => {
    const sdk = createEnterpriseSdk({ baseUrl: 'http://localhost' });
    expect(Object.keys(sdk.resource.oss).sort()).toEqual([
      'downloadByOssId',
      'list',
      'listByIds',
      'upload',
    ]);
  });

  it('generates callable native PlatformSdk with admin permission endpoints', async () => {
    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      if (request.method === 'GET' && url.pathname === '/api/v1/admin/users') {
        return new Response(
          JSON.stringify({
            users: [
              {
                id: '11111111-1111-4111-8111-111111111111',
                login: 'admin',
                displayName: 'Admin',
                status: 'active',
                roles: ['platform_admin'],
              },
            ],
          }),
          { status: 200, headers: { 'content-type': 'application/json' } }
        );
      }
      return new Response(JSON.stringify({ ok: true }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    });

    const platform = createPlatformSdk({
      baseUrl: 'http://localhost',
      fetch: mockFetch,
      csrfStore: createCsrfTokenStore('platform-csrf'),
    });

    const { users } = await platform.admin.listAdminUsers();
    expect(users).toHaveLength(1);
    expect(users[0]?.roles).toEqual(['platform_admin']);

    const granted = await platform.admin.upsertAdminGrant({
      userId: '11111111-1111-4111-8111-111111111111',
      appId: 'production.management',
      allowedCapabilities: ['window:control'],
    });
    expect(granted.ok).toBe(true);
  });
});
