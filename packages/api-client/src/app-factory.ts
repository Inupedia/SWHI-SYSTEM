import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/app-factory.js';

export type { components, operations, paths };
export type AppFactoryApiPaths = paths;
export type AppFactoryApiComponents = components;
export type AppFactoryApiOperations = operations;

export type AppFactoryApiClient = SwhiApiClient<paths>;

export function createAppFactoryApiClient(
  options?: SwhiApiClientOptions
): AppFactoryApiClient {
  return createSwhiApiClient<paths>(options);
}
