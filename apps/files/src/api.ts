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
  const query: ListNodesQuery = {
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
