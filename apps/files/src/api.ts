import {
  DEFAULT_CSRF_HEADER_NAME,
  SwhiApiError,
  toSwhiApiError,
  unwrapApiResponse,
  type ExtractFetchData,
  type SwhiApiErrorInit,
} from '@swhi/api-client';
import {
  createFileApiClient,
  type FileApiOperations,
} from '@swhi/api-client/files';
import type { FileListResponse, FileNode, FileRef, FileTag, StorageLocation } from '@swhi/system-contracts';

export type FileAuthMeResponse =
  FileApiOperations['getFileAuthMe']['responses'][200]['content']['application/json'];

export type FileAuthAuthenticatedResponse =
  FileApiOperations['redeemFileLaunchTicket']['responses'][200]['content']['application/json'];

export type DownloadTarget =
  FileApiOperations['createDownloadTask']['requestBody']['content']['application/json'];

export type DownloadStatus =
  FileApiOperations['getDownloadTask']['responses'][200]['content']['application/json'];

export type FileSharing =
  FileApiOperations['getNodeShares']['responses'][200]['content']['application/json'];

export type FileVersion =
  FileApiOperations['listNodeVersions']['responses'][200]['content']['application/json']['versions'][number];

export type CreateReferenceRequest =
  FileApiOperations['createFileReference']['requestBody']['content']['application/json'];

export type CreateReferenceResponse =
  FileApiOperations['createFileReference']['responses'][201]['content']['application/json'];

export type ResolveReferenceResponse =
  FileApiOperations['resolveFileReference']['responses'][200]['content']['application/json'];

export type ResourceLink =
  FileApiOperations['listReferenceLinks']['responses'][200]['content']['application/json']['links'][number];

export type FolderShortcut =
  FileApiOperations['listFolderShortcuts']['responses'][200]['content']['application/json']['shortcuts'][number];

export type FilePreviewRepresentation =
  FileApiOperations['getFilePreview']['parameters']['path']['representation'];

export type CreateResumableUploadBody =
  FileApiOperations['createResumableUpload']['requestBody']['content']['application/json'];

export type CreateResumableUploadResponse =
  FileApiOperations['createResumableUpload']['responses'][201]['content']['application/json'];

export type GetResumableUploadResponse =
  FileApiOperations['getResumableUpload']['responses'][200]['content']['application/json'];

export type DeleteResumableUploadResponse =
  FileApiOperations['cancelResumableUpload']['responses'][200]['content']['application/json'];

export type CompleteResumableUploadBody =
  NonNullable<FileApiOperations['completeResumableUpload']['requestBody']>['content']['application/json'];

export type CompleteResumableUploadResponse =
  FileApiOperations['completeResumableUpload']['responses'][200]['content']['application/json'];

export type UploadPartResponse =
  FileApiOperations['uploadResumablePart']['responses'][200]['content']['application/json'];

type ListNodesQuery = NonNullable<FileApiOperations['listNodes']['parameters']['query']>;

export type FileSearchFilters = Pick<
  ListNodesQuery,
  'locationId' | 'extension' | 'kind' | 'modifiedFrom' | 'modifiedTo' | 'minSize' | 'maxSize' | 'owner' | 'tag'
>;

export interface ListNodesParams extends FileSearchFilters {
  view: NonNullable<ListNodesQuery['view']>;
  locationId?: string;
  parentId?: string | null;
  focusId?: string;
  imageStep?: ListNodesQuery['imageStep'];
  foldersOnly?: boolean;
  search?: string;
  sort?: ListNodesQuery['sort'];
  cursor?: string;
  limit?: number;
  page?: number;
  pageSize?: number;
}

export class FileApiError extends SwhiApiError {
  constructor(
    statusOrInit: number | SwhiApiErrorInit,
    code?: string,
    message?: string
  ) {
    if (typeof statusOrInit === 'number') {
      super({
        status: statusOrInit,
        code: code ?? `HTTP_${statusOrInit}`,
        message: message ?? `请求失败 (${statusOrInit})`,
      });
    } else {
      super(statusOrInit);
    }
    this.name = 'FileApiError';
  }

