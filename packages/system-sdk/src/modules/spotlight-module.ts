import {
  SetSpotlightCommandsPayloadSchema,
  SpotlightCancelCommandEventSchema,
  SpotlightCommandResultPayloadSchema,
  SpotlightExecuteCommandEventSchema,
  type SpotlightCancelCommandEvent,
  type SpotlightCommandHandlerResult,
  type SpotlightCommandItemInput,
  type SpotlightExecuteCommandEvent,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from '../errors.js';
import type { RpcTransport } from '../transport/port-transport.js';

export type SpotlightCommandHandler = (
  invocation: SpotlightExecuteCommandEvent
) => Promise<SpotlightCommandHandlerResult> | SpotlightCommandHandlerResult;

export interface SpotlightSdk {
  setCommands(commands: SpotlightCommandItemInput[]): Promise<void>;
  open(): Promise<void>;
  onExecuteCommand(handler: SpotlightCommandHandler): () => void;
  onCancelCommand(listener: (event: SpotlightCancelCommandEvent) => void): () => void;
}

export function createSpotlightModule(transport: RpcTransport): {
  api: SpotlightSdk;
  dispose(): void;
} {
  let activeSpotlightHandler: SpotlightCommandHandler | null = null;
  const cancelListeners = new Set<(event: SpotlightCancelCommandEvent) => void>();
  const cancelledInvocationIds = new Set<string>();

  const recordCancelledInvocation = (invocationId: string) => {
    cancelledInvocationIds.add(invocationId);
    if (cancelledInvocationIds.size > 128) {
      const oldest = cancelledInvocationIds.values().next().value;
      if (oldest !== undefined) cancelledInvocationIds.delete(oldest);
    }
  };

  let unsubscribeSpotlightCancel: (() => void) | null = transport.onEvent(
    'spotlight.cancelCommand',
    (raw) => {
      const parsed = SpotlightCancelCommandEventSchema.safeParse(raw);
      if (!parsed.success) return;
      recordCancelledInvocation(parsed.data.invocationId);
      for (const listener of Array.from(cancelListeners)) {
        try {
          listener(parsed.data);
        } catch {
          // Isolate subscriber errors
        }
      }
    }
  );

  let unsubscribeSpotlightEvent: (() => void) | null = transport.onEvent(
    'spotlight.executeCommand',
    (raw) => {
      const parsed = SpotlightExecuteCommandEventSchema.safeParse(raw);
      if (!parsed.success) return;
      const invocation = parsed.data;
      if (cancelledInvocationIds.has(invocation.invocationId)) {
        if (transport.isConnected()) {
          void transport
            .request('spotlight.commandResult', {
              invocationId: invocation.invocationId,
              status: 'rejected',
              code: 'REJECTED',
              message: '该 Spotlight 命令调用已取消，未执行',
            })
            .catch(() => {});
        }
        return;
      }
      const handler = activeSpotlightHandler;
      if (!handler) {
        if (transport.isConnected()) {
          void transport
            .request('spotlight.commandResult', {
              invocationId: invocation.invocationId,
              status: 'rejected',
              code: 'HANDLER_NOT_REGISTERED',
              message: '应用未注册该 Spotlight 命令处理器，已取消执行',
            })
            .catch(() => {});
        }
        return;
      }

      void Promise.resolve()
        .then(() => handler(invocation))
        .then((rawResult) => {
          if (!transport.isConnected()) return;
          const checked = SpotlightCommandResultPayloadSchema.safeParse({
            ...rawResult,
            invocationId: invocation.invocationId,
          });
          const payload = checked.success
            ? checked.data
            : {
                invocationId: invocation.invocationId,
                status: 'rejected' as const,
                code: 'REJECTED' as const,
                message: '应用返回的命令执行结果无效，已取消执行',
              };
          return transport.request('spotlight.commandResult', payload);
        })
        .catch(() => {
          if (!transport.isConnected()) return;
          void transport
            .request('spotlight.commandResult', {
              invocationId: invocation.invocationId,
              status: 'rejected',
              code: 'REJECTED',
              message: '应用处理 Spotlight 命令时发生异常，已取消执行',
            })
            .catch(() => {});
        });
    }
  );

  return {
    api: {
      async setCommands(commands: SpotlightCommandItemInput[]) {
        const parsed = SetSpotlightCommandsPayloadSchema.safeParse({ commands });
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid spotlight commands payload'
          );
        }
        await transport.request('spotlight.setCommands', parsed.data);
      },
      async open() {
        await transport.request('spotlight.open');
      },
      onExecuteCommand(handler: SpotlightCommandHandler) {
        activeSpotlightHandler = handler;
        return () => {
          if (activeSpotlightHandler === handler) {
            activeSpotlightHandler = null;
          }
        };
      },
      onCancelCommand(listener: (event: SpotlightCancelCommandEvent) => void) {
        cancelListeners.add(listener);
        return () => {
          cancelListeners.delete(listener);
        };
      },
    },
    dispose() {
      activeSpotlightHandler = null;
      cancelListeners.clear();
      cancelledInvocationIds.clear();
      unsubscribeSpotlightEvent?.();
      unsubscribeSpotlightEvent = null;
      unsubscribeSpotlightCancel?.();
      unsubscribeSpotlightCancel = null;
    },
  };
}
