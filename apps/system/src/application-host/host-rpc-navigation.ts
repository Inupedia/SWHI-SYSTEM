import {
  FactoryPreviewOpenPayloadSchema,
  NavigationOpenAppPayloadSchema,
  type FactoryPreviewOpenPayload,
  type NavigationOpenAppPayload,
  type RpcErrorCode,
} from '@swhi/system-contracts';

export interface HostRpcHelperContext {
  isInactive(): boolean;
  replyOk(requestId: string, result: unknown): void;
  replyError(requestId: string, code: RpcErrorCode, message: string): void;
}

export async function dispatchNavigationOpenApp(
  ctx: HostRpcHelperContext,
  requestId: string,
  payload: unknown,
  onOpenApp?: (input: NavigationOpenAppPayload) => Promise<void> | void
): Promise<void> {
  if (!onOpenApp) {
    ctx.replyError(requestId, 'NOT_SUPPORTED', 'Cross-app navigation is not configured on this Host');
    return;
  }
  const parsed = NavigationOpenAppPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    ctx.replyError(
      requestId,
      'INVALID_ARGUMENT',
      parsed.error.issues[0]?.message ?? 'Invalid navigation.openApp payload'
    );
    return;
  }
  try {
    await onOpenApp(parsed.data);
  } catch (err) {
    if (ctx.isInactive()) return;
    ctx.replyError(
      requestId,
      'UNAUTHORIZED',
      err instanceof Error ? err.message : 'Unable to open target application'
    );
    return;
  }
  if (ctx.isInactive()) return;
  ctx.replyOk(requestId, { ok: true });
}

export async function dispatchFactoryRefreshCatalog(
  ctx: HostRpcHelperContext,
  requestId: string,
  canInvoke: boolean,
  onFactoryRefreshCatalog?: () => Promise<void>
): Promise<void> {
  if (!canInvoke) {
    ctx.replyError(requestId, 'UNAUTHORIZED', 'Catalog refresh is reserved for the App Factory workspace app');
    return;
  }
  if (!onFactoryRefreshCatalog) {
    ctx.replyError(requestId, 'NOT_SUPPORTED', 'Catalog refresh is not configured');
    return;
  }
  try {
    await onFactoryRefreshCatalog();
  } catch {
    ctx.replyError(requestId, 'UNAUTHORIZED', 'Catalog refresh is not available');
    return;
  }
  if (ctx.isInactive()) return;
  ctx.replyOk(requestId, { ok: true });
}

export async function dispatchFactoryOpenPreview(
  ctx: HostRpcHelperContext,
  requestId: string,
  payload: unknown,
  canInvoke: boolean,
  onFactoryOpenPreview?: (input: FactoryPreviewOpenPayload) => Promise<void>
): Promise<void> {
  if (!canInvoke) {
    ctx.replyError(requestId, 'UNAUTHORIZED', 'Preview opening is reserved for the App Factory workspace app');
    return;
  }
  if (!onFactoryOpenPreview) {
    ctx.replyError(requestId, 'NOT_SUPPORTED', 'Preview opening is not configured');
    return;
  }
  const parsed = FactoryPreviewOpenPayloadSchema.safeParse(payload);
  if (!parsed.success) {
    ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid preview identifier');
    return;
  }
  try {
    await onFactoryOpenPreview(parsed.data);
  } catch {
    ctx.replyError(requestId, 'UNAUTHORIZED', 'Preview is not available');
    return;
  }
  if (ctx.isInactive()) return;
  ctx.replyOk(requestId, { ok: true });
}
