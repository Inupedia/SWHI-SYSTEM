import type { FileListResponse, FileNode, FileTag, StorageLocation } from '@swhi/system-contracts';

export interface FileAuthMeResponse {
  authenticated: boolean;
  user: {
    id: string;
    login: string;
    displayName: string;
    roles: string[];
  } | null;
  businessSessionId?: string;
  sessionExpiresAt?: string;
  csrfToken?: string;
}

export class FileApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'FileApiError';
    this.status = status;
    this.code = code;
  }
}

async function ensureOk<T>(res: Response, fallback: string): Promise<T> {
  if (!res.ok) {
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      throw new FileApiError(
        res.status,
        body.error?.code ?? `HTTP_${res.status}`,
        body.error?.message ?? fallback
      );
    } catch (err) {
      if (err instanceof FileApiError) throw err;
      throw new FileApiError(res.status, `HTTP_${res.status}`, fallback);
    }
  }
  return (await res.json()) as T;
}

let fileCsrfToken = '';

async function readFileSession(res: Response): Promise<FileAuthMeResponse | null> {
  if (!res.ok) return null;
  const session = (await res.json()) as FileAuthMeResponse;
  fileCsrfToken = session.csrfToken ?? '';
  return session;
}

function writeHeaders(json = false): Record<string, string> {
  return json
    ? { 'x-csrf-token': fileCsrfToken, 'content-type': 'application/json' }
    : { 'x-csrf-token': fileCsrfToken };
}

export async function checkFileSession(): Promise<FileAuthMeResponse | null> {
  try {
    const res = await fetch('/api/v1/auth/me', {
      method: 'GET',
      credentials: 'include',
    });
    return await readFileSession(res);
  } catch {
    return null;
  }
}

export async function logoutFileSession(): Promise<void> {
  await fetch('/api/v1/auth/logout', {
    method: 'POST', credentials: 'include', headers: writeHeaders(),
  }).catch(() => {});
  fileCsrfToken = '';
}

