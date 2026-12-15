import { describe, expect, it, vi } from 'vitest';
import { SwhiApiError } from '@swhi/api-client';
import { DEFAULT_USER_PREFERENCES, type SessionInfo } from '@swhi/system-contracts';
import { PlatformApiClient, PlatformApiError } from './platform-api-client';

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

function makeSession(csrfToken: string | null, status: SessionInfo['status'] = 'authenticated'): SessionInfo {
  return {
    status,
    user:
      status === 'unauthenticated'
        ? null
        : {
            id: '11111111-1111-4111-8111-111111111111',
            login: 'alice',
            displayName: 'Alice',
            roles: ['employee'],
            status: 'active',
          },
    expiresAt: status === 'unauthenticated' ? null : '2027-01-01T00:00:00.000Z',
    lockedAt: status === 'locked' ? '2026-12-15T10:00:00.000Z' : null,
    csrfToken,
    serverTime: '2026-12-15T10:00:00.000Z',
    timezone: 'Asia/Shanghai',
  };
}

describe('PlatformApiClient (@swhi/api-client/platform)', () => {
  it('captures CSRF tokens from auth endpoints, injects X-CSRF-Token on mutations, and clears on logout', async () => {
    const seen: Array<{ method: string; path: string; csrf: string | null }> = [];
    const mockFetch = vi.fn(async (request: Request) => {
      const url = new URL(request.url);
      seen.push({
        method: request.method,
        path: `${url.pathname}${url.search}`,
        csrf: request.headers.get('x-csrf-token'),
      });

      if (url.pathname === '/api/v1/auth/login') {
        return jsonResponse(makeSession('csrf-after-login-123456'));
      }
      if (url.pathname === '/api/v1/me/apps') {
        return jsonResponse({ apps: [] });
      }
      if (url.pathname === '/api/v1/me/notifications') {
        return jsonResponse({
          id: '22222222-2222-4222-8222-222222222222',
          title: 'Hello',
          body: 'World',
          sourceType: 'system',
          sourceAppId: null,
          sourceLabel: 'System',
          createdAt: '2026-12-15T10:00:00.000Z',
          readAt: null,
          action: null,
        });
      }
      if (url.pathname === '/api/v1/auth/logout') {
        return jsonResponse({ ok: true });
      }
      return jsonResponse({ ok: true });
    });

    const api = new PlatformApiClient('https://platform.swhi.local/api/v1', undefined, {
      fetch: mockFetch,
    });

    const session = await api.login('alice', 'secret');
    expect(session.status).toBe('authenticated');
    expect(api.getCsrfToken()).toBe('csrf-after-login-123456');

    await api.getMyApps(undefined, { forceRefresh: true });
    await api.createNotification({ title: 'Hello', body: 'World' });
    await api.logout();

    expect(api.getCsrfToken()).toBeNull();
    expect(seen).toEqual([
      { method: 'POST', path: '/api/v1/auth/login', csrf: null },
      { method: 'GET', path: '/api/v1/me/apps?refresh=1', csrf: null },
      { method: 'POST', path: '/api/v1/me/notifications', csrf: 'csrf-after-login-123456' },
      { method: 'POST', path: '/api/v1/auth/logout', csrf: 'csrf-after-login-123456' },
    ]);
  });

  it('preserves currentRevision on 409 preference conflicts as PlatformApiError', async () => {
    const mockFetch = vi.fn(async () =>
      jsonResponse(
        {
          error: {
            code: 'PREFERENCES_CONFLICT',
            message: '偏好设置版本冲突',
            requestId: 'req-pref-409',
          },
          currentRevision: 9,
        },
        409
      )
    );

    const api = new PlatformApiClient('/api/v1', undefined, { fetch: mockFetch });
    api.setCsrfToken('csrf-pref-token-123456');

    let caught: unknown;
    try {
      await api.updatePreferences(8, DEFAULT_USER_PREFERENCES);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(PlatformApiError);
    expect(caught).toBeInstanceOf(SwhiApiError);
    const err = caught as PlatformApiError;
    expect(err.status).toBe(409);
    expect(err.code).toBe('PREFERENCES_CONFLICT');
    expect(err.requestId).toBe('req-pref-409');
    expect(err.currentRevision).toBe(9);
  });

  it('invokes onAuthStatusChange for 401/423 on protected endpoints, clears CSRF on 401, and suppresses hook on auth routes', async () => {
    const onAuthStatusChange = vi.fn();
    const mockFetch = vi
      .fn<(_: Request) => Promise<Response>>()
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'INVALID_CREDENTIALS', message: 'Bad password', requestId: 'r-login' } },
          401
        )
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'SESSION_LOCKED', message: 'Locked', requestId: 'r-423' } },
          423
        )
      )
      .mockResolvedValueOnce(
        jsonResponse(
          { error: { code: 'UNAUTHENTICATED', message: 'Expired', requestId: 'r-401' } },
          401
        )
      );

    const api = new PlatformApiClient('/api/v1', onAuthStatusChange, { fetch: mockFetch });
    api.setCsrfToken('active-csrf-token-123456');

    // Auth route 401 must NOT trigger onAuthStatusChange, but clears stale CSRF
    await expect(api.login('alice', 'wrong')).rejects.toBeInstanceOf(PlatformApiError);
    expect(onAuthStatusChange).not.toHaveBeenCalled();
    expect(api.getCsrfToken()).toBeNull();

    // Protected route 423 triggers hook(423) and preserves CSRF for unlock
    api.setCsrfToken('locked-csrf-token-123456');
    await expect(api.getPreferences()).rejects.toBeInstanceOf(PlatformApiError);
    expect(onAuthStatusChange).toHaveBeenNthCalledWith(1, 423);
    expect(api.getCsrfToken()).toBe('locked-csrf-token-123456');

    // Protected route 401 triggers hook(401) and clears CSRF
    await expect(api.getMyApps()).rejects.toBeInstanceOf(PlatformApiError);
    expect(onAuthStatusChange).toHaveBeenNthCalledWith(2, 401);
    expect(api.getCsrfToken()).toBeNull();
  });

  it('returns typed factory preview descriptors from platform-api OpenAPI contract', async () => {
    const previewId = '33333333-3333-4333-8333-333333333333';
    const descriptor = {
      previewId,
      creationId: '44444444-4444-4444-8444-444444444444',
      versionId: '55555555-5555-4555-8555-555555555555',
      appId: 'factory.generated.demo-01',
      title: 'Demo Preview',
      version: '0.1.0',
      stage: 'release' as const,
      status: 'active' as const,
      entry: 'https://preview.swhi.local/index.html',
      origin: 'https://preview.swhi.local',
      trustMode: 'restricted_external' as const,
      capabilities: ['theme:read'],
      artifactSha256: 'a'.repeat(64),
      expiresAt: '2026-12-16T00:00:00.000Z',
      window: { defaultWidth: 1024, defaultHeight: 720, minWidth: 640, minHeight: 480 },
    };

    const mockFetch = vi.fn(async (request: Request) => {
      expect(new URL(request.url).pathname).toBe(`/api/v1/me/app-factory/previews/${previewId}`);
      expect(request.headers.get('x-csrf-token')).toBe('csrf-preview-token-123456');
      return jsonResponse(descriptor);
    });

    const api = new PlatformApiClient('/api/v1', undefined, { fetch: mockFetch });
    api.setCsrfToken('csrf-preview-token-123456');

    const result = await api.getFactoryPreviewDescriptor(previewId);
    expect(result.previewId).toBe(previewId);
    expect(result.stage).toBe('release');
    expect(result.window.defaultWidth).toBe(1024);
  });
});
