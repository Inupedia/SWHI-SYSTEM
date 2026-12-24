import type { FileApiOperations } from '@swhi/api-client/files';
import { fileApiClient, unwrapFileResult } from './client';
import { hashBlobIncremental } from './sha256-core';
import type { HashWorkerMessage } from './sha256.worker';

/**
 * In real browsers (`typeof Worker === 'function'`), preflight all non-empty files (`>= 1` byte)
 * so any duplicate SHA-256 instant-uploads with zero bytes re-transmitted.
 * In Worker-less test environments (e.g. jsdom), default to `8 MiB` unless `instantMinBytes` is explicitly passed.
 */
export const INSTANT_UPLOAD_MIN_BYTES = typeof Worker === 'function' ? 1 : 8 * 1024 * 1024;

export type InstantUploadPreflightResult =
  FileApiOperations['tryInstantUpload']['responses'][200]['content']['application/json'];

/**
 * Computes incremental SHA-256 of a `File` / `Blob` inside a dedicated Web Worker
 * (avoiding main-thread UI stalls and multi-GiB RAM spikes), falling back to chunked
 * incremental hashing when `Worker` is unavailable (e.g. jsdom test runner).
 */
export async function computeFileSha256(
  file: Blob,
  signal?: AbortSignal,
  onProgress?: (hashedBytes: number, totalBytes: number) => void
): Promise<string> {
  if (signal?.aborted) {
    throw signal.reason ?? new DOMException('上传已取消', 'AbortError');
  }

  if (typeof Worker === 'function') {
    try {
      return await new Promise<string>((resolve, reject) => {
        const worker = new Worker(new URL('./sha256.worker.ts', import.meta.url), {
          type: 'module',
        });

        const cleanup = () => {
          signal?.removeEventListener('abort', onAbort);
          worker.terminate();
        };

        const onAbort = () => {
          cleanup();
          reject(signal?.reason ?? new DOMException('上传已取消', 'AbortError'));
        };

        if (signal) {
          signal.addEventListener('abort', onAbort, { once: true });
        }

        worker.onmessage = (ev: MessageEvent<HashWorkerMessage>) => {
          const msg = ev.data;
          if (msg.type === 'progress') {
            onProgress?.(msg.hashedBytes, msg.totalBytes);
            return;
          }
          cleanup();
          if (msg.type === 'done') {
            resolve(msg.sha256);
          } else {
            reject(new Error(msg.error || 'Worker SHA-256 computation failed'));
          }
        };

        worker.onerror = () => {
          cleanup();
          hashBlobIncremental(file, signal, 4 * 1024 * 1024, onProgress).then(resolve, reject);
        };

        worker.postMessage({ id: 1, file });
      });
    } catch (err) {
      if (signal?.aborted) throw err;
      return hashBlobIncremental(file, signal, 4 * 1024 * 1024, onProgress);
    }
  }

  return hashBlobIncremental(file, signal, 4 * 1024 * 1024, onProgress);
}

export async function tryInstantFileUpload(params: {
  locationId: string;
  parentId: string | null;
  replaceId?: string;
  name: string;
  mime: string;
  sizeBytes: number;
  sha256: string;
  conflict: 'fail' | 'keepBoth';
  ifMatch?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
}): Promise<InstantUploadPreflightResult> {
  const headers: Record<string, string> = {};
  if (params.ifMatch) headers['If-Match'] = params.ifMatch;
  if (params.idempotencyKey) headers['Idempotency-Key'] = params.idempotencyKey;

  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/uploads/instant', {
      body: {
        locationId: params.locationId,
        parentId: params.parentId,
        ...(params.replaceId ? { replaceId: params.replaceId } : {}),
        name: params.name,
        mime: params.mime || 'application/octet-stream',
        sizeBytes: params.sizeBytes,
        sha256: params.sha256,
        conflict: params.conflict,
      },
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: params.signal,
    }),
    '秒传预检失败'
  );
}
