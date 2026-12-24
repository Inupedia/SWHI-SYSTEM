import {
  FileApiError,
  buildBinaryWriteHeaders,
  ensureBinaryJsonOk,
  fileApiClient,
  unwrapFileResult,
} from './client';
import {
  INSTANT_UPLOAD_MIN_BYTES,
  computeFileSha256,
  tryInstantFileUpload,
} from './instant-upload';
import type {
  CompleteResumableUploadBody,
  CompleteResumableUploadResponse,
  CreateResumableUploadBody,
  CreateResumableUploadResponse,
  DeleteResumableUploadResponse,
  GetResumableUploadResponse,
  UploadPartResponse,
} from './types';

interface UploadInput {
  locationId: string;
  parentId?: string | null;
  file: File;
  conflict?: 'fail' | 'keepBoth';
  replaceId?: string;
  ifMatch?: string;
}

export class UploadRestartRequiredError extends Error {
  constructor(message = '服务端暂存分片已失效或不可续传，请重新上传') {
    super(message);
    this.name = 'UploadRestartRequiredError';
  }
}

const NON_RETRYABLE_UPLOAD_STATUSES = new Set([400, 401, 403, 404, 409, 413, 422, 423, 507]);
export const MAX_UPLOAD_PART_RETRIES = 3;

export function isAbortError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && error.name === 'AbortError')
  );
}

export function isRetryablePartUploadError(error: unknown): boolean {
  if (isAbortError(error)) return false;
  if (error instanceof FileApiError) {
    if (NON_RETRYABLE_UPLOAD_STATUSES.has(error.status)) return false;
    return error.status === 429 || (error.status >= 500 && error.status < 600);
  }
  return error instanceof TypeError || error instanceof Error;
}

function waitAbortable(ms: number, signal: AbortSignal): Promise<void> {
  if (ms <= 0) {
    return signal.aborted
      ? Promise.reject(signal.reason ?? new DOMException('上传已取消', 'AbortError'))
      : Promise.resolve();
  }
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new DOMException('上传已取消', 'AbortError'));
      return;
    }
    const onAbort = () => {
      globalThis.clearTimeout(timer);
      reject(signal.reason ?? new DOMException('上传已取消', 'AbortError'));
    };
    const timer = globalThis.setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal.addEventListener('abort', onAbort, { once: true });
  });
}

export async function createResumableUpload(
  body: CreateResumableUploadBody,
  options?: { signal?: AbortSignal; idempotencyKey?: string; ifMatch?: string }
): Promise<CreateResumableUploadResponse> {
  const headers: Record<string, string> = {};
  if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/uploads', {
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '无法创建上传任务'
  );
}

export async function getResumableUpload(
  id: string,
  signal?: AbortSignal
): Promise<GetResumableUploadResponse> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/uploads/{id}', {
      params: { path: { id } },
      signal,
    }),
    '无法读取上传进度'
  );
}

export async function deleteResumableUpload(
  id: string,
  signal?: AbortSignal
): Promise<DeleteResumableUploadResponse> {
  return unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/uploads/{id}', {
      params: { path: { id } },
      signal,
    }),
    '无法取消上传任务'
  );
}

export async function completeResumableUpload(
  id: string,
  body: CompleteResumableUploadBody = {},
  options?: { signal?: AbortSignal; idempotencyKey?: string; ifMatch?: string }
): Promise<CompleteResumableUploadResponse> {
  const headers: Record<string, string> = {};
  if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/uploads/{id}/complete', {
      params: { path: { id } },
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '无法合并并保存已上传文件'
  );
}

export async function uploadResumablePart(
  uploadId: string,
  partIndex: number,
  slice: Blob,
  signal: AbortSignal
): Promise<UploadPartResponse> {
  const response = await fetch(
    `/api/v1/uploads/${encodeURIComponent(uploadId)}/parts/${partIndex}`,
    {
      method: 'PUT',
      credentials: 'include',
      signal,
      headers: buildBinaryWriteHeaders({ 'content-type': 'application/octet-stream' }),
      body: slice,
    }
  );
  return ensureBinaryJsonOk<UploadPartResponse>(response, `分片 #${partIndex + 1} 上传失败`);
}

export interface MultipartUploadSessionInfo {
  id: string;
  partSize: number;
  maxConcurrency: number;
  totalParts: number;
}

export interface MultipartUploadOptions {
  signal: AbortSignal;
  uploadId?: string;
  createIdempotencyKey?: string;
  retryBaseDelayMs?: number;
  /** Byte threshold above which client hashes file and attempts `/api/v1/uploads/instant` first (default 1 B in browser). */
  instantMinBytes?: number;
  onHashing?: (hashedBytes: number, totalBytes: number) => void;
  onSession?: (session: MultipartUploadSessionInfo) => void;
  onProgress?: (confirmedBytes: number, uploadedPartCount: number, totalPartCount: number) => void;
  onVerifying?: () => void;
}

export type MultipartUploadCompletion = CompleteResumableUploadResponse & {
  instant?: boolean;
};