  static fromSwhiApiError(error: SwhiApiError): FileApiError {
    if (error instanceof FileApiError) {
      return error;
    }
    return new FileApiError({
      status: error.status,
      code: error.code,
      message: error.message,
      requestId: error.requestId,
      fieldErrors: error.fieldErrors,
      details: error.details,
      rawBody: error.rawBody,
      cause: error.cause,
    });
  }
}

export const fileApiClient = createFileApiClient();

export function getFileCsrfToken(): string | null {
  return fileApiClient.csrf.get();
}

export function setFileCsrfToken(token: string | null | undefined): void {
  fileApiClient.csrf.set(token);
}

export function clearFileCsrfToken(): void {
  fileApiClient.csrf.clear();
}

function clearCsrfOnUnauthorized(status: number): void {
  if (status === 401) {
    fileApiClient.csrf.clear();
  }
}

function unwrapFileResult<TResult extends { data?: unknown; error?: unknown; response: Response }>(
  result: TResult,
  fallbackMessage: string
): ExtractFetchData<TResult> {
  return unwrapApiResponse(result, {
    fallbackMessage,
    mapError: (apiError, response) => {
      clearCsrfOnUnauthorized(response.status);
      return FileApiError.fromSwhiApiError(apiError);
    },
  });
}

async function ensureBinaryJsonOk<T>(res: Response, fallbackMessage: string): Promise<T> {
  let body: unknown = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (!res.ok) {
    clearCsrfOnUnauthorized(res.status);
    throw FileApiError.fromSwhiApiError(
      toSwhiApiError(body, res, { fallbackMessage })
    );
  }
  return body as T;
}

function buildBinaryWriteHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  const token = fileApiClient.csrf.get();
  if (token) {
    headers[DEFAULT_CSRF_HEADER_NAME] = token;
  }
  return headers;
}

export async function checkFileSession(): Promise<FileAuthMeResponse | null> {
  try {
    const result = await fileApiClient.GET('/api/v1/auth/me');
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status);
      return null;
    }
    if (result.data.authenticated) {
      fileApiClient.csrf.set(result.data.csrfToken);
      return result.data;
    }
    fileApiClient.csrf.clear();
    return { authenticated: false, user: null };
  } catch {
    return null;
  }
}

export async function logoutFileSession(): Promise<void> {
  try {
    await fileApiClient.POST('/api/v1/auth/logout');
  } catch {
    // Best-effort clear before redeeming a fresh launch ticket
  } finally {
    fileApiClient.csrf.clear();
  }
}

export async function redeemFileLaunchTicket(
  ticket: string
): Promise<FileAuthAuthenticatedResponse | null> {
  try {
    fileApiClient.csrf.clear();
    const result = await fileApiClient.POST('/api/v1/auth/redeem-ticket', {
      body: { ticket },
    });
    if (result.error !== undefined || !result.response.ok || !result.data) {
      clearCsrfOnUnauthorized(result.response.status);
      return null;
    }
    fileApiClient.csrf.set(result.data.csrfToken);
    return result.data;
  } catch {
    return null;
  }
}

export async function fetchLocations(): Promise<StorageLocation[]> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/locations'),
    '无法加载存储位置列表'
  );
  return data.locations;
}

export async function syncExternalLocation(
  locationId: string
): Promise<{ accepted: boolean }> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/locations/{locationId}/sync', {
      params: { path: { locationId } },
    }),
    '刷新外部存储失败'
  );
}

export async function fetchNodes(
  params: ListNodesParams,
  signal?: AbortSignal
): Promise<FileListResponse> {
  const useCursorMode = params.cursor !== undefined || params.limit !== undefined;
  const query: ListNodesQuery = useCursorMode
    ? {
        view: params.view,
        limit: params.limit ?? 100,
        ...(params.cursor ? { cursor: params.cursor } : {}),
      }
    : {
        view: params.view,
        page: params.page ?? 1,
        pageSize: params.pageSize ?? 50,
      };
  if (params.locationId) query.locationId = params.locationId;
  if (params.parentId) query.parentId = params.parentId;
  if (params.focusId) query.focusId = params.focusId;
  if (params.imageStep) query.imageStep = params.imageStep;
  if (params.foldersOnly) query.foldersOnly = '1';
  if (params.search?.trim()) query.search = params.search.trim();
  if (params.sort) query.sort = params.sort;
  if (params.extension) query.extension = params.extension;
  if (params.kind) query.kind = params.kind;
  if (params.modifiedFrom) query.modifiedFrom = params.modifiedFrom;
  if (params.modifiedTo) query.modifiedTo = params.modifiedTo;
  if (params.minSize !== undefined) query.minSize = params.minSize;
  if (params.maxSize !== undefined) query.maxSize = params.maxSize;
  if (params.owner) query.owner = params.owner;
  if (params.tag) query.tag = params.tag;

  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes', {
      params: { query },
      signal,
    }),
    '加载文件目录失败'
  );
}

