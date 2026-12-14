import {
  BootInfoSchema,
  FactoryPreviewOpenPayloadSchema,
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
  WorkspaceContextRefSchema,
  type BootInfo,
  type SdkLaunchTicket,
  type SdkThemeState,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from './errors.js';
import {
  connectIframePortTransport,
  type IframeHandshakeOptions,
  type RpcTransport,
} from './transport/port-transport.js';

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
    setCommands(commands: SpotlightCommandItem[]): Promise<void>;
    open(): Promise<void>;
  };
  /** Host-integration actions reserved for the trusted App Factory workspace app. */
  readonly factory: {
    refreshCatalog(): Promise<void>;
    openPreview(input: { previewId: string }): Promise<void>;
  };
  isConnected(): boolean;
  dispose(): void;
}

export interface CreateWorkspaceClientOptions extends IframeHandshakeOptions {
  /** Optional custom transport (for tests or future desktop runtime). */
  transport?: RpcTransport;
  /** Automatically notify Host of app.ready after handshake (default true). */
  autoReady?: boolean;
}

export function createWorkspaceClientFromTransport(transport: RpcTransport): WorkspaceClient {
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
      async setCommands(commands: SpotlightCommandItem[]) {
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

    isConnected() {
      return transport.isConnected();
    },

    dispose() {
      transport.dispose();
    },
  };
}

export async function createWorkspaceClient(
  options: CreateWorkspaceClientOptions = {}
): Promise<WorkspaceClient> {
  const transport = options.transport ?? (await connectIframePortTransport(options));
  const client = createWorkspaceClientFromTransport(transport);
  if (options.autoReady !== false) {
    await client.app.ready();
  }
  return client;
}
