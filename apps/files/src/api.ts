import type { FileListResponse, FileNode, StorageLocation } from '@swhi/system-contracts';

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

export async function checkFileSession(forceVerify = true): Promise<FileAuthMeResponse | null> {
  try {
    const res = await fetch(`/api/v1/auth/me${forceVerify ? '?forceVerify=1' : ''}`, {
      method: 'GET',
      credentials: 'include',
    });
    if (!res.ok) return null;
    return (await res.json()) as FileAuthMeResponse;
  } catch {
    return null;
  }
}

export async function logoutFileSession(): Promise<void> {
  await fetch('/api/v1/auth/logout', { method: 'POST', credentials: 'include' }).catch(() => {});
}

export async function redeemFileLaunchTicket(ticket: string): Promise<FileAuthMeResponse | null> {
  try {
    const res = await fetch('/api/v1/auth/redeem-ticket', {
      method: 'POST',
      credentials: 'include',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ticket }),
    });
    if (!res.ok) return null;
    return (await res.json()) as FileAuthMeResponse;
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
): Promise<{ scanned: number; missing: number }> {
  const res = await fetch(`/api/v1/locations/${encodeURIComponent(locationId)}/sync`, {
    method: 'POST',
    credentials: 'include',
  });
  return ensureOk<{ scanned: number; missing: number }>(res, '刷新外部存储失败');
}

export interface ListNodesParams {
  view: 'browse' | 'recent' | 'favorites' | 'shared' | 'trash';
  locationId?: string;
  parentId?: string | null;
  search?: string;
  sort?: 'name' | 'updated' | 'size';
  page?: number;
  pageSize?: number;
}

export async function fetchNodes(params: ListNodesParams): Promise<FileListResponse> {
  const q = new URLSearchParams();
  q.set('view', params.view);
  if (params.locationId) q.set('locationId', params.locationId);
  if (params.parentId) q.set('parentId', params.parentId);
  if (params.search?.trim()) q.set('search', params.search.trim());
  if (params.sort) q.set('sort', params.sort);
  q.set('page', String(params.page ?? 1));
  q.set('pageSize', String(params.pageSize ?? 50));

  const res = await fetch(`/api/v1/nodes?${q.toString()}`, { credentials: 'include' });
  return ensureOk<FileListResponse>(res, '加载文件目录失败');
}

export async function createFolder(input: {
  locationId: string;
  parentId?: string | null;
  name: string;
}): Promise<FileNode> {
  const res = await fetch('/api/v1/folders', {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
  const data = await ensureOk<{ node: FileNode }>(res, '新建文件夹失败');
  return data.node;
}

export async function uploadFile(input: {
  locationId: string;
  parentId?: string | null;
  file: File;
}): Promise<FileNode> {
  const q = new URLSearchParams({ locationId: input.locationId });
  if (input.parentId) q.set('parentId', input.parentId);
  const form = new FormData();
  form.append('file', input.file, input.file.name);
  const res = await fetch(`/api/v1/files/upload?${q.toString()}`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  const data = await ensureOk<{ node: FileNode }>(res, '上传文件失败');
  return data.node;
}

export async function patchNode(
  id: string,
  patch: { name?: string; parentId?: string | null; isFavorite?: boolean }
): Promise<FileNode> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(patch),
  });
  const data = await ensureOk<{ node: FileNode }>(res, '更新文件属性失败');
  return data.node;
}

export async function shareNode(
  id: string,
  targetLogin: string,
  permission: 'read' | 'write' = 'read'
): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/share`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ targetLogin, permission }),
  });
  await ensureOk(res, '共享文件失败');
}

export async function deleteNode(id: string, permanent = false): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}${permanent ? '?permanent=1' : ''}`, {
    method: 'DELETE',
    credentials: 'include',
  });
  await ensureOk(res, permanent ? '彻底删除失败' : '移至回收站失败');
}

export async function restoreNode(id: string): Promise<void> {
  const res = await fetch(`/api/v1/nodes/${encodeURIComponent(id)}/restore`, {
    method: 'POST',
    credentials: 'include',
  });
  await ensureOk(res, '恢复文件失败');
}

export function getFileContentUrl(nodeId: string, download = false): string {
  return `/api/v1/files/${encodeURIComponent(nodeId)}/content${download ? '?download=1' : ''}`;
}
