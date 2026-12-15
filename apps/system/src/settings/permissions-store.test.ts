import { describe, expect, it, vi } from 'vitest';
import { PlatformApiClient, PlatformApiError } from '../services/platform-api-client';
import { PermissionsStore } from './permissions-store';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

const ADMIN_ID = '11111111-1111-4111-8111-111111111111';
const EMPLOYEE_ID = '22222222-2222-4222-8222-222222222222';
const NEW_USER_ID = '33333333-3333-4333-8333-333333333333';

describe('PermissionsStore powered by generated PlatformSdk', () => {
  it('loads users & apps, creates a user, updates roles/status, and grants/revokes apps via generated SDK', async () => {
    const seen: Array<{ method: string; path: string; csrf: string | null; body: unknown }> = [];

    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      const text = await request.text();
      seen.push({
        method: request.method,
        path: url.pathname,
        csrf: request.headers.get('x-csrf-token'),
        body: text ? JSON.parse(text) : null,
      });

      if (request.method === 'GET' && url.pathname === '/api/v1/admin/users') {
        return jsonResponse({
          users: [
            {
              id: ADMIN_ID,
              login: 'admin',
              displayName: '系统管理员',
              status: 'active',
              roles: ['platform_admin', 'employee'],
            },
            {
              id: EMPLOYEE_ID,
              login: 'alice',
              displayName: 'Alice',
              status: 'active',
              roles: ['employee'],
            },
          ],
        });
      }
      if (request.method === 'GET' && url.pathname === '/api/v1/admin/apps') {
        return jsonResponse({
          apps: [
            {
              id: 'production.management',
              enabled: true,
              revision: 1,
              updatedAt: '2026-12-15T10:00:00.000Z',
              manifest: {
                id: 'production.management',
                name: '生产项目管理',
                version: '1.0.0',
                kind: 'trusted_internal',
                entryUrl: '/apps/production-management/',
                origin: 'http://localhost:5173',
                capabilities: ['notification:create', 'window:control'],
              },
            },
          ],
        });
      }
      if (request.method === 'POST' && url.pathname === '/api/v1/admin/users') {
        return jsonResponse(
          {
            id: NEW_USER_ID,
            login: 'bob',
            displayName: 'Bob',
            status: 'active',
            roles: ['employee'],
          },
          201
        );
      }
      if (request.method === 'PATCH' && url.pathname === `/api/v1/admin/users/${NEW_USER_ID}`) {
        return jsonResponse({ ok: true });
      }
      if (
        (request.method === 'POST' || request.method === 'DELETE') &&
        url.pathname === '/api/v1/admin/grants'
      ) {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ error: { code: 'NOT_FOUND', message: 'Not found' } }, 404);
    });

    const api = new PlatformApiClient('/api/v1', undefined, { fetch: mockFetch });
    api.setCsrfToken('csrf-admin-token-001');

    const store = new PermissionsStore(api.sdk);
    await store.load();

    expect(store.getSnapshot().loaded).toBe(true);
    expect(store.getSnapshot().users).toHaveLength(2);
    expect(store.getSnapshot().apps).toHaveLength(1);
    expect(store.getSnapshot().selectedUserId).toBe(ADMIN_ID);

    const created = await store.createUser({
      login: 'bob',
      displayName: 'Bob',
      password: 'StrongPassword#2026',
      roles: ['employee'],
    });
    expect(created.id).toBe(NEW_USER_ID);
    expect(store.getSnapshot().users).toHaveLength(3);
    expect(store.getSnapshot().selectedUserId).toBe(NEW_USER_ID);

    await store.updateUserRoles(NEW_USER_ID, ['platform_admin', 'employee']);
    expect(store.getSnapshot().users.find((u) => u.id === NEW_USER_ID)?.roles).toEqual([
      'platform_admin',
      'employee',
    ]);

    await store.setUserStatus(NEW_USER_ID, 'disabled');
    expect(store.getSnapshot().users.find((u) => u.id === NEW_USER_ID)?.status).toBe('disabled');

    await store.grantApp({
      userId: NEW_USER_ID,
      appId: 'production.management',
      allowedCapabilities: ['notification:create', 'window:control'],
    });
    expect(store.getSnapshot().notice).toContain('production.management');

    await store.revokeApp(NEW_USER_ID, 'production.management');
    expect(store.getSnapshot().notice).toContain('已撤销');

    // Verify CSRF was attached to all mutations and omitted on GETs
    const mutations = seen.filter((r) => r.method !== 'GET');
    expect(mutations).toHaveLength(5);
    expect(mutations.every((r) => r.csrf === 'csrf-admin-token-001')).toBe(true);
    expect(seen.filter((r) => r.method === 'GET').every((r) => r.csrf === null)).toBe(true);
  });

  it('surfaces 403 forbidden and 401 session errors cleanly and invokes auth hook', async () => {
    const authEvents: Array<401 | 423> = [];
    let statusToReturn = 403;

    const mockFetch = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: statusToReturn === 403 ? 'FORBIDDEN' : 'UNAUTHORIZED',
            message: statusToReturn === 403 ? '需要平台管理员权限' : '会话已过期',
          },
        },
        statusToReturn
      )
    );

    const api = new PlatformApiClient('/api/v1', (s) => authEvents.push(s), { fetch: mockFetch });
    api.setCsrfToken('csrf-token-to-clear');
    const store = new PermissionsStore(api.sdk);

    await store.load();
    expect(store.getSnapshot().error).toBe('需要平台管理员权限');
    expect(authEvents).toEqual([]);

    statusToReturn = 401;
    await expect(store.revokeApp(EMPLOYEE_ID, 'production.management')).rejects.toBeInstanceOf(
      PlatformApiError
    );
    expect(api.getCsrfToken()).toBeNull();
    expect(authEvents).toEqual([401]);
  });
});
