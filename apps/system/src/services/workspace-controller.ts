import {
  DEFAULT_USER_PREFERENCES,
  SafeRelativeRouteSchema,
  parseUserPreferencesWithMigration,
  type AppManifest,
  type CreateNotificationRequest,
  type FileRef,
  type NotificationItem,
  type SdkThemeState,
  type SessionInfo,
  type ThemeMode,
  type UserAvatarSpec,
  type UserPreferences,
  type UserSummary,
  type WidgetDefinition,
} from '@swhi/system-contracts';
import {
  computeWorkArea,
  createSystem,
  selectSerializableRestoreEntries,
  type SystemCore,
} from '@swhi/system-core';
import { createWebRuntime, type SystemRuntime } from '@swhi/system-runtime';
import {
  ThemeEngine,
  defaultThemeRegistry,
  type ResolvedThemeSnapshot,
} from '@swhi/system-theme';
import { shadcnAdapter } from '@swhi/system-theme-adapters';
import {
  buildTransientPreviewApp,
  parseAppAccessEntry,
  parseFactoryPreviewDescriptor,
  type FactoryPreviewDescriptor,
} from './factory-preview';
import {
  clearPendingDeepLink,
  consumePendingDeepLink as readPendingDeepLink,
  savePendingDeepLink as persistPendingDeepLink,
  type PendingDeepLink,
} from './pending-deep-link';
import { writeCachedLoginAvatar } from '../login/login-avatar-cache';
import { PlatformApiClient, PlatformApiError } from './platform-api-client';
import { didAppearancePreferencesChange, didDockViewportPreferencesChange } from './preferences-diff';
import { resetSpotlightWindowExecutors } from '../spotlight/command-dispatcher';
import {
  FILES_WORKSPACE_APP_ID,
  FilesIntentRouter,
  type QuickFilePickRequest,
} from '../application-host/files-intent-router';

export type { PendingDeepLink };
export type SyncState = 'idle' | 'saving' | 'unsynced' | 'conflict';

export interface WorkspaceRuntimeSnapshot {
  booting: boolean;
  /** True while post-login session services (catalog/preferences) are hydrating. */
  sessionHydrating: boolean;
  /** Non-null when loading or refreshing the granted app catalog failed. */
  catalogError: string | null;
  /** Monotonic epoch incremented on every login/logout/user-switch to discard stale async replies (P0-04). */
  sessionEpoch: number;
  session: SessionInfo | null;
  preferences: UserPreferences;
  preferencesRevision: number;
  preferencesSync: SyncState;
  preferencesError: string | null;
  notifications: NotificationItem[];
  unreadCount: number;
  notificationsError: string | null;
  widgetCatalog: WidgetDefinition[];
  online: boolean;
  resolvedTheme: 'light' | 'dark';
  themeSnapshot: ResolvedThemeSnapshot;
  bannerMessage: { kind: 'info' | 'error'; text: string } | null;
  /** Active host-native direct file preview overlay (backed by file-api + files-preview). */
  activeFilePreviewRef: FileRef | null;
  /** Active host-native lightweight file picker overlay for reference attachment selection. */
  activeFilePickRequest: QuickFilePickRequest | null;
}

function unauthenticatedSession(): SessionInfo {
  return {
    status: 'unauthenticated',
    user: null,
    expiresAt: null,
    lockedAt: null,
    csrfToken: null,
    serverTime: new Date().toISOString(),
    timezone: 'Asia/Shanghai',
  };
}

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

function normalizeLegacyPreferences(prefs: UserPreferences): UserPreferences {
  return parseUserPreferencesWithMigration(prefs);
}

export class WorkspaceController {
  readonly core: SystemCore;
  readonly runtime: SystemRuntime;
  readonly api: PlatformApiClient;
  readonly themeEngine: ThemeEngine;
  readonly filesIntentRouter: FilesIntentRouter;

  private readonly hostThemeAdapter = shadcnAdapter();
  private state: WorkspaceRuntimeSnapshot;
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;
  private windowRestoreTimer: number | null = null;
  private disposers: Array<() => void> = [];
  private disposed = false;

