import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/platform-api.js';

export type { components, operations, paths };
export type PlatformApiPaths = paths;
export type PlatformApiComponents = components;
export type PlatformApiOperations = operations;

export type PlatformApiClient = SwhiApiClient<paths>;

export function createPlatformApiClient(
  options?: SwhiApiClientOptions
): PlatformApiClient {
  return createSwhiApiClient<paths>(options);
}
