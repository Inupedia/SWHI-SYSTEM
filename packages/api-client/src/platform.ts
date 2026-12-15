import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/platform-api.js';
import { createPlatformSdk, type PlatformSdk } from './generated/platform-api.sdk.js';

export type { components, operations, paths };
export type PlatformApiPaths = paths;
export type PlatformApiComponents = components;
export type PlatformApiOperations = operations;
export type PlatformApiClient = SwhiApiClient<paths>;

export { createPlatformSdk, type PlatformSdk };

export {
  createSwhiTransport,
  type SwhiCallOptions,
  type SwhiHttpMethod,
  type SwhiRequestInput,
  type SwhiTransport,
  type SwhiTransportOptions,
} from './transport.js';

export function createPlatformApiClient(
  options?: SwhiApiClientOptions
): PlatformApiClient {
  return createSwhiApiClient<paths>(options);
}
