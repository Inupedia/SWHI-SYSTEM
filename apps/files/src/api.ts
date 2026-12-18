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
  createFilesEditLockClient,
  type CheckinFileInput,
  type CheckinFileResult,
  type CheckoutFileInput,
  type CheckoutFileResult,
  type FileApiOperations,
  type FileLockStatusResult,
  type ReleaseFileLockInput,
  type ReleaseFileLockResult,
  type RenewFileLockInput,
  type RenewFileLockResult,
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

export type ReleaseSubmissionHoldResponse =
  FileApiOperations['releaseSubmissionHold']['responses'][200]['content']['application/json'];

export type NodeAclResponse =
  FileApiOperations['getNodeAcl']['responses'][200]['content']['application/json'];

export type PutNodeAclBody =
  FileApiOperations['replaceNodeAcl']['requestBody']['content']['application/json'];

export type NodeDependenciesResponse =
  FileApiOperations['listNodeDependencies']['responses'][200]['content']['application/json'];

export type UpstreamImpactReport =
  FileApiOperations['getNodeChangeImpact']['responses'][200]['content']['application/json'];

export type CreateVersionDependencyBody =
  FileApiOperations['createVersionDependency']['requestBody']['content']['application/json'];

export type CreateVersionDependencyResponse =
  FileApiOperations['createVersionDependency']['responses'][201]['content']['application/json'];

export type {
  CheckinFileInput,
  CheckinFileResult,
  CheckoutFileInput,
  CheckoutFileResult,
  FileLockStatusResult,
  ReleaseFileLockInput,
  ReleaseFileLockResult,
  RenewFileLockInput,
  RenewFileLockResult,
};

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
export const filesEditLockClient = createFilesEditLockClient(fileApiClient);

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

export async function releaseSubmissionHold(
  holdId: string,
  signal?: AbortSignal
): Promise<ReleaseSubmissionHoldResponse> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/references/holds/{holdId}/release', {
      params: { path: { holdId } },
      signal,
    }),
    '释放提资暂存锁失败'
  );
}

export async function getFileLockStatus(
  nodeId: string,
  signal?: AbortSignal
): Promise<FileLockStatusResult> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/lock', {
      params: { path: { id: nodeId } },
      signal,
    }),
    '读取协同编辑锁状态失败'
  );
}

export async function checkoutFile(
  nodeId: string,
  body: CheckoutFileInput = {},
  options?: { ifMatch?: string; idempotencyKey?: string; signal?: AbortSignal }
): Promise<CheckoutFileResult> {
  const headers: Record<string, string> = {};
  if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
  if (options?.idempotencyKey) headers['Idempotency-Key'] = options.idempotencyKey;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/lock/checkout', {
      params: { path: { id: nodeId } },
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '签出编辑锁失败'
  );
}

export async function renewFileLock(
  nodeId: string,
  body: RenewFileLockInput = {},
  options?: { lockToken?: string; signal?: AbortSignal }
): Promise<RenewFileLockResult> {
  const headers: Record<string, string> = {};
  if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/lock/renew', {
      params: { path: { id: nodeId } },
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '续租编辑锁失败'
  );
}

export async function checkinFile(
  nodeId: string,
  body: CheckinFileInput = {},
  options?: { lockToken?: string; ifMatch?: string; signal?: AbortSignal }
): Promise<CheckinFileResult> {
  const headers: Record<string, string> = {};
  if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
  if (options?.ifMatch) headers['If-Match'] = options.ifMatch;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/lock/checkin', {
      params: { path: { id: nodeId } },
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '签入文件失败'
  );
}

export async function releaseFileLock(
  nodeId: string,
  body: ReleaseFileLockInput = {},
  options?: { lockToken?: string; signal?: AbortSignal }
): Promise<ReleaseFileLockResult> {
  const headers: Record<string, string> = {};
  if (options?.lockToken) headers['X-Edit-Lock-Token'] = options.lockToken;
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/lock/release', {
      params: { path: { id: nodeId } },
      body,
      ...(Object.keys(headers).length ? { headers } : {}),
      signal: options?.signal,
    }),
    '释放编辑锁失败'
  );
}

export async function fetchNodeAcl(id: string, signal?: AbortSignal): Promise<NodeAclResponse> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/acl', {
      params: { path: { id } },
      signal,
    }),
    '读取目录权限失败'
  );
}

export async function updateNodeAcl(id: string, body: PutNodeAclBody): Promise<NodeAclResponse> {
  return unwrapFileResult(
    await fileApiClient.PUT('/api/v1/nodes/{id}/acl', {
      params: { path: { id } },
      body,
    }),
    '更新目录权限失败'
  );
}

export async function fetchNodeDependencies(
  id: string,
  signal?: AbortSignal
): Promise<NodeDependenciesResponse> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/dependencies', {
      params: { path: { id } },
      signal,
    }),
    '读取工程版本依赖失败'
  );
}

export async function fetchNodeChangeImpact(
  id: string,
  fromVersionId?: string,
  signal?: AbortSignal
): Promise<UpstreamImpactReport> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/impact', {
      params: {
        path: { id },
        ...(fromVersionId ? { query: { fromVersionId } } : {}),
      },
      signal,
    }),
    '读取变更影响分析失败'
  );
}

export async function createVersionDependency(
  downstreamNodeId: string,
  body: CreateVersionDependencyBody
): Promise<CreateVersionDependencyResponse> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/dependencies', {
      params: { path: { id: downstreamNodeId } },
      body,
    }),
    '登记工程版本依赖失败'
  );
}
