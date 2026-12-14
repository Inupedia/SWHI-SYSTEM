export { WorkspaceSdkError } from './errors.js';
export { defineWorkspaceApp } from './define-app.js';
export {
  createWorkspaceClient,
  createWorkspaceClientFromTransport,
  type CreateWorkspaceClientOptions,
  type WorkspaceClient,
} from './client.js';
export {
  connectIframePortTransport,
  createMessagePortTransport,
  type IframeHandshakeOptions,
  type PortTransportOptions,
  type RpcTransport,
} from './transport/port-transport.js';
export {
  AppManifestSchema,
  hasPermission,
  RPC_DEFAULT_TIMEOUT_MS,
  RPC_MAX_MESSAGE_BYTES,
  RPC_PROTOCOL,
  RPC_VERSION,
  type AppCapability,
  type AppManifest,
  type AppRuntimeState,
  type BootInfo,
  type PermissionCode,
  type RpcErrorCode,
  type SdkLaunchTicket,
  type SdkPermissions,
  type SdkThemeState,
  type SdkUserSummary,
  type SpotlightCommandItem,
  type WorkspaceContextRef,
} from '@swhi/system-contracts';