export async function redeemFileLaunchTicket(ticket: string): Promise<FileAuthMeResponse | null> {
  try {
    const res = await fetch('/api/v1/auth/redeem-ticket', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
    return await readFileSession(res);
  } catch {
    return null;
  }
}

export async function fetchLocations(): Promise<StorageLocation[]> {
  const res = await fetch('/api/v1/locations', { credentials: 'include' });
  const data = await ensureOk<{ locations: StorageLocation[] }>(res, '无法加载存储位置列表');
  return data.locations;
}

export async function syncExternalLocation(
  locationId: string
): Promise<{ accepted: boolean }> {
  const res = await fetch(`/api/v1/locations/${encodeURIComponent(locationId)}/sync`, {
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(),
  });
  return ensureOk<{ accepted: boolean }>(res, '刷新外部存储失败');
}

export interface FileSearchFilters {
  locationId?: string;
  extension?: string;
  kind?: 'file' | 'folder';
  modifiedFrom?: string;
  modifiedTo?: string;
  minSize?: number;
  maxSize?: number;
  owner?: string;
  tag?: string;
}

export interface ListNodesParams extends FileSearchFilters {
  view: 'browse' | 'search' | 'recent' | 'favorites' | 'shared' | 'trash';
  locationId?: string;
  parentId?: string | null;
  focusId?: string;
  imageStep?: 'previous' | 'next';
  foldersOnly?: boolean;
  search?: string;
  sort?: 'name' | 'updated' | 'size' | 'relevance';
  page?: number;
  pageSize?: number;
}

export async function fetchNodes(params: ListNodesParams, signal?: AbortSignal): Promise<FileListResponse> {
  const q = new URLSearchParams();
  q.set('view', params.view);
  if (params.locationId) q.set('locationId', params.locationId);
  if (params.parentId) q.set('parentId', params.parentId);
  if (params.focusId) q.set('focusId', params.focusId);
  if (params.imageStep) q.set('imageStep', params.imageStep);
  if (params.foldersOnly) q.set('foldersOnly', '1');
  if (params.search?.trim()) q.set('search', params.search.trim());
  if (params.sort) q.set('sort', params.sort);
  for (const field of ['extension', 'kind', 'modifiedFrom', 'modifiedTo', 'minSize', 'maxSize', 'owner', 'tag'] as const) {
    const value = params[field];
    if (value !== undefined && value !== '') q.set(field, String(value));
  }
  q.set('page', String(params.page ?? 1));
  q.set('pageSize', String(params.pageSize ?? 50));

  const res = await fetch(`/api/v1/nodes?${q.toString()}`, { credentials: 'include', signal });
  return ensureOk<FileListResponse>(res, '加载文件目录失败');
}

export async function fetchNode(id: string, signal?: AbortSignal): Promise<FileNode> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}`, { credentials: 'include', signal });
  const data = await ensureOk<{ node: FileNode }>(res, '无法打开文件链接');
  return data.node;
}

export async function createFolder(input: {
  locationId: string;
  parentId?: string | null;
  name: string;
  reuse?: boolean;
}, signal?: AbortSignal): Promise<FileNode> {
  const res = await fetch('/api/v1/folders', {
    signal,
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(true),
    body: JSON.stringify(input),
  });
  const data = await ensureOk<{ node: FileNode }>(res, '新建文件夹失败');
  return data.node;
}

interface UploadInput {
  locationId: string;
  parentId?: string | null;
  file: File;
  conflict?: 'fail' | 'keepBoth';
  replaceId?: string;
}

export async function uploadFile(input: UploadInput, signal: AbortSignal, onProgress: (bytes: number) => void): Promise<FileNode> {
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
    for (const [name, value] of Object.entries(writeHeaders())) xhr.setRequestHeader(name, value);
    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(Math.round(input.file.size * event.loaded / event.total));
    };
    xhr.onload = () => resolve(new Response(xhr.responseText, { status: xhr.status }));
    xhr.onerror = () => reject(new Error('上传连接中断'));
    xhr.onabort = () => reject(signal.reason ?? new DOMException('上传已取消', 'AbortError'));
    xhr.onloadend = () => signal.removeEventListener('abort', abort);
    signal.addEventListener('abort', abort, { once: true });
    xhr.send(form);
  });
  const data = await ensureOk<{ node: FileNode }>(res, '上传文件失败');
  return data.node;
}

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
  const root = '/api/v1/uploads';
  const chunkSize = 4 * 1024 * 1024;
  const state = async (id: string) => {
    const response = await fetch(`${root}/${encodeURIComponent(id)}`, { credentials: 'include', signal });
    return ensureOk<UploadPosition>(response, '无法读取上传进度');
  };

  let position: UploadPosition | undefined;
  if (uploadId) {
    try {
      position = await state(uploadId);
    } catch (error) {
      if (!(error instanceof FileApiError && error.code === 'UPLOAD_EXPIRED')) throw error;
    }
  }
  if (!position) {
    const response = await fetch(root, {
      method: 'POST', credentials: 'include', signal, headers: writeHeaders(true),
      body: JSON.stringify({ locationId, parentId: parentId ?? null, replaceId, name: file.name, mime: file.type, sizeBytes: file.size }),
    });
    position = await ensureOk<UploadPosition>(response, '无法创建上传任务');
  }
  onSession(position.id);
  onProgress(position.offset);
  if (position.nodeId) return;

  const url = `${root}/${encodeURIComponent(position.id)}`;
  let offset = position.offset;
  while (offset < file.size) {
    const end = Math.min(offset + chunkSize, file.size);
    const response = await fetch(`${url}?offset=${offset}`, {
      method: 'PATCH', credentials: 'include', signal,
      headers: { ...writeHeaders(), 'content-type': 'application/octet-stream' }, body: file.slice(offset, end),
    });
    const result = await ensureOk<{ offset: number }>(response, '分片上传失败，可从已上传位置重试');
    if (result.offset !== end) throw new Error('服务端返回的分片位置不一致，请重试');
    offset = result.offset;
    onProgress(offset);
  }

  const response = await fetch(`${url}/complete`, {
    method: 'POST', credentials: 'include', signal, headers: writeHeaders(true), body: JSON.stringify({ conflict }),
  });
  await ensureOk(response, '无法保存已上传文件');
}

export type DownloadTarget = { kind: 'file'; id: string; version?: number } | { kind: 'archive'; ids: string[] };

export interface DownloadStatus {
  status: 'waiting' | 'downloading' | 'complete' | 'canceled' | 'failed';
  transferred: number;
  total: number | null;
  failure?: number;
}

export async function startDownload(target: DownloadTarget, signal: AbortSignal): Promise<{ id: string; url: string }> {
  const response = await fetch('/api/v1/downloads', {
    method: 'POST', credentials: 'include', signal, headers: writeHeaders(true), body: JSON.stringify(target),
  });
  return ensureOk(response, '无法创建下载任务');
}

export async function readDownload(id: string, signal: AbortSignal): Promise<DownloadStatus> {
  const response = await fetch(`/api/v1/downloads/${encodeURIComponent(id)}`, { credentials: 'include', signal });
  return ensureOk(response, '无法查询下载进度');
}

export async function stopDownload(id: string): Promise<{ status: DownloadStatus['status'] }> {
  const response = await fetch(`/api/v1/downloads/${encodeURIComponent(id)}`, {
    method: 'DELETE', credentials: 'include', headers: writeHeaders(),
  });
  return ensureOk(response, '无法取消下载');
}

export type ArchiveAction = { kind: 'compress'; ids: string[] } | { kind: 'extract'; id: string };

export async function organizeArchive(action: ArchiveAction, destination: {
  locationId: string;
  parentId: string | null;
  name: string;
  conflict: 'fail' | 'keepBoth';
}, signal: AbortSignal): Promise<{ nodeId: string }> {
  const url = action.kind === 'compress' ? '/api/v1/files/archive' : `/api/v1/files/${encodeURIComponent(action.id)}/extract`;
  const payload = action.kind === 'compress' ? { ...destination, ids: action.ids } : destination;
  const response = await fetch(url, {
    method: 'POST', credentials: 'include', signal, headers: writeHeaders(true), body: JSON.stringify(payload),
  });
  return ensureOk(response, '无法整理 ZIP 归档');
}

export async function copyNode(
  id: string, destination: { locationId: string; parentId: string | null }, conflict: 'fail' | 'keepBoth' = 'fail'
): Promise<{ nodeId: string; name: string }> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/copy`, {
    method: 'POST', credentials: 'include', headers: writeHeaders(true),
    body: JSON.stringify({ ...destination, conflict }),
  });
  return ensureOk(res, '复制文件失败');
}

