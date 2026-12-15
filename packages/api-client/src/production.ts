import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/production-api.js';

export type { components, operations, paths };

export type ProductionApiClient = SwhiApiClient<paths>;

export function createProductionApiClient(
  options?: SwhiApiClientOptions
): ProductionApiClient {
  return createSwhiApiClient<paths>(options);
}
