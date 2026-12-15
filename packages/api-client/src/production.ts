import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/production-api.js';

export type { components, operations, paths };
export type ProductionApiPaths = paths;
export type ProductionApiComponents = components;
export type ProductionApiOperations = operations;

export type ProductionApiClient = SwhiApiClient<paths>;

export function createProductionApiClient(
  options?: SwhiApiClientOptions
): ProductionApiClient {
  return createSwhiApiClient<paths>(options);
}
