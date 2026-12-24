import type { FileApiOperations } from '@swhi/api-client/files';
import type { FileListResponse, FileNode, FileTag, StorageLocation } from '@swhi/system-contracts';
import { fileApiClient, unwrapFileResult } from './client';
import type {
  FileNodeSources,
  FilePreviewRepresentation,
  FileSharing,
  FileVersion,
  FolderShortcut,
  GrantNodeShareBody,
  ListNodesParams,
  ListNodesQuery,
  UpdateNodeShareBody,
} from './types';

export async function fetchLocations(): Promise<StorageLocation[]> {
  const data = unwrapFileResult(
    await fileApiClient.GET('/api/v1/locations'),
    '无法加载存储位置列表'
  );
  return data.locations;
}

export async function syncExternalLocation(locationId: string): Promise<{ accepted: boolean }> {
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
  if (params.sourceType) query.sourceType = params.sourceType;
  if (params.shareDirection) query.shareDirection = params.shareDirection;
  if (params.shareUser?.trim()) query.shareUser = params.shareUser.trim();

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

export async function fetchNodeSources(id: string, signal?: AbortSignal): Promise<FileNodeSources> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/sources', {
      params: { path: { id } },
      signal,
    }),
    '无法查询文件来源与位置'
  );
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

export async function copyNode(
  id: string,
  destination: { locationId: string; parentId: string | null },
  conflict: 'fail' | 'keepBoth' = 'fail',
  versionId?: string
): Promise<{ nodeId: string; name: string }> {
  return unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/copy', {
      params: { path: { id } },
      body: { ...destination, conflict, ...(versionId ? { versionId } : {}) },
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
  patch: {
    name?: string;
    parentId?: string | null;
    isFavorite?: boolean;
    conflict?: 'fail' | 'keepBoth';
  }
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

export async function shareNode(
  id: string,
  recipientOrInput: string | GrantNodeShareBody
): Promise<void> {
  const body: GrantNodeShareBody =
    typeof recipientOrInput === 'string'
      ? {
          recipientId: recipientOrInput,
          permission: 'read',
          accessTier: 'full',
          pinCurrentVersion: false,
          allowReshare: false,
        }
      : recipientOrInput;
  unwrapFileResult(
    await fileApiClient.POST('/api/v1/nodes/{id}/share', {
      params: { path: { id } },
      body,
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

export async function updateNodeShare(
  id: string,
  grantId: string,
  body: UpdateNodeShareBody
): Promise<void> {
  unwrapFileResult(
    await fileApiClient.PATCH('/api/v1/nodes/{id}/share/{grantId}', {
      params: { path: { id, grantId } },
      body,
    }),
    '变更共享权限失败'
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

export async function deleteFileVersion(id: string, version: number): Promise<void> {
  unwrapFileResult(
    await fileApiClient.DELETE('/api/v1/nodes/{id}/versions/{version}', {
      params: { path: { id, version } },
    }),
    '无法删除文件历史版本'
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

export function getFilePreviewUrl(
  nodeId: string,
  representation: FilePreviewRepresentation
): string {
  return `/api/v1/files/${encodeURIComponent(nodeId)}/preview/${encodeURIComponent(representation)}`;
}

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

export function getFileVersionPreviewUrl(
  nodeId: string,
  versionId: string,
  representation: FilePreviewRepresentation
): string {
  return `/api/v1/files/${encodeURIComponent(nodeId)}/versions/${encodeURIComponent(versionId)}/preview/${encodeURIComponent(representation)}`;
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
