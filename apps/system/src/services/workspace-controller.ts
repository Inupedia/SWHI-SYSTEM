import {
  DEFAULT_USER_PREFERENCES,
  SafeRelativeRouteSchema,
  type CreateNotificationRequest,
  type NotificationItem,
  type SessionInfo,
  type ThemeMode,
  type UserPreferences,
} from '@swhi/system-contracts';
import {
  computeWorkArea,
  createSystem,
  selectSerializableRestoreEntries,
  type SystemCore,
} from '@swhi/system-core';
import { createWebRuntime, type SystemRuntime } from '@swhi/system-runtime';
import { PlatformApiClient, PlatformApiError } from './platform-api-client';

export type SyncState = 'idle' | 'saving' | 'unsynced' | 'conflict';

export interface PendingDeepLink {
  appId: string;
  route: string;
}

export interface WorkspaceRuntimeSnapshot {
  booting: boolean;
  session: SessionInfo | null;
  preferences: UserPreferences;
  preferencesRevision: number;
  preferencesSync: SyncState;
  preferencesError: string | null;
  notifications: NotificationItem[];
  unreadCount: number;
  notificationsError: string | null;
  online: boolean;
  resolvedTheme: 'light' | 'dark';
  bannerMessage: { kind: 'info' | 'error'; text: string } | null;
}

const PENDING_LINK_STORAGE_KEY = 'swhi:pending-open:v1';

function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'light' || mode === 'dark') return mode;
  if (typeof window !== 'undefined' && window.matchMedia) {
    return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  }
  return 'dark';
}

export class WorkspaceController {
  readonly core: SystemCore;
  readonly runtime: SystemRuntime;
  readonly api: PlatformApiClient;

  private state: WorkspaceRuntimeSnapshot;
  private listeners = new Set<() => void>();
  private saveTimer: number | null = null;
  private windowRestoreTimer: number | null = null;
  private disposers: Array<() => void> = [];
  private disposed = false;