export async function relocateNode(
  id: string, destination: { locationId: string; parentId: string | null }, conflict: 'fail' | 'keepBoth'
): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/relocate`, {
    method: 'POST', credentials: 'include', headers: writeHeaders(true),
    body: JSON.stringify({ ...destination, conflict }),
  });
  await ensureOk(res, '移动文件失败');
}

export async function patchNode(
  id: string,
  patch: { name?: string; parentId?: string | null; isFavorite?: boolean; conflict?: 'fail' | 'keepBoth' }
): Promise<FileNode> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: writeHeaders(true),
    body: JSON.stringify(patch),
  });
  const data = await ensureOk<{ node: FileNode }>(res, '更新文件属性失败');
  return data.node;
}

export interface FileSharing {
  recipients: { id: string; login: string; displayName: string }[];
  grants: { id: string; login: string; sharedBy: string; active: boolean }[];
}

export async function fetchFileSharing(id: string, query: string, signal: AbortSignal): Promise<FileSharing> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/share?${new URLSearchParams({ q: query })}`, {
    credentials: 'include', signal,
  });
  return ensureOk<FileSharing>(res, '无法读取共享权限');
}

export async function shareNode(id: string, recipientId: string): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/share`, {
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(true),
    body: JSON.stringify({ recipientId }),
  });
  await ensureOk(res, '共享文件失败');
}

export async function revokeNodeShare(id: string, grantId: string): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/share/${encodeURIComponent(grantId)}`, {
    method: 'DELETE', credentials: 'include', headers: writeHeaders(),
  });
  await ensureOk(res, '撤销共享失败');
}

