import {
  SwhiApiError,
  unwrapApiResponse,
  type CsrfTokenStore,
  type ExtractFetchData,
  type SwhiApiClientOptions,
  type SwhiApiErrorInit,
} from '@swhi/api-client';
import {
  createPlatformApiClient,
  type PlatformApiClient as TypedPlatformApiClient,
  type PlatformApiOperations,
} from '@swhi/api-client/platform';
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

export type PlatformFactoryPreviewDescriptor =
  PlatformApiOperations['resolveAppFactoryPreview']['responses'][200]['content']['application/json'];

export type PlatformAppAccessTicketResponse =
  PlatformApiOperations['createGeneratedAppAccessTicket']['responses'][200]['content']['application/json'];

export type PlatformApiClientOptions = Pick<SwhiApiClientOptions, 'csrfStore' | 'fetch'>;

export class PlatformApiError extends SwhiApiError {
  readonly currentRevision?: number;

  constructor(
    statusOrInit: number | (SwhiApiErrorInit & { currentRevision?: number }),
    code?: string,
    message?: string,
    requestId?: string,
    currentRevision?: number
  ) {
    if (typeof statusOrInit === 'number') {
      super({
        status: statusOrInit,
        code: code ?? `HTTP_${statusOrInit}`,
        message: message ?? `请求失败 (${statusOrInit})`,
        requestId,
        details: currentRevision !== undefined ? { currentRevision } : undefined,
      });
      this.currentRevision = currentRevision;
    } else {
      super(statusOrInit);
      this.currentRevision =
        statusOrInit.currentRevision ??
        (typeof statusOrInit.details?.currentRevision === 'number'
          ? statusOrInit.details.currentRevision
          : undefined);
    }
    this.name = 'PlatformApiError';
  }

  static fromSwhiApiError(error: SwhiApiError): PlatformApiError {
    if (error instanceof PlatformApiError) {
      return error;
    }
    const currentRevision =
      typeof error.details?.currentRevision === 'number'
        ? error.details.currentRevision
        : undefined;
    return new PlatformApiError({
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      fieldErrors: error.fieldErrors,
      details: error.details,
      rawBody: error.rawBody,
      cause: error.cause,
      currentRevision,
    });
  }
}

function normalizePlatformBaseUrl(baseUrl: string): string | undefined {
  const stripped = baseUrl.replace(/\/+$/, '').replace(/\/api\/v1$/i, '');
  return stripped.length > 0 ? stripped : undefined;
}

export class PlatformApiClient {
  readonly client: TypedPlatformApiClient;
  readonly csrf: CsrfTokenStore;
  private onAuthStatusChange?: (status: 401 | 423) => void;

  constructor(
    baseUrl = '/api/v1',
    onAuthStatusChange?: (status: 401 | 423) => void,
    options?: PlatformApiClientOptions
  ) {
    this.onAuthStatusChange = onAuthStatusChange;
    this.client = createPlatformApiClient({
      baseUrl: normalizePlatformBaseUrl(baseUrl),
      csrfStore: options?.csrfStore,
      fetch: options?.fetch,
    });
    this.csrf = this.client.csrf;
  }

  setCsrfToken(token: string | null): void {
    this.csrf.set(token);
  }

  getCsrfToken(): string | null {
    return this.csrf.get();
  }

  private unwrapResult<TResult extends { data?: unknown; error?: unknown; response: Response }>(
    result: TResult,
    options?: { suppressAuthHook?: boolean }
  ): ExtractFetchData<TResult> {
    return unwrapApiResponse(result, {
      fallbackMessage: (response) => `请求失败 (${response.status})`,
      mapError: (apiError, response) => {
        if (response.status === 401) {
          this.csrf.clear();
        }
        if (!options?.suppressAuthHook && (response.status === 401 || response.status === 423)) {
          this.onAuthStatusChange?.(response.status);
        }
        return PlatformApiError.fromSwhiApiError(apiError);
      },
    });
  }

  async getSession(signal?: AbortSignal): Promise<SessionInfo> {
    const info = this.unwrapResult(
      await this.client.GET('/api/v1/auth/session', { signal }),
      { suppressAuthHook: true }
    );
    this.csrf.set(info.csrfToken);
    return info;
  }

  async login(login: string, password: string): Promise<SessionInfo> {
    const info = this.unwrapResult(
      await this.client.POST('/api/v1/auth/login', {
        body: { login, password },
      }),
      { suppressAuthHook: true }
    );
    this.csrf.set(info.csrfToken);
    return info;
  }

  async logout(): Promise<void> {
    try {
      this.unwrapResult(
        await this.client.POST('/api/v1/auth/logout'),
        { suppressAuthHook: true }
      );
    } finally {
      this.csrf.clear();
    }
  }

