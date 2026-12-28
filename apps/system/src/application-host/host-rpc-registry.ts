import {
  AiClientToolResultPayloadSchema,
  BootInfoSchema,
  ClipboardRecordCopyPayloadSchema,
  ContextMenuClosePayloadSchema,
  ContextMenuOpenPayloadSchema,
  isAppAllowedToPublishSyncTopic,
  isWithinClipboardByteBudget,
  RPC_VERSION,
  SdkNotificationPayloadSchema,
  SetDirtyPayloadSchema,
  SetSpotlightCommandsPayloadSchema,
  SetTitlePayloadSchema,
  SpotlightCommandResultPayloadSchema,
  SyncInvalidateRequestSchema,
  WorkspaceContextRefSchema,
  type AiClientToolResultPayload,
  type AppCapability,
  type BootInfo,
  type GrantedApp,
  type RpcErrorCode,
  type RpcMethod,
  type SpotlightCommandResultPayload,
} from '@swhi/system-contracts';
import { registerFilesRpcHandlers } from './host-rpc-files';
import {
  dispatchAiGetAvailability,
  dispatchAiOpenHub,
  dispatchFactoryOpenPreview,
  dispatchFactoryRefreshCatalog,
  dispatchNavigationOpenApp,
} from './host-rpc-navigation';
import type { HostBridgeHandlers } from './host-rpc-types';

export interface HostRpcDispatchContext {
  readonly grantedApp: GrantedApp;
  readonly instanceId: string;
  readonly grantedCaps: ReadonlySet<AppCapability>;
  readonly handlers: HostBridgeHandlers;
  isInactive(): boolean;
  markAppReady(): void;
  canInvokeFactoryHandler(): boolean;
  canInvokeFilesBrokerHandler(): boolean;
  completeSpotlightInvocation(result: SpotlightCommandResultPayload): boolean;
  completeClientAiToolInvocation(result: AiClientToolResultPayload): boolean;
  replyOk(requestId: string, result?: unknown): void;
  replyError(requestId: string, code: RpcErrorCode, message: string): void;
}

export type HostRpcMethodHandler = (
  ctx: HostRpcDispatchContext,
  requestId: string,
  payload: unknown
) => Promise<void> | void;

/**
 * Declarative Host RPC method registry separating domain dispatch from
 * the lower-level security transport (`HostRpcBridge`).
 */
export class HostRpcMethodRegistry {
  private readonly handlers = new Map<RpcMethod, HostRpcMethodHandler>();

  register(method: RpcMethod, handler: HostRpcMethodHandler): this {
    this.handlers.set(method, handler);
    return this;
  }

  async dispatch(
    ctx: HostRpcDispatchContext,
    method: RpcMethod,
    requestId: string,
    payload: unknown
  ): Promise<void> {
    const handler = this.handlers.get(method);
    if (!handler) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', `Method "${String(method)}" is not supported`);
      return;
    }
    await handler(ctx, requestId, payload);
  }
}

