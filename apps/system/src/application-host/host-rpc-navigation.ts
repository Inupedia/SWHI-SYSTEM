import {
  AI_WORKSPACE_APP_ID,
  AiOpenHubPayloadSchema,
  FactoryPreviewOpenPayloadSchema,
  NavigationOpenAppPayloadSchema,
  type AiAvailability,
  type FactoryPreviewOpenPayload,
  type NavigationOpenAppPayload,
  type RpcErrorCode,
} from '@swhi/system-contracts';

export interface HostRpcHelperContext {
  isInactive(): boolean;
  replyOk(requestId: string, result: unknown): void;
  replyError(requestId: string, code: RpcErrorCode, message: string): void;
}

const DEFAULT_OFFLINE_AVAILABILITY: AiAvailability = {
  configured: false,
  appEnabled: false,
  supportsVision: false,
  supportsReasoning: false,
  provider: null,
  providerLabel: null,
  defaultModel: null,
};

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

export async function dispatchAiGetAvailability(
  ctx: HostRpcHelperContext,
  requestId: string,
  hasAiCap: boolean,
  onGetAiAvailability?: () => Promise<AiAvailability>
): Promise<void> {
  if (!hasAiCap) {
    ctx.replyError(
      requestId,
      'CAPABILITY_DENIED',
      'Capability "ai:assist" or "ai:invoke" is not granted'
    );
    return;
  }
  if (!onGetAiAvailability) {
    ctx.replyOk(requestId, DEFAULT_OFFLINE_AVAILABILITY);
    return;
  }
  try {
    const availability = await onGetAiAvailability();
    if (ctx.isInactive()) return;
    ctx.replyOk(requestId, availability);
  } catch {
    if (ctx.isInactive()) return;
    ctx.replyOk(requestId, DEFAULT_OFFLINE_AVAILABILITY);
  }
}

export async function dispatchAiOpenHub(
  ctx: HostRpcHelperContext,
  requestId: string,
  payload: unknown,
  hasOpenCap: boolean,
  onOpenApp?: (input: NavigationOpenAppPayload) => Promise<void> | void
): Promise<void> {
  if (!hasOpenCap) {
    ctx.replyError(
      requestId,
      'CAPABILITY_DENIED',
      'Capability "ai:assist" or "navigation:open-app" is not granted'
    );
    return;
  }
  if (!onOpenApp) {
    ctx.replyError(requestId, 'NOT_SUPPORTED', 'Cross-app navigation is not configured on this Host');
    return;
  }
  const parsed = AiOpenHubPayloadSchema.safeParse(payload ?? {});
  if (!parsed.success) {
    ctx.replyError(requestId, 'INVALID_ARGUMENT', 'Invalid ai.openHub payload');
    return;
  }
  try {
    await onOpenApp({
      appId: AI_WORKSPACE_APP_ID,
      ...(parsed.data.route ? { route: parsed.data.route } : {}),
    });
  } catch (err) {
    if (ctx.isInactive()) return;
    ctx.replyError(
      requestId,
      'UNAUTHORIZED',
      err instanceof Error ? err.message : 'Unable to open AI Center'
    );
    return;
  }
  if (ctx.isInactive()) return;
  ctx.replyOk(requestId, { ok: true });
}