export async function fetchNode(id: string, signal?: AbortSignal): Promise<FileNode> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}', {
      params: { path: { id } },
      signal,
    }),
    '无法打开文件链接'
  );
  return data.node;
}

export async function createFolder(
  input: FileApiOperations['createFolder']['requestBody']['content']['application/json'],
  signal?: AbortSignal
): Promise<FileNode> {
  const data = unwrapFileResult(
    await fileApiClient.POST('/api/v1/folders', {
      body: input,
      signal,
    }),
    '新建文件夹失败'
  );
  return data.node;
}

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
  // Network failures (TypeError from fetch, connection drops, etc.)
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
  return ensureBinaryJsonOk<UploadPartResponse>(
    response,
    `分片 #${partIndex + 1} 上传失败`
  );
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
  onSession?: (session: MultipartUploadSessionInfo) => void;
  onProgress?: (confirmedBytes: number, uploadedPartCount: number, totalPartCount: number) => void;
  onVerifying?: () => void;
}

/**
 * Parallel multipart streaming upload pipeline:
 * - Session lifecycle strictly via typed `@swhi/api-client/files` (`createResumableUpload`,
 *   `getResumableUpload`, `completeResumableUpload`, `deleteResumableUpload`).
 * - Binary parts streamed via `PUT /api/v1/uploads/:id/parts/:partIndex` using `file.slice(start, end)`.
 * - Supports zero-byte files, server-configured `partSize` / `maxConcurrency`, pause/resume skipping
 *   confirmed `uploadedParts`, `restartRequired` detection, bounded per-part retries, and `Idempotency-Key`/`If-Match`.
 */
export async function uploadFileMultipart(
  input: UploadInput,
  options: MultipartUploadOptions
): Promise<CompleteResumableUploadResponse> {
  const { file, locationId, parentId, replaceId, conflict = 'fail', ifMatch } = input;
  const {
    signal,
    uploadId,
    createIdempotencyKey,
    retryBaseDelayMs = 300,
    onSession,
    onProgress,
    onVerifying,
  } = options;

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
            const result = await uploadResumablePart(sessionId, partIndex, slice, batchController.signal);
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

      if (firstError !== null) {
        throw firstError;
      }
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

/**
 * Native XHR multipart/form-data upload with byte-level upload progress events.
 * Reads `X-CSRF-Token` from the shared `fileApiClient.csrf` store.
 */
export async function uploadFile(
  input: UploadInput,
  signal: AbortSignal,
  onProgress: (bytes: number) => void
): Promise<FileNode> {
  const q = new URLSearchParams({ locationId: input.locationId });
  if (input.parentId) q.set('parentId', input.parentId);
  if (input.conflict) q.set('conflict', input.conflict);
  if (input.replaceId) q.set('replaceId', input.replaceId);
  const form = new FormData();
  form.append('file', input.file, input.file.name);

  const res = await new Promise<Response>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason);
      return;
    }
    const xhr = new XMLHttpRequest();
    const abort = () => xhr.abort();
    xhr.open('POST', `/api/v1/files/upload?${q.toString()}`);
    xhr.withCredentials = true;
    for (const [name, value] of Object.entries(buildBinaryWriteHeaders())) {
      xhr.setRequestHeader(name, value);
    }
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round((input.file.size * event.loaded) / event.total));
    };
    xhr.onload = () =>
      resolve(
        new Response(xhr.responseText, {
          status: xhr.status,
          headers: { 'content-type': 'application/json' },
        })
      );
    xhr.onerror = () => reject(new Error('上传连接中断'));
    xhr.onabort = () => reject(signal.reason ?? new DOMException('上传已取消', 'AbortError'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(form);
  });
  const data = await ensureBinaryJsonOk<{ node: FileNode }>(res, '上传文件失败');
  return data.node;
}