export async function uploadFileMultipart(
  input: UploadInput,
  options: MultipartUploadOptions
): Promise<MultipartUploadCompletion> {
  const { file, locationId, parentId, replaceId, conflict = 'fail', ifMatch } = input;
  const {
    signal,
    uploadId,
    createIdempotencyKey,
    retryBaseDelayMs = 300,
    instantMinBytes = INSTANT_UPLOAD_MIN_BYTES,
    onHashing,
    onSession,
    onProgress,
    onVerifying,
  } = options;

  if (!uploadId && file.size > 0 && file.size >= instantMinBytes) {
    try {
      const sha256 = await computeFileSha256(file, signal, onHashing);
      const instant = await tryInstantFileUpload({
        locationId,
        parentId: parentId ?? null,
        replaceId,
        name: file.name,
        mime: file.type || 'application/octet-stream',
        sizeBytes: file.size,
        sha256,
        conflict,
        ifMatch,
        idempotencyKey: createIdempotencyKey ? `instant:${createIdempotencyKey}` : undefined,
        signal,
      });
      if (instant.instant) {
        onProgress?.(file.size, 1, 1);
        onVerifying?.();
        return { nodeId: instant.nodeId, instant: true };
      }
    } catch (err) {
      if (isAbortError(err)) throw err;
      if (
        err instanceof FileApiError &&
        (err.status === 401 ||
          err.status === 403 ||
          err.status === 409 ||
          err.status === 413 ||
          err.status === 423)
      ) {
        throw err;
      }
      // Any transient preflight failure falls back cleanly to standard multipart upload
    }
  }

  let sessionId: string;
  let partSize = 8 * 1024 * 1024;
  let maxConcurrency = 4;
  const confirmedParts = new Map<number, number>();

  if (uploadId) {
    let status: GetResumableUploadResponse;
    try {
      status = await getResumableUpload(uploadId, signal);
    } catch (error) {
      if (error instanceof FileApiError && (error.status === 404 || error.code === 'UPLOAD_EXPIRED')) {
        throw new UploadRestartRequiredError('上传会话已过期，无法续传，请重新上传');
      }
      throw error;
    }

    if (status.nodeId) {
      onProgress?.(file.size, status.uploadedParts.length, status.uploadedParts.length);
      return { nodeId: status.nodeId };
    }
    if (status.restartRequired || !status.resumable) {
      throw new UploadRestartRequiredError('服务端分片状态不可续传，请重新上传');
    }

    sessionId = status.id;
    partSize = Math.max(1, status.partSize);
    maxConcurrency = Math.max(1, status.maxConcurrency);
    for (const part of status.uploadedParts) {
      confirmedParts.set(part.partIndex, part.sizeBytes);
    }
  } else {
    const created = await createResumableUpload(
      {
        locationId,
        parentId: parentId ?? null,
        replaceId,
        name: file.name,
        mime: file.type,
        sizeBytes: file.size,
        mode: 'multipart',
        conflictPolicy: conflict === 'keepBoth' ? 'keepBoth' : 'ask',
        ifMatch,
      },
      { signal, idempotencyKey: createIdempotencyKey, ifMatch }
    );
    sessionId = created.id;
    partSize = Math.max(1, created.partSize);
    maxConcurrency = Math.max(1, created.maxConcurrency);
  }

  const totalParts = file.size === 0 ? 0 : Math.ceil(file.size / partSize);
  onSession?.({ id: sessionId, partSize, maxConcurrency, totalParts });

  const sumConfirmedBytes = (): number => {
    let sum = 0;
    for (const size of confirmedParts.values()) sum += size;
    return Math.min(file.size, sum);
  };

  onProgress?.(sumConfirmedBytes(), confirmedParts.size, totalParts);

  if (totalParts > 0) {
    const pendingIndices: number[] = [];
    for (let i = 0; i < totalParts; i += 1) {
      if (!confirmedParts.has(i)) pendingIndices.push(i);
    }

    if (pendingIndices.length > 0) {
      const batchController = new AbortController();
      const onOuterAbort = () => batchController.abort(signal.reason);
      if (signal.aborted) {
        batchController.abort(signal.reason);
      } else {
        signal.addEventListener('abort', onOuterAbort, { once: true });
      }

      let cursor = 0;
      let firstError: unknown = null;

      const uploadPartWithRetry = async (partIndex: number): Promise<void> => {
        const start = partIndex * partSize;
        const end = Math.min(start + partSize, file.size);
        let attempt = 0;
        for (;;) {
          if (batchController.signal.aborted) {
            throw batchController.signal.reason ?? new DOMException('上传已取消', 'AbortError');
          }
          try {
            const slice = file.slice(start, end);
            const result = await uploadResumablePart(
              sessionId,
              partIndex,
              slice,
              batchController.signal
            );
            confirmedParts.set(partIndex, result.sizeBytes);
            onProgress?.(sumConfirmedBytes(), confirmedParts.size, totalParts);
            return;
          } catch (error) {
            if (signal.aborted || batchController.signal.aborted) throw error;
            if (!isRetryablePartUploadError(error) || attempt >= MAX_UPLOAD_PART_RETRIES) {
              throw error;
            }
            attempt += 1;
            const delayMs = retryBaseDelayMs * 2 ** (attempt - 1);
            await waitAbortable(delayMs, batchController.signal);
          }
        }
      };

      const workerCount = Math.min(maxConcurrency, pendingIndices.length);
      const workers = Array.from({ length: workerCount }, async () => {
        while (cursor < pendingIndices.length) {
          if (batchController.signal.aborted || firstError !== null) return;
          const nextIndex = pendingIndices[cursor]!;
          cursor += 1;
          try {
            await uploadPartWithRetry(nextIndex);
          } catch (error) {
            if (firstError === null) {
              firstError = error;
              batchController.abort(error);
            }
            return;
          }
        }
      });

      try {
        await Promise.all(workers);
      } finally {
        signal.removeEventListener('abort', onOuterAbort);
      }

      if (firstError !== null) throw firstError;
      if (signal.aborted) {
        throw signal.reason ?? new DOMException('上传已取消', 'AbortError');
      }
    }
  }

  onVerifying?.();
  const completeIdempotencyKey = `upload-complete:${sessionId}:${conflict}:${ifMatch ?? ''}`;
  return completeResumableUpload(
    sessionId,
    { conflict },
    { signal, idempotencyKey: completeIdempotencyKey, ifMatch }
  );
}
