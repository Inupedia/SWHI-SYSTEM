import {
  SpotlightExecuteCommandEventSchema,
  type AppCapability,
  type RpcEventName,
  type SpotlightCommandResultPayload,
  type SpotlightExecuteCommandEvent,
  type SpotlightExecutionErrorCode,
} from '@swhi/system-contracts';
import type {
  HostBridgeConnectionState,
  InvokeSpotlightCommandOptions,
} from './host-rpc-types';

interface PendingSpotlightInvocation {
  resolve: (result: SpotlightCommandResultPayload) => void;
  timer: ReturnType<typeof setTimeout>;
  cleanupAbort?: () => void;
}

export interface SpotlightBridgeSnapshot {
  disposed: boolean;
  frozen: boolean;
  connectionState: HostBridgeConnectionState;
  handshakeCompleted: boolean;
  readyReceived: boolean;
  hasChannel: boolean;
  hasCapability(cap: AppCapability): boolean;
  sendEvent(event: RpcEventName, payload: unknown): boolean;
}

/**
 * Tracks bidirectional Spotlight command invocations over a mounted HostRpcBridge.
 * Keeps pending invocation timers, abort listeners, and settlement cleanly separated
 * from the lower-level RPC security transport.
 */
export class SpotlightInvocationTracker {
  private readonly pending = new Map<string, PendingSpotlightInvocation>();

  invoke(
    bridge: SpotlightBridgeSnapshot,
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
      bridge.disposed ||
      bridge.connectionState === 'DISPOSED' ||
      bridge.connectionState === 'DISCONNECTED'
    ) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_CLOSED',
        message: '应用连接已关闭，动态命令已失效',
      });
    }
    if (bridge.frozen) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'SESSION_LOCKED',
        message: '会话已锁定，无法执行应用命令',
      });
    }
    if (bridge.connectionState !== 'READY') {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_UNAVAILABLE',
        message:
          bridge.connectionState === 'UNRESPONSIVE' || bridge.connectionState === 'PROBING'
            ? '应用连接正在核验或响应缓慢，请稍后重试'
            : '应用尚未就绪或连接待核实，无法接收 Spotlight 命令',
      });
    }
    if (!bridge.handshakeCompleted || !bridge.readyReceived || !bridge.hasChannel) {
      return Promise.resolve({
        invocationId: parsed.data.invocationId,
        status: 'rejected',
        code: 'INSTANCE_UNAVAILABLE',
        message: '应用尚未就绪，无法接收 Spotlight 命令',
      });
    }
    if (!bridge.hasCapability('navigation:receive')) {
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
        const entry = this.pending.get(invocationId);
        if (!entry) return null;
        clearTimeout(entry.timer);
        entry.cleanupAbort?.();
        this.pending.delete(invocationId);
        return entry;
      };

      const onAbort = () => {
        const entry = cleanup();
        if (!entry) return;
        bridge.sendEvent('spotlight.cancelCommand', { invocationId, reason: 'aborted' });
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
        bridge.sendEvent('spotlight.cancelCommand', { invocationId, reason: 'timeout' });
        entry.resolve({
          invocationId,
          status: 'rejected',
          code: 'TIMEOUT',
          message: '应用未及时响应 Spotlight 命令确认，已停止等待（请以应用内待确认状态为准）',
        });
      }, timeoutMs);

      this.pending.set(invocationId, { resolve, timer, cleanupAbort });
      bridge.sendEvent('spotlight.executeCommand', parsed.data);
    });
  }

  completeFromApp(result: SpotlightCommandResultPayload): boolean {
    const entry = this.pending.get(result.invocationId);
    if (!entry) return false;
    clearTimeout(entry.timer);
    entry.cleanupAbort?.();
    this.pending.delete(result.invocationId);
    entry.resolve(result);
    return true;
  }

  settleAll(code: SpotlightExecutionErrorCode, message: string): void {
    for (const [invocationId, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.cleanupAbort?.();
      entry.resolve({
        invocationId,
        status: 'rejected',
        code,
        message,
      });
    }
    this.pending.clear();
  }
}
