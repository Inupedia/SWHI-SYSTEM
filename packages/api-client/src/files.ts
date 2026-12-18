import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from './core.js';
import { unwrapApiResponse } from './error.js';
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

export type CheckoutFileInput = NonNullable<
  FileApiOperations['checkoutFileLock']['requestBody']
>['content']['application/json'];
export type CheckoutFileResult =
  FileApiOperations['checkoutFileLock']['responses'][200]['content']['application/json'];
export type RenewFileLockInput = NonNullable<
  FileApiOperations['renewFileLock']['requestBody']
>['content']['application/json'];
export type RenewFileLockResult =
  FileApiOperations['renewFileLock']['responses'][200]['content']['application/json'];
export type CheckinFileInput = NonNullable<
  FileApiOperations['checkinFileLock']['requestBody']
>['content']['application/json'];
export type CheckinFileResult =
  FileApiOperations['checkinFileLock']['responses'][200]['content']['application/json'];
export type ReleaseFileLockInput = NonNullable<
  FileApiOperations['releaseFileLock']['requestBody']
>['content']['application/json'];
export type ReleaseFileLockResult =
  FileApiOperations['releaseFileLock']['responses'][200]['content']['application/json'];
export type FileLockStatusResult =
  FileApiOperations['getFileLockStatus']['responses'][200]['content']['application/json'];

export interface FilesEditLockClient {
  checkout(
    nodeId: string,
    input?: CheckoutFileInput,
    options?: { ifMatch?: string; idempotencyKey?: string; signal?: AbortSignal }
  ): Promise<CheckoutFileResult>;
  renewLock(
    nodeId: string,
    input?: RenewFileLockInput,
    options?: { lockToken?: string; signal?: AbortSignal }
  ): Promise<RenewFileLockResult>;
  checkin(
    nodeId: string,
    input?: CheckinFileInput,
    options?: { lockToken?: string; ifMatch?: string; signal?: AbortSignal }
  ): Promise<CheckinFileResult>;
  releaseLock(
    nodeId: string,
    input?: ReleaseFileLockInput,
    options?: { lockToken?: string; signal?: AbortSignal }
  ): Promise<ReleaseFileLockResult>;
  getLockStatus(nodeId: string, options?: { signal?: AbortSignal }): Promise<FileLockStatusResult>;
}

/**
 * Typed collaborative CAD/WPS edit-lock facade matching the ADR-025 checkout/checkin protocol:
 * `checkout`, `renewLock`, `checkin`, `releaseLock`, `getLockStatus`.
 */
export function createFilesEditLockClient(client: FileApiClient): FilesEditLockClient {
  return {
    async checkout(nodeId, input, options) {
      const headers: Record<string, string> = {};
      if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
      if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
      return unwrapApiResponse(
        await client.POST('/api/v1/nodes/{id}/lock/checkout', {
          params: { path: { id: nodeId } },
          body: input ?? {},
          ...(Object.keys(headers).length ? { headers } : {}),
          signal: options?.signal,
        }),
        { fallbackMessage: 'Failed to check out file for editing' }
      );
    },
    async renewLock(nodeId, input, options) {
      const headers: Record<string, string> = {};
      if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
      return unwrapApiResponse(
        await client.POST('/api/v1/nodes/{id}/lock/renew', {
          params: { path: { id: nodeId } },
          body: input ?? {},
          ...(Object.keys(headers).length ? { headers } : {}),
          signal: options?.signal,
        }),
        { fallbackMessage: 'Failed to renew file edit lock' }
      );
    },
    async checkin(nodeId, input, options) {
      const headers: Record<string, string> = {};
      if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
      if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
      return unwrapApiResponse(
        await client.POST('/api/v1/nodes/{id}/lock/checkin', {
          params: { path: { id: nodeId } },
          body: input ?? {},
          ...(Object.keys(headers).length ? { headers } : {}),
          signal: options?.signal,
        }),
        { fallbackMessage: 'Failed to check in file' }
      );
    },
    async releaseLock(nodeId, input, options) {
      const headers: Record<string, string> = {};
      if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
      return unwrapApiResponse(
        await client.POST('/api/v1/nodes/{id}/lock/release', {
          params: { path: { id: nodeId } },
          body: input ?? {},
          ...(Object.keys(headers).length ? { headers } : {}),
          signal: options?.signal,
        }),
        { fallbackMessage: 'Failed to release file edit lock' }
      );
    },
    async getLockStatus(nodeId, options) {
      return unwrapApiResponse(
        await client.GET('/api/v1/nodes/{id}/lock', {
          params: { path: { id: nodeId } },
          signal: options?.signal,
        }),
        { fallbackMessage: 'Failed to query file edit lock status' }
      );
    },
  };
}
