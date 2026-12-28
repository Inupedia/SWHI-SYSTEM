import {
  RPC_DEFAULT_TIMEOUT_MS,
  RPC_PROTOCOL,
  RPC_VERSION,
  RpcPongMessageSchema,
  type AppCapability,
  type AiClientToolResultPayload,
  type AiExecuteClientToolEvent,
  type RpcErrorCode,
  type RpcEventName,
  type SpotlightCommandResultPayload,
  type SpotlightExecuteCommandEvent,
} from '@swhi/system-contracts';
import { FILES_WORKSPACE_APP_ID } from './files-intent-router';
import {
  closeChannelPort,
  consumeRpcRateWindow,
  generateNonce,
  resolveOutboundEventDecision,
  validateHandshakeAckFrame,
  validateRpcRequestFrame,
} from './host-rpc-frame';
import { LivenessProbeController, type LivenessProbeHostAdapter } from './host-rpc-liveness';
import {
  defaultHostRpcRegistry,
  type HostRpcDispatchContext,
  type HostRpcMethodRegistry,
} from './host-rpc-registry';
import { SpotlightInvocationTracker } from './host-rpc-spotlight';
import { ClientAiToolInvocationTracker } from './host-rpc-ai-tools';
import type {
  HostBridgeConnectionState,
  HostRpcBridgeOptions,
  InvokeSpotlightCommandOptions,
} from './host-rpc-types';

export {
  DEFAULT_CONFIRM_PROBE_TIMEOUT_MS,
  DEFAULT_INITIAL_PROBE_TIMEOUT_MS,
  resolveHandshakeReadyAction,
  resolveIframeLoadTransition,
  type HandshakeReadyAction,
  type HostBridgeConnectionState,
  type HostBridgeHandlers,
  type HostRpcBridgeOptions,
  type IframeLoadTransition,
  type InvokeSpotlightCommandOptions,
} from './host-rpc-types';

const FACTORY_WORKSPACE_APP_ID = 'factory.workspace';

let bridgeTokenSeq = 0;

  /**
   * Security-enforcing Host RPC transport (ADR-004, ADR-006): nonce + MessageChannel,
   * exact targetOrigin, single handshake, capability intersection, 64 KiB cap & rate limit.
   * Domain handlers live in `HostRpcMethodRegistry`.
   */
export class HostRpcBridge {
  readonly nonce: string;
  /** Globally unique, non-reusable connection identity for this bridge mount/document generation. */
  readonly bridgeToken: string;
  readonly targetOrigin: string;
  readonly generation: number;
  readonly sessionEpoch: number;

  private readonly opts: HostRpcBridgeOptions;
  private readonly registry: HostRpcMethodRegistry;
  private readonly grantedCaps: Set<AppCapability>;
  private readonly maxReqPer10s: number;
  private readonly requestTimestamps: number[] = [];
  private readonly queuedRoutes: string[] = [];
  private readonly spotlightTracker = new SpotlightInvocationTracker();
  private readonly clientAiToolTracker = new ClientAiToolInvocationTracker();
  private readonly livenessController = new LivenessProbeController();
  private readonly livenessHostAdapter: LivenessProbeHostAdapter;