/**
 * Resumable chunked upload: uses typed `fileApiClient` for JSON session lifecycle
 * (`GET/POST /api/v1/uploads`, `POST /api/v1/uploads/{id}/complete`) and preserves
 * native `fetch` `application/octet-stream` streaming for `PATCH /api/v1/uploads/{id}`.
 */
export async function uploadFileInChunks(
  input: UploadInput,
  options: {
    signal: AbortSignal;
    uploadId?: string;
    onSession: (uploadId: string) => void;
    onProgress: (bytes: number) => void;
  }
): Promise<void> {
  type UploadPosition = { id: string; offset: number; nodeId?: string | null };
  const { file, locationId, replaceId, parentId, conflict = 'fail' } = input;
  const { signal, uploadId, onSession, onProgress } = options;
  const chunkSize = 4 * 1024 * 1024;

  let position: UploadPosition | undefined;
  if (uploadId) {
    try {
      position = unwrapFileResult(
        await fileApiClient.GET('/api/v1/uploads/{id}', {
          params: { path: { id: uploadId } },
          signal,
        }),
        '无法读取上传进度'
      );
    } catch (error) {
      if (!(error instanceof FileApiError && error.code === 'UPLOAD_EXPIRED')) throw error;
    }
  }
  if (!position) {
    position = unwrapFileResult(
      await fileApiClient.POST('/api/v1/uploads', {
        body: {
          locationId,
          parentId: parentId ?? null,
          replaceId,
          name: file.name,
          mime: file.type,
          sizeBytes: file.size,
        },
        signal,
      }),
      '无法创建上传任务'
    );
  }
  onSession(position.id);
  onProgress(position.offset);
  if (position.nodeId) return;

  const chunkEndpoint = `/api/v1/uploads/${encodeURIComponent(position.id)}`;
  let offset = position.offset;
  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const response = await fetch(`${chunkEndpoint}?offset=${offset}`, {
      method: 'PATCH',
      credentials: 'include',
      signal,
      headers: buildBinaryWriteHeaders({ 'content-type': 'application/octet-stream' }),
      body: file.slice(offset, end),
    });
    const result = await ensureBinaryJsonOk<{ offset: number }>(
      response,
      '分片上传失败，可从已上传位置重试'
    );
    if (result.offset !== end) throw new Error('服务端返回的分片位置不一致，请重试');
    offset = result.offset;
    onProgress(offset);
  }

  unwrapFileResult(
    await fileApiClient.POST('/api/v1/uploads/{id}/complete', {
      params: { path: { id: position.id } },
      body: { conflict },
      signal,
    }),
    '无法保存已上传文件'
  );
}

export async function startDownload(
  target: DownloadTarget,
  signal: AbortSignal
): Promise<{ id: string; url: string }> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/downloads', {
      body: target,
      signal,
    }),
    '无法创建下载任务'
  );
}

export async function readDownload(id: string, signal: AbortSignal): Promise<DownloadStatus> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/downloads/{id}', {
      params: { path: { id } },
      signal,
    }),
    '无法查询下载进度'
  );
}

export async function stopDownload(id: string): Promise<{ status: DownloadStatus['status'] }> {
  return unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/downloads/{id}', {
      params: { path: { id } },
    }),
    '无法取消下载'
  );
}

export type ArchiveAction = { kind: 'compress'; ids: string[] } | { kind: 'extract'; id: string };

export async function organizeArchive(
  action: ArchiveAction,
  destination: {
    locationId: string;
    parentId: string | null;
    name: string;
    conflict: 'fail' | 'keepBoth';
  },
  signal: AbortSignal
): Promise<{ nodeId: string }> {
  if (action.kind === 'compress') {
    return unwrapFileResult(
      await fileApiClient.POST('/api/v1/files/archive', {
        body: { ...destination, ids: action.ids },
        signal,
      }),
      '无法整理 ZIP 归档'
    );
  }
  const result = unwrapFileResult(
    await fileApiClient.POST('/api/v1/files/{id}/extract', {
      params: { path: { id: action.id } },
      body: destination,
      signal,
    }),
    '无法整理 ZIP 归档'
  );
  return { nodeId: result.nodeId };
}