export async function deleteNode(id: string, permanent = false): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}${permanent ? '?permanent=1' : ''}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: writeHeaders(),
  });
  await ensureOk(res, permanent ? '彻底删除失败' : '移至回收站失败');
}

export async function restoreNode(id: string): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(),
  });
  await ensureOk(res, '恢复文件失败');
}

export interface FileVersion {
  version: number;
  sizeBytes: number;
  authorLogin: string;
  createdAt: string;
}

export async function fetchFileVersions(id: string, signal: AbortSignal): Promise<FileVersion[]> {
  const response = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/versions`, { credentials: 'include', signal });
  return (await ensureOk<{ versions: FileVersion[] }>(response, '无法读取文件版本')).versions;
}

export async function restoreFileVersion(id: string, version: number): Promise<void> {
  const response = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/versions/${version}/restore`, {
    method: 'POST', credentials: 'include', headers: writeHeaders(),
  });
  await ensureOk(response, '无法恢复文件版本');
}

export async function updateFileTags(id: string, tags: FileTag[]): Promise<void> {
  const response = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/tags`, {
    method: 'PUT', credentials: 'include', headers: writeHeaders(true), body: JSON.stringify({ tags }),
  });
  await ensureOk(response, '无法保存文件标签');
}

export function getFileContentUrl(nodeId: string, options: { download?: boolean; version?: number; recordRecent?: boolean } = {}): string {
  const { download, version, recordRecent = true } = options;
  const params = new URLSearchParams();
  if (download) params.set('download', '1');
  if (version !== undefined) params.set('version', String(version));
  if (!recordRecent) params.set('recordRecent', '0');
  return `/api/v1/files/${encodeURIComponent(nodeId)}/content${params.size ? '?' + params : ''}`;
}

export interface FolderShortcut {
  id: string;
  name: string;
  locationId: string;
  virtualPath: string;
}

export async function fetchFolderShortcuts(): Promise<FolderShortcut[]> {
  const response = await fetch('/api/v1/folder-shortcuts', { credentials: 'include' });
  return (await ensureOk<{ shortcuts: FolderShortcut[] }>(response, '无法读取文件夹快捷方式')).shortcuts;
}

export async function updateFolderShortcut(id: string, enabled: boolean): Promise<void> {
  const response = await fetch(`/api/v1/folder-shortcuts/${encodeURIComponent(id)}`, {
    method: enabled ? 'PUT' : 'DELETE', credentials: 'include', headers: writeHeaders(),
  });
  await ensureOk(response, '无法更新文件夹快捷方式');
}

export async function connectRemoteLocation(
  locationId: string,
  payload: { username: string; password: string; domain?: string; persistence: 'persistent' | 'session' }
): Promise<StorageLocation> {
  const response = await fetch(`/api/v1/locations/${encodeURIComponent(locationId)}/connect`, {
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(true),
    body: JSON.stringify(payload),
  });
  return (await ensureOk<{ location: StorageLocation }>(response, '连接远程 NAS 失败')).location;
}

export async function disconnectRemoteLocation(locationId: string): Promise<void> {
  const response = await fetch(`/api/v1/locations/${encodeURIComponent(locationId)}/connect`, {
    method: 'DELETE',
    credentials: 'include',
    headers: writeHeaders(),
  });
  await ensureOk(response, '解绑远程 NAS 失败');
}

export async function testRemoteLocation(locationId: string): Promise<StorageLocation> {
  const response = await fetch(`/api/v1/locations/${encodeURIComponent(locationId)}/test`, {
    method: 'POST',
    credentials: 'include',
    headers: writeHeaders(),
  });
  return (await ensureOk<{ location: StorageLocation }>(response, '检测远程存储连接失败')).location;
}
