import {
  SwhiApiError,
  type CsrfTokenStore,
  type SwhiApiClientOptions,
  type SwhiApiErrorInit,
} from '@swhi/api-client';
import {
  createPlatformSdk,
  type PlatformApiClient as TypedPlatformApiClient,
  type PlatformApiOperations,
  type PlatformSdk,
} from '@swhi/api-client/platform';
import {
  serializeWidgetConfigParam,
  type AiAvailability,
  type AiCallerId,
  type AiMutationCommitRequest,
  type AiMutationCommitResponse,
  type ClearClipboardHistoryResponse,
  type ClipboardPinItem,
  type ClipboardPinboard,
  type ClipboardSettings,
  type ClipboardStateResponse,
  type CreateClipboardPinRequest,
  type CreateClipboardPinResponse,
  type CreateClipboardPinboardRequest,
  type CreateLaunchTicketResponse,
  type DeleteClipboardEntityResponse,
  type RecordClipboardHistoryRequest,
  type RecordClipboardHistoryResponse,
  type UpdateClipboardPinRequest,
  type UpdateClipboardPinboardRequest,
  type UpdateClipboardSettingsRequest,
  type CreateNotificationRequest,
  type GrantedApp,
  type NotificationItem,
  type NotificationsListResponse,
  type SessionInfo,
  type SpotlightAiIntentRequest,
  type SpotlightAiIntentResponse,
  type SpotlightAiRunRequest,
  type SpotlightAiRunResponse,
  type TodoListResponse,
  type UserAvatarSpec,
  type UserPreferences,
  type UserPreferencesEnvelope,
  type UserSummary,
  type WidgetCatalogResponse,
  type WidgetDataResponse,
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
  /** Auto-generated callable Platform SDK (`auth` / `admin` / `me` / `apps` / `health`). */
  readonly sdk: PlatformSdk;
  readonly client: TypedPlatformApiClient;
  readonly csrf: CsrfTokenStore;
  private onAuthStatusChange?: (status: 401 | 423) => void;

  constructor(
    baseUrl = '/api/v1',
    onAuthStatusChange?: (status: 401 | 423) => void,
    options?: PlatformApiClientOptions
  ) {
    this.onAuthStatusChange = onAuthStatusChange;
    this.sdk = createPlatformSdk({
      baseUrl: normalizePlatformBaseUrl(baseUrl),
      csrfStore: options?.csrfStore,
      fetch: options?.fetch,
      clearCsrfOnUnauthorized: true,
      fallbackMessage: (response) => `请求失败 (${response.status})`,
      mapError: (apiError, response, callOptions) => {
        if (
          !callOptions?.suppressAuthHook &&
          response &&
          (response.status === 401 || response.status === 423)
        ) {
          this.onAuthStatusChange?.(response.status);
        }
        return PlatformApiError.fromSwhiApiError(apiError);
      },
    });
    this.client = this.sdk.transport.client;
    this.csrf = this.sdk.transport.csrf;
  }

  setCsrfToken(token: string | null): void {
    this.csrf.set(token);
  }

  getCsrfToken(): string | null {
    return this.csrf.get();
  }

  async getSession(signal?: AbortSignal): Promise<SessionInfo> {
    const info = await this.sdk.auth.getAuthSession({ signal, suppressAuthHook: true });
    this.csrf.set(info.csrfToken);
    return info;
  }

  async login(login: string, password: string): Promise<SessionInfo> {
    const info = await this.sdk.auth.loginAuthSession(
      { login, password },
      { suppressAuthHook: true }
    );
    this.csrf.set(info.csrfToken);
    return info;
  }

  async lookupLoginAvatar(login: string, signal?: AbortSignal): Promise<UserAvatarSpec | null> {
    const res = await this.sdk.auth.lookupLoginAvatar(
      { login },
      { signal, suppressAuthHook: true }
    );
    return (res.avatar ?? null) as UserAvatarSpec | null;
  }

  async logout(): Promise<void> {
    try {
      await this.sdk.auth.logoutAuthSession({ suppressAuthHook: true });
    } finally {
      this.csrf.clear();
    }
  }

  async lock(): Promise<SessionInfo> {
    const info = await this.sdk.auth.lockAuthSession({ suppressAuthHook: true });
    this.csrf.set(info.csrfToken);
    return info;
  }

  async unlock(password: string): Promise<SessionInfo> {
    const info = await this.sdk.auth.unlockAuthSession({ password }, { suppressAuthHook: true });
    this.csrf.set(info.csrfToken);
    return info;
  }

  async changePassword(currentPassword: string, newPassword: string): Promise<{ ok: boolean }> {
    return this.sdk.auth.changePassword(
      { currentPassword, newPassword },
      { suppressAuthHook: true }
    );
  }

  async updateMyAvatar(avatar: UserAvatarSpec): Promise<UserSummary> {
    const res = await this.sdk.me.updateMyAvatar({ avatar });
    return res.user;
  }

  async getMyApps(
    signal?: AbortSignal,
    options?: { forceRefresh?: boolean }
  ): Promise<GrantedApp[]> {
    const res = await this.sdk.me.listMyApps(
      options?.forceRefresh ? { refresh: '1' } : undefined,
      { signal }
    );
    return res.apps;
  }

  async getPreferences(signal?: AbortSignal): Promise<UserPreferencesEnvelope> {
    return this.sdk.me.getMyPreferences({ signal });
  }

  async updatePreferences(
    expectedRevision: number,
    preferences: UserPreferences
  ): Promise<UserPreferencesEnvelope> {
    return this.sdk.me.updateMyPreferences({ expectedRevision, preferences });
  }

  async listNotifications(
    params?: { limit?: number; cursor?: string; unreadOnly?: boolean },
    signal?: AbortSignal
  ): Promise<NotificationsListResponse> {
    const query: NonNullable<PlatformApiOperations['listMyNotifications']['parameters']['query']> =
      {};
    if (params?.limit) query.limit = params.limit;
    if (params?.cursor) query.cursor = params.cursor;
    if (params?.unreadOnly) query.unreadOnly = 'true';

    return this.sdk.me.listMyNotifications(query, { signal });
  }

  async createNotification(payload: CreateNotificationRequest): Promise<NotificationItem> {
    return this.sdk.me.createMyNotification(payload);
  }

  async markNotificationRead(
    id: string,
    read: boolean
  ): Promise<{ id: string; readAt: string | null }> {
    return this.sdk.me.patchMyNotification({ path: { id }, body: { read } });
  }

  async markAllNotificationsRead(): Promise<{ updatedCount: number }> {
    return this.sdk.me.markAllMyNotificationsRead();
  }

  async deleteNotification(id: string): Promise<{ id: string; deleted: true }> {
    return this.sdk.me.deleteMyNotification({ id });
  }

  async getWidgetCatalog(signal?: AbortSignal): Promise<WidgetCatalogResponse> {
    return this.sdk.me.listMyWidgetsCatalog({ signal });
  }

  async listMyTodos(
    params?: { status?: 'open' | 'all'; appId?: string; limit?: number },
    signal?: AbortSignal
  ): Promise<TodoListResponse> {
    const query: NonNullable<PlatformApiOperations['listMyTodos']['parameters']['query']> = {};
    if (params?.status) query.status = params.status;
    if (params?.appId) query.appId = params.appId;
    if (params?.limit) query.limit = params.limit;
    return this.sdk.me.listMyTodos(query, { signal });
  }

  async getWidgetData(
    widgetId: string,
    signalOrOptions?:
      | AbortSignal
      | {
          signal?: AbortSignal;
          config?: Record<string, string | number | boolean>;
        }
  ): Promise<WidgetDataResponse> {
    const signal =
      signalOrOptions instanceof AbortSignal ? signalOrOptions : signalOrOptions?.signal;
    const config =
      signalOrOptions instanceof AbortSignal ? undefined : signalOrOptions?.config;
    const configParam = serializeWidgetConfigParam(config);
    return this.sdk.me.getMyWidgetData(
      {
        path: { widgetId },
        ...(configParam ? { query: { config: configParam } } : {}),
      },
      { signal }
    );
  }

  async createLaunchTicket(appId: string): Promise<CreateLaunchTicketResponse> {
    return this.sdk.apps.createAppLaunchTicket({ appId });
  }

  /** Server-mediated preview descriptor (never built from browser input). */
  async getFactoryPreviewDescriptor(previewId: string): Promise<PlatformFactoryPreviewDescriptor> {
    return this.sdk.me.resolveAppFactoryPreview({ previewId });
  }

  /** One-time gateway access entry minted by the Factory BFF for a generated app. */
  async getAppAccessTicket(appId: string): Promise<PlatformAppAccessTicketResponse> {
    return this.sdk.me.createGeneratedAppAccessTicket({ appId });
  }

  /** Query centralized AI Center availability for Spotlight or a hosted app. */
  async getAiAvailability(
    callerAppId?: AiCallerId,
    signal?: AbortSignal
  ): Promise<AiAvailability> {
    return this.sdk.me.getMeAiAvailability(
      callerAppId ? { callerAppId } : undefined,
      { signal }
    );
  }

  /** Resolve a natural-language Spotlight query into an authorized app action preview. */
  async resolveSpotlightAiIntent(
    payload: SpotlightAiIntentRequest,
    signal?: AbortSignal
  ): Promise<SpotlightAiIntentResponse> {
    return this.sdk.me.resolveMeSpotlightAiIntent(payload, { signal });
  }

  /** Execute a context-aware multi-step cross-app Spotlight AI query, stats analysis, or dry-run plan. */
  async runSpotlightAi(
    payload: SpotlightAiRunRequest,
    signal?: AbortSignal
  ): Promise<SpotlightAiRunResponse> {
    return this.sdk.me.runMeSpotlightAi(payload, { signal });
  }

  /** Confirm and commit a signed two-phase cross-app AI mutation plan. */
  async commitAiMutationPlan(
    payload: AiMutationCommitRequest,
    signal?: AbortSignal
  ): Promise<AiMutationCommitResponse> {
    return this.sdk.me.commitMeAiMutationPlan(payload, { signal });
  }

  async getClipboardState(signal?: AbortSignal): Promise<ClipboardStateResponse> {
    return this.sdk.me.getMyClipboardState({ signal });
  }

  async updateClipboardSettings(
    payload: UpdateClipboardSettingsRequest
  ): Promise<ClipboardSettings> {
    return this.sdk.me.updateMyClipboardSettings(payload);
  }

  async recordClipboardHistory(
    payload: RecordClipboardHistoryRequest
  ): Promise<RecordClipboardHistoryResponse> {
    return this.sdk.me.recordMyClipboardHistoryItem(payload);
  }

  async deleteClipboardHistoryItem(historyId: string): Promise<DeleteClipboardEntityResponse> {
    return this.sdk.me.deleteMyClipboardHistoryItem({ historyId });
  }

  async clearClipboardHistory(): Promise<ClearClipboardHistoryResponse> {
    return this.sdk.me.clearMyClipboardHistory();
  }

  async createClipboardPinboard(
    payload: CreateClipboardPinboardRequest
  ): Promise<ClipboardPinboard> {
    return this.sdk.me.createMyClipboardPinboard(payload);
  }

  async updateClipboardPinboard(
    pinboardId: string,
    payload: UpdateClipboardPinboardRequest
  ): Promise<ClipboardPinboard> {
    return this.sdk.me.updateMyClipboardPinboard({ path: { pinboardId }, body: payload });
  }

  async deleteClipboardPinboard(pinboardId: string): Promise<DeleteClipboardEntityResponse> {
    return this.sdk.me.deleteMyClipboardPinboard({ pinboardId });
  }

  async createClipboardPin(
    payload: CreateClipboardPinRequest
  ): Promise<CreateClipboardPinResponse> {
    return this.sdk.me.createMyClipboardPin(payload);
  }

  async updateClipboardPin(
    pinId: string,
    payload: UpdateClipboardPinRequest
  ): Promise<ClipboardPinItem> {
    return this.sdk.me.updateMyClipboardPin({ path: { pinId }, body: payload });
  }

  async deleteClipboardPin(pinId: string): Promise<DeleteClipboardEntityResponse> {
    return this.sdk.me.deleteMyClipboardPin({ pinId });
  }
}