export async function copyNode(
  id: string,
  destination: { locationId: string; parentId: string | null },
  conflict: 'fail' | 'keepBoth' = 'fail'
): Promise<{ nodeId: string; name: string }> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/copy', {
      params: { path: { id } },
      body: { ...destination, conflict },
    }),
    '复制文件失败'
  );
}

export async function relocateNode(
  id: string,
  destination: { locationId: string; parentId: string | null },
  conflict: 'fail' | 'keepBoth'
): Promise<void> {
  unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/relocate', {
      params: { path: { id } },
      body: { ...destination, conflict },
    }),
    '移动文件失败'
  );
}

export async function patchNode(
  id: string,
  patch: { name?: string; parentId?: string | null; isFavorite?: boolean; conflict?: 'fail' | 'keepBoth' }
): Promise<FileNode> {
  const data = unwrapFileResult(
    await fileApiClient.PATCH('/api/v1/nodes/{id}', {
      params: { path: { id } },
      body: patch,
    }),
    '更新文件属性失败'
  );
  return data.node;
}

export async function fetchFileSharing(
  id: string,
  query: string,
  signal: AbortSignal
): Promise<FileSharing> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/share', {
      params: {
        path: { id },
        query: { q: query },
      },
      signal,
    }),
    '无法读取共享权限'
  );
}

export async function shareNode(id: string, recipientId: string): Promise<void> {
  unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/share', {
      params: { path: { id } },
      body: { recipientId },
    }),
    '共享文件失败'
  );
}

export async function revokeNodeShare(id: string, grantId: string): Promise<void> {
  unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/nodes/{id}/share/{grantId}', {
      params: { path: { id, grantId } },
    }),
    '撤销共享失败'
  );
}

export async function deleteNode(id: string, permanent = false): Promise<void> {
  unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/nodes/{id}', {
      params: {
        path: { id },
        query: permanent ? { permanent: '1' } : undefined,
      },
    }),
    permanent ? '彻底删除失败' : '移至回收站失败'
  );
}

export async function restoreNode(id: string): Promise<void> {
  unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/restore', {
      params: { path: { id } },
    }),
    '恢复文件失败'
  );
}

export async function fetchFileVersions(id: string, signal: AbortSignal): Promise<FileVersion[]> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/versions', {
      params: { path: { id } },
      signal,
    }),
    '无法读取文件版本'
  );
  return data.versions;
}

export async function restoreFileVersion(id: string, version: number): Promise<void> {
  unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/versions/{version}/restore', {
      params: { path: { id, version } },
    }),
    '无法恢复文件版本'
  );
}

export async function updateFileTags(id: string, tags: FileTag[]): Promise<void> {
  unwrapFileResult(
    await fileApiClient.PUT('/api/v1/nodes/{id}/tags', {
      params: { path: { id } },
      body: { tags },
    }),
    '无法保存文件标签'
  );
}

/** Binary/streaming URL builder for `GET /api/v1/files/{id}/content` (`200`/`206` `application/octet-stream`). */
export function getFileContentUrl(
  nodeId: string,
  options: { download?: boolean; version?: number; recordRecent?: boolean; transfer?: string } = {}
): string {
  const { download, version, recordRecent = true, transfer } = options;
  const params = new URLSearchParams();
  if (download) params.set('download', '1');
  if (version !== undefined) params.set('version', String(version));
  if (!recordRecent) params.set('recordRecent', '0');
  if (transfer) params.set('transfer', transfer);
  return `/api/v1/files/${encodeURIComponent(nodeId)}/content${params.size ? `?${params.toString()}` : ''}`;
}

/** Binary/streaming URL builder for `GET /api/v1/files/archive` (`application/zip`). */
export function getFileArchiveDownloadUrl(
  ids: string[],
  options: { transfer?: string } = {}
): string {
  const params = new URLSearchParams();
  params.set('ids', ids.join(','));
  if (options.transfer) params.set('transfer', options.transfer);
  return `/api/v1/files/archive?${params.toString()}`;
}