  constructor(apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api/v1') {
    this.runtime = createWebRuntime();
    this.themeEngine = new ThemeEngine(defaultThemeRegistry);
    const initialDeviceTheme = this.runtime.storage.readDeviceTheme() ?? 'dark';
    const initialPrefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      theme: initialDeviceTheme,
    };

    const viewport = this.runtime.lifecycle.getViewportSize();
    this.core = createSystem({
      initialWorkArea: computeWorkArea(viewport, initialPrefs.dock),
    });

    this.filesIntentRouter = new FilesIntentRouter({
      host: {
        isFilesWorkspaceEnabled: () => {
          const entry = this.core.getState().catalog[FILES_WORKSPACE_APP_ID];
          return Boolean(entry && entry.enabled);
        },
        launchFilesWorkspace: (route) => {
          const res = this.core.launchApp(FILES_WORKSPACE_APP_ID, { route });
          return res.ok ? { ok: true } : { ok: false, code: res.code, message: res.message };
        },
        notifyFilesWorkspaceIfOpen: (route) => {
          const filesWin = Object.values(this.core.getState().windows).find(
            (w) => w.appId === FILES_WORKSPACE_APP_ID && w.runtimeState !== 'unloaded'
          );
          if (filesWin) {
            this.core.setWindowRoute(filesWin.id, route);
          }
        },
        openQuickPreview: (ref) => this.patchState({ activeFilePreviewRef: ref }),
        openQuickPicker: (request) => this.patchState({ activeFilePickRequest: request }),
        cancelQuickPicker: (intentSessionId) => {
          if (this.state.activeFilePickRequest?.intentSessionId === intentSessionId) {
            this.patchState({ activeFilePickRequest: null });
          }
        },
      },
    });

    this.api = new PlatformApiClient(apiBaseUrl, (status) => {
      if (status === 401) {
        this.handleSessionInvalidated('会话已过期或已注销，请重新登录');
      } else if (status === 423) {
        void this.refreshSession();
      }
    });

    const initialSnapshot = this.resolveAndApplyTheme(initialPrefs);

    this.state = {
      booting: true,
      sessionHydrating: false,
      catalogError: null,
      sessionEpoch: 0,
      session: null,
      preferences: initialPrefs,
      preferencesRevision: 1,
      preferencesSync: 'idle',
      preferencesError: null,
      notifications: [],
      unreadCount: 0,
      notificationsError: null,
      widgetCatalog: [],
      online: this.runtime.lifecycle.isOnline(),
      resolvedTheme: initialSnapshot.resolvedTheme,
      themeSnapshot: initialSnapshot,
      bannerMessage: null,
      activeFilePreviewRef: null,
      activeFilePickRequest: null,
    };

