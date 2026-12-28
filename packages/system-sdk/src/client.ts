import {
  BootInfoSchema,
  FactoryPreviewOpenPayloadSchema,
  LifecycleStateChangedEventSchema,
  NavigationOpenAppPayloadSchema,
  NavigationOpenRouteEventSchema,
  SdkActiveBusinessContextSchema,
  SdkLaunchTicketSchema,
  SdkNotificationPayloadSchema,
  SdkPermissionsSchema,
  SdkThemePayloadSchema,
  SdkUserSummarySchema,
  SetDirtyPayloadSchema,
  SetTitlePayloadSchema,
  WindowFocusChangedEventSchema,
  WorkspaceContextRefSchema,
  type BootInfo,
  type NavigationOpenAppPayload,
  type SdkActiveBusinessContext,
  type SdkLaunchTicket,
  type SdkThemeState,
  type SdkUserSummary,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
import { WorkspaceSdkError } from './errors.js';
import {
  createAiModule,
  type AiSdk,
} from './modules/ai-module.js';
import {
  createClipboardModule,
  type ClipboardSdk,
  type InternalClipboardModule,
} from './modules/clipboard-module.js';
import {
  createContextMenuModule,
  type ContextMenuSdk,
  type InternalContextMenuModule,
} from './modules/context-menu-module.js';
import {
  createCollaborationClient,
  type CollaborationHttpTransportOptions,
  type CollaborationSdk,
} from './modules/collaboration-module.js';
import { createFilesModule, type FilesSdk } from './modules/files-module.js';
import {
  createSpotlightModule,
  type SpotlightSdk,
} from './modules/spotlight-module.js';
import {
  createSyncModule,
  type SyncSdk,
} from './modules/sync-module.js';
import type { AiHttpTransportOptions } from './transport/http-ai-transport.js';
import type { FilesHttpTransportOptions } from './transport/http-files-transport.js';
import {
  connectIframePortTransport,
  type IframeHandshakeOptions,
  type RpcTransport,
} from './transport/port-transport.js';

export type { AiSdk } from './modules/ai-module.js';
export type {
  ActiveClipboardDrag,
  ClipboardDragStateHandler,
  ClipboardPasteHandler,
  ClipboardSdk,
} from './modules/clipboard-module.js';
export type {
  ContextMenuResolveContext,
  ContextMenuResolver,
  ContextMenuResolverResult,
  ContextMenuSdk,
  OpenContextMenuInput,
  ResolverContextMenuActionItem,
  ResolverContextMenuEntry,
  ResolverContextMenuLabel,
  ResolverContextMenuSeparator,
  ResolverContextMenuSubmenu,
} from './modules/context-menu-module.js';
export type { CollaborationHttpTransportOptions, CollaborationSdk } from './modules/collaboration-module.js';
export type { FilesSdk } from './modules/files-module.js';
export type { SpotlightCommandHandler, SpotlightSdk } from './modules/spotlight-module.js';
export type {
  SubscribeWorkspaceSyncOptions,
  SyncSdk,
  SyncSubscribeOptions,
  WorkspaceSyncWatcherClient,
} from './modules/sync-module.js';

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
    clear(): Promise<void>;
    getActiveBusiness(): Promise<SdkActiveBusinessContext>;
    subscribeActiveBusiness(listener: (next: SdkActiveBusinessContext) => void): () => void;
  };
  readonly navigation: {
    onOpenRoute(listener: (route: string) => void): () => void;
    openApp(input: NavigationOpenAppPayload): Promise<void>;
  };
  readonly session: {
    getUserSummary(): Promise<SdkUserSummary>;
    onUserUpdated(listener: (user: SdkUserSummary) => void): () => void;
    getLaunchTicket(): Promise<SdkLaunchTicket>;
    getPermissions(): Promise<string[]>;
  };
  readonly lifecycle: {
    onStateChange(listener: (state: 'active' | 'idle') => void): () => void;
    onFocusChange(listener: (focused: boolean) => void): () => void;
  };
  /** Cross-app lightweight state invalidation & realtime revalidation bus. */
  readonly sync: SyncSdk;
  readonly spotlight: SpotlightSdk;
  /** System clipboard shelf & cross-origin copy/paste bridge. */
  readonly clipboard: ClipboardSdk;
  /** Host-rendered system context menu & global browser right-click suppression facade. */
  readonly contextMenu: ContextMenuSdk;
  /** Host-integration actions reserved for the trusted App Factory workspace app. */
  readonly factory: {
    refreshCatalog(): Promise<void>;
    openPreview(input: { previewId: string }): Promise<void>;
  };
  /** Cross-app file picking, opening, previewing, and reveal facade routed via Host to `files.workspace`. */
  readonly files: FilesSdk;
  /** Unified AI capability facade (Host availability/navigation + same-origin BFF HTTP/SSE bridge). */
  readonly ai: AiSdk;
  /** Unified cross-app resource search/resolve, relations, and tasks HTTP facade. */
  readonly collaboration?: CollaborationSdk;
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
  /** Same-origin BFF HTTP/SSE bridge options for AI completions, streaming, and quota queries. */
  aiBridge?: AiHttpTransportOptions;
  /** Collaboration API HTTP transport options for resource search, relations, and tasks. */
  collaboration?: CollaborationHttpTransportOptions;
}

