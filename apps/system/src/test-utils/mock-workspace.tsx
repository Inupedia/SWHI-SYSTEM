import React from 'react';
import {
  DEFAULT_USER_PREFERENCES,
  UserPreferencesSchema,
  type UserPreferences,
} from '@swhi/system-contracts';
import { createSystem, type SystemCore } from '@swhi/system-core';
import { ThemeEngine, defaultThemeRegistry } from '@swhi/system-theme';
import { WorkspaceProvider } from '../bindings/WorkspaceProvider';
import {
  FILES_WORKSPACE_APP_ID,
  FilesIntentRouter,
} from '../application-host/files-intent-router';
import { ClipboardService } from '../clipboard/clipboard-service';
import type { PlatformApiClient } from '../services/platform-api-client';
import type {
  WorkspaceController,
  WorkspaceRuntimeSnapshot,
} from '../services/workspace-controller';

export interface MockWorkspaceOptions {
  preferences?: Partial<UserPreferences>;
  resolvedTheme?: 'light' | 'dark';
  snapshotOverrides?: Partial<WorkspaceRuntimeSnapshot>;
  configureCore?: (core: SystemCore) => void;
}

export function createMockWorkspaceController(options: MockWorkspaceOptions = {}) {
  const core = createSystem({
    initialWorkArea: { x: 0, y: 28, width: 1440, height: 820 },
  });
  options.configureCore?.(core);

  const preferences = UserPreferencesSchema.parse({
    ...DEFAULT_USER_PREFERENCES,
    ...options.preferences,
    accessibility: {
      ...DEFAULT_USER_PREFERENCES.accessibility,
      ...options.preferences?.accessibility,
    },
    dock: {
      ...DEFAULT_USER_PREFERENCES.dock,
      ...options.preferences?.dock,
    },
    widgets: {
      ...DEFAULT_USER_PREFERENCES.widgets,
      ...options.preferences?.widgets,
    },
  });

  const themeEngine = new ThemeEngine(defaultThemeRegistry);
  const resolvedTheme = options.resolvedTheme ?? 'light';
  const themeSnapshot = themeEngine.resolve({
    themeId: preferences.themeId,
    resolvedTheme,
    accentColor: preferences.accentColor,
    customAccentHex: preferences.customAccentHex,
    material: preferences.material,
    density: preferences.density,
    immersion: preferences.immersion,
    highContrast: preferences.accessibility.highContrast,
    reducedTransparency: preferences.accessibility.reduceTransparency,
  });

  const snapshot: WorkspaceRuntimeSnapshot = {
    booting: false,
    sessionHydrating: false,
    catalogError: null,
    sessionEpoch: 1,
    session: {
      status: 'authenticated',
      user: {
        id: 'u-1',
        login: 'tester',
        displayName: '测试用户',
        roles: ['employee'],
        status: 'active',
      },
      expiresAt: '2027-01-01T00:00:00.000Z',
      lockedAt: null,
      csrfToken: 'test-csrf-token-123456',
      serverTime: '2026-12-14T00:00:00.000Z',
      timezone: 'Asia/Shanghai',
    },
    preferences,
    preferencesRevision: 3,
    preferencesSync: 'idle',
    preferencesError: null,
    notifications: [],
    unreadCount: 0,
    notificationsError: null,
    widgetCatalog: [],
    online: true,
    resolvedTheme,
    themeSnapshot,
    bannerMessage: null,
    activeFilePreviewRef: null,
    activeFilePickRequest: null,
    ...options.snapshotOverrides,
  };

  const filesIntentRouter = new FilesIntentRouter({
    host: {
      isFilesWorkspaceEnabled: () => Boolean(core.getState().catalog[FILES_WORKSPACE_APP_ID]?.enabled),
      launchFilesWorkspace: (route) => {
        const res = core.launchApp(FILES_WORKSPACE_APP_ID, { route });
        return res.ok ? { ok: true } : { ok: false, code: res.code, message: res.message };
      },
      notifyFilesWorkspaceIfOpen: (route) => {
        const filesWin = Object.values(core.getState().windows).find(
          (w) => w.appId === FILES_WORKSPACE_APP_ID && w.runtimeState !== 'unloaded'
        );
        if (filesWin) core.setWindowRoute(filesWin.id, route);
      },
    },
  });

  let mockRetentionDays = 7;
  const mockApi = {
    getClipboardState: async () => ({
      settings: { retentionDays: mockRetentionDays },
      history: [],
      pinboards: [],
      pins: [],
    }),
    updateClipboardSettings: async (input: { retentionDays: number }) => {
      mockRetentionDays = input.retentionDays;
      return { retentionDays: mockRetentionDays };
    },
    recordClipboardHistory: async (input: {
      contentText: string;
      sourceAppId?: string | null;
      sourceLabel?: string;
      sourceIcon?: string | null;
    }) => {
      if (mockRetentionDays <= 0) {
        return { persisted: false, item: null };
      }
      const now = Date.now();
      return {
        persisted: true,
        item: {
          id: '33333333-3333-4333-8333-333333333333',
          contentText: input.contentText,
          contentKind: 'text' as const,
          sourceAppId: input.sourceAppId ?? null,
          sourceLabel: input.sourceLabel ?? '系统桌面',
          sourceIcon: input.sourceIcon ?? null,
          copiedAt: new Date(now).toISOString(),
          expiresAt: new Date(now + mockRetentionDays * 86_400_000).toISOString(),
        },
      };
    },
    deleteClipboardHistoryItem: async (id: string) => ({ id, deleted: true as const }),
    clearClipboardHistory: async () => ({ deletedCount: 0 }),
    createClipboardPinboard: async (input: { name: string; color?: 'blue' }) => ({
      id: '11111111-1111-4111-8111-111111111111',
      name: input.name,
      color: input.color ?? 'blue',
      sortOrder: 0,
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    }),
    updateClipboardPinboard: async (
      id: string,
      input: { name?: string; color?: 'blue'; sortOrder?: number }
    ) => ({
      id,
      name: input.name ?? '常用片段',
      color: input.color ?? 'blue',
      sortOrder: input.sortOrder ?? 0,
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    }),
    deleteClipboardPinboard: async (id: string) => ({ id, deleted: true as const }),
    createClipboardPin: async (input: {
      contentText: string;
      pinboardId?: string;
      title?: string | null;
      sourceAppId?: string | null;
      sourceLabel?: string;
    }) => {
      const boardId = input.pinboardId ?? '11111111-1111-4111-8111-111111111111';
      return {
        pinboard: {
          id: boardId,
          name: '常用片段',
          color: 'blue' as const,
          sortOrder: 0,
          createdAt: '2026-12-26T00:00:00.000Z',
          updatedAt: '2026-12-26T00:00:00.000Z',
        },
        pin: {
          id: '22222222-2222-4222-8222-222222222222',
          pinboardId: boardId,
          title: input.title ?? null,
          contentText: input.contentText,
          contentKind: 'text' as const,
          sourceAppId: input.sourceAppId ?? null,
          sourceLabel: input.sourceLabel ?? '系统桌面',
          sortOrder: 1,
          createdAt: '2026-12-26T00:00:00.000Z',
          updatedAt: '2026-12-26T00:00:00.000Z',
        },
      };
    },
    updateClipboardPin: async (
      id: string,
      input: { pinboardId?: string; title?: string | null; sortOrder?: number }
    ) => ({
      id,
      pinboardId: input.pinboardId ?? '11111111-1111-4111-8111-111111111111',
      title: input.title ?? null,
      contentText: 'mock',
      contentKind: 'text' as const,
      sourceAppId: null,
      sourceLabel: '系统桌面',
      sortOrder: input.sortOrder ?? 1,
      createdAt: '2026-12-26T00:00:00.000Z',
      updatedAt: '2026-12-26T00:00:00.000Z',
    }),
    deleteClipboardPin: async (id: string) => ({ id, deleted: true as const }),
  } as unknown as PlatformApiClient;

  const clipboard = new ClipboardService({
    api: mockApi,
    getSessionEpoch: () => snapshot.sessionEpoch,
    getSessionStatus: () => snapshot.session?.status ?? null,
  });

  const controller = {
    core,
    clipboard,
    filesIntentRouter,
    sync: {
      subscribe: () => () => {},
      publishFromWindow: () => {},
      publishLocal: () => {},
      syncConnectionState: () => {},
      dispose: () => {},
    },
    runtime: {
      kind: 'web',
      clipboard: {
        writeText: async () => {},
      },
      getCapabilities: async () => ({
        localFilesystem: false,
        localProcess: false,
        localSandbox: false,
      }),
    },
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
    getThemePayloadForApp: () => ({
      resolvedTheme,
      reducedMotion: preferences.accessibility.reduceMotion,
    }),
    updatePreferences: () => {},
    refreshNotifications: async () => {},
    markAllNotificationsRead: async () => {},
    markNotificationRead: async () => {},
    dismissNotification: async () => {},
    createNotification: async () => {},
    openDeepLink: () => {},
    lock: async () => {},
    logout: async () => {},
    login: async () => {},
    unlock: async () => {},
    togglePinApp: () => {},
    refreshCatalog: async () => {},
    resetPreferencesToDefault: async () => {},
    reloadPreferencesFromServer: async () => {},
    flushPreferences: async () => {},
    clearBanner: () => {},
    closeQuickFilePreview: () => {},
    closeQuickFilePicker: () => {},
  } as unknown as WorkspaceController;

  return { core, controller, snapshot };
}

export function withMockWorkspace(
  ui: React.ReactNode,
  options: MockWorkspaceOptions = {}
): React.ReactElement {
  const { controller } = createMockWorkspaceController(options);
  return <WorkspaceProvider controller={controller}>{ui}</WorkspaceProvider>;
}
