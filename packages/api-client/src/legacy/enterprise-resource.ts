import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from '../core.js';
import type { SwhiApiError, UnwrapApiResponseOptions } from '../error.js';
import type { components, operations, paths } from '../generated/legacy/enterprise-resource.js';
import { createRuoYiQuerySerializer, unwrapRuoYiData } from './ruoyi.js';

export type { components, operations, paths };
export type EnterpriseResourcePaths = paths;
export type EnterpriseResourceComponents = components;
export type EnterpriseResourceOperations = operations;

/**
 * Compile-time allowlisted OSS paths matching `services/production-api/src/ext/policy.ts`.
 * Disallowed paths (`DELETE /resource/oss/{ossIds}`, `uploadByPath`, `partitioningFile/*`, etc.)
 * are intentionally excluded from the client type surface.
 */
export type EnterpriseResourceAllowedPaths = Pick<
  paths,
  | '/api/v1/ext/resource/oss/upload'
  | '/api/v1/ext/resource/oss/list'
  | '/api/v1/ext/resource/oss/listByIds/{ossIds}'
  | '/api/v1/ext/resource/oss/download/{ossId}'
>;

export type EnterpriseResourceClient = SwhiApiClient<EnterpriseResourceAllowedPaths>;

export type SysOssVo = components['schemas']['SysOssVo'];
export type SysOssBo = components['schemas']['SysOssBo'];
export type SysOssUploadVo = components['schemas']['SysOssUploadVo'];
export type RSysOssUploadVo = components['schemas']['RSysOssUploadVo'];
export type RListSysOssVo = components['schemas']['RListSysOssVo'];
export type PageDataVoSysOssVo = components['schemas']['PageDataVoSysOssVo'];
export type ResourcePageQuery = components['schemas']['PageQuery'];

export function createEnterpriseResourceApiClient(
  options: SwhiApiClientOptions = {}
): EnterpriseResourceClient {
  return createSwhiApiClient<EnterpriseResourceAllowedPaths>({
    querySerializer: createRuoYiQuerySerializer(),
    ...options,
  });
}

export interface UploadEnterpriseOssFileOptions<TCustomError extends Error = SwhiApiError> {
  /** Optional override filename passed to FormData and `originalFilename` query parameter. */
  fileName?: string;
  /** Optional AbortSignal for cancelling an in-flight upload. */
  signal?: AbortSignal;
  /** Optional error unwrapping options forwarded to `unwrapRuoYiData`. */
  unwrap?: UnwrapApiResponseOptions<TCustomError>;
}

/**
 * Builds a `FormData` payload for `POST /api/v1/ext/resource/oss/upload`.
 * Callers must NEVER set a manual `Content-Type` header so the browser/fetch runtime
 * generates `multipart/form-data; boundary=...` automatically.
 */
export function buildEnterpriseOssUploadFormData(file: Blob, fileName?: string): FormData {
  const formData = new FormData();
  const resolvedName =
    fileName?.trim() || (typeof File !== 'undefined' && file instanceof File ? file.name : undefined);
  if (resolvedName) {
    formData.append('file', file, resolvedName);
  } else {
    formData.append('file', file);
  }
  return formData;
}

/**
 * Uploads a single file via allowlisted `POST /api/v1/ext/resource/oss/upload` using `FormData`.
 * Automatically carries `X-CSRF-Token` from the client's shared `CsrfTokenStore` while leaving
 * `Content-Type` unset so the runtime generates the multipart boundary.
 */
export async function uploadEnterpriseOssFile<TCustomError extends Error = SwhiApiError>(
  client: EnterpriseResourceClient,
  file: Blob,
  options: UploadEnterpriseOssFileOptions<TCustomError> = {}
): Promise<SysOssUploadVo | undefined> {
  const resolvedName =
    options.fileName?.trim() ||
    (typeof File !== 'undefined' && file instanceof File ? file.name : undefined);
  const formData = buildEnterpriseOssUploadFormData(file, resolvedName);

  const result = await client.POST('/api/v1/ext/resource/oss/upload', {
    ...(resolvedName ? { params: { query: { originalFilename: resolvedName } } } : {}),
    // openapi-typescript types binary multipart fields as `string`; openapi-fetch natively
    // passes `FormData` through `defaultBodySerializer` without setting `Content-Type`.
    body: formData as unknown as { file: string },
    ...(options.signal ? { signal: options.signal } : {}),
  });

  return unwrapRuoYiData(result, options.unwrap);
}

/**
 * Returns the relative BFF download URL for an OSS attachment Snowflake ID.
 */
export function buildEnterpriseOssDownloadUrl(ossId: string, baseUrl = ''): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/api/v1/ext/resource/oss/download/${encodeURIComponent(ossId)}`;
}

export {
  createRuoYiQuerySerializer,
  isEnterpriseSessionLockedError,
  isEnterpriseUnauthorizedError,
  isEnterpriseUpstreamUnavailableError,
  RUOYI_SUCCESS_CODE,
  unwrapRuoYiData,
  unwrapRuoYiEnvelope,
  unwrapRuoYiPage,
  type ExtractRuoYiData,
  type ExtractRuoYiRow,
  type RuoYiEnvelope,
  type RuoYiPageData,
  type RuoYiPageEnvelope,
} from './ruoyi.js';