export function createWorkspaceClientFromTransport(
  transport: RpcTransport,
  filesBridgeOptions?: FilesHttpTransportOptions,
  collaborationOptions?: CollaborationHttpTransportOptions,
  aiBridgeOptions?: AiHttpTransportOptions,
  existingClipboardModule?: InternalClipboardModule,
  existingContextMenuModule?: InternalContextMenuModule
): WorkspaceClient {
  const spotlightModule = createSpotlightModule(transport);
  const syncModule = createSyncModule(transport);
  const clipboardModule = existingClipboardModule ?? createClipboardModule(transport);
  const contextMenuModule =
    existingContextMenuModule ??
    createContextMenuModule(transport, (el) => clipboardModule.rememberEditableTarget(el));
  const filesModule = createFilesModule(transport, filesBridgeOptions);
  const aiModule = createAiModule(transport, aiBridgeOptions);
  const collaborationModule = createCollaborationClient(collaborationOptions);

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
      async clear() {
        await transport.request('context.clear');
      },
      async getActiveBusiness() {
        const res = await transport.request('context.getActiveBusiness');
        return SdkActiveBusinessContextSchema.parse(res ?? null);
      },
      subscribeActiveBusiness(listener) {
        return transport.onEvent('context.businessChanged', (raw) => {
          const parsed = SdkActiveBusinessContextSchema.safeParse(raw ?? null);
          if (parsed.success) {
            listener(parsed.data);
          }
        });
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
      async openApp(input) {
        const parsed = NavigationOpenAppPayloadSchema.safeParse(input);
        if (!parsed.success) {
          throw new WorkspaceSdkError(
            'INVALID_ARGUMENT',
            parsed.error.issues[0]?.message ?? 'Invalid navigation.openApp payload'
          );
        }
        await transport.request('navigation.openApp', parsed.data);
      },
    },

    session: {
      async getUserSummary() {
        const res = await transport.request('session.getUserSummary');
        return SdkUserSummarySchema.parse(res);
      },
      onUserUpdated(listener) {
        return transport.onEvent('session.userUpdated', (raw) => {
          const parsed = SdkUserSummarySchema.safeParse(raw);
          if (parsed.success) {
            listener(parsed.data);
          }
        });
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
      onFocusChange(listener) {
        return transport.onEvent('window.focusChanged', (raw) => {
          const parsed = WindowFocusChangedEventSchema.safeParse(raw);
          if (parsed.success) {
            listener(parsed.data.focused);
          }
        });
      },
    },

    sync: syncModule.api,
    spotlight: spotlightModule.api,
    clipboard: clipboardModule.sdk,
    contextMenu: contextMenuModule.sdk,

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

    files: filesModule,
    ai: aiModule.api,
    collaboration: collaborationModule,

    isConnected() {
      return transport.isConnected();
    },

    dispose() {
      syncModule.dispose();
      spotlightModule.dispose();
      clipboardModule.dispose();
      contextMenuModule.dispose();
      aiModule.dispose();
      transport.dispose();
    },
  };
}

export async function createWorkspaceClient(
  options: CreateWorkspaceClientOptions = {}
): Promise<WorkspaceClient> {
  const isIframeHandshake = !options.transport;
  const transport = options.transport ?? (await connectIframePortTransport(options));
  const clipboardModule = isIframeHandshake ? createClipboardModule(transport) : undefined;
  const contextMenuModule = isIframeHandshake
    ? createContextMenuModule(transport, (el) => clipboardModule?.rememberEditableTarget(el))
    : undefined;
  const client = createWorkspaceClientFromTransport(
    transport,
    options.filesBridge,
    options.collaboration,
    options.aiBridge,
    clipboardModule,
    contextMenuModule
  );
  if (options.autoReady !== false) {
    await client.app.ready();
  }
  if (
    isIframeHandshake &&
    typeof window !== 'undefined' &&
    window.parent &&
    window.parent !== window
  ) {
    let lastFocusSentAt = 0;
    const onPointerDown = (event: PointerEvent) => {
      if (!event.isTrusted || !client.isConnected()) return;
      const now = Date.now();
      if (now - lastFocusSentAt < 250) return;
      lastFocusSentAt = now;
      void client.window.focus().catch(() => {});
    };
    window.addEventListener('pointerdown', onPointerDown, { capture: true, passive: true });
    const unbindClipboardDom = clipboardModule ? clipboardModule.bindIframeDomBridge() : () => {};
    const unbindContextMenuDom = contextMenuModule
      ? contextMenuModule.bindIframeDomBridge()
      : () => {};
    const origDispose = client.dispose.bind(client);
    return {
      ...client,
      dispose() {
        window.removeEventListener('pointerdown', onPointerDown, { capture: true });
        unbindClipboardDom();
        unbindContextMenuDom();
        origDispose();
      },
    };
  }
  return client;
}
