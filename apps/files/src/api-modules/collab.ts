import type { FileApiOperations } from '@swhi/api-client/files';
import type { FileRef, StorageLocation } from '@swhi/system-contracts';
import { fileApiClient, unwrapFileResult } from './client';
import type {
  AclPrincipalsResponse,
  CheckinFileInput,
  CheckinFileResult,
  CheckoutFileInput,
  CheckoutFileResult,
  CreateReferenceRequest,
  CreateReferenceResponse,
  CreateVersionDependencyBody,
  CreateVersionDependencyResponse,
  DownloadStatus,
  DownloadTarget,
  FileLockStatusResult,
  NodeAclResponse,
  NodeDependenciesResponse,
  NodeStoragePolicyResponse,
  PutNodeAclBody,
  ReleaseFileLockInput,
  ReleaseFileLockResult,
  ReleaseSubmissionHoldResponse,
  RenewFileLockInput,
  RenewFileLockResult,
  ResolveReferenceResponse,
  ResourceAccessExplanation,
  ResourceLink,
  UpdateNodePolicyBody,
  UpdateNodePolicyResponse,
  UpdateNodeStoragePolicyBody,
  UpstreamImpactReport,
} from './types';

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

export async function fetchAclPrincipals(
  q = '',
  signal?: AbortSignal
): Promise<AclPrincipalsResponse> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/acl/principals', {
      params: { query: { q } },
      signal,
    }),
    '读取可授权用户与组织角色列表失败'
  );
}

export async function fetchNodeStoragePolicy(
  id: string,
  signal?: AbortSignal
): Promise<NodeStoragePolicyResponse> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/nodes/{id}/storage-policy', {
      params: { path: { id } },
      signal,
    }),
    '读取目录存储桶与配额策略失败'
  );
}

export async function updateNodeStoragePolicy(
  id: string,
  body: UpdateNodeStoragePolicyBody
): Promise<NodeStoragePolicyResponse> {
  return unwrapFileResult(
    await fileApiClient.PUT('/api/v1/nodes/{id}/storage-policy', {
      params: { path: { id } },
      body,
    }),
    '更新目录存储桶与配额策略失败'
  );
}

export async function updateNodeSecurityPolicy(
  id: string,
  body: UpdateNodePolicyBody
): Promise<UpdateNodePolicyResponse> {
  return unwrapFileResult(
    await fileApiClient.PUT('/api/v1/nodes/{id}/policy', {
      params: { path: { id } },
      body,
    }),
    '更新安全约束策略失败'
  );
}

export async function fetchResourceAccessExplanation(
  id: string,
  versionId?: string,
  signal?: AbortSignal
): Promise<ResourceAccessExplanation> {
  return unwrapFileResult(
    await fileApiClient.GET('/api/v1/resources/{id}/access-explain', {
      params: {
        path: { id },
        ...(versionId ? { query: { versionId } } : {}),
      },
      signal,
    }),
    '读取权限来源诊断失败'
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