  async lock(): Promise<SessionInfo> {
    const info = this.unwrapResult(
      await this.client.POST('/api/v1/auth/lock'),
      { suppressAuthHook: true }
    );
    this.csrf.set(info.csrfToken);
    return info;
  }

  async unlock(password: string): Promise<SessionInfo> {
    const info = this.unwrapResult(
      await this.client.POST('/api/v1/auth/unlock', {
        body: { password },
      }),
      { suppressAuthHook: true }
    );
    this.csrf.set(info.csrfToken);
    return info;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/auth/change-password', {
        body: { currentPassword, newPassword },
      }),
      { suppressAuthHook: true }
    );
  }

  async getMyApps(
    signal?: AbortSignal,
    options?: { forceRefresh?: boolean }
  ): Promise<GrantedApp[]> {
    const res = this.unwrapResult(
      await this.client.GET('/api/v1/me/apps', {
        params: {
          query: options?.forceRefresh ? { refresh: '1' } : undefined,
        },
        signal,
      })
    );
    return res.apps;
  }

  async getPreferences(signal?: AbortSignal): Promise<UserPreferencesEnvelope> {
    return this.unwrapResult(
      await this.client.GET('/api/v1/me/preferences', { signal })
    );
  }

  async updatePreferences(
    expectedRevision: number,
    preferences: UserPreferences
  ): Promise<UserPreferencesEnvelope> {
    return this.unwrapResult(
      await this.client.PUT('/api/v1/me/preferences', {
        body: { expectedRevision, preferences },
      })
    );
  }

  async listNotifications(
    params?: { limit?: number; cursor?: string; unreadOnly?: boolean },
    signal?: AbortSignal
  ): Promise<NotificationsListResponse> {
    const query: NonNullable<PlatformApiOperations['listMyNotifications']['parameters']['query']> = {};
    if (params?.limit) query.limit = params.limit;
    if (params?.cursor) query.cursor = params.cursor;
    if (params?.unreadOnly) query.unreadOnly = 'true';

    return this.unwrapResult(
      await this.client.GET('/api/v1/me/notifications', {
        params: { query },
        signal,
      })
    );
  }

  async createNotification(payload: CreateNotificationRequest): Promise<NotificationItem> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/me/notifications', {
        body: payload,
      })
    );
  }

  async markNotificationRead(id: string, read: boolean): Promise<{ id: string; readAt: string | null }> {
    return this.unwrapResult(
      await this.client.PATCH('/api/v1/me/notifications/{id}', {
        params: { path: { id } },
        body: { read },
      })
    );
  }

  async markAllNotificationsRead(): Promise<{ updatedCount: number }> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/me/notifications/read-all')
    );
  }

  async getWidgetCatalog(signal?: AbortSignal): Promise<WidgetCatalogResponse> {
    return this.unwrapResult(
      await this.client.GET('/api/v1/me/widgets/catalog', { signal })
    );
  }

  async getWidgetData(widgetId: string, signal?: AbortSignal): Promise<WidgetDataResponse> {
    return this.unwrapResult(
      await this.client.GET('/api/v1/me/widgets/{widgetId}/data', {
        params: { path: { widgetId } },
        signal,
      })
    );
  }

  async listTodos(
    params?: { status?: 'open' | 'all'; appId?: string; limit?: number },
    signal?: AbortSignal
  ): Promise<TodoListResponse> {
    const query: NonNullable<PlatformApiOperations['listMyTodos']['parameters']['query']> = {};
    if (params?.status) query.status = params.status;
    if (params?.appId) query.appId = params.appId;
    if (params?.limit) query.limit = params.limit;

    return this.unwrapResult(
      await this.client.GET('/api/v1/me/todos', {
        params: { query },
        signal,
      })
    );
  }

  async createLaunchTicket(appId: string): Promise<CreateLaunchTicketResponse> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/apps/{appId}/launch-ticket', {
        params: { path: { appId } },
      })
    );
  }

  /** Server-mediated preview descriptor (never built from browser input). */
  async getFactoryPreviewDescriptor(previewId: string): Promise<PlatformFactoryPreviewDescriptor> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/me/app-factory/previews/{previewId}', {
        params: { path: { previewId } },
      })
    );
  }

  /** One-time gateway access entry minted by the Factory BFF for a generated app. */
  async getAppAccessTicket(appId: string): Promise<PlatformAppAccessTicketResponse> {
    return this.unwrapResult(
      await this.client.POST('/api/v1/me/apps/{appId}/access-ticket', {
        params: { path: { appId } },
      })
    );
  }
}
