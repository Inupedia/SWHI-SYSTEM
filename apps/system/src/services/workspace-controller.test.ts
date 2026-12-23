import { afterEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_USER_PREFERENCES, type SessionInfo } from '@swhi/system-contracts';
import { PlatformApiError } from './platform-api-client';
import { WorkspaceController } from './workspace-controller';

function makeAuthenticatedSession(): SessionInfo {
  return {
    status: 'authenticated',
    user: {
      id: '11111111-1111-4111-8111-111111111111',
      login: 'enterprise.1919d068a95ba858a2072ed5b5f377de',
      enterpriseLogin: 'admin',
      displayName: '超级管理员',
      roles: ['employee'],
      status: 'active',
    },
    expiresAt: '2027-01-01T00:00:00.000Z',
    lockedAt: null,
    csrfToken: 'test-csrf-token-123456',
    serverTime: '2026-12-14T10:00:00.000Z',
    timezone: 'Asia/Shanghai',
  };
}

describe('WorkspaceController login & permission catalog hydration', () => {
  const controllers: WorkspaceController[] = [];

  afterEach(async () => {
    vi.restoreAllMocks();
    while (controllers.length > 0) {
      await controllers.pop()!.dispose();
    }
  });

  it('tracks sessionHydrating during login and surfaces recoverable catalogError on /me/apps failure', async () => {
    const controller = new WorkspaceController('/api/v1');
    controllers.push(controller);
    await controller.core.services.bootScope('process');

    let resolveApps!: (value: never[]) => void;
    const pendingApps = new Promise<never[]>((resolve) => {
      resolveApps = resolve;
    });

    vi.spyOn(controller.api, 'login').mockResolvedValue(makeAuthenticatedSession());
    vi.spyOn(controller.api, 'getMyApps').mockReturnValueOnce(pendingApps);
    vi.spyOn(controller.api, 'getPreferences').mockResolvedValue({
      schemaVersion: 1,
      revision: 1,
      preferences: DEFAULT_USER_PREFERENCES,
      updatedAt: '2026-12-14T10:00:00.000Z',
    });
    vi.spyOn(controller.api, 'listNotifications').mockResolvedValue({
      items: [],
      unreadCount: 0,
      nextCursor: null,
    });
    vi.spyOn(controller.api, 'getWidgetCatalog').mockResolvedValue({ widgets: [] });

    const loginPromise = controller.login('admin', 'secret');
    await Promise.resolve();
    expect(controller.getSnapshot().session?.status).toBe('authenticated');
    expect(controller.getSnapshot().sessionHydrating).toBe(true);

    resolveApps([]);
    await loginPromise;
    expect(controller.getSnapshot().sessionHydrating).toBe(false);
    expect(controller.getSnapshot().catalogError).toBeNull();

    // Now simulate a catalog fetch failure on next login and verify recovery via refreshCatalog
    vi.spyOn(controller.api, 'getMyApps').mockRejectedValueOnce(
      new PlatformApiError(500, 'INTERNAL_ERROR', 'catalog down')
    );
    await expect(controller.login('admin', 'secret')).resolves.toBeUndefined();
    expect(controller.getSnapshot().sessionHydrating).toBe(false);
    expect(controller.getSnapshot().catalogError).toBe('应用权限目录加载失败，请稍后刷新目录重试');
    expect(controller.getSnapshot().bannerMessage?.kind).toBe('error');

    vi.spyOn(controller.api, 'getMyApps').mockResolvedValueOnce([]);
    await controller.refreshCatalog();
    expect(controller.getSnapshot().catalogError).toBeNull();
    expect(controller.getSnapshot().bannerMessage).toBeNull();
  });

  it('closes Spotlight uniformly when cross-tab refreshSession enters locked state (P2-1)', async () => {
    const controller = new WorkspaceController('/api/v1');
    controllers.push(controller);
    await controller.core.services.bootScope('process');

    vi.spyOn(controller.api, 'login').mockResolvedValue(makeAuthenticatedSession());
    vi.spyOn(controller.api, 'getMyApps').mockResolvedValue([]);
    vi.spyOn(controller.api, 'getPreferences').mockResolvedValue({
      schemaVersion: 1,
      revision: 1,
      preferences: DEFAULT_USER_PREFERENCES,
      updatedAt: '2026-12-14T10:00:00.000Z',
    });
    vi.spyOn(controller.api, 'listNotifications').mockResolvedValue({
      items: [],
      unreadCount: 0,
      nextCursor: null,
    });
    vi.spyOn(controller.api, 'getWidgetCatalog').mockResolvedValue({ widgets: [] });

    await controller.login('admin', 'secret');
    controller.core.setOverlay('spotlight');
    expect(controller.core.getState().activeOverlay).toBe('spotlight');

    // Simulate cross-tab lock signal causing refreshSession() to receive status: 'locked'
    vi.spyOn(controller.api, 'getSession').mockResolvedValueOnce({
      ...makeAuthenticatedSession(),
      status: 'locked',
      lockedAt: '2026-12-14T10:05:00.000Z',
    });
    await controller.refreshSession();

    expect(controller.getSnapshot().session?.status).toBe('locked');
    expect(controller.core.getState().activeOverlay).toBe('none');
  });
});
