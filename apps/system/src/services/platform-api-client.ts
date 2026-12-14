import type {
  CreateLaunchTicketResponse,
  CreateNotificationRequest,
  GrantedApp,
  NotificationItem,
  NotificationsListResponse,
  SessionInfo,
  TodoListResponse,
  UserPreferences,
  UserPreferencesEnvelope,
  WidgetCatalogResponse,
  WidgetDataResponse,
} from '@swhi/system-contracts';

export class PlatformApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly requestId?: string;
  readonly currentRevision?: number;

  constructor(
    status: number,
    code: string,
    message: string,
    requestId?: string,
    currentRevision?: number
  ) {
    super(message);
    this.name = 'PlatformApiError';
    this.status = status;
    this.code = code;
    this.requestId = requestId;
    this.currentRevision = currentRevision;
  }
}

export class PlatformApiClient {
  private readonly baseUrl: string;
  private csrfToken: string | null = null;
  private onAuthStatusChange?: (status: 401 | 423) => void;

  constructor(baseUrl = '/api/v1', onAuthStatusChange?: (status: 401 | 423) => void) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.onAuthStatusChange = onAuthStatusChange;
  }

  setCsrfToken(token: string | null): void {
    this.csrfToken = token;
  }

  getCsrfToken(): string | null {
    return this.csrfToken;
  }

  private async request<T>(
    method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE',
    path: string,
    options?: { body?: unknown; signal?: AbortSignal; suppressAuthHook?: boolean }
  ): Promise<T> {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (options?.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (method !== 'GET' && this.csrfToken) {
      headers['X-CSRF-Token'] = this.csrfToken;
    }

    const res = await fetch(`${this.baseUrl}${path}`, {
      method,
      credentials: 'include',
      headers,
      body: options?.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options?.signal,
    });

    let data: unknown = null;
    const contentType = res.headers.get('content-type') ?? '';
    if (contentType.includes('application/json')) {
      try {
        data = await res.json();
      } catch {
        data = null;
      }
    }

    if (!res.ok) {
      if (!options?.suppressAuthHook && (res.status === 401 || res.status === 423)) {
        this.onAuthStatusChange?.(res.status);
      }
      const errObj = (data as { error?: { code?: string; message?: string; requestId?: string }; currentRevision?: number } | null);
      throw new PlatformApiError(
        res.status,
        errObj?.error?.code ?? `HTTP_${res.status}`,
        errObj?.error?.message ?? `请求失败 (${res.status})`,
        errObj?.error?.requestId,
        errObj?.currentRevision
      );
    }

    return data as T;
  }

  async getSession(signal?: AbortSignal): Promise<SessionInfo> {
    const info = await this.request<SessionInfo>('GET', '/auth/session', {
      signal,
      suppressAuthHook: true,
    });
    this.csrfToken = info.csrfToken;
    return info;
  }

  async login(login: string, password: string): Promise<SessionInfo> {
    const info = await this.request<SessionInfo>('POST', '/auth/login', {
      body: { login, password },
      suppressAuthHook: true,
    });
    this.csrfToken = info.csrfToken;
    return info;
  }

  async logout(): Promise<void> {
    try {
      await this.request<{ ok: boolean }>('POST', '/auth/logout', { suppressAuthHook: true });
    } finally {
      this.csrfToken = null;
    }
  }

  async lock(): Promise<SessionInfo> {
    const info = await this.request<SessionInfo>('POST', '/auth/lock', { suppressAuthHook: true });
    this.csrfToken = info.csrfToken;
    return info;
  }

  async unlock(password: string): Promise<SessionInfo> {
    const info = await this.request<SessionInfo>('POST', '/auth/unlock', {
      body: { password },
      suppressAuthHook: true,
    });
    this.csrfToken = info.csrfToken;
    return info;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    return this.request<{ ok: boolean }>('POST', '/auth/change-password', {
      body: { currentPassword, newPassword },
      suppressAuthHook: true,
    });
  }

  async getMyApps(
    signal?: AbortSignal,
    options?: { forceRefresh?: boolean }
  ): Promise<GrantedApp[]> {
    const query = options?.forceRefresh ? '?refresh=1' : '';
    const res = await this.request<{ apps: GrantedApp[] }>('GET', `/me/apps${query}`, { signal });
    return res.apps;
  }

  async getPreferences(signal?: AbortSignal): Promise<UserPreferencesEnvelope> {
    return this.request<UserPreferencesEnvelope>('GET', '/me/preferences', { signal });
  }

  async updatePreferences(
    expectedRevision: number,
    preferences: UserPreferences
  ): Promise<UserPreferencesEnvelope> {
    return this.request<UserPreferencesEnvelope>('PUT', '/me/preferences', {
      body: { expectedRevision, preferences },
    });
  }

  async listNotifications(
    params?: { limit?: number; cursor?: string; unreadOnly?: boolean },
    signal?: AbortSignal
  ): Promise<NotificationsListResponse> {
    const qs = new URLSearchParams();
    if (params?.limit) qs.set('limit', String(params.limit));
    if (params?.cursor) qs.set('cursor', params.cursor);
    if (params?.unreadOnly) qs.set('unreadOnly', 'true');
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<NotificationsListResponse>('GET', `/me/notifications${suffix}`, { signal });
  }

  async createNotification(payload: CreateNotificationRequest): Promise<NotificationItem> {
    return this.request<NotificationItem>('POST', '/me/notifications', { body: payload });
  }

  async markNotificationRead(id: string, read: boolean): Promise<{ id: string; readAt: string | null }> {
    return this.request<{ id: string; readAt: string | null }>('PATCH', `/me/notifications/${id}`, {
      body: { read },
    });
  }

  async markAllNotificationsRead(): Promise<{ updatedCount: number }> {
    return this.request<{ updatedCount: number }>('POST', '/me/notifications/read-all');
  }

  async getWidgetCatalog(signal?: AbortSignal): Promise<WidgetCatalogResponse> {
    return this.request<WidgetCatalogResponse>('GET', '/me/widgets/catalog', { signal });
  }

  async getWidgetData(widgetId: string, signal?: AbortSignal): Promise<WidgetDataResponse> {
    return this.request<WidgetDataResponse>(
      'GET',
      `/me/widgets/${encodeURIComponent(widgetId)}/data`,
      { signal }
    );
  }

  async listTodos(
    params?: { status?: 'open' | 'all'; appId?: string; limit?: number },
    signal?: AbortSignal
  ): Promise<TodoListResponse> {
    const qs = new URLSearchParams();
    if (params?.status) qs.set('status', params.status);
    if (params?.appId) qs.set('appId', params.appId);
    if (params?.limit) qs.set('limit', String(params.limit));
    const suffix = qs.toString() ? `?${qs.toString()}` : '';
    return this.request<TodoListResponse>('GET', `/me/todos${suffix}`, { signal });
  }

  async createLaunchTicket(appId: string): Promise<CreateLaunchTicketResponse> {
    return this.request<CreateLaunchTicketResponse>(
      'POST',
      `/apps/${encodeURIComponent(appId)}/launch-ticket`
    );
  }

  /** Server-mediated preview descriptor (never built from browser input). */
  async getFactoryPreviewDescriptor(previewId: string): Promise<unknown> {
    return this.request<unknown>(
      'POST',
      `/me/app-factory/previews/${encodeURIComponent(previewId)}`,
      { body: {} }
    );
  }

  /** One-time gateway access entry minted by the Factory BFF for a generated app. */
  async getAppAccessTicket(appId: string): Promise<{ ticket: string; entry: string }> {
    return this.request<{ ticket: string; entry: string }>(
      'POST',
      `/me/apps/${encodeURIComponent(appId)}/access-ticket`,
      { body: {} }
    );
  }
}
