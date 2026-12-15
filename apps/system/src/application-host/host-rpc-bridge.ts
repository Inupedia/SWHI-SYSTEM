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
  RpcPongMessageSchema,
  RpcRequestEnvelopeSchema,
  SafeRelativeRouteSchema,
  SdkNotificationPayloadSchema,
  SetDirtyPayloadSchema,
  SetSpotlightCommandsPayloadSchema,
  SetTitlePayloadSchema,
  SpotlightCommandResultPayloadSchema,
  SpotlightExecuteCommandEventSchema,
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
  type SpotlightCommandResultPayload,
  type SpotlightExecuteCommandEvent,
  type SpotlightExecutionErrorCode,
  type SpotlightRegisteredCommandItem,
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
  'session.getPermissions': 'session:summary',
  'spotlight.setCommands': 'navigation:receive',
  'spotlight.commandResult': 'navigation:receive',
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
  onSetSpotlightCommands?(commands: SpotlightRegisteredCommandItem[]): void;
  onOpenSpotlight?(): void;
  /** Called whenever the explicit bridge connection lifecycle state changes. */
  onConnectionStateChange?(state: HostBridgeConnectionState): void;
  /** Called when a liveness probe (initial or secondary confirmation) proves the document is alive. */
  onLivenessRecovered?(): void;
  /** Called when liveness confirmation fails or a second load confirms the bridge disconnected. */
  onConfirmedDisconnected?(): void;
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

export type HostBridgeConnectionState =
  | 'STARTING'
  | 'READY'
  | 'PROBING'
  | 'UNRESPONSIVE'
  | 'UNVERIFIED'
  | 'DISCONNECTED'
  | 'DISPOSED';

export const DEFAULT_INITIAL_PROBE_TIMEOUT_MS = 400;
export const DEFAULT_CONFIRM_PROBE_TIMEOUT_MS = 900;

export interface HostRpcBridgeOptions {
  grantedApp: GrantedApp;
  instanceId: string;
  windowId: string;
  generation?: number;
  sessionEpoch?: number;
  /** Initial lifecycle state: `'STARTING'` for cold start / fresh handshake, `'DISCONNECTED'` after confirmed lost document. */
  initialState?: 'STARTING' | 'DISCONNECTED';
  handlers: HostBridgeHandlers;
  handshakeTimeoutMs?: number;
  maxRequestsPer10s?: number;
}

let bridgeTokenSeq = 0;