  constructor(apiBaseUrl = import.meta.env.VITE_API_BASE_URL || '/api/v1') {
    this.runtime = createWebRuntime();
    const initialDeviceTheme = this.runtime.storage.readDeviceTheme() ?? 'dark';
    const initialPrefs: UserPreferences = {
      ...DEFAULT_USER_PREFERENCES,
      theme: initialDeviceTheme,
    };

    const viewport = this.runtime.lifecycle.getViewportSize();
    this.core = createSystem({
      initialWorkArea: computeWorkArea(viewport, initialPrefs.dock),
    });

    this.api = new PlatformApiClient(apiBaseUrl, (status) => {
      if (status === 401) {
        this.handleSessionInvalidated('会话已过期或已注销，请重新登录');
      } else if (status === 423) {
        void this.refreshSession();
      }
    });

    this.state = {
      booting: true,
      session: null,
      preferences: initialPrefs,
      preferencesRevision: 1,
      preferencesSync: 'idle',
      preferencesError: null,
      notifications: [],
      unreadCount: 0,
      notificationsError: null,
      online: this.runtime.lifecycle.isOnline(),
      resolvedTheme: resolveTheme(initialPrefs.theme),
      bannerMessage: null,
    };

    this.applyDomPreferences(initialPrefs);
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
          const apps = await this.api.getMyApps(signal);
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
          const env = await this.api.getPreferences(signal);
          this.applyLoadedPreferences(env.preferences, env.revision);
        },
      })
      .register({
        id: 'session-notifications',
        scope: 'session',
        critical: false,
        dependencies: ['session-catalog'],
        initialize: async (_ctx, signal) => {
          const list = await this.api.listNotifications({ limit: 30 }, signal);
          this.patchState({
            notifications: list.items,
            unreadCount: list.unreadCount,
            notificationsError: null,
          });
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
          void this.refreshSession();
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

    if (typeof window !== 'undefined' && window.matchMedia) {
      const mql = window.matchMedia('(prefers-color-scheme: dark)');
      const onMediaChange = () => {
        if (this.state.preferences.theme === 'system') {
          this.applyDomPreferences(this.state.preferences);
          this.patchState({ resolvedTheme: resolveTheme('system') });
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

  private patchState(partial: Partial<WorkspaceRuntimeSnapshot>): void {
    this.state = { ...this.state, ...partial };
    this.listeners.forEach((l) => l());
  }

  private applyDomPreferences(prefs: UserPreferences): void {
    const resolved = resolveTheme(prefs.theme);
    if (typeof document !== 'undefined') {
      document.documentElement.classList.toggle('dark', resolved === 'dark');
      document.documentElement.classList.toggle('swhi-reduce-motion', prefs.accessibility.reduceMotion);
      document.documentElement.classList.toggle(
        'swhi-reduce-transparency',
        prefs.accessibility.reduceTransparency
      );
    }
    this.runtime.storage.writeDeviceTheme(prefs.theme);
  }

  private applyLoadedPreferences(prefs: UserPreferences, revision: number): void {
    this.applyDomPreferences(prefs);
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
      resolvedTheme: resolveTheme(prefs.theme),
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

      this.patchState({ session: info });

      if (info.status === 'authenticated') {
        const needsSessionHydration =
          prevStatus !== 'authenticated' || prevUserId !== info.user?.id;
        if (needsSessionHydration) {
          // Pre-warm non-authoritative preference cache for current user while fetching authoritative copy
          if (info.user) {
            const cached = this.runtime.storage.readUserPreferences(info.user.id);
            if (cached) {
              this.applyLoadedPreferences(cached.preferences, cached.revision);
            }
          }
          await this.hydrateAuthenticatedSession(restoreWindows);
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

  private async hydrateAuthenticatedSession(restoreWindows: boolean): Promise<void> {
    await this.core.services.disposeScope('session');
    await this.core.services.bootScope('session');

    if (restoreWindows && this.state.preferences.windowRestore.length > 0) {
      this.core.restoreWindows(this.state.preferences.windowRestore);
    }

    const pending = this.consumePendingDeepLink();
    if (pending) {
      this.openDeepLink(pending.appId, pending.route);
    }
  }

  async login(login: string, password: string): Promise<void> {
    const info = await this.api.login(login, password);
    this.patchState({ session: info, bannerMessage: null });
    await this.hydrateAuthenticatedSession(true);
  }

  async lock(): Promise<void> {
    const info = await this.api.lock();
    this.core.setOverlay('none');
    this.patchState({ session: info });
    this.runtime.lifecycle.broadcastSignal({ type: 'session.locked', timestamp: Date.now() });
  }

  async unlock(password: string): Promise<void> {
    const info = await this.api.unlock(password);
    this.patchState({ session: info });
    this.runtime.lifecycle.broadcastSignal({ type: 'session.unlocked', timestamp: Date.now() });
    await this.refreshCatalog();
  }

  async logout(): Promise<void> {
    try {
      await this.api.logout();
    } finally {
      this.clearSensitiveSessionState('logout');
      this.patchState({
        session: {
          status: 'unauthenticated',
          user: null,
          expiresAt: null,
          lockedAt: null,
          csrfToken: null,
          serverTime: new Date().toISOString(),
          timezone: 'Asia/Shanghai',
        },
        bannerMessage: null,
      });
      this.runtime.lifecycle.broadcastSignal({ type: 'session.logged_out', timestamp: Date.now() });
    }
  }

  private handleSessionInvalidated(message: string): void {
    this.clearSensitiveSessionState('expired');
    this.patchState({
      session: {
        status: 'unauthenticated',
        user: null,
        expiresAt: null,
        lockedAt: null,
        csrfToken: null,
        serverTime: new Date().toISOString(),
        timezone: 'Asia/Shanghai',
      },
      bannerMessage: { kind: 'error', text: message },
    });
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
    this.api.setCsrfToken(null);
    this.runtime.storage.clearUserPreferences();
    this.core.resetSession(reason);
    const deviceTheme = this.runtime.storage.readDeviceTheme() ?? 'dark';
    const cleanPrefs: UserPreferences = { ...DEFAULT_USER_PREFERENCES, theme: deviceTheme };
    this.applyDomPreferences(cleanPrefs);
    this.patchState({
      preferences: cleanPrefs,
      preferencesRevision: 1,
      preferencesSync: 'idle',
      preferencesError: null,
      notifications: [],
      unreadCount: 0,
      notificationsError: null,
      resolvedTheme: resolveTheme(cleanPrefs.theme),
    });
  }

  async refreshCatalog(): Promise<void> {
    try {
      const apps = await this.api.getMyApps();
      this.core.registerCatalog(apps);
    } catch (err) {
      if (err instanceof PlatformApiError && (err.status === 401 || err.status === 423)) return;
      this.setBanner('error', '刷新应用目录失败，请稍后重试');
    }
  }

  updatePreferences(updater: (prev: UserPreferences) => UserPreferences): void {
    const next = updater(this.state.preferences);
    this.applyDomPreferences(next);
    const viewport = this.runtime.lifecycle.getViewportSize();
    this.core.updateViewport(computeWorkArea(viewport, next.dock));
    this.patchState({
      preferences: next,
      resolvedTheme: resolveTheme(next.theme),
      preferencesSync: this.state.online ? 'saving' : 'unsynced',
      preferencesError: this.state.online ? null : '离线状态，待恢复联网后同步',
    });

    if (this.state.session?.status !== 'authenticated') return;

    if (this.saveTimer !== null) {
      window.clearTimeout(this.saveTimer);
    }
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void this.flushPreferences();
    }, 500);
  }

  async flushPreferences(): Promise<void> {
    if (this.state.session?.status !== 'authenticated') return;
    if (!this.state.online) {
      this.patchState({ preferencesSync: 'unsynced', preferencesError: '当前离线，尚未保存至服务器' });
      return;
    }

    const expectedRevision = this.state.preferencesRevision;
    const payload = this.state.preferences;

    try {
      const updated = await this.api.updatePreferences(expectedRevision, payload);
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
    try {
      const env = await this.api.getPreferences();
      this.applyLoadedPreferences(env.preferences, env.revision);
    } catch {
      this.patchState({ preferencesSync: 'unsynced', preferencesError: '拉取服务器配置失败' });
    }
  }

  async resetPreferencesToDefault(): Promise<void> {
    this.updatePreferences(() => ({ ...DEFAULT_USER_PREFERENCES }));
    await this.flushPreferences();
  }

  async refreshNotifications(): Promise<void> {
    try {
      const list = await this.api.listNotifications({ limit: 30 });
      this.patchState({
        notifications: list.items,
        unreadCount: list.unreadCount,
        notificationsError: null,
      });
    } catch {
      this.patchState({ notificationsError: '通知拉取失败' });
    }
  }

  async createNotification(payload: CreateNotificationRequest): Promise<NotificationItem> {
    const item = await this.api.createNotification(payload);
    this.patchState({
      notifications: [item, ...this.state.notifications],
      unreadCount: this.state.unreadCount + 1,
    });
    return item;
  }

  async markNotificationRead(id: string, read: boolean): Promise<void> {
    const res = await this.api.markNotificationRead(id, read);
    const nextList = this.state.notifications.map((n) =>
      n.id === id ? { ...n, readAt: res.readAt } : n
    );
    const unreadCount = nextList.filter((n) => !n.readAt).length;
    this.patchState({ notifications: nextList, unreadCount });
  }

  async markAllNotificationsRead(): Promise<void> {
    await this.api.markAllNotificationsRead();
    const nowIso = new Date().toISOString();
    const nextList = this.state.notifications.map((n) => ({
      ...n,
      readAt: n.readAt ?? nowIso,
    }));
    this.patchState({ notifications: nextList, unreadCount: 0 });
  }

  togglePinApp(appId: string): void {
    this.updatePreferences((prev) => {
      const exists = prev.dock.pinnedAppIds.includes(appId);
      const pinnedAppIds = exists
        ? prev.dock.pinnedAppIds.filter((id) => id !== appId)
        : [...prev.dock.pinnedAppIds, appId];
      return { ...prev, dock: { ...prev.dock, pinnedAppIds } };
    });
  }

  savePendingDeepLink(appId: string, route: string): void {
    const validRoute = SafeRelativeRouteSchema.safeParse(route);
    if (!validRoute.success) return;
    try {
      sessionStorage.setItem(
        PENDING_LINK_STORAGE_KEY,
        JSON.stringify({ appId, route: validRoute.data, ts: Date.now() })
      );
    } catch {
      // Ignore storage failures
    }
  }

  consumePendingDeepLink(): PendingDeepLink | null {
    try {
      const raw = sessionStorage.getItem(PENDING_LINK_STORAGE_KEY);
      if (!raw) return null;
      sessionStorage.removeItem(PENDING_LINK_STORAGE_KEY);
      const parsed = JSON.parse(raw) as { appId?: string; route?: string; ts?: number };
      // Expire pending deep link after 10 minutes
      if (!parsed.appId || !parsed.route || !parsed.ts || Date.now() - parsed.ts > 600_000) {
        return null;
      }
      return { appId: parsed.appId, route: parsed.route };
    } catch {
      return null;
    }
  }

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

  setBanner(kind: 'info' | 'error', text: string): void {
    this.patchState({ bannerMessage: { kind, text } });
  }

  clearBanner(): void {
    this.patchState({ bannerMessage: null });
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    for (const d of this.disposers.splice(0)) d();
    await this.core.services.disposeScope('session');
    await this.core.services.disposeScope('process');
  }
}
