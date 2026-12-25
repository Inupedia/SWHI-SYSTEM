import type {
  AiClientToolResultPayload,
  AiExecuteClientToolEvent,
  RpcEventName,
} from '@swhi/system-contracts';
import type { HostBridgeConnectionState } from './host-rpc-types';

interface PendingClientToolCall {
  resolve: (result: AiClientToolResultPayload) => void;
  timer: ReturnType<typeof setTimeout>;
}

export class ClientAiToolInvocationTracker {
  private readonly pending = new Map<string, PendingClientToolCall>();

  invoke(
    bridge: {
      disposed: boolean;
      frozen: boolean;
      connectionState: HostBridgeConnectionState;
      handshakeCompleted: boolean;
      readyReceived: boolean;
      hasChannel: boolean;
      sendEvent: (event: RpcEventName, payload?: unknown) => boolean;
    },
    event: AiExecuteClientToolEvent,
    timeoutMs = 8_000
  ): Promise<AiClientToolResultPayload> {
    if (
      bridge.disposed ||
      bridge.frozen ||
      bridge.connectionState !== 'READY' ||
      !bridge.handshakeCompleted ||
      !bridge.readyReceived ||
      !bridge.hasChannel
    ) {
      return Promise.resolve({
        invocationId: event.invocationId,
        ok: false,
        summary: '目标应用窗口尚未就绪或已关闭，无法执行客户端 AI 工具',
      });
    }

    return new Promise<AiClientToolResultPayload>((resolve) => {
      const timer = setTimeout(() => {
        this.pending.delete(event.invocationId);
        resolve({
          invocationId: event.invocationId,
          ok: false,
          summary: '客户端 AI 工具响应超时',
        });
      }, timeoutMs);

      this.pending.set(event.invocationId, { resolve, timer });
      const sent = bridge.sendEvent('ai.executeClientTool', event);
      if (!sent) {
        clearTimeout(timer);
        this.pending.delete(event.invocationId);
        resolve({
          invocationId: event.invocationId,
          ok: false,
          summary: '未能向目标应用窗口投递客户端 AI 工具指令',
        });
      }
    });
  }

  completeFromApp(result: AiClientToolResultPayload): boolean {
    const entry = this.pending.get(result.invocationId);
    if (!entry) return false;
    clearTimeout(entry.timer);
    this.pending.delete(result.invocationId);
    entry.resolve(result);
    return true;
  }

  settleAll(summary: string): void {
    for (const [invocationId, entry] of this.pending.entries()) {
      clearTimeout(entry.timer);
      entry.resolve({ invocationId, ok: false, summary });
    }
    this.pending.clear();
  }
}