function generateNonce(): string {
  const bytes = new Uint8Array(24);
  globalThis.crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

export interface InvokeSpotlightCommandOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type IframeLoadTransition =
  | 'mark_disconnected'
  | 'probe_liveness'
  | 'mark_unverified'
  | 'arm_timeout';

/**
 * Pure transition rule for `iframe.onLoad` against the active bridge generation:
 * - Already saw this bridge's document `load`, or bridge is in `DISPOSED` / `DISCONNECTED` /
 *   `PROBING` / `UNRESPONSIVE` / `UNVERIFIED` -> `'mark_disconnected'` immediately.
 * - First `onLoad` while `STARTING` (Order A: load before handshake completes) -> `'arm_timeout'`.
 * - First `onLoad` while `READY` with an SDK supporting liveness ping -> `'probe_liveness'`
 *   (two-phase bounded probe: `PROBING` ~400ms -> `UNRESPONSIVE` + secondary ~900ms -> `DISCONNECTED`).
 * - First `onLoad` while `READY` with a legacy SDK (no liveness ping) -> `'mark_unverified'`
 *   (keeps port & dynamic commands alive while avoiding silent false-success navigation).
 */
export function resolveIframeLoadTransition(input: {
  loadSeenForCurrentBridge: boolean;
  connectionState: HostBridgeConnectionState;
  supportsLivenessPing?: boolean;
}): IframeLoadTransition {
  if (
    input.loadSeenForCurrentBridge ||
    input.connectionState === 'DISPOSED' ||
    input.connectionState === 'DISCONNECTED' ||
    input.connectionState === 'PROBING' ||
    input.connectionState === 'UNRESPONSIVE' ||
    input.connectionState === 'UNVERIFIED'
  ) {
    return 'mark_disconnected';
  }
  if (input.connectionState === 'STARTING') {
    return 'arm_timeout';
  }
  return input.supportsLivenessPing ? 'probe_liveness' : 'mark_unverified';
}

export type HandshakeReadyAction = 'ignore_duplicate' | 'use_current' | 'rotate_bridge';

/**
 * Pure decision rule when `handshake:ready` arrives from an iframe window:
 * - Disposed, disconnected, or already-handshaked bridge -> `'rotate_bridge'` (document reloaded / recovered).
 * - In-flight bridge (init sent, ACK pending): ignore ONLY when both the current in-flight
 *   bridge and the incoming `handshake:ready` carry the exact same non-empty `clientConnectionId`;
 *   otherwise treat as a new document/connection and `'rotate_bridge'` so Doc 2 is never dropped.
 * - Fresh `STARTING` bridge (init not yet sent) -> `'use_current'`.
 */
export function resolveHandshakeReadyAction(input: {
  bridgeDisposed: boolean;
  handshakeComplete: boolean;
  handshakeInitiated: boolean;
  connectionState?: HostBridgeConnectionState;
  currentConnectionId?: string;
  incomingConnectionId?: string;
}): HandshakeReadyAction {
  if (
    input.bridgeDisposed ||
    input.handshakeComplete ||
    input.connectionState === 'DISCONNECTED' ||
    input.connectionState === 'DISPOSED'
  ) {
    return 'rotate_bridge';
  }
  if (input.handshakeInitiated) {
    if (
      input.currentConnectionId &&
      input.incomingConnectionId &&
      input.currentConnectionId === input.incomingConnectionId
    ) {
      return 'ignore_duplicate';
    }
    return 'rotate_bridge';
  }
  return 'use_current';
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
  /** Globally unique, non-reusable connection identity for this bridge mount/document generation. */
  readonly bridgeToken: string;
  readonly targetOrigin: string;
  readonly generation: number;
  readonly sessionEpoch: number;

  private readonly opts: HostRpcBridgeOptions;
  private readonly grantedCaps: Set<AppCapability>;
  private readonly maxReqPer10s: number;
  private readonly requestTimestamps: number[] = [];
  private readonly queuedRoutes: string[] = [];
  private readonly pendingSpotlightInvocations = new Map<
    string,
    {
      resolve: (result: SpotlightCommandResultPayload) => void;
      timer: ReturnType<typeof setTimeout>;
      cleanupAbort?: () => void;
    }
  >();
  private readonly pendingLivenessProbeIds = new Set<string>();

  private channel: MessageChannel | null = null;
  private connectionState: HostBridgeConnectionState;
  private clientConnectionId: string | undefined;
  private livenessPingSupported = false;
  private activeInitialProbePromise: Promise<HostBridgeConnectionState> | null = null;
  private resolveInitialProbe: ((state: HostBridgeConnectionState) => void) | null = null;
  private initialProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private confirmProbeTimer: ReturnType<typeof setTimeout> | null = null;
  private probeSeq = 0;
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
    bridgeTokenSeq += 1;
    this.bridgeToken = `bridge-${bridgeTokenSeq}-${this.nonce.slice(0, 8)}`;
    this.targetOrigin = new URL(options.grantedApp.manifest.entry).origin;
    this.generation = options.generation ?? 1;
    this.sessionEpoch = options.sessionEpoch ?? 0;
    this.connectionState = options.initialState ?? 'STARTING';
    this.grantedCaps = new Set(options.grantedApp.grantedCapabilities);
    this.maxReqPer10s = options.maxRequestsPer10s ?? 30;
  }

  private setConnectionState(next: HostBridgeConnectionState): void {
    if (this.connectionState === next || this.connectionState === 'DISPOSED') return;
    this.connectionState = next;
    this.opts.handlers.onConnectionStateChange?.(next);
  }

  getConnectionState(): HostBridgeConnectionState {
    return this.connectionState;
  }

  /**
   * Freezes/unfreezes the bridge when the desktop session is locked/unlocked (P0-04).
   * While frozen, incoming RPC requests immediately return UNAUTHORIZED without invoking
   * handlers, and outgoing host events are suppressed.
   * Note: settling pending Spotlight invocations only stops Host waiting; Host never assumes
   * an already-delivered message was rolled back inside the App.
   */
  setFrozen(frozen: boolean): void {
    if (this.disposed) return;
    this.frozen = frozen;
    if (frozen) {
      this.settlePendingSpotlightInvocations(
        'SESSION_LOCKED',
        '会话已锁屏，命令等待已中止（如应用已收到请求，请以应用内待确认状态为准）'
      );
    }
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

  getClientConnectionId(): string | undefined {
    return this.clientConnectionId;
  }

  supportsLivenessPing(): boolean {
    return this.livenessPingSupported;
  }

  isProbingLiveness(): boolean {
    return this.connectionState === 'PROBING';
  }

  private clearProbeTimersAndState(): void {
    if (this.initialProbeTimer !== null) {
      clearTimeout(this.initialProbeTimer);
      this.initialProbeTimer = null;
    }
    if (this.confirmProbeTimer !== null) {
      clearTimeout(this.confirmProbeTimer);
      this.confirmProbeTimer = null;
    }
    this.pendingLivenessProbeIds.clear();
  }

  private settleInitialProbeWaiters(state: HostBridgeConnectionState): void {
    const resolve = this.resolveInitialProbe;
    this.resolveInitialProbe = null;
    this.activeInitialProbePromise = null;
    resolve?.(state);
  }

  private sendLivenessPing(): string | null {
    if (this.disposed || !this.channel) return null;
    this.probeSeq += 1;
    const probeId = `probe-${this.generation}-${this.probeSeq}`;
    this.pendingLivenessProbeIds.add(probeId);
    try {
      this.channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'ping',
        probeId,
      });
      return probeId;
    } catch {
      this.pendingLivenessProbeIds.delete(probeId);
      return null;
    }
  }

  /**
   * Starts a two-phase bounded transport-level liveness probe after an unknown first `load`:
   * - Phase 1 (`PROBING`, default 400ms): sends ping #1 without destroying the port or clearing commands.
   *   If pong arrives, recovers `PROBING -> READY`.
   * - Phase 2 (`UNRESPONSIVE`, default +900ms, total ~1.3s): pauses delivery, keeps the existing port
   *   and pending ping #1 open for late same-generation `pong`, and sends secondary confirmation ping #2.
   *   If either late pong #1 or pong #2 arrives, recovers `UNRESPONSIVE -> READY` with zero data/command loss.
   * - If Phase 2 also expires with no pong, transitions `UNRESPONSIVE -> DISCONNECTED`, tears down the
   *   dead port, and notifies `onConfirmedDisconnected`.
   */
  startLivenessProbe(options?: {
    initialTimeoutMs?: number;
    confirmTimeoutMs?: number;
  }): Promise<HostBridgeConnectionState> {
    if (
      this.disposed ||
      !this.handshakeCompleted ||
      !this.channel ||
      this.connectionState === 'DISCONNECTED'
    ) {
      return Promise.resolve(this.connectionState);
    }
    if (this.activeInitialProbePromise) {
      return this.activeInitialProbePromise;
    }
    if (this.connectionState !== 'READY') {
      return Promise.resolve(this.connectionState);
    }

    const initialTimeoutMs = options?.initialTimeoutMs ?? DEFAULT_INITIAL_PROBE_TIMEOUT_MS;
    const confirmTimeoutMs = options?.confirmTimeoutMs ?? DEFAULT_CONFIRM_PROBE_TIMEOUT_MS;

    this.setConnectionState('PROBING');

    const promise = new Promise<HostBridgeConnectionState>((resolve) => {
      this.resolveInitialProbe = resolve;
    });
    this.activeInitialProbePromise = promise;

    const firstProbeId = this.sendLivenessPing();
    if (!firstProbeId) {
      this.markDisconnected();
      return promise;
    }

    this.initialProbeTimer = setTimeout(() => {
      this.initialProbeTimer = null;
      if (this.disposed || this.connectionState !== 'PROBING') return;

      // Phase 1 expired -> enter UNRESPONSIVE (keep old port & ping #1 alive for late same-gen pong!)
      this.setConnectionState('UNRESPONSIVE');
      this.settleInitialProbeWaiters('UNRESPONSIVE');

      // Send bounded secondary confirmation ping #2
      const secondProbeId = this.sendLivenessPing();
      if (!secondProbeId) {
        this.markDisconnected();
        return;
      }

      this.confirmProbeTimer = setTimeout(() => {
        this.confirmProbeTimer = null;
        if (this.disposed || this.connectionState !== 'UNRESPONSIVE') return;
        this.markDisconnected();
      }, confirmTimeoutMs);
    }, initialTimeoutMs);

    return promise;
  }

  /**
   * Awaits settlement of an active Phase-1 `PROBING` window (max ~400ms), honoring AbortSignal.
   * Resolves immediately with the current state when not in `PROBING`.
   */
  waitForProbeSettlement(options?: { signal?: AbortSignal }): Promise<HostBridgeConnectionState> {
    if (this.connectionState !== 'PROBING' || !this.activeInitialProbePromise) {
      return Promise.resolve(this.connectionState);
    }
    const signal = options?.signal;
    if (signal?.aborted) {
      return Promise.resolve(this.connectionState);
    }
    if (!signal) {
      return this.activeInitialProbePromise.then(() => this.connectionState);
    }
    return new Promise<HostBridgeConnectionState>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        signal.removeEventListener('abort', onAbort);
        resolve(this.connectionState);
      };
      const onAbort = () => {
        finish();
      };
      signal.addEventListener('abort', onAbort, { once: true });
      void this.activeInitialProbePromise!.then(finish);
    });
  }

  /**
   * Marks a legacy SDK bridge (`!supportsLivenessPing`) as `UNVERIFIED` after an unknown first `load`:
   * preserves the existing port and dynamic commands without silently assuming delivery succeeded.
   * Any subsequent valid RPC over the port promotes `UNVERIFIED -> READY`.
   */
  markUnverified(): void {
    if (this.disposed || this.connectionState !== 'READY') return;
    this.setConnectionState('UNVERIFIED');
  }

  /**
   * Confirms that this bridge's document/channel is dead: closes the MessagePort, clears queued routes,
   * settles pending invocations, transitions to `DISCONNECTED`, and notifies `onConfirmedDisconnected`.
   */
  markDisconnected(): void {
    if (this.disposed || this.connectionState === 'DISCONNECTED') return;
    this.clearProbeTimersAndState();
    this.settlePendingSpotlightInvocations(
      'INSTANCE_CLOSED',
      '应用页面已重新加载或连接已断开，命令等待已中止'
    );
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
    this.setConnectionState('DISCONNECTED');
    this.settleInitialProbeWaiters('DISCONNECTED');
    this.opts.handlers.onConfirmedDisconnected?.();
  }

  /**
   * Starts handshake with the mounted iframe Window using exact targetOrigin.
   */
  initiateHandshake(
    targetWindow: {
      postMessage(message: unknown, targetOrigin: string, transfer?: Transferable[]): void;
    },
    clientConnectionId?: string
  ): MessagePort {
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
    this.clientConnectionId = clientConnectionId;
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
        ...(clientConnectionId ? { clientConnectionId } : {}),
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

  sendEvent(
    event: RpcEventName,
    payload: unknown,
    options?: { allowUnverified?: boolean }
  ): boolean {
    if (this.disposed || this.frozen) return false;
    if (event === 'navigation.openRoute') {
      const route = (payload as { route?: string })?.route;
      if (!route || !SafeRelativeRouteSchema.safeParse(route).success) return false;
      if (this.connectionState === 'STARTING') {
        // Queue deep-link routes during cold start (even before MessageChannel handshake completes)
        // so late-initializing SDKs receive the latest target route on app.ready without remounting.
        if (this.queuedRoutes[this.queuedRoutes.length - 1] !== route) {
          if (this.queuedRoutes.length >= 5) this.queuedRoutes.shift();
          this.queuedRoutes.push(route);
        }
        return true;
      }
      if (this.connectionState === 'UNVERIFIED') {
        if (!options?.allowUnverified || !this.channel || !this.handshakeCompleted) {
          return false;
        }
      } else if (this.connectionState !== 'READY') {
        return false;
      }
      if (!this.readyReceived) {
        if (this.queuedRoutes[this.queuedRoutes.length - 1] !== route) {
          if (this.queuedRoutes.length >= 5) this.queuedRoutes.shift();
          this.queuedRoutes.push(route);
        }
        return true;
      }
    } else if (
      this.connectionState === 'DISCONNECTED' ||
      this.connectionState === 'DISPOSED' ||
      this.connectionState === 'STARTING'
    ) {
      return false;
    }

    if (!this.handshakeCompleted || !this.channel) return false;
    try {
      this.channel.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'event',
        event,
        payload,
      });
      return true;
    } catch {
      // Ignore posting to closed port
      return false;
    }
  }

  /**
   * Synchronously validates bridge readiness and delivers a dynamic Spotlight command over the
   * authenticated MessagePort, then awaits its structured confirmation receipt.
   *
   * IMPORTANT: This method NEVER awaits a liveness probe or retries asynchronously before posting.
   * All async connection confirmation MUST occur in `command-dispatcher.ts` BEFORE final Core
   * validation so live command revocation / target / permission checks run synchronously right
   * before `postMessage`.
   */
  invokeSpotlightCommand(
    invocation: SpotlightExecuteCommandEvent,
    timeoutOrOptions: number | InvokeSpotlightCommandOptions = 5_000
  ): Promise<SpotlightCommandResultPayload> {
    const timeoutMs =
      typeof timeoutOrOptions === 'number' ? timeoutOrOptions : (timeoutOrOptions.timeoutMs ?? 5_000);
    const signal = typeof timeoutOrOptions === 'number' ? undefined : timeoutOrOptions.signal;

    const parsed = SpotlightExecuteCommandEventSchema.safeParse(invocation);
    if (!parsed.success) {
      return Promise.resolve({
        invocationId: invocation.invocationId,
        status: 'rejected',
        code: 'INVALID_INPUT',
        message: '命令调用载荷无效，已阻止执行',
      });
    }
    if (signal?.aborted) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'REJECTED',
        message: '命令调用已取消',
      });
    }
    if (
      this.disposed ||
      this.connectionState === 'DISPOSED' ||
      this.connectionState === 'DISCONNECTED'
    ) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_CLOSED',
        message: '应用连接已关闭，动态命令已失效',
      });
    }
    if (this.frozen) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'SESSION_LOCKED',
        message: '会话已锁定，无法执行应用命令',
      });
    }
    if (this.connectionState !== 'READY') {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_UNAVAILABLE',
        message:
          this.connectionState === 'UNRESPONSIVE' || this.connectionState === 'PROBING'
            ? '应用连接正在核验或响应缓慢，请稍后重试'
            : '应用尚未就绪或连接待核实，无法接收 Spotlight 命令',
      });
    }
    if (!this.handshakeCompleted || !this.readyReceived || !this.channel) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_UNAVAILABLE',
        message: '应用尚未就绪，无法接收 Spotlight 命令',
      });
    }
    if (!this.grantedCaps.has('navigation:receive')) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'CAPABILITY_DENIED',
        message: '应用缺少 Spotlight 命令执行权限',
      });
    }

    const { invocationId } = parsed.data;
    return new Promise<SpotlightCommandResultPayload>((resolve) => {
      const cleanup = () => {
        const entry = this.pendingSpotlightInvocations.get(invocationId);
        if (!entry) return null;
        clearTimeout(entry.timer);
        entry.cleanupAbort?.();
        this.pendingSpotlightInvocations.delete(invocationId);
        return entry;
      };

      const onAbort = () => {
        const entry = cleanup();
        if (!entry) return;
        this.sendEvent('spotlight.cancelCommand', { invocationId, reason: 'aborted' });
        entry.resolve({
          invocationId,
          status: 'rejected',
          code: 'REJECTED',
          message: '命令等待已取消（如应用已收到请求，请以应用内待确认状态为准）',
        });
      };

      let cleanupAbort: (() => void) | undefined;
      if (signal) {
        signal.addEventListener('abort', onAbort, { once: true });
        cleanupAbort = () => signal.removeEventListener('abort', onAbort);
      }

      const timer = setTimeout(() => {
        const entry = cleanup();
        if (!entry) return;
        this.sendEvent('spotlight.cancelCommand', { invocationId, reason: 'timeout' });
        entry.resolve({
          invocationId,
          status: 'rejected',
          code: 'TIMEOUT',
          message: '应用未及时响应 Spotlight 命令确认，已停止等待（请以应用内待确认状态为准）',
        });
      }, timeoutMs);

      this.pendingSpotlightInvocations.set(invocationId, { resolve, timer, cleanupAbort });
      this.sendEvent('spotlight.executeCommand', parsed.data);
    });
  }

  private settlePendingSpotlightInvocations(
    code: SpotlightExecutionErrorCode,
    message: string
  ): void {
    for (const [invocationId, entry] of this.pendingSpotlightInvocations.entries()) {
      clearTimeout(entry.timer);
      entry.cleanupAbort?.();
      entry.resolve({
        invocationId,
        status: 'rejected',
        code,
        message,
      });
    }
    this.pendingSpotlightInvocations.clear();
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
    this.clearProbeTimersAndState();
    this.settlePendingSpotlightInvocations(
      'INSTANCE_CLOSED',
      '应用连接已关闭，命令等待已中止（如应用已收到请求，请以应用内状态为准）'
    );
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
    const prevState = this.connectionState;
    this.connectionState = 'DISPOSED';
    this.settleInitialProbeWaiters('DISPOSED');
    if (prevState !== 'DISPOSED') {
      this.opts.handlers.onConnectionStateChange?.('DISPOSED');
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
      this.livenessPingSupported = ackParsed.data.supportsLivenessPing === true;
      if (this.handshakeTimer !== null) {
        clearTimeout(this.handshakeTimer);
        this.handshakeTimer = null;
      }
      this.setConnectionState('READY');
      return;
    }

    // 1b. Transport-level liveness pong (only resolves same-generation Host-initiated probeIds; zero business side effects)
    if (rawObj.kind === 'pong') {
      const pongParsed = RpcPongMessageSchema.safeParse(raw);
      if (
        pongParsed.success &&
        this.pendingLivenessProbeIds.has(pongParsed.data.probeId) &&
        (this.connectionState === 'PROBING' || this.connectionState === 'UNRESPONSIVE')
      ) {
        this.clearProbeTimersAndState();
        this.setConnectionState('READY');
        this.settleInitialProbeWaiters('READY');
        this.opts.handlers.onLivenessRecovered?.();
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

    // Any valid authenticated RPC over the live port from a legacy UNVERIFIED bridge
    // proves the original document is still alive -> promote UNVERIFIED -> READY.
    if (this.connectionState === 'UNVERIFIED') {
      this.setConnectionState('READY');
    }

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

        case 'session.getPermissions': {
          this.replyOk(requestId, this.opts.grantedApp.grantedPermissions ?? []);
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

        case 'spotlight.commandResult': {
          const parsed = SpotlightCommandResultPayloadSchema.safeParse(payload);
          if (!parsed.success) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid spotlight command result payload');
            return;
          }
          const pending = this.pendingSpotlightInvocations.get(parsed.data.invocationId);
          if (!pending) {
            this.replyError(requestId, 'INVALID_ARGUMENT', 'Unknown or expired spotlight invocation');
            return;
          }
          clearTimeout(pending.timer);
          pending.cleanupAbort?.();
          this.pendingSpotlightInvocations.delete(parsed.data.invocationId);
          pending.resolve(parsed.data);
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