function registerCoreRpcHandlers(registry: HostRpcMethodRegistry): void {
  registry.register('app.ready', (ctx, requestId) => {
    ctx.handlers.onReady();
    ctx.replyOk(requestId, { ok: true });
    ctx.markAppReady();
  });

  registry.register('app.getBootInfo', (ctx, requestId) => {
    const theme = ctx.handlers.getTheme();
    const boot: BootInfo = BootInfoSchema.parse({
      appId: ctx.grantedApp.manifest.id,
      instanceId: ctx.instanceId,
      sdkProtocolVersion: RPC_VERSION,
      capabilities: Array.from(ctx.grantedCaps),
      initialRoute: ctx.handlers.getCurrentRoute(),
      theme: theme.resolvedTheme,
      reducedMotion: theme.reducedMotion,
      locale: 'zh-CN',
    });
    ctx.replyOk(requestId, boot);
  });

  registry.register('window.setTitle', (ctx, requestId, payload) => {
    const parsed = SetTitlePayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid window title');
      return;
    }
    ctx.handlers.onSetTitle(parsed.data.title);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('window.requestClose', (ctx, requestId) => {
    ctx.handlers.onRequestClose();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('window.minimize', (ctx, requestId) => {
    ctx.handlers.onMinimize();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('window.focus', (ctx, requestId) => {
    ctx.handlers.onFocus();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('window.setDirty', (ctx, requestId, payload) => {
    const parsed = SetDirtyPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid dirty state payload');
      return;
    }
    ctx.handlers.onSetDirty(parsed.data.dirty);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('theme.get', (ctx, requestId) => {
    ctx.replyOk(requestId, ctx.handlers.getTheme());
  });

  registry.register('notification.create', async (ctx, requestId, payload) => {
    const parsed = SdkNotificationPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid notification payload');
      return;
    }
    const created = await ctx.handlers.onCreateNotification(parsed.data);
    if (ctx.isInactive()) return;
    ctx.replyOk(requestId, created);
  });

  registry.register('context.publish', (ctx, requestId, payload) => {
    const parsed = WorkspaceContextRefSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid context payload');
      return;
    }
    ctx.handlers.onPublishContext(parsed.data);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('context.clear', (ctx, requestId) => {
    ctx.handlers.onClearContext?.();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('context.getActiveBusiness', (ctx, requestId) => {
    const current = ctx.handlers.onGetActiveBusinessContext?.() ?? null;
    ctx.replyOk(requestId, current);
  });

  registry.register('session.getUserSummary', (ctx, requestId) => {
    const user = ctx.handlers.getUserSummary();
    if (!user) {
      ctx.replyError(requestId, 'UNAUTHORIZED', 'No active session');
      return;
    }
    ctx.replyOk(requestId, user);
  });

  registry.register('session.getLaunchTicket', async (ctx, requestId) => {
    if (!ctx.handlers.getLaunchTicket) {
      ctx.replyError(requestId, 'NOT_SUPPORTED', 'Launch ticket exchange is not configured');
      return;
    }
    const ticket = await ctx.handlers.getLaunchTicket();
    if (ctx.isInactive()) return;
    ctx.replyOk(requestId, ticket);
  });

  registry.register('session.getPermissions', (ctx, requestId) => {
    ctx.replyOk(requestId, ctx.grantedApp.grantedPermissions ?? []);
  });

  registry.register('spotlight.setCommands', (ctx, requestId, payload) => {
    const parsed = SetSpotlightCommandsPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid spotlight commands payload');
      return;
    }
    ctx.handlers.onSetSpotlightCommands?.(parsed.data.commands);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('spotlight.open', (ctx, requestId) => {
    ctx.handlers.onOpenSpotlight?.();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('clipboard.recordCopy', (ctx, requestId, payload) => {
    const parsed = ClipboardRecordCopyPayloadSchema.safeParse(payload);
    if (!parsed.success || !isWithinClipboardByteBudget(parsed.data.text)) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid or oversized clipboard payload');
      return;
    }
    ctx.handlers.onClipboardRecordCopy?.({ text: parsed.data.text });
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('clipboard.open', (ctx, requestId) => {
    ctx.handlers.onOpenClipboard?.();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('clipboard.completeDrop', (ctx, requestId) => {
    ctx.handlers.onClipboardCompleteDrop?.();
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('contextMenu.open', (ctx, requestId, payload) => {
    const parsed = ContextMenuOpenPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid contextMenu.open payload');
      return;
    }
    const res = ctx.handlers.onContextMenuOpen
      ? ctx.handlers.onContextMenuOpen(parsed.data)
      : { opened: false, reason: 'inactive' as const };
    ctx.replyOk(requestId, res);
  });

  registry.register('contextMenu.close', (ctx, requestId, payload) => {
    const parsed = ContextMenuClosePayloadSchema.safeParse(payload ?? {});
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid contextMenu.close payload');
      return;
    }
    ctx.handlers.onContextMenuClose?.(parsed.data);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('spotlight.commandResult', (ctx, requestId, payload) => {
    const parsed = SpotlightCommandResultPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid spotlight command result payload');
      return;
    }
    if (!ctx.completeSpotlightInvocation(parsed.data)) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Unknown or expired spotlight invocation');
      return;
    }
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('navigation.openApp', async (ctx, requestId, payload) => {
    await dispatchNavigationOpenApp(ctx, requestId, payload, ctx.handlers.onOpenApp);
  });

  registry.register('ai.getAvailability', async (ctx, requestId) => {
    await dispatchAiGetAvailability(
      ctx,
      requestId,
      ctx.grantedCaps.has('ai:assist') || ctx.grantedCaps.has('ai:invoke'),
      ctx.handlers.onGetAiAvailability
    );
  });

  registry.register('ai.openHub', async (ctx, requestId, payload) => {
    await dispatchAiOpenHub(
      ctx,
      requestId,
      payload,
      ctx.grantedCaps.has('ai:assist') || ctx.grantedCaps.has('navigation:open-app'),
      ctx.handlers.onOpenApp
    );
  });

  registry.register('ai.clientToolResult', (ctx, requestId, payload) => {
    const parsed = AiClientToolResultPayloadSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid client AI tool result payload');
      return;
    }
    if (!ctx.completeClientAiToolInvocation(parsed.data)) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Unknown or expired client AI tool invocation');
      return;
    }
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('sync.invalidate', (ctx, requestId, payload) => {
    const parsed = SyncInvalidateRequestSchema.safeParse(payload);
    if (!parsed.success) {
      ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid sync.invalidate payload');
      return;
    }
    const appId = ctx.grantedApp.manifest.id;
    if (!isAppAllowedToPublishSyncTopic(appId, parsed.data.topic)) {
      ctx.replyError(
        requestId,
        'CAPABILITY_DENIED',
        `App "${appId}" is not permitted to publish sync topic "${parsed.data.topic}"`
      );
      return;
    }
    ctx.handlers.onSyncInvalidate?.(parsed.data);
    ctx.replyOk(requestId, { ok: true });
  });

  registry.register('factory.refreshCatalog', async (ctx, requestId) => {
    await dispatchFactoryRefreshCatalog(
      ctx,
      requestId,
      ctx.canInvokeFactoryHandler(),
      ctx.handlers.onFactoryRefreshCatalog
    );
  });

  registry.register('factory.openPreview', async (ctx, requestId, payload) => {
    await dispatchFactoryOpenPreview(
      ctx,
      requestId,
      payload,
      ctx.canInvokeFactoryHandler(),
      ctx.handlers.onFactoryOpenPreview
    );
  });
}

export function createDefaultHostRpcRegistry(): HostRpcMethodRegistry {
  const registry = new HostRpcMethodRegistry();
  registerCoreRpcHandlers(registry);
  registerFilesRpcHandlers(registry);
  return registry;
}

export const defaultHostRpcRegistry = createDefaultHostRpcRegistry();
