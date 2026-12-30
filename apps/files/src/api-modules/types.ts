import type {
  CheckinFileInput,
  CheckinFileResult,
  CheckoutFileInput,
  CheckoutFileResult,
  FileApiOperations,
  FileLockStatusResult,
  ReleaseFileLockInput,
  ReleaseFileLockResult,
  RenewFileLockInput,
  RenewFileLockResult,
} from '@swhi/api-client/files';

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

export type FileNodeSources =
  FileApiOperations['getNodeSources']['responses'][200]['content']['application/json'];

export type GrantNodeShareBody =
  FileApiOperations['grantNodeShare']['requestBody']['content']['application/json'];

export type UpdateNodeShareBody =
  FileApiOperations['updateNodeShare']['requestBody']['content']['application/json'];

export type UpdateNodePolicyBody =
  FileApiOperations['updateNodeSecurityPolicy']['requestBody']['content']['application/json'];

export type UpdateNodePolicyResponse =
  FileApiOperations['updateNodeSecurityPolicy']['responses'][200]['content']['application/json'];

export type ResourceAccessExplanation =
  FileApiOperations['explainResourceAccess']['responses'][200]['content']['application/json'];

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

export type AclPrincipalsResponse =
  FileApiOperations['searchAclPrincipals']['responses'][200]['content']['application/json'];

export type NodeStoragePolicyResponse =
  FileApiOperations['getNodeStoragePolicy']['responses'][200]['content']['application/json'];

export type UpdateNodeStoragePolicyBody =
  FileApiOperations['updateNodeStoragePolicy']['requestBody']['content']['application/json'];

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

export type ListNodesQuery = NonNullable<FileApiOperations['listNodes']['parameters']['query']>;

export type FileSearchFilters = Pick<
  ListNodesQuery,
  'locationId' | 'extension' | 'kind' | 'modifiedFrom' | 'modifiedTo' | 'minSize' | 'maxSize' | 'owner' | 'tag'
>;

export interface ListNodesParams extends FileSearchFilters {
  view: NonNullable<ListNodesQuery['view']>;
  sourceType?: ListNodesQuery['sourceType'];
  shareDirection?: ListNodesQuery['shareDirection'];
  shareUser?: string;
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