  private channel: MessageChannel | null = null;
  private connectionState: HostBridgeConnectionState;
  private clientConnectionId: string | undefined;
  private livenessPingSupported = false;
  private handshakeInitiated = false;
  private handshakeCompleted = false;
  private readyReceived = false;
  private frozen = false;
  private disposed = false;
  private handshakeTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    options: HostRpcBridgeOptions,
    registry: HostRpcMethodRegistry = defaultHostRpcRegistry
  ) {
    this.opts = options;
    this.registry = registry;
    this.nonce = generateNonce();
    bridgeTokenSeq += 1;
    this.bridgeToken = `bridge-${bridgeTokenSeq}-${this.nonce.slice(0, 8)}`;
    this.targetOrigin = new URL(options.grantedApp.manifest.entry).origin;
    this.generation = options.generation ?? 1;
    this.sessionEpoch = options.sessionEpoch ?? 0;
    this.connectionState = options.initialState ?? 'STARTING';
    this.grantedCaps = new Set(options.grantedApp.grantedCapabilities);
    this.maxReqPer10s = options.maxRequestsPer10s ?? 30;
    this.livenessHostAdapter = {
      generation: this.generation,
      isDisposed: () => this.disposed,
      isHandshakeCompleted: () => this.handshakeCompleted && Boolean(this.channel),
      getConnectionState: () => this.connectionState,
      setConnectionState: (next) => this.setConnectionState(next),
      postPingMessage: (msg) => {
        if (this.disposed || !this.channel) return false;
        try {
          this.channel.port1.postMessage(msg);
          return true;
        } catch {
          return false;
        }
      },
      markDisconnected: () => this.markDisconnected(),
      onLivenessRecovered: () => this.opts.handlers.onLivenessRecovered?.(),
    };
  }

  private setConnectionState(next: HostBridgeConnectionState): void {
    if (this.connectionState === next || this.connectionState === 'DISPOSED') return;
    this.connectionState = next;
    this.opts.handlers.onConnectionStateChange?.(next);
  }

  getConnectionState(): HostBridgeConnectionState { return this.connectionState; }
  isFrozen(): boolean { return this.frozen; }
  hasInitiatedHandshake(): boolean { return this.handshakeInitiated; }
  getClientConnectionId(): string | undefined { return this.clientConnectionId; }
  supportsLivenessPing(): boolean { return this.livenessPingSupported; }
  isProbingLiveness(): boolean { return this.connectionState === 'PROBING'; }
  isHandshakeComplete(): boolean { return this.handshakeCompleted && !this.disposed; }
  isDisposed(): boolean { return this.disposed; }

  /** Freezes/unfreezes the bridge when the desktop session is locked/unlocked (P0-04). */
  setFrozen(frozen: boolean): void {
    if (this.disposed) return;
    if (frozen && !this.frozen) this.sendEvent('clipboard.dragStateChanged', { active: false });
    this.frozen = frozen;
    if (frozen) {
      this.spotlightTracker.settleAll('SESSION_LOCKED', '会话已锁屏，命令等待已中止（如应用已收到请求，请以应用内待确认状态为准）');
    } else {
      this.sendEvent('clipboard.dragStateChanged', { active: false });
    }
  }

  private canInvokeFactoryHandler(): boolean {
    return !this.disposed && !this.frozen && this.opts.grantedApp.manifest.id === FACTORY_WORKSPACE_APP_ID;
  }

  private canInvokeFilesBrokerHandler(): boolean {
    return !this.disposed && !this.frozen && this.opts.grantedApp.manifest.id === FILES_WORKSPACE_APP_ID;
  }

  isClientAiToolReady(): boolean {
    return !this.disposed && !this.frozen && this.connectionState === 'READY' && this.handshakeCompleted && this.readyReceived && Boolean(this.channel);
  }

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

  startLivenessProbe(options?: {
    initialTimeoutMs?: number;
    confirmTimeoutMs?: number;
  }): Promise<HostBridgeConnectionState> {
    return this.livenessController.start(this.livenessHostAdapter, options);
  }

  waitForProbeSettlement(options?: { signal?: AbortSignal }): Promise<HostBridgeConnectionState> {
    return this.livenessController.waitForSettlement(this.livenessHostAdapter, options);
  }

  markUnverified(): void {
    if (this.disposed || this.connectionState !== 'READY') return;
    this.setConnectionState('UNVERIFIED');
  }

  markDisconnected(): void {
    if (this.disposed || this.connectionState === 'DISCONNECTED') return;
    this.livenessController.clear();
    this.spotlightTracker.settleAll(
      'INSTANCE_CLOSED',
      '应用页面已重新加载或连接已断开，命令等待已中止'
    );
    this.queuedRoutes.length = 0;
    closeChannelPort(this.channel);
    this.channel = null;
    this.setConnectionState('DISCONNECTED');
    this.livenessController.settleWaiters('DISCONNECTED');
    this.opts.handlers.onConfirmedDisconnected?.();
  }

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

  attachPortForTesting(port1: MessagePort): void {
    this.channel = { port1, port2: port1 } as unknown as MessageChannel;
    port1.onmessage = (event: MessageEvent) => {
      void this.handlePortMessage(event.data);
    };
    port1.start?.();
  }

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
    const decision = resolveOutboundEventDecision({
      event,
      payload,
      connectionState: this.connectionState,
      handshakeCompleted: this.handshakeCompleted,
      readyReceived: this.readyReceived,
      hasChannel: Boolean(this.channel),
      allowUnverified: options?.allowUnverified,
    });
    if (decision.action === 'drop') return false;
    if (decision.action === 'queue_route') {
      if (this.queuedRoutes[this.queuedRoutes.length - 1] !== decision.route) {
        if (this.queuedRoutes.length >= 5) this.queuedRoutes.shift();
        this.queuedRoutes.push(decision.route);
      }
      return true;
    }
    try {
      this.channel!.port1.postMessage({
        protocol: RPC_PROTOCOL,
        version: RPC_VERSION,
        kind: 'event',
        event,
        payload,
      });
      return true;
    } catch {
      return false;
    }
  }

  invokeSpotlightCommand(
    invocation: SpotlightExecuteCommandEvent,
    timeoutOrOptions: number | InvokeSpotlightCommandOptions = 5_000
  ): Promise<SpotlightCommandResultPayload> {
    return this.spotlightTracker.invoke(
      {
        disposed: this.disposed,
        frozen: this.frozen,
        connectionState: this.connectionState,
        handshakeCompleted: this.handshakeCompleted,
        readyReceived: this.readyReceived,
        hasChannel: Boolean(this.channel),
        hasCapability: (cap) => this.grantedCaps.has(cap),
        sendEvent: (event, payload) => this.sendEvent(event, payload),
      },
      invocation,
      timeoutOrOptions
    );
  }

  invokeClientAiTool(invocation: AiExecuteClientToolEvent, timeoutMs = 8_000): Promise<AiClientToolResultPayload> {
    return this.clientAiToolTracker.invoke(
      {
        disposed: this.disposed,
        frozen: this.frozen,
        connectionState: this.connectionState,
        handshakeCompleted: this.handshakeCompleted,
        readyReceived: this.readyReceived,
        hasChannel: Boolean(this.channel),
        sendEvent: (event, payload) => this.sendEvent(event, payload),
      },
      invocation,
      timeoutMs
    );
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    if (this.handshakeTimer !== null) {
      clearTimeout(this.handshakeTimer);
      this.handshakeTimer = null;
    }
    this.livenessController.clear();
    this.spotlightTracker.settleAll(
      'INSTANCE_CLOSED',
      '应用连接已关闭，命令等待已中止（如应用已收到请求，请以应用内状态为准）'
    );
    this.clientAiToolTracker.settleAll('应用连接已关闭，客户端 AI 工具等待已中止');
    this.queuedRoutes.length = 0;
    closeChannelPort(this.channel);
    this.channel = null;
    const prevState = this.connectionState;
    this.connectionState = 'DISPOSED';
    this.livenessController.settleWaiters('DISPOSED');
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
    return consumeRpcRateWindow(this.requestTimestamps, this.maxReqPer10s);
  }

  private buildDispatchContext(): HostRpcDispatchContext {
    return {
      grantedApp: this.opts.grantedApp,
      instanceId: this.opts.instanceId,
      grantedCaps: this.grantedCaps,
      handlers: this.opts.handlers,
      isInactive: () => this.disposed || this.frozen,
      markAppReady: () => {
        this.readyReceived = true;
        this.opts.handlers.onConnectionStateChange?.(this.connectionState);
        while (this.queuedRoutes.length > 0 && !this.disposed) {
          const nextRoute = this.queuedRoutes.shift()!;
          this.sendEvent('navigation.openRoute', { route: nextRoute });
        }
      },
      canInvokeFactoryHandler: () => this.canInvokeFactoryHandler(),
      canInvokeFilesBrokerHandler: () => this.canInvokeFilesBrokerHandler(),
      completeSpotlightInvocation: (result) => this.spotlightTracker.completeFromApp(result),
      completeClientAiToolInvocation: (result) => this.clientAiToolTracker.completeFromApp(result),
      replyOk: (id, result) => this.replyOk(id, result),
      replyError: (id, code, message) => this.replyError(id, code, message),
    };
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
      if (this.handshakeCompleted) return;
      const ack = validateHandshakeAckFrame(raw, this.nonce);
      if (!ack.ok) {
        this.dispose();
        this.opts.handlers.onHandshakeFailed(ack.code, ack.message);
        return;
      }
      this.handshakeCompleted = true;
      this.livenessPingSupported = ack.supportsLivenessPing;
      if (this.handshakeTimer !== null) {
        clearTimeout(this.handshakeTimer);
        this.handshakeTimer = null;
      }
      this.setConnectionState('READY');
      return;
    }

    // 1b. Transport-level liveness pong
    if (rawObj.kind === 'pong') {
      const pongParsed = RpcPongMessageSchema.safeParse(raw);
      if (pongParsed.success) {
        this.livenessController.handlePong(this.livenessHostAdapter, pongParsed.data.probeId);
      }
      return;
    }

    // 2..7. Validate frozen state, handshake, payload size, version, schema, rate limit & capabilities
    const frame = validateRpcRequestFrame({
      raw,
      rawRequestId: typeof rawObj.requestId === 'string' ? rawObj.requestId : undefined,
      rawProtocol: rawObj.protocol,
      rawVersion: rawObj.version,
      frozen: this.frozen,
      handshakeCompleted: this.handshakeCompleted,
      appId: this.opts.grantedApp.manifest.id,
      grantedCaps: this.grantedCaps,
      checkRateLimit: () => {
        if (this.connectionState === 'UNVERIFIED') {
          this.setConnectionState('READY');
        }
        return this.checkRateLimit();
      },
    });
    if (!frame.ok) {
      if (frame.requestId) {
        this.replyError(frame.requestId, frame.code, frame.message);
      }
      return;
    }

    // 8. Dispatch via method registry strictly bound to this window/instance
    try {
      await this.registry.dispatch(
        this.buildDispatchContext(),
        frame.method,
        frame.requestId,
        frame.payload
      );
    } catch {
      this.replyError(frame.requestId, 'INTERNAL', 'Host failed to process RPC request');
    }
  }
}
