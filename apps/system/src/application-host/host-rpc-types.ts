import type {
  AiAvailability,
  AppCapability,
  ContextMenuClosePayload,
  ContextMenuOpenPayload,
  ContextMenuOpenResult,
  FilesIntentCancelPayload,
  FilesIntentResolvePayload,
  FilesOpenPayload,
  FilesPickInput,
  FilesPickResult,
  FilesPreviewPayload,
  FilesRevealPayload,
  GrantedApp,
  NavigationOpenAppPayload,
  RpcErrorCode,
  RpcMethod,
  SdkActiveBusinessContext,
  SdkLaunchTicket,
  SdkThemeState,
  SdkUserSummary,
  SpotlightRegisteredCommandItem,
  SyncInvalidateRequest,
  WorkspaceContextRef,
} from '@swhi/system-contracts';

export const METHOD_REQUIRED_CAPABILITY: Partial<Record<RpcMethod, AppCapability>> = {
  'window.setTitle': 'window:title',
  'window.requestClose': 'window:control',
  'window.minimize': 'window:control',
  'window.setDirty': 'window:control',
  'theme.get': 'theme:read',
  'notification.create': 'notification:create',
  'context.publish': 'context:write',
  'context.clear': 'context:write',
  'context.getActiveBusiness': 'context:read',
  'session.getUserSummary': 'session:summary',
  'session.getLaunchTicket': 'session:summary',
  'session.getPermissions': 'session:summary',
  'spotlight.setCommands': 'navigation:receive',
  'spotlight.commandResult': 'navigation:receive',
  'navigation.openApp': 'navigation:open-app',
  'files.pick': 'files:pick',
  'files.open': 'files:open',
  'files.preview': 'files:preview',
  'files.reveal': 'files:reveal',
};

export interface HostBridgeHandlers {
  getTheme(): SdkThemeState;
  getUserSummary(): SdkUserSummary | null;
  getLaunchTicket?(): Promise<SdkLaunchTicket>;
  getCurrentRoute(): string;
  onReady(): void;
  onHandshakeFailed(code: RpcErrorCode, message: string): void;
  onSetTitle(title: string): void;
  onRequestClose(): void;
  onMinimize(): void;
  onFocus(): void;
  onSetDirty(dirty: boolean): void;
  onCreateNotification(input: {
    title: string;
    body: string;
    route?: string;
  }): Promise<{ id: string }>;
  onPublishContext(context: WorkspaceContextRef): void;
  onClearContext?(): void;
  onGetActiveBusinessContext?(): SdkActiveBusinessContext;
  onSetSpotlightCommands?(commands: SpotlightRegisteredCommandItem[]): void;
  onOpenSpotlight?(): void;
  onClipboardRecordCopy?(input: { text: string }): void;
  onOpenClipboard?(): void;
  onClipboardCompleteDrop?(): void;
  onContextMenuOpen?(payload: ContextMenuOpenPayload): ContextMenuOpenResult;
  onContextMenuClose?(payload: ContextMenuClosePayload): void;
  onOpenApp?(input: NavigationOpenAppPayload): Promise<void> | void;
  onGetAiAvailability?(): Promise<AiAvailability>;
  onSyncInvalidate?(input: SyncInvalidateRequest): void;
  /** Called whenever the explicit bridge connection lifecycle state changes. */
  onConnectionStateChange?(state: HostBridgeConnectionState): void;
  /** Called when a liveness probe (initial or secondary confirmation) proves the document is alive. */
  onLivenessRecovered?(): void;
  /** Called when liveness confirmation fails or a second load confirms the bridge disconnected. */
  onConfirmedDisconnected?(): void;
  /** Reserved for `factory.workspace`; re-gated in the dispatcher. */
  onFactoryRefreshCatalog?(): Promise<void>;
  onFactoryOpenPreview?(input: { previewId: string }): Promise<void>;
  /** Cross-app file intent actions routed via Host `FilesIntentRouter` to `files.workspace`. */
  onFilesPick?(input: FilesPickInput): Promise<FilesPickResult>;
  onFilesOpen?(input: FilesOpenPayload): Promise<void> | void;
  onFilesPreview?(input: FilesPreviewPayload): Promise<void> | void;
  onFilesReveal?(input: FilesRevealPayload): Promise<void> | void;
  /** Reserved exclusively for `files.workspace`; re-gated in the dispatcher. */
  onFilesIntentResolve?(input: FilesIntentResolvePayload): Promise<void> | void;
  onFilesIntentCancel?(input: FilesIntentCancelPayload): Promise<void> | void;
}

export type HostBridgeConnectionState =
  | 'STARTING'
  | 'READY'
  | 'PROBING'
  | 'UNRESPONSIVE'
  | 'UNVERIFIED'
  | 'DISCONNECTED'
  | 'DISPOSED';

export const DEFAULT_INITIAL_PROBE_TIMEOUT_MS = 400;
export const DEFAULT_CONFIRM_PROBE_TIMEOUT_MS = 900;

export interface HostRpcBridgeOptions {
  grantedApp: GrantedApp;
  instanceId: string;
  windowId: string;
  generation?: number;
  sessionEpoch?: number;
  /** Initial lifecycle state: `'STARTING'` for cold start / fresh handshake, `'DISCONNECTED'` after confirmed lost document. */
  initialState?: 'STARTING' | 'DISCONNECTED';
  handlers: HostBridgeHandlers;
  handshakeTimeoutMs?: number;
  maxRequestsPer10s?: number;
}

export interface InvokeSpotlightCommandOptions {
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type IframeLoadTransition =
  | 'mark_disconnected'
  | 'probe_liveness'
  | 'mark_unverified'
  | 'arm_timeout';

/**
 * Pure transition rule for `iframe.onLoad` against the active bridge generation.
 */
export function resolveIframeLoadTransition(input: {
  loadSeenForCurrentBridge: boolean;
  connectionState: HostBridgeConnectionState;
  supportsLivenessPing?: boolean;
}): IframeLoadTransition {
  if (
    input.loadSeenForCurrentBridge ||
    input.connectionState === 'DISPOSED' ||
    input.connectionState === 'DISCONNECTED' ||
    input.connectionState === 'PROBING' ||
    input.connectionState === 'UNRESPONSIVE' ||
    input.connectionState === 'UNVERIFIED'
  ) {
    return 'mark_disconnected';
  }
  if (input.connectionState === 'STARTING') {
    return 'arm_timeout';
  }
  return input.supportsLivenessPing ? 'probe_liveness' : 'mark_unverified';
}

export type HandshakeReadyAction = 'ignore_duplicate' | 'use_current' | 'rotate_bridge';

/**
 * Pure decision rule when `handshake:ready` arrives from an iframe window.
 */
export function resolveHandshakeReadyAction(input: {
  bridgeDisposed: boolean;
  handshakeComplete: boolean;
  handshakeInitiated: boolean;
  connectionState?: HostBridgeConnectionState;
  currentConnectionId?: string;
  incomingConnectionId?: string;
}): HandshakeReadyAction {
  if (
    input.bridgeDisposed ||
    input.handshakeComplete ||
    input.connectionState === 'DISCONNECTED' ||
    input.connectionState === 'DISPOSED'
  ) {
    return 'rotate_bridge';
  }
  if (input.handshakeInitiated) {
    if (
      input.currentConnectionId &&
      input.incomingConnectionId &&
      input.currentConnectionId === input.incomingConnectionId
    ) {
      return 'ignore_duplicate';
    }
    return 'rotate_bridge';
  }
  return 'use_current';
}
