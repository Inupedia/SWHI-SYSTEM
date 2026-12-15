import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import type { components, operations, paths } from './generated/file-api.js';

export type { components, operations, paths };
export type FileApiPaths = paths;
export type FileApiComponents = components;
export type FileApiOperations = operations;

export type FileApiClient = SwhiApiClient<paths>;

export function createFileApiClient(
  options?: SwhiApiClientOptions
): FileApiClient {
  return createSwhiApiClient<paths>(options);
}
