import {
  BootInfoSchema,
  FILES_PICK_TIMEOUT_MS,
  FactoryPreviewOpenPayloadSchema,
  FilesIntentCancelPayloadSchema,
  FilesIntentResolvePayloadSchema,
  FilesOpenPayloadSchema,
  FilesPickInputSchema,
  FilesPickResultSchema,
  FilesPickSubmissionResultSchema,
  FilesPreviewPayloadSchema,
  FilesRevealPayloadSchema,
  LifecycleStateChangedEventSchema,
  NavigationOpenRouteEventSchema,
  SdkLaunchTicketSchema,
  SdkNotificationPayloadSchema,
  SdkPermissionsSchema,
  SdkThemePayloadSchema,
  SdkUserSummarySchema,
  SetDirtyPayloadSchema,
  SetSpotlightCommandsPayloadSchema,
  SetTitlePayloadSchema,
  SpotlightCancelCommandEventSchema,
  SpotlightCommandResultPayloadSchema,
  SpotlightExecuteCommandEventSchema,
  WorkspaceContextRefSchema,
  type BootInfo,
  type FilesIntentCancelPayload,
  type FilesIntentResolvePayload,
  type FilesOpenPayload,
  type FilesPickInput,
  type FilesPickResult,
  type FilesPickSubmissionResult,
  type FilesPreviewPayload,
  type FilesRevealPayload,
  type SdkLaunchTicket,
  type SdkThemeState,
  type SdkUserSummary,
  type SpotlightCancelCommandEvent,
  type SpotlightCommandHandlerResult,
  type SpotlightCommandItemInput,
  type SpotlightExecuteCommandEvent,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from './errors.js';
import {
  connectIframePortTransport,
  type IframeHandshakeOptions,
  type RpcTransport,
} from './transport/port-transport.js';
import {
  createFilesBridgeClient,
  type FilesBridgeClient,
  type FilesHttpTransportOptions,
} from './transport/http-files-transport.js';

export type SpotlightCommandHandler = (
  invocation: SpotlightExecuteCommandEvent
) => Promise<SpotlightCommandHandlerResult> | SpotlightCommandHandlerResult;

export interface FilesSdk extends FilesBridgeClient {
  pick(input: FilesPickInput & { purpose: 'submission' }): Promise<FilesPickSubmissionResult>;
  pick(input: FilesPickInput): Promise<FilesPickResult>;
  open(input: FilesOpenPayload): Promise<void>;
  preview(input: FilesPreviewPayload): Promise<void>;
  reveal(input: FilesRevealPayload): Promise<void>;
  /** Reserved for `files.workspace` to settle an active Host-brokered pick intent session. */
  resolveIntent(input: FilesIntentResolvePayload): Promise<void>;
  /** Reserved for `files.workspace` to cancel an active Host-brokered pick intent session. */
  cancelIntent(input: FilesIntentCancelPayload): Promise<void>;
}

export interface WorkspaceClient {
  readonly app: {
    getBootInfo(): Promise<BootInfo>;
    ready(): Promise<void>;
  };
  readonly window: {
    setTitle(title: string): Promise<void>;
    requestClose(): Promise<void>;
    minimize(): Promise<void>;
    focus(): Promise<void>;
    setDirty(dirty: boolean, reason?: string): Promise<void>;
  };
  readonly theme: {
    get(): Promise<SdkThemeState>;
    subscribe(listener: (next: SdkThemeState) => void): () => void;
  };
  readonly notification: {
    create(input: { title: string; body: string; route?: string }): Promise<{ id: string }>;
  };
  readonly context: {
    publish(ref: WorkspaceContextRef): Promise<void>;
  };
  readonly navigation: {
    onOpenRoute(listener: (route: string) => void): () => void;
  };
  readonly session: {
    getUserSummary(): Promise<SdkUserSummary>;
    getLaunchTicket(): Promise<SdkLaunchTicket>;
    getPermissions(): Promise<string[]>;
  };
  readonly lifecycle: {
    onStateChange(listener: (state: 'active' | 'idle') => void): () => void;
  };
  readonly spotlight: {
    setCommands(commands: SpotlightCommandItemInput[]): Promise<void>;
    open(): Promise<void>;
    onExecuteCommand(handler: SpotlightCommandHandler): () => void;
    onCancelCommand(listener: (event: SpotlightCancelCommandEvent) => void): () => void;
  };
  /** Host-integration actions reserved for the trusted App Factory workspace app. */
  readonly factory: {
    refreshCatalog(): Promise<void>;
    openPreview(input: { previewId: string }): Promise<void>;
  };
  /** Cross-app file picking, opening, previewing, and reveal facade routed via Host to `files.workspace`. */
  readonly files: FilesSdk;
  isConnected(): boolean;
  dispose(): void;
}

export interface CreateWorkspaceClientOptions extends IframeHandshakeOptions {
  /** Optional custom transport (for tests or future desktop runtime). */
  transport?: RpcTransport;
  /** Automatically notify Host of app.ready after handshake (default true). */
  autoReady?: boolean;
  /** Same-origin BFF HTTP bridge options for binary upload/download & metadata resolution. */
  filesBridge?: FilesHttpTransportOptions;
}

export function createWorkspaceClientFromTransport(
  transport: RpcTransport,
  filesBridgeOptions?: FilesHttpTransportOptions
): WorkspaceClient {
  const filesHttp = createFilesBridgeClient(filesBridgeOptions);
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

  // Eagerly subscribe at client creation so `spotlight.executeCommand` is NEVER buffered
  // by `port-transport` for late replay and missing handlers fail fast with HANDLER_NOT_REGISTERED.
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
          // Place `invocationId` AFTER `...rawResult` so a handler return object can never spoof/overwrite it.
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
    app: {
      async getBootInfo() {
        const res = await transport.request('app.getBootInfo');
        return BootInfoSchema.parse(res);
      },
      async ready() {
        await transport.request('app.ready');
      },
    },

    window: {
      async setTitle(title: string) {
        const parsed = SetTitlePayloadSchema.safeParse({ title });
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid window title'
          );
        }
        await transport.request('window.setTitle', parsed.data);
      },
      async requestClose() {
        await transport.request('window.requestClose');
      },
      async minimize() {
        await transport.request('window.minimize');
      },
      async focus() {
        await transport.request('window.focus');
      },
      async setDirty(dirty: boolean, reason?: string) {
        const parsed = SetDirtyPayloadSchema.safeParse({ dirty, reason });
        if (!parsed.success) {
          throw new WorkspaceSdkError('INVALID_ARGUMENT', 'Invalid dirty payload');
        }
        await transport.request('window.setDirty', parsed.data);
      },
    },

    theme: {
      async get() {
        const res = await transport.request('theme.get');
        return SdkThemePayloadSchema.parse(res);
      },
      subscribe(listener) {
        return transport.onEvent('theme.changed', (raw) => {
          const parsed = SdkThemePayloadSchema.safeParse(raw);
          if (parsed.success) {
            listener(parsed.data);
          }
        });
      },
    },

    notification: {
      async create(input) {
        const parsed = SdkNotificationPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid notification payload'
          );
        }
        const res = await transport.request<{ id: string }>('notification.create', parsed.data);
        return res;
      },
    },

    context: {
      async publish(ref) {
        const parsed = WorkspaceContextRefSchema.safeParse(ref);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid context reference'
          );
        }
        await transport.request('context.publish', parsed.data);
      },
    },

    navigation: {
      onOpenRoute(listener) {
        return transport.onEvent('navigation.openRoute', (raw) => {
          const parsed = NavigationOpenRouteEventSchema.safeParse(raw);
          if (parsed.success) {
            listener(parsed.data.route);
          }
        });
      },
    },

    session: {
      async getUserSummary() {
        const res = await transport.request('session.getUserSummary');
        return SdkUserSummarySchema.parse(res);
      },
      async getLaunchTicket() {
        const res = await transport.request('session.getLaunchTicket');
        return SdkLaunchTicketSchema.parse(res);
      },
      async getPermissions() {
        const res = await transport.request('session.getPermissions');
        return SdkPermissionsSchema.parse(res);
      },
    },

    lifecycle: {
      onStateChange(listener) {
        return transport.onEvent('lifecycle.stateChanged', (raw) => {
          const parsed = LifecycleStateChangedEventSchema.safeParse(raw);
          if (parsed.success) {
            listener(parsed.data.state);
          }
        });
      },
    },

    spotlight: {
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

    factory: {
      async refreshCatalog() {
        await transport.request('factory.refreshCatalog');
      },
      async openPreview(input: { previewId: string }) {
        const parsed = FactoryPreviewOpenPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid preview identifier'
          );
        }
        await transport.request('factory.openPreview', parsed.data);
      },
    },

    files: {
      ...filesHttp,
      pick: (async (input: FilesPickInput) => {
        const parsed = FilesPickInputSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.pick payload'
          );
        }
        const raw = await transport.request('files.pick', parsed.data, FILES_PICK_TIMEOUT_MS);
        if (parsed.data.purpose === 'submission') {
          return FilesPickSubmissionResultSchema.parse(raw);
        }
        return FilesPickResultSchema.parse(raw);
      }) as FilesSdk['pick'],
      async open(input: FilesOpenPayload) {
        const parsed = FilesOpenPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.open payload'
          );
        }
        await transport.request('files.open', parsed.data);
      },
      async preview(input: FilesPreviewPayload) {
        const parsed = FilesPreviewPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.preview payload'
          );
        }
        await transport.request('files.preview', parsed.data);
      },
      async reveal(input: FilesRevealPayload) {
        const parsed = FilesRevealPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.reveal payload'
          );
        }
        await transport.request('files.reveal', parsed.data);
      },
      async resolveIntent(input: FilesIntentResolvePayload) {
        const parsed = FilesIntentResolvePayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.intent.resolve payload'
          );
        }
        await transport.request('files.intent.resolve', parsed.data);
      },
      async cancelIntent(input: FilesIntentCancelPayload) {
        const parsed = FilesIntentCancelPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid files.intent.cancel payload'
          );
        }
        await transport.request('files.intent.cancel', parsed.data);
      },
    },

    isConnected() {
      return transport.isConnected();
    },

    dispose() {
      activeSpotlightHandler = null;
      cancelListeners.clear();
      cancelledInvocationIds.clear();
      unsubscribeSpotlightEvent?.();
      unsubscribeSpotlightEvent = null;
      unsubscribeSpotlightCancel?.();
      unsubscribeSpotlightCancel = null;
      transport.dispose();
    },
  };
}

export async function createWorkspaceClient(
  options: CreateWorkspaceClientOptions = {}
): Promise<WorkspaceClient> {
  const transport = options.transport ?? (await connectIframePortTransport(options));
  const client = createWorkspaceClientFromTransport(transport, options.filesBridge);
  if (options.autoReady !== false) {
    await client.app.ready();
  }
  return client;
}
