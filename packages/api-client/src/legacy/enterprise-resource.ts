import type { components, operations, paths } from '../generated/legacy/enterprise-resource.js';
import {
  createEnterpriseResourceSdk,
  type EnterpriseResourceSdk,
} from '../generated/legacy/enterprise-resource.sdk.js';

export type { components, operations, paths };
export type * from '../generated/legacy/enterprise-resource.sdk.js';
export type EnterpriseResourcePaths = paths;
export type EnterpriseResourceComponents = components;
export type EnterpriseResourceOperations = operations;

/**
 * Compile-time allowlisted OSS paths matching `services/production-api/src/ext/policy.ts`.
 * Disallowed paths (`DELETE /resource/oss/{ossIds}`, `uploadByPath`, `partitioningFile/*`, etc.)
 * are intentionally excluded from the generated SDK surface.
 */
export type EnterpriseResourceAllowedPaths = Pick<
  paths,
  | '/api/v1/ext/resource/oss/upload'
  | '/api/v1/ext/resource/oss/list'
  | '/api/v1/ext/resource/oss/listByIds/{ossIds}'
  | '/api/v1/ext/resource/oss/download/{ossId}'
>;

export type ResourcePageQuery = components['schemas']['PageQuery'];

export { createEnterpriseResourceSdk, type EnterpriseResourceSdk };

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
 * Returns the relative BFF download URL for an OSS attachment Snowflake ID.
 */
export function buildEnterpriseOssDownloadUrl(ossId: string, baseUrl = ''): string {
  const normalizedBase = baseUrl.replace(/\/+$/, '');
  return `${normalizedBase}/api/v1/ext/resource/oss/download/${encodeURIComponent(ossId)}`;
}

export {
  createRuoYiTransport,
  type RuoYiCallOptions,
  type RuoYiHttpMethod,
  type RuoYiRequestInput,
  type RuoYiTransport,
  type RuoYiTransportOptions,
} from './transport.js';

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
