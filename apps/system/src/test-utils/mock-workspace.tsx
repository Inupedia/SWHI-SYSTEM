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
    festiveOverlay: preferences.festiveOverlay,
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

  const controller = {
    core,
    filesIntentRouter,
    runtime: {
      kind: 'web',
      getCapabilities: async () => ({
        localFilesystem: false,
        localProcess: false,
        localSandbox: false,
      }),
    },
    subscribe: () => () => {},
    getSnapshot: () => snapshot,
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
