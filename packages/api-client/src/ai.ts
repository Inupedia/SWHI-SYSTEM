import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/ai-api.js';

export type { components, operations, paths };
export type AiApiPaths = paths;
export type AiApiComponents = components;
export type AiApiOperations = operations;

export type AiApiClient = SwhiApiClient<paths>;

export function createAiApiClient(options?: SwhiApiClientOptions): AiApiClient {
  return createSwhiApiClient<paths>(options);
}