    this.registerLifecycleServices();
    this.bindEnvironmentListeners();
  }

  private registerLifecycleServices(): void {
    this.core.services
      .register({
        id: 'runtime',
        scope: 'process',
        critical: true,
        dispose: async () => {
          this.runtime.dispose();
        },
      })
      .register({
        id: 'session-catalog',
        scope: 'session',
        critical: true,
        dependencies: ['runtime'],
        initialize: async (_ctx, signal) => {
          const epoch = this.state.sessionEpoch;
          const apps = await this.api.getMyApps(signal);
          if (this.state.sessionEpoch !== epoch) return;
          this.core.registerCatalog(apps);
        },
        dispose: async () => {
          this.core.resetSession('session-disposed');
        },
      })
      .register({
        id: 'session-preferences',
        scope: 'session',
        critical: false,
        dependencies: ['session-catalog'],
        initialize: async (_ctx, signal) => {
          const epoch = this.state.sessionEpoch;
          const env = await this.api.getPreferences(signal);
          if (this.state.sessionEpoch !== epoch) return;
          this.applyLoadedPreferences(env.preferences, env.revision);
        },
      })
      .register({
        id: 'session-notifications',
        scope: 'session',
        critical: false,
        dependencies: ['session-catalog'],
        initialize: async (_ctx, signal) => {
          const epoch = this.state.sessionEpoch;
          const list = await this.api.listNotifications({ limit: 30 }, signal);
          if (this.state.sessionEpoch !== epoch) return;
          this.patchState({
            notifications: list.items,
            unreadCount: list.unreadCount,
            notificationsError: null,
          });
        },
      })
      .register({
        id: 'session-widgets',
        scope: 'session',
        critical: false,
        dependencies: ['session-catalog'],
        initialize: async (_ctx, signal) => {
          const epoch = this.state.sessionEpoch;
          const res = await this.api.getWidgetCatalog(signal);
          if (this.state.sessionEpoch !== epoch) return;
          this.patchState({ widgetCatalog: res.widgets });
        },
      });
  }

  private bindEnvironmentListeners(): void {
    this.disposers.push(
      this.runtime.lifecycle.onOnlineChange((online) => {
        this.patchState({
          online,
          bannerMessage: online
            ? null
            : { kind: 'error', text: '网络连接已断开：当前为只读降级态，恢复联网后将自动核验会话' },
        });
        if (online) {
          void this.refreshSession();
        }
      })
    );

    this.disposers.push(
      this.runtime.lifecycle.onWindowResize((size) => {
        this.core.updateViewport(computeWorkArea(size, this.state.preferences.dock));
      })
    );

    this.disposers.push(
      this.runtime.lifecycle.onVisibilityChange((visible) => {
        if (visible && this.state.session && this.state.session.status !== 'unauthenticated') {
          void this.refreshSession().then((info) => {
            if (info?.status === 'authenticated') {
              void this.refreshCatalog();
            }
          });
        }
      })
    );

    this.disposers.push(
      this.runtime.lifecycle.onCrossTabSignal((signal) => {
        // Security invariant: never trust broadcast payload for auth; re-verify against server!
        if (
          signal.type === 'session.logged_out' ||
          signal.type === 'session.locked' ||
          signal.type === 'session.unlocked'
        ) {
          void this.refreshSession();
        } else if (
          signal.type === 'preferences.updated' &&
          this.state.session?.status === 'authenticated'
        ) {
          void this.reloadPreferencesFromServer();
        }
      })
    );

    // Sync serializable windowRestore entries into preferences (debounced)
    const scheduleWindowRestoreSync = () => {
      if (this.state.session?.status !== 'authenticated') return;
      if (this.windowRestoreTimer !== null) window.clearTimeout(this.windowRestoreTimer);
      this.windowRestoreTimer = window.setTimeout(() => {
        this.windowRestoreTimer = null;
        if (this.state.session?.status !== 'authenticated') return;
        const entries = selectSerializableRestoreEntries(this.core.getState());
        const currentJson = JSON.stringify(this.state.preferences.windowRestore);
        const nextJson = JSON.stringify(entries);
        if (currentJson !== nextJson) {
          this.updatePreferences((prev) => ({ ...prev, windowRestore: entries }));
        }
      }, 650);
    };

    for (const evt of [
      'window.created',
      'window.moved',
      'window.resized',
      'window.maximized',
      'window.restored',
      'window.closed',
      'window.routeChanged',
    ] as const) {
      this.disposers.push(this.core.events.on(evt, scheduleWindowRestoreSync));
    }

    this.disposers.push(
      this.core.events.on('window.closed', ({ instanceId, appId }) => {
        this.filesIntentRouter.cancelByCallerInstance(instanceId, 'window_closed');
        if (appId === FILES_WORKSPACE_APP_ID) {
          const hasRemainingFilesWindow = Object.values(this.core.getState().windows).some(
            (w) => w.appId === FILES_WORKSPACE_APP_ID
          );
          if (!hasRemainingFilesWindow) {
            this.filesIntentRouter.cancelAll('picker_closed', { notifyBroker: false });
          }
        }
      })
    );

    this.disposers.push(
      this.core.events.on('app.terminated', ({ instanceId }) => {
        this.filesIntentRouter.cancelByCallerInstance(instanceId, 'app_terminated');
      })
    );

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onMediaChange = () => {
        if (this.state.preferences.theme === 'system') {
          const snapshot = this.resolveAndApplyTheme(this.state.preferences);
          this.patchState({
            resolvedTheme: snapshot.resolvedTheme,
            themeSnapshot: snapshot,
          });
        }
      };
      mql.addEventListener?.('change', onMediaChange);
      this.disposers.push(() => mql.removeEventListener?.('change', onMediaChange));
    }
  }

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getSnapshot = (): WorkspaceRuntimeSnapshot => this.state;

  closeQuickFilePreview = (): void => {
    if (this.state.activeFilePreviewRef !== null) {
      this.patchState({ activeFilePreviewRef: null });
    }
  };

  closeQuickFilePicker = (): void => {
    if (this.state.activeFilePickRequest !== null) {
      this.patchState({ activeFilePickRequest: null });
    }
  };

  private patchState(partial: Partial<WorkspaceRuntimeSnapshot>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((l) => l());
  }

  getThemePayloadForApp(manifest: AppManifest): SdkThemeState {
    const appearance = manifest.appearance;
    return this.themeEngine.toSdkPayload(this.state.themeSnapshot, {
      support: appearance?.support ?? 'full',
      supportedModes: appearance?.supportedModes ?? ['light', 'dark'],
      supportsDensity: appearance?.supportsDensity ?? true,
    });
  }

  private resolveAndApplyTheme(prefs: UserPreferences): ResolvedThemeSnapshot {
    const resolved = resolveTheme(prefs.theme);
    const snapshot = this.themeEngine.resolve({
      resolvedTheme: resolved,
      themeId: prefs.themeId,
      accentColor: prefs.accentColor,
      customAccentHex: prefs.customAccentHex ?? null,
      material: prefs.material,
      density: prefs.density,
      fontScale: prefs.fontScale,
      immersion: prefs.immersion,
      reducedMotion: prefs.accessibility.reduceMotion,
      reducedTransparency: prefs.accessibility.reduceTransparency,
      highContrast: prefs.accessibility.highContrast,
    });
    this.hostThemeAdapter.apply(snapshot, { isHosted: false });
    this.runtime.storage.writeDeviceTheme(prefs.theme);
    return snapshot;
  }

  private applyLoadedPreferences(rawPrefs: UserPreferences, revision: number): void {
    const prefs = normalizeLegacyPreferences(rawPrefs);
    const snapshot = this.resolveAndApplyTheme(prefs);
    const viewport = this.runtime.lifecycle.getViewportSize();
    this.core.updateViewport(computeWorkArea(viewport, prefs.dock));
    if (this.state.session?.user) {
      this.runtime.storage.writeUserPreferences({
        schemaVersion: 1,
        userId: this.state.session.user.id,
        revision,
        preferences: prefs,
        cachedAt: Date.now(),
      });
    }
    this.patchState({
      preferences: prefs,
      preferencesRevision: revision,
      preferencesSync: 'idle',
      preferencesError: null,
      resolvedTheme: snapshot.resolvedTheme,
      themeSnapshot: snapshot,
    });
  }

  private booted = false;

  async boot(): Promise<void> {
    if (this.booted) return;
    this.booted = true;
    await this.core.services.bootScope('process');
    await this.refreshSession(true);
    this.patchState({ booting: false });
  }

  async refreshSession(restoreWindows = false): Promise<SessionInfo | null> {
    try {
      const info = await this.api.getSession();
      const prevStatus = this.state.session?.status;
      const prevUserId = this.state.session?.user?.id;

      if (info.status === 'unauthenticated') {
        if (prevStatus && prevStatus !== 'unauthenticated') {
          this.clearSensitiveSessionState('unauthenticated');
        }
        this.patchState({ session: info });
        return info;
      }

      // Cross-tab lock / 423 lock must dismiss Spotlight and all other overlays uniformly
      // just like local lock() so Spotlight cannot remain open or intercept LockScreen input.
      if (info.status === 'locked') {
        this.filesIntentRouter.cancelAll('session_locked');
        this.core.setOverlay('none');
      }

      this.patchState({ session: info });

      if (info.status === 'authenticated') {
        const userSwitched = Boolean(prevUserId && info.user && prevUserId !== info.user.id);
        const needsSessionHydration =
          prevStatus !== 'authenticated' || userSwitched;
        if (needsSessionHydration) {
          if (userSwitched) {
            this.clearSensitiveSessionState('user-switched');
          }
          const nextEpoch = this.state.sessionEpoch + 1;
          this.patchState({ sessionEpoch: nextEpoch, session: info });
          // Pre-warm non-authoritative preference cache for current user while fetching authoritative copy
          if (info.user) {
            const cached = this.runtime.storage.readUserPreferences(info.user.id);
            if (cached) {
              this.applyLoadedPreferences(cached.preferences, cached.revision);
            }
          }
          await this.hydrateAuthenticatedSession(restoreWindows, nextEpoch);
        }
      }
      return info;
    } catch {
      if (!this.runtime.lifecycle.isOnline()) {
        this.patchState({ online: false });
      }
      return null;
    }
  }

  private async hydrateAuthenticatedSession(restoreWindows: boolean, epoch: number): Promise<void> {
    this.patchState({ sessionHydrating: true, catalogError: null });
    try {
      await this.core.services.disposeScope('session');
      if (this.state.sessionEpoch !== epoch) return;
      await this.core.services.bootScope('session');
      if (this.state.sessionEpoch !== epoch) return;

      if (restoreWindows && this.state.preferences.windowRestore.length > 0) {
        this.core.restoreWindows(this.state.preferences.windowRestore);
      }

      const pending = this.consumePendingDeepLink();
      if (pending) {
        this.openDeepLink(pending.appId, pending.route);
      }
    } catch (err) {
      if (this.state.sessionEpoch !== epoch) return;
      if (err instanceof PlatformApiError && (err.status === 401 || err.status === 423)) return;
      const message = '应用权限目录加载失败，请稍后刷新目录重试';
      this.patchState({
        catalogError: message,
        bannerMessage: { kind: 'error', text: message },
      });
    } finally {
      if (this.state.sessionEpoch === epoch) {
        this.patchState({ sessionHydrating: false });
      }
    }
  }

  async login(login: string, password: string): Promise<void> {
    const info = await this.api.login(login, password);
    if (info.user) writeCachedLoginAvatar([login, info.user.login, info.user.enterpriseLogin], info.user.avatar);
    const hasResidual = Boolean(
      this.state.session?.user || this.state.notifications.length || this.state.widgetCatalog.length || Object.keys(this.core.getState().windows).length
    );
    if (hasResidual) this.clearSensitiveSessionState('login');
    const nextEpoch = this.state.sessionEpoch + 1;
    this.patchState({ sessionEpoch: nextEpoch, session: info, sessionHydrating: true, catalogError: null, bannerMessage: null });
    if (info.user) {
      const cached = this.runtime.storage.readUserPreferences(info.user.id);
      if (cached) {
        this.applyLoadedPreferences(cached.preferences, cached.revision);
      }
    }
    await this.hydrateAuthenticatedSession(true, nextEpoch);
  }

  async lock(): Promise<void> {
    const info = await this.api.lock();
    this.filesIntentRouter.cancelAll('session_locked');
    this.core.setOverlay('none');
    this.patchState({
      session: info,
      activeFilePreviewRef: null,
      activeFilePickRequest: null,
    });
    this.runtime.lifecycle.broadcastSignal({ type: 'session.locked', timestamp: Date.now() });
  }

  async unlock(password: string): Promise<void> {
    const info = await this.api.unlock(password);
    this.patchState({ session: info });
    this.runtime.lifecycle.broadcastSignal({ type: 'session.unlocked', timestamp: Date.now() });
    await this.refreshCatalog();
    const pending = this.consumePendingDeepLink();
    if (pending) {
      this.openDeepLink(pending.appId, pending.route);
    }
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<void> {
    await this.api.changePassword(currentPassword, newPassword);
  }

  async updateAvatar(avatar: UserAvatarSpec): Promise<UserSummary> {
    const capturedEpoch = this.state.sessionEpoch;
    const updatedUser = await this.api.updateMyAvatar(avatar);
    writeCachedLoginAvatar([updatedUser.login, updatedUser.enterpriseLogin], updatedUser.avatar);
    if (this.state.sessionEpoch === capturedEpoch && this.state.session) {
      this.patchState({ session: { ...this.state.session, user: updatedUser } });
    }
    return updatedUser;
  }

  async logout(): Promise<void> {
    try {
      await this.api.logout();
    } finally {
      this.clearSensitiveSessionState('logout');
      this.patchState({ session: unauthenticatedSession(), bannerMessage: null });
      this.runtime.lifecycle.broadcastSignal({ type: 'session.logged_out', timestamp: Date.now() });
    }
  }

  private handleSessionInvalidated(message: string): void {
    this.clearSensitiveSessionState('expired');
    this.patchState({ session: unauthenticatedSession(), bannerMessage: { kind: 'error', text: message } });
  }

  private clearSensitiveSessionState(reason: string): void {
    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
    if (this.windowRestoreTimer !== null) {
      window.clearTimeout(this.windowRestoreTimer);
      this.windowRestoreTimer = null;
    }
    this.filesIntentRouter.cancelAll(reason, { notifyBroker: false });
    this.api.setCsrfToken(null);
    this.runtime.storage.clearUserPreferences();
    clearPendingDeepLink();
    resetSpotlightWindowExecutors();
    this.core.resetSession(reason);
    const deviceTheme = this.runtime.storage.readDeviceTheme() ?? 'dark';
    const cleanPrefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES, theme: deviceTheme };
    const cleanSnapshot = this.resolveAndApplyTheme(cleanPrefs);
    this.patchState({
      sessionEpoch: this.state.sessionEpoch + 1,
      sessionHydrating: false,
      catalogError: null,
      preferences: cleanPrefs,
      preferencesRevision: 1,
      preferencesSync: 'idle',
      preferencesError: null,
      notifications: [],
      unreadCount: 0,
      notificationsError: null,
      widgetCatalog: [],
      resolvedTheme: cleanSnapshot.resolvedTheme,
      themeSnapshot: cleanSnapshot,
      activeFilePreviewRef: null,
      activeFilePickRequest: null,
    });
  }

  async refreshCatalog(): Promise<void> {
    const epoch = this.state.sessionEpoch;
    try {
      const [apps, widgetRes] = await Promise.all([
        this.api.getMyApps(undefined, { forceRefresh: true }),
        this.api.getWidgetCatalog(),
      ]);
      if (this.state.sessionEpoch !== epoch) return;
      this.core.registerCatalog(apps);
      this.patchState({
        widgetCatalog: widgetRes.widgets,
        catalogError: null,
        ...(this.state.catalogError ? { bannerMessage: null } : {}),
      });
    } catch (err) {
      if (this.state.sessionEpoch !== epoch) return;
      if (err instanceof PlatformApiError && (err.status === 401 || err.status === 423)) return;
      const message = '刷新应用目录失败，请稍后重试';
      this.patchState({
        catalogError: message,
        bannerMessage: { kind: 'error', text: message },
      });
    }
  }

  updatePreferences(updater: (prev: UserPreferences) => UserPreferences): void {
    const prev = this.state.preferences;
    const next = updater(prev);
    const snapshot = didAppearancePreferencesChange(prev, next) ? this.resolveAndApplyTheme(next) : this.state.themeSnapshot;
    if (didDockViewportPreferencesChange(prev, next)) {
      this.core.updateViewport(computeWorkArea(this.runtime.lifecycle.getViewportSize(), next.dock));
    }
    this.patchState({
      preferences: next, resolvedTheme: snapshot.resolvedTheme, themeSnapshot: snapshot,
      preferencesSync: this.state.online ? 'saving' : 'unsynced',
      preferencesError: this.state.online ? null : '离线状态，待恢复联网后同步',
    });
    if (this.state.session?.status !== 'authenticated') return;
    if (this.saveTimer !== null) window.clearTimeout(this.saveTimer);
    this.saveTimer = window.setTimeout(() => { this.saveTimer = null; void this.flushPreferences(); }, 500);
  }

  async flushPreferences(): Promise<void> {
    if (this.state.session?.status !== 'authenticated') return;
    if (!this.state.online) {
      this.patchState({ preferencesSync: 'unsynced', preferencesError: '当前离线，尚未保存至服务器' });
      return;
    }

    const epoch = this.state.sessionEpoch;
    const expectedRevision = this.state.preferencesRevision;
    const payload = this.state.preferences;

    try {
      const updated = await this.api.updatePreferences(expectedRevision, payload);
      if (this.state.sessionEpoch !== epoch) return;
      if (this.state.session?.user) {
        this.runtime.storage.writeUserPreferences({
          schemaVersion: 1,
          userId: this.state.session.user.id,
          revision: updated.revision,
          preferences: updated.preferences,
          cachedAt: Date.now(),
        });
      }
      this.patchState({
        preferencesRevision: updated.revision,
        preferencesSync: 'idle',
        preferencesError: null,
      });
      this.runtime.lifecycle.broadcastSignal({
        type: 'preferences.updated',
        revision: updated.revision,
        timestamp: Date.now(),
      });
    } catch (err) {
      if (this.state.sessionEpoch !== epoch) return;
      if (err instanceof PlatformApiError && err.status === 409) {
        this.patchState({
          preferencesSync: 'conflict',
          preferencesError: '配置已在其他标签页或设备修改（版本冲突），请重新拉取最新配置',
        });
      } else {
        this.patchState({
          preferencesSync: 'unsynced',
          preferencesError: err instanceof Error ? err.message : '配置保存失败，未同步至服务器',
        });
      }
    }
  }

  async reloadPreferencesFromServer(): Promise<void> {
    const epoch = this.state.sessionEpoch;
    try {
      const env = await this.api.getPreferences();
      if (this.state.sessionEpoch !== epoch) return;
      this.applyLoadedPreferences(env.preferences, env.revision);
    } catch {
      if (this.state.sessionEpoch !== epoch) return;
      this.patchState({ preferencesSync: 'unsynced', preferencesError: '拉取服务器配置失败' });
    }
  }

  async resetPreferencesToDefault(): Promise<void> {
    this.updatePreferences(() => ({ ...DEFAULT_USER_PREFERENCES }));
    await this.flushPreferences();
  }

  async refreshNotifications(): Promise<void> {
    const epoch = this.state.sessionEpoch;
    try {
      const list = await this.api.listNotifications({ limit: 30 });
      if (this.state.sessionEpoch !== epoch) return;
      this.patchState({
        notifications: list.items,
        unreadCount: list.unreadCount,
        notificationsError: null,
      });
    } catch {
      if (this.state.sessionEpoch !== epoch) return;
      this.patchState({ notificationsError: '通知拉取失败' });
    }
  }

  async createNotification(payload: CreateNotificationRequest): Promise<NotificationItem> {
    const epoch = this.state.sessionEpoch;
    const item = await this.api.createNotification(payload);
    if (this.state.sessionEpoch === epoch) {
      this.patchState({
        notifications: [item, ...this.state.notifications],
        unreadCount: this.state.unreadCount + 1,
      });
    }
    return item;
  }

  async createLaunchTicket(appId: string) {
    return this.api.createLaunchTicket(appId);
  }

  /** Fetches and locally re-validates a trusted preview descriptor. */
  async getPreviewDescriptor(previewId: string): Promise<FactoryPreviewDescriptor> {
    const raw = await this.api.getFactoryPreviewDescriptor(previewId);
    return parseFactoryPreviewDescriptor(raw);
  }

  /** Fetches a short-lived gateway access entry for an installed generated app. */
  async getAppAccessEntry(appId: string): Promise<{ entry: string }> {
    const state = this.core.getState();
    const app = state.catalog[appId] ?? state.transientApps?.[appId];
    if (!app) throw new Error('应用未安装或授权已失效');

    const access = await this.api.getAppAccessTicket(appId);
    return { entry: parseAppAccessEntry(access.entry, app.manifest.allowedOrigins) };
  }

  /** Opens one trusted preview candidate as a transient, non-catalog window. */
  async openPreview(previewId: string): Promise<void> {
    const epoch = this.state.sessionEpoch;
    const descriptor = await this.getPreviewDescriptor(previewId);
    if (this.state.sessionEpoch !== epoch) {
      throw new Error('会话状态已变更，已取消打开预览');
    }
    const opened = this.core.openTransientApp(buildTransientPreviewApp(descriptor));
    if (!opened.ok) {
      throw new Error(opened.message);
    }
  }

  async markNotificationRead(id: string, read: boolean): Promise<void> {
    const epoch = this.state.sessionEpoch;
    const res = await this.api.markNotificationRead(id, read);
    if (this.state.sessionEpoch !== epoch) return;
    const nextList = this.state.notifications.map((n) =>
      n.id === id ? { ...n, readAt: res.readAt } : n
    );
    const unreadCount = nextList.filter((n) => !n.readAt).length;
    this.patchState({ notifications: nextList, unreadCount });
  }

  async markAllNotificationsRead(): Promise<void> {
    const epoch = this.state.sessionEpoch;
    await this.api.markAllNotificationsRead();
    if (this.state.sessionEpoch !== epoch) return;
    const nowIso = new Date().toISOString();
    this.patchState({
      notifications: this.state.notifications.map((n) => ({ ...n, readAt: n.readAt ?? nowIso })),
      unreadCount: 0,
    });
  }

  async dismissNotification(id: string): Promise<void> {
    const epoch = this.state.sessionEpoch;
    await this.api.deleteNotification(id);
    if (this.state.sessionEpoch !== epoch) return;
    const nextList = this.state.notifications.filter((n) => n.id !== id);
    this.patchState({ notifications: nextList, unreadCount: nextList.filter((n) => !n.readAt).length });
  }

  togglePinApp(appId: string): void {
    this.updatePreferences((prev) => {
      const pinnedAppIds = prev.dock.pinnedAppIds.includes(appId)
        ? prev.dock.pinnedAppIds.filter((id) => id !== appId)
        : [...prev.dock.pinnedAppIds, appId];
      return { ...prev, dock: { ...prev.dock, pinnedAppIds } };
    });
  }

  savePendingDeepLink(appId: string, route: string): void { persistPendingDeepLink(appId, route); }
  consumePendingDeepLink(): PendingDeepLink | null { return readPendingDeepLink(); }

  openDeepLink(appId: string, route: string): { ok: boolean; error?: string } {
    const routeCheck = SafeRelativeRouteSchema.safeParse(route);
    if (!routeCheck.success) {
      const msg = '无效的深链路由参数，已拒绝跳转';
      this.setBanner('error', msg);
      return { ok: false, error: msg };
    }
    const launched = this.core.launchApp(appId, { route: routeCheck.data });
    if (!launched.ok) {
      const msg =
        launched.code === 'APP_UNAUTHORIZED'
          ? `未找到或无权访问应用「${appId}」`
          : launched.code === 'APP_DISABLED'
            ? `应用「${appId}」当前已被停用`
            : launched.message;
      this.setBanner('error', msg);
      return { ok: false, error: msg };
    }
    this.patchState({ bannerMessage: null });
    return { ok: true };
  }

  setBanner(kind: 'info' | 'error', text: string): void { this.patchState({ bannerMessage: { kind, text } }); }
  clearBanner(): void { this.patchState({ bannerMessage: null }); }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.filesIntentRouter.cancelAll('host_disposed', { notifyBroker: false });
    for (const d of this.disposers.splice(0)) d();
    await this.core.services.disposeScope('session');
    await this.core.services.disposeScope('process');
  }
}
