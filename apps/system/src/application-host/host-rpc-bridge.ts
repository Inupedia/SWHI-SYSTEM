import {
  BootInfoSchema,
  FactoryPreviewOpenPayloadSchema,
  ResourceAddToShelfPayloadSchema,
  ResourceIntentCancelPayloadSchema,
  ResourceIntentResolvePayloadSchema,
  ResourceOpenPayloadSchema,
  ResourcePickPayloadSchema,
  ResourcePickResultSchema,
  ResourcePreviewPayloadSchema,
  ResourceRevealPayloadSchema,
  ResourceSaveAsPayloadSchema,
  RPC_DEFAULT_TIMEOUT_MS,
  RPC_MAX_MESSAGE_BYTES,
  RPC_PROTOCOL,
  RPC_VERSION,
  RpcHandshakeAckSchema,
  RpcRequestEnvelopeSchema,
  SafeRelativeRouteSchema,
  SdkNotificationPayloadSchema,
  SetDirtyPayloadSchema,
  SetSpotlightCommandsPayloadSchema,
  SetTitlePayloadSchema,
  WorkspaceContextRefSchema,
  type AppCapability,
  type BootInfo,
  type GrantedApp,
  type ResourcePickResult,
  type ResourceRef,
  type RpcErrorCode,
  type RpcEventName,
  type RpcMethod,
  type SdkLaunchTicket,
  type SdkThemeState,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import {
  cancelResourcePick,
  FILESYSTEM_WORKSPACE_APP_ID,
  resolveResourcePick,
} from './resource-intent-router';

const METHOD_REQUIRED_CAPABILITY: Partial<Record<RpcMethod, AppCapability>> = {
  'window.setTitle': 'window:title',
  'window.requestClose': 'window:control',
  'window.minimize': 'window:control',
  'window.focus': 'window:control',
  'window.setDirty': 'window:control',
  'theme.get': 'theme:read',
  'notification.create': 'notification:create',
  'context.publish': 'context:write',
  'session.getUserSummary': 'session:summary',
  'session.getLaunchTicket': 'session:summary',
  'spotlight.setCommands': 'navigation:receive',
  'resource.pick': 'resource:pick',
  'resource.saveAs': 'resource:save',
  'resource.preview': 'resource:preview',
  'resource.open': 'resource:open',
  'resource.reveal': 'resource:reveal',
  'resource.addToShelf': 'resource:pick',
};

export interface HostBridgeHandlers {
  getTheme(): SdkThemeState;
  getUserSummary(): SdkUserSummary | null;
  getLaunchTicket?(): Promise<SdkLaunchTicket>;
  getCurrentRoute(): string;
  onReady(): void;
  onHandshakeFailed(code: RpcErrorCode, message: string): void;
  onSetTitle(title: string): void;
  onRequestClose(): void;
  onMinimize(): void;
  onFocus(): void;
  onSetDirty(dirty: boolean): void;
  onCreateNotification(input: {
    title: string;
    body: string;
    route?: string;
  }): Promise<{ id: string }>;
  onPublishContext(context: WorkspaceContextRef): void;
  onSetSpotlightCommands?(commands: SpotlightCommandItem[]): void;
  onOpenSpotlight?(): void;
  /** Reserved for `factory.workspace`; re-gated in the dispatcher below. */
  onFactoryRefreshCatalog?(): Promise<void>;
  onFactoryOpenPreview?(input: { previewId: string }): Promise<void>;
  /** Non-singleton resource Intent Session handlers (filesystem.workspace mediated). */
  onResourcePick?(input: {
    intentSessionId: string;
    requestId: string;
    multiple: boolean;
    accept?: string[];
    startLocationId?: string;
    allowLocalUpload: boolean;
  }): Promise<ResourcePickResult>;
  onResourceSaveAs?(input: {
    intentSessionId: string;
    requestId: string;
    suggestedName: string;
    mimeType?: string;
    startLocationId?: string;
  }): Promise<{ resource: ResourceRef }>;
  onResourcePreview?(input: { intentSessionId: string; requestId: string; resource: ResourceRef }): Promise<void>;
  onResourceOpen?(input: { intentSessionId: string; requestId: string; resource: ResourceRef }): Promise<void>;
  onResourceReveal?(input: { intentSessionId: string; requestId: string; resource: ResourceRef }): Promise<void>;
  onResourceAddToShelf?(input: {
    intentSessionId: string;
    requestId: string;
    resources: ResourceRef[];
  }): Promise<void>;
}

const FACTORY_WORKSPACE_APP_ID = 'factory.workspace';

export interface HostRpcBridgeOptions {
  grantedApp: GrantedApp;
  instanceId: string;
  windowId: string;
  generation?: number;
  sessionEpoch?: number;
  handlers: HostBridgeHandlers;
  handshakeTimeoutMs?: number;
  maxRequestsPer10s?: number;
}

function generateNonce(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function estimateBytes(value: unknown): number {
  try {
    return new TextEncoder().encode(JSON.stringify(value)).length;
  } catch {
    return Infinity;
  }
}

/**
 * Security-enforcing Host RPC bridge for one mounted iframe window instance (plan.md §7.3, T14, T15).
 *  - Per-mount CSPRNG nonce + dedicated MessageChannel
 *  - Exact targetOrigin postMessage (never '*')
 *  - Single handshake per mount; rejects wrong nonce/version/duplicate handshakes
 *  - Capability intersection enforcement + 64 KiB cap + rate limiting
 *  - Permanent port revocation upon close, navigation reset, or logout
 */
export class HostRpcBridge {
  readonly nonce: string;
  readonly targetOrigin: string;
  readonly generation: number;
  readonly sessionEpoch: number;

  private readonly opts: HostRpcBridgeOptions;
  private readonly grantedCaps: Set<AppCapability>;
  private readonly maxReqPer10s: number;
  private readonly requestTimestamps: number[] = [];
  private readonly queuedRoutes: string[] = [];

  private channel: MessageChannel | null = null;
  private handshakeInitiated = false;
  private handshakeCompleted = false;
  private readyReceived = false;
  private frozen = false;
  private disposed = false;
  /** Active Intent Sessions keyed by intentSessionId (non-singleton Picker). */
  private readonly intentSessions = new Map<
    string,
    { requestId: string; method: RpcMethod; createdAt: number }
  >();
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(options: HostRpcBridgeOptions) {
    this.opts = options;
    this.nonce = generateNonce();
    this.targetOrigin = new URL(options.grantedApp.manifest.entry).origin;
    this.generation = options.generation ?? 1;
    this.sessionEpoch = options.sessionEpoch ?? 0;
    this.grantedCaps = new Set(options.grantedApp.grantedCapabilities);
    this.maxReqPer10s = options.maxRequestsPer10s ?? 30;
  }

  /**
   * Freezes/unfreezes the bridge when the desktop session is locked/unlocked (P0-04).
   * While frozen, incoming RPC requests immediately return UNAUTHORIZED without invoking
   * handlers, and outgoing host events are suppressed.
   */
  setFrozen(frozen: boolean): void {
    if (this.disposed) return;
    this.frozen = frozen;
  }

  isFrozen(): boolean {
    return this.frozen;
  }

  /**
   * Factory host actions are not capability-mapped: only the first-party
   * `factory.workspace` app may invoke them, and never while locked/disposed.
   */
  private canInvokeFactoryHandler(): boolean {
    return (
      !this.disposed &&
      !this.frozen &&
      this.opts.grantedApp.manifest.id === FACTORY_WORKSPACE_APP_ID
    );
  }

  /** Intent resolve/cancel is reserved for the first-party filesystem workspace mediator. */
  private canInvokeFilesystemMediator(): boolean {
    return (
      !this.disposed &&
      !this.frozen &&
      this.opts.grantedApp.manifest.id === FILESYSTEM_WORKSPACE_APP_ID
    );
  }

  /**
   * Starts the handshake timeout timer immediately upon iframe mount so apps that
   * never load or never signal handshake:ready still fail cleanly (T19).
   */
  armHandshakeTimeout(): void {
    if (this.disposed || this.handshakeCompleted || this.handshakeTimer !== null) return;
    const timeoutMs = this.opts.handshakeTimeoutMs ?? RPC_DEFAULT_TIMEOUT_MS;
    this.handshakeTimer = setTimeout(() => {
      if (!this.handshakeCompleted && !this.disposed) {
        this.dispose();
        this.opts.handlers.onHandshakeFailed(
          'TIMEOUT',
          `应用在 ${Math.round(timeoutMs / 1000)} 秒内未完成 SDK 握手`
        );
      }
    }, timeoutMs);
  }

  hasInitiatedHandshake(): boolean {
    return this.handshakeInitiated;
  }

  /**
   * Starts handshake with the mounted iframe Window using exact targetOrigin.
   */
  initiateHandshake(targetWindow: {
    postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
  }): MessagePort {
    if (this.disposed) {
      throw new Error('Cannot initiate handshake on disposed HostRpcBridge');
    }
    if (this.channel) {
      throw new Error('Handshake already initiated for this mount');
    }

    if (!this.opts.grantedApp.manifest.allowedOrigins.includes(this.targetOrigin)) {
      throw new Error(`Target origin "${this.targetOrigin}" is not in manifest.allowedOrigins`);
    }

    this.handshakeInitiated = true;
    const channel = new MessageChannel();
    this.channel = channel;
    channel.port1.onmessage = (event: MessageEvent) => {
      void this.handlePortMessage(event.data);
    };
    channel.port1.start?.();

    this.armHandshakeTimeout();

    targetWindow.postMessage(
      {
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'handshake:init',
        nonce: this.nonce,
        sdkVersion: RPC_VERSION,
      },
      this.targetOrigin,
      [channel.port2]
    );

    return channel.port2;
  }

  /**
   * Direct attachment helper for pure unit/adversarial tests (Node MessageChannel without iframe).
   */
  attachPortForTesting(port1: MessagePort): void {
    this.channel = { port1, port2: port1 } as unknown as MessageChannel;
    port1.onmessage = (event: MessageEvent) => {
      void this.handlePortMessage(event.data);
    };
    port1.start?.();
  }

  /**
   * Validates any stray window-level postMessage from iframe:
   * Host rejects all non-handshake or forged origin/source window messages (T14).
   */
  validateWindowMessageSource(
    eventSource: unknown,
    expectedSource: unknown,
    eventOrigin: string
  ): boolean {
    if (this.disposed) return false;
    if (eventSource !== expectedSource) return false;
    return this.opts.grantedApp.manifest.allowedOrigins.includes(eventOrigin);
  }

  sendEvent(event: RpcEventName, payload: unknown): void {
    if (this.disposed || this.frozen || !this.channel) return;
    if (event === 'navigation.openRoute') {
      const route = (payload as { route?: string })?.route;
      if (!route || !SafeRelativeRouteSchema.safeParse(route).success) return;
      if (!this.handshakeCompleted || !this.readyReceived) {
        // Bounded queue max 5 routes prior to ready (plan.md §7.5)
        if (this.queuedRoutes.length >= 5) this.queuedRoutes.shift();
        this.queuedRoutes.push(route);
        return;
      }
    }
    if (!this.handshakeCompleted) return;
    try {
      this.channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'event',
        event,
        payload,
      });
    } catch {
      // Ignore posting to closed port
    }
  }

  isHandshakeComplete(): boolean {
    return this.handshakeCompleted && !this.disposed;
  }

  isDisposed(): boolean {
    return this.disposed;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.intentSessions.clear();
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    this.queuedRoutes.length = 0;
    if (this.channel) {
      this.channel.port1.onmessage = null;
      try {
        this.channel.port1.close();
      } catch {
        // Ignore
      }
      this.channel = null;
    }
  }

  private replyOk(requestId: string, result?: unknown): void {
    if (this.disposed || !this.channel) return;
    this.channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'response',
      requestId,
      ok: true,
      result,
    });
  }

  private replyError(requestId: string, code: RpcErrorCode, message: string): void {
    if (this.disposed || !this.channel) return;
    this.channel.port1.postMessage({
      protocol: RPC_PROTOCOL,
      version: RPC_VERSION,
      kind: 'response',
      requestId,
      ok: false,
      error: { code, message },
    });
  }

  private checkRateLimit(): boolean {
    const now = Date.now();
    const cutoff = now - 10_000;
    while (this.requestTimestamps.length > 0 && this.requestTimestamps[0]! < cutoff) {
      this.requestTimestamps.shift();
    }
    if (this.requestTimestamps.length >= this.maxReqPer10s) {
      return false;
    }
    this.requestTimestamps.push(now);
    return true;
  }

  private async handlePortMessage(raw: unknown): Promise<void> {
    if (this.disposed || !raw || typeof raw !== 'object') return;

    const rawObj = raw as {
      kind?: string;
      requestId?: string;
      version?: number;
      protocol?: string;
    };

    // 1. Handshake acknowledgment phase
    if (rawObj.kind === 'handshake:ack') {
      if (this.handshakeCompleted) {
        // Reject duplicate handshakes silently & revoke compromised channel
        return;
      }
      const ackParsed = RpcHandshakeAckSchema.safeParse(raw);
      if (!ackParsed.success || ackParsed.data.nonce !== this.nonce) {
        this.dispose();
        this.opts.handlers.onHandshakeFailed('UNAUTHORIZED', '无效的握手凭证（nonce/协议不匹配）');
        return;
      }
      if (!ackParsed.data.ok) {
        this.dispose();
        this.opts.handlers.onHandshakeFailed(
          ackParsed.data.error?.code ?? 'UNSUPPORTED_VERSION',
          ackParsed.data.error?.message ?? 'SDK 握手被应用拒绝'
        );
        return;
      }
      this.handshakeCompleted = true;
      if (this.handshakeTimer !== null) {
        clearTimeout(this.handshakeTimer);
        this.handshakeTimer = null;
      }
      return;
    }

    // 2. Reject any request arriving while session is locked (P0-04)
    if (this.frozen) {
      if (typeof rawObj.requestId === 'string') {
        this.replyError(rawObj.requestId, 'UNAUTHORIZED', 'Session is locked; RPC is temporarily frozen');
      }
      return;
    }

    // 2b. Reject any request arriving before valid handshake completes
    if (!this.handshakeCompleted) {
      if (typeof rawObj.requestId === 'string') {
        this.replyError(rawObj.requestId, 'UNAUTHORIZED', 'RPC handshake not completed');
      }
      return;
    }

    // 3. Enforce max message size (64 KiB)
    if (estimateBytes(raw) > RPC_MAX_MESSAGE_BYTES) {
      if (typeof rawObj.requestId === 'string') {
        this.replyError(
          rawObj.requestId,
          'PAYLOAD_TOO_LARGE',
          `RPC payload exceeds ${RPC_MAX_MESSAGE_BYTES} bytes`
        );
      }
      return;
    }

    // 4. Reject unsupported protocol version explicitly
    if (rawObj.protocol === RPC_PROTOCOL && rawObj.version !== RPC_VERSION) {
      if (typeof rawObj.requestId === 'string') {
        this.replyError(
          rawObj.requestId,
          'UNSUPPORTED_VERSION',
          `Protocol version ${String(rawObj.version)} is not supported`
        );
      }
      return;
    }

    // 5. Strict request envelope validation
    const reqParsed = RpcRequestEnvelopeSchema.safeParse(raw);
    if (!reqParsed.success) {
      if (typeof rawObj.requestId === 'string') {
        this.replyError(rawObj.requestId, 'INVALID_ARGUMENT', 'Malformed RPC request envelope');
      }
      return;
    }

    const { requestId, method, payload } = reqParsed.data;

    // 6. Rate limiting
    if (!this.checkRateLimit()) {
      this.replyError(requestId, 'RATE_LIMITED', 'Too many RPC requests from app window');
      return;
    }

    // 7. Capability check (default deny)
    const requiredCap = METHOD_REQUIRED_CAPABILITY[method];
    if (requiredCap && !this.grantedCaps.has(requiredCap)) {
      this.replyError(
        requestId,
        'CAPABILITY_DENIED',
        `Capability "${requiredCap}" is not granted to app "${this.opts.grantedApp.manifest.id}"`
      );
      return;
    }

    // 8. Dispatch strictly bound to this bridge's own window/instance (never accepts client-chosen windowId/userId)
    try {
      switch (method) {
        case 'app.ready': {
          this.readyReceived = true;
          this.opts.handlers.onReady();
          this.replyOk(requestId, { ok: true });
          // Flush any queued deep-link routes
          while (this.queuedRoutes.length > 0 && !this.disposed) {
            const nextRoute = this.queuedRoutes.shift()!;
            this.sendEvent('navigation.openRoute', { route: nextRoute });
          }
          return;
        }

        case 'app.getBootInfo': {
          const theme = this.opts.handlers.getTheme();
          const boot: BootInfo = BootInfoSchema.parse({
            appId: this.opts.grantedApp.manifest.id,
            instanceId: this.opts.instanceId,
            sdkProtocolVersion: RPC_VERSION,
            capabilities: Array.from(this.grantedCaps),
            initialRoute: this.opts.handlers.getCurrentRoute(),
            theme: theme.resolvedTheme,
            reducedMotion: theme.reducedMotion,
            locale: 'zh-CN',
          });
          this.replyOk(requestId, boot);
          return;
        }

        case 'window.setTitle': {
          const parsed = SetTitlePayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid window title');
            return;
          }
          this.opts.handlers.onSetTitle(parsed.data.title);
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'window.requestClose': {
          this.opts.handlers.onRequestClose();
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'window.minimize': {
          this.opts.handlers.onMinimize();
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'window.focus': {
          this.opts.handlers.onFocus();
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'window.setDirty': {
          const parsed = SetDirtyPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid dirty state payload');
            return;
          }
          this.opts.handlers.onSetDirty(parsed.data.dirty);
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'theme.get': {
          this.replyOk(requestId, this.opts.handlers.getTheme());
          return;
        }

        case 'notification.create': {
          const parsed = SdkNotificationPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid notification payload');
            return;
          }
          const created = await this.opts.handlers.onCreateNotification(parsed.data);
          // Guard against stale async completion after dispose/reload/lock/logout (P0-04)
          if (this.disposed || this.frozen) return;
          this.replyOk(requestId, created);
          return;
        }

        case 'context.publish': {
          const parsed = WorkspaceContextRefSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid context payload');
            return;
          }
          this.opts.handlers.onPublishContext(parsed.data);
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'session.getUserSummary': {
          const user = this.opts.handlers.getUserSummary();
          if (!user) {
            this.replyError(requestId, 'UNAUTHORIZED', 'No active session');
            return;
          }
          this.replyOk(requestId, user);
          return;
        }

        case 'session.getLaunchTicket': {
          if (!this.opts.handlers.getLaunchTicket) {
            this.replyError(requestId, 'NOT_SUPPORTED', 'Launch ticket exchange is not configured');
            return;
          }
          const ticket = await this.opts.handlers.getLaunchTicket();
          if (this.disposed || this.frozen) return;
          this.replyOk(requestId, ticket);
          return;
        }

        case 'spotlight.setCommands': {
          const parsed = SetSpotlightCommandsPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid spotlight commands payload');
            return;
          }
          this.opts.handlers.onSetSpotlightCommands?.(parsed.data.commands);
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'spotlight.open': {
          this.opts.handlers.onOpenSpotlight?.();
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'factory.refreshCatalog': {
          if (!this.canInvokeFactoryHandler()) {
            this.replyError(
              requestId,
              'UNAUTHORIZED',
              'Catalog refresh is reserved for the App Factory workspace app'
            );
            return;
          }
          if (!this.opts.handlers.onFactoryRefreshCatalog) {
            this.replyError(requestId, 'NOT_SUPPORTED', 'Catalog refresh is not configured');
            return;
          }
          try {
            await this.opts.handlers.onFactoryRefreshCatalog();
          } catch {
            // Stale window generation / revoked session: never disclose internals.
            this.replyError(requestId, 'UNAUTHORIZED', 'Catalog refresh is not available');
            return;
          }
          if (this.disposed || this.frozen) return;
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'factory.openPreview': {
          if (!this.canInvokeFactoryHandler()) {
            this.replyError(
              requestId,
              'UNAUTHORIZED',
              'Preview opening is reserved for the App Factory workspace app'
            );
            return;
          }
          if (!this.opts.handlers.onFactoryOpenPreview) {
            this.replyError(requestId, 'NOT_SUPPORTED', 'Preview opening is not configured');
            return;
          }
          const parsed = FactoryPreviewOpenPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid preview identifier');
            return;
          }
          try {
            await this.opts.handlers.onFactoryOpenPreview(parsed.data);
          } catch {
            this.replyError(requestId, 'UNAUTHORIZED', 'Preview is not available');
            return;
          }
          if (this.disposed || this.frozen) return;
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'resource.pick': {
          const parsed = ResourcePickPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid resource.pick payload');
            return;
          }
          if (this.intentSessions.has(parsed.data.intentSessionId)) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Intent session already in use');
            return;
          }
          this.intentSessions.set(parsed.data.intentSessionId, {
            requestId,
            method,
            createdAt: Date.now(),
          });
          try {
            if (!this.opts.handlers.onResourcePick) {
              this.replyError(requestId, 'NOT_SUPPORTED', 'resource.pick host mediation is not configured');
              return;
            }
            const result = await this.opts.handlers.onResourcePick({
              ...parsed.data,
              requestId,
            });
            const checked = ResourcePickResultSchema.safeParse(result);
            if (!checked.success) {
              this.replyError(requestId, 'INTERNAL', 'Invalid resource.pick result');
              return;
            }
            // Ensure no path-like fields leaked: ResourceRef schema only.
            if (this.disposed || this.frozen) return;
            this.replyOk(requestId, checked.data);
          } catch (err) {
            if (this.disposed || this.frozen) {
              this.replyError(requestId, 'UNAUTHORIZED', 'Intent cancelled due to session lock');
              return;
            }
            const message = err instanceof Error ? err.message : 'resource.pick failed';
            if (/cancelled|APP_UNAUTHORIZED|not in catalog|not configured/i.test(message)) {
              this.replyError(requestId, 'UNAUTHORIZED', message);
              return;
            }
            this.replyError(requestId, 'INTERNAL', 'Host failed to process resource.pick');
          } finally {
            this.intentSessions.delete(parsed.data.intentSessionId);
          }
          return;
        }

        case 'resource.intent.resolve': {
          if (!this.canInvokeFilesystemMediator()) {
            this.replyError(
              requestId,
              'UNAUTHORIZED',
              'Intent resolve is reserved for filesystem.workspace'
            );
            return;
          }
          const parsed = ResourceIntentResolvePayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid resource.intent.resolve payload');
            return;
          }
          const ok = resolveResourcePick(parsed.data);
          if (!ok) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'No matching pending Intent Session');
            return;
          }
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'resource.intent.cancel': {
          if (!this.canInvokeFilesystemMediator()) {
            this.replyError(
              requestId,
              'UNAUTHORIZED',
              'Intent cancel is reserved for filesystem.workspace'
            );
            return;
          }
          const parsed = ResourceIntentCancelPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid resource.intent.cancel payload');
            return;
          }
          const ok = cancelResourcePick(
            parsed.data.intentSessionId,
            parsed.data.requestId,
            parsed.data.reason ?? 'Intent cancelled by picker'
          );
          if (!ok) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'No matching pending Intent Session');
            return;
          }
          this.replyOk(requestId, { ok: true });
          return;
        }

        case 'resource.saveAs': {
          const parsed = ResourceSaveAsPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid resource.saveAs payload');
            return;
          }
          this.intentSessions.set(parsed.data.intentSessionId, { requestId, method, createdAt: Date.now() });
          try {
            if (!this.opts.handlers.onResourceSaveAs) {
              this.replyError(requestId, 'NOT_SUPPORTED', 'resource.saveAs is not configured');
              return;
            }
            const result = await this.opts.handlers.onResourceSaveAs({ ...parsed.data, requestId });
            if (this.disposed || this.frozen) return;
            this.replyOk(requestId, result);
          } finally {
            this.intentSessions.delete(parsed.data.intentSessionId);
          }
          return;
        }

        case 'resource.preview':
        case 'resource.open':
        case 'resource.reveal': {
          const schema =
            method === 'resource.preview'
              ? ResourcePreviewPayloadSchema
              : method === 'resource.open'
                ? ResourceOpenPayloadSchema
                : ResourceRevealPayloadSchema;
          const parsed = schema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', `Invalid ${method} payload`);
            return;
          }
          this.intentSessions.set(parsed.data.intentSessionId, { requestId, method, createdAt: Date.now() });
          try {
            const handler =
              method === 'resource.preview'
                ? this.opts.handlers.onResourcePreview
                : method === 'resource.open'
                  ? this.opts.handlers.onResourceOpen
                  : this.opts.handlers.onResourceReveal;
            if (!handler) {
              this.replyError(requestId, 'NOT_SUPPORTED', `${method} is not configured`);
              return;
            }
            await handler({ ...parsed.data, requestId });
            if (this.disposed || this.frozen) return;
            this.replyOk(requestId, { ok: true });
          } finally {
            this.intentSessions.delete(parsed.data.intentSessionId);
          }
          return;
        }

        case 'resource.addToShelf': {
          const parsed = ResourceAddToShelfPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid resource.addToShelf payload');
            return;
          }
          this.intentSessions.set(parsed.data.intentSessionId, { requestId, method, createdAt: Date.now() });
          try {
            if (!this.opts.handlers.onResourceAddToShelf) {
              this.replyError(requestId, 'NOT_SUPPORTED', 'resource.addToShelf is not configured');
              return;
            }
            await this.opts.handlers.onResourceAddToShelf({ ...parsed.data, requestId });
            if (this.disposed || this.frozen) return;
            this.replyOk(requestId, { ok: true });
          } finally {
            this.intentSessions.delete(parsed.data.intentSessionId);
          }
          return;
        }

        default: {
          this.replyError(requestId, 'NOT_SUPPORTED', `Method "${String(method)}" is not supported`);
        }
      }
    } catch {
      // Never leak internal error stack traces or tokens to iframe app
      this.replyError(requestId, 'INTERNAL', 'Host failed to process RPC request');
    }
  }
}