/**
 * Polymorphic preview stream URL builder for `GET /api/v1/files/{id}/preview/{representation}`
 * (`office` -> `application/pdf`, `drawing` -> `application/dxf`, `worksheet` -> `application/json`).
 */
export function getFilePreviewUrl(
  nodeId: string,
  representation: FilePreviewRepresentation
): string {
  return `/api/v1/files/${encodeURIComponent(nodeId)}/preview/${encodeURIComponent(representation)}`;
}

/** Binary/streaming URL builder for `GET /api/v1/files/{id}/versions/{versionId}/content` (`200`/`206` or `410 VERSION_GONE`). */
export function getFileVersionContentUrl(
  nodeId: string,
  versionId: string,
  options: { download?: boolean; recordRecent?: boolean } = {}
): string {
  const { download, recordRecent = false } = options;
  const params = new URLSearchParams();
  if (download) params.set('download', '1');
  if (!recordRecent) params.set('recordRecent', '0');
  return `/api/v1/files/${encodeURIComponent(nodeId)}/versions/${encodeURIComponent(versionId)}/content${params.size ? `?${params.toString()}` : ''}`;
}

/** Preview stream URL builder for `GET /api/v1/files/{id}/versions/{versionId}/preview/{representation}`. */
export function getFileVersionPreviewUrl(
  nodeId: string,
  versionId: string,
  representation: FilePreviewRepresentation
): string {
  return `/api/v1/files/${encodeURIComponent(nodeId)}/versions/${encodeURIComponent(versionId)}/preview/${encodeURIComponent(representation)}`;
}

export async function createFileReference(
  body: CreateReferenceRequest,
  options: { idempotencyKey: string; signal?: AbortSignal }
): Promise<CreateReferenceResponse> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/references', {
      body,
      headers: { 'Idempotency-Key': options.idempotencyKey },
      signal: options.signal,
    }),
    '无法生成文件引用'
  );
}

export async function resolveFileReference(
  ref: FileRef,
  signal?: AbortSignal
): Promise<ResolveReferenceResponse> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/references/resolve', {
      body: { ref },
      signal,
    }),
    '无法解析文件引用'
  );
}

export async function fetchReferenceLinks(
  resourceId: string,
  signal?: AbortSignal
): Promise<ResourceLink[]> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/references/{resourceId}/links', {
      params: { path: { resourceId } },
      signal,
    }),
    '无法加载文件关联引用'
  );
  return data.links;
}

export async function fetchFolderShortcuts(): Promise<FolderShortcut[]> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/folder-shortcuts'),
    '无法读取文件夹快捷方式'
  );
  return data.shortcuts;
}

export async function updateFolderShortcut(id: string, enabled: boolean): Promise<void> {
  if (enabled) {
    unwrapFileResult(
      await fileApiClient.PUT('/api/v1/folder-shortcuts/{id}', {
        params: { path: { id } },
      }),
      '无法更新文件夹快捷方式'
    );
    return;
  }
  unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/folder-shortcuts/{id}', {
      params: { path: { id } },
    }),
    '无法更新文件夹快捷方式'
  );
}

export async function connectRemoteLocation(
  locationId: string,
  payload: FileApiOperations['connectRemoteLocation']['requestBody']['content']['application/json']
): Promise<StorageLocation> {
  const data = unwrapFileResult(
    await fileApiClient.POST('/api/v1/locations/{locationId}/connect', {
      params: { path: { locationId } },
      body: payload,
    }),
    '连接远程 NAS 失败'
  );
  return data.location;
}

export async function disconnectRemoteLocation(locationId: string): Promise<void> {
  unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/locations/{locationId}/connect', {
      params: { path: { locationId } },
    }),
    '解绑远程 NAS 失败'
  );
}

export async function testRemoteLocation(locationId: string): Promise<StorageLocation> {
  const data = unwrapFileResult(
    await fileApiClient.POST('/api/v1/locations/{locationId}/test', {
      params: { path: { locationId } },
    }),
    '检测远程存储连接失败'
  );
  return data.location;
}
