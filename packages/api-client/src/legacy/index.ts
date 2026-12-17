import { createCsrfTokenStore, type CsrfTokenStore } from '../csrf.js';
import {
  createEnterprisePmSdk,
  type EnterprisePmSdk,
  type PmEngineeringBo,
  type PmEngineeringVo,
  type PmProjectBo,
  type PmProjectVo,
} from '../generated/legacy/enterprise-pm.sdk.js';
import {
  createEnterpriseResourceSdk,
  type EnterpriseResourceSdk,
  type SysOssUploadVo,
} from '../generated/legacy/enterprise-resource.sdk.js';
import {
  createEnterpriseSystemSdk,
  type EnterpriseSystemSdk,
} from '../generated/legacy/enterprise-system-readonly.sdk.js';
import {
  buildEnterpriseOssDownloadUrl,
  buildEnterpriseOssUploadFormData,
} from './enterprise-resource.js';
import type { RuoYiCallOptions, RuoYiTransportOptions } from './transport.js';

export interface EnterpriseSdkOptions extends RuoYiTransportOptions {
  /** Optional per-domain transport overrides (all inherit shared csrfStore & auth callbacks). */
  pm?: Partial<RuoYiTransportOptions>;
  system?: Partial<RuoYiTransportOptions>;
  resource?: Partial<RuoYiTransportOptions>;
}

export interface EnterpriseResourceSdkWithHelpers extends EnterpriseResourceSdk {
  /** Convenience multipart file uploader wrapping `oss.upload`. */
  uploadFile(
    file: Blob,
    fileName?: string,
    options?: RuoYiCallOptions
  ): Promise<SysOssUploadVo | undefined>;
  /** Returns the relative BFF download URL for an OSS attachment Snowflake ID. */
  getDownloadUrl(ossId: string): string;
}

export interface EnterpriseSdk {
  /** Shared CSRF token store bound across PM, System, and Resource SDKs. */
  readonly csrf: CsrfTokenStore;
  /** Generated Enterprise PM SDK (`/api/v1/ext/pm/*`). */
  readonly pm: EnterprisePmSdk;
  /** Generated Enterprise System Read-Only SDK (`/api/v1/ext/system/*`). */
  readonly system: EnterpriseSystemSdk;
  /** Generated Enterprise Resource OSS Allowlisted SDK (`/api/v1/ext/resource/oss/*`). */
  readonly resource: EnterpriseResourceSdkWithHelpers;
}

/**
 * Creates a unified, strongly-typed, callable Enterprise Legacy SDK spanning
 * PM, System (read-only), and Resource (OSS allowlisted) domains.
 *
 * All three domains share a single CSRF store, 401 reauth callback, and error
 * normalization pipeline so frontend stores can call generated endpoints directly.
 */
export function createEnterpriseSdk(options: EnterpriseSdkOptions = {}): EnterpriseSdk {
  const {
    pm: pmOverrides,
    system: systemOverrides,
    resource: resourceOverrides,
    csrfStore,
    ...sharedOptions
  } = options;

  const csrf = csrfStore ?? createCsrfTokenStore();

  const pm = createEnterprisePmSdk({
    defaultNetworkMessage: '无法连接到企业项目管理服务，请稍后重试。',
    ...sharedOptions,
    ...pmOverrides,
    csrfStore: csrf,
  });

  const system = createEnterpriseSystemSdk({
    defaultNetworkMessage: '无法连接到企业基础数据服务，请稍后重试。',
    ...sharedOptions,
    ...systemOverrides,
    csrfStore: csrf,
  });

  const baseResource = createEnterpriseResourceSdk({
    defaultNetworkMessage: '无法连接到企业对象存储服务，请稍后重试。',
    ...sharedOptions,
    ...resourceOverrides,
    csrfStore: csrf,
  });

  const resource: EnterpriseResourceSdkWithHelpers = {
    ...baseResource,
    async uploadFile(
      file: Blob,
      fileName?: string,
      callOptions?: RuoYiCallOptions
    ): Promise<SysOssUploadVo | undefined> {
      const resolvedName =
        fileName?.trim() ||
        (typeof File !== 'undefined' && file instanceof File ? file.name : undefined);
      const body = buildEnterpriseOssUploadFormData(file, resolvedName);
      return baseResource.oss.upload(
        {
          ...(resolvedName ? { query: { originalFilename: resolvedName } } : {}),
          body,
        },
        callOptions
      );
    },
    getDownloadUrl(ossId: string): string {
      return buildEnterpriseOssDownloadUrl(ossId, baseResource.transport.baseUrl);
    },
  };

  return {
    csrf,
    pm,
    system,
    resource,
  };
}

export {
  createEnterprisePmSdk,
  type EnterprisePmSdk,
  type PmEngineeringBo,
  type PmEngineeringVo,
  type PmProjectBo,
  type PmProjectVo,
  createEnterpriseSystemSdk,
  type EnterpriseSystemSdk,
  createEnterpriseResourceSdk,
  type EnterpriseResourceSdk,
};

export {
  buildEnterpriseOssDownloadUrl,
  buildEnterpriseOssUploadFormData,
} from './enterprise-resource.js';

export {
  createRuoYiTransport,
  type RuoYiCallOptions,
  type RuoYiHttpMethod,
  type RuoYiRequestInput,
  type RuoYiTransport,
  type RuoYiTransportOptions,
} from './transport.js';

export {
  createRuoYiCondition,
  createRuoYiPageQuery,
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
  type RuoYiCondition,
  type RuoYiEnvelope,
  type RuoYiPageData,
  type RuoYiPageEnvelope,
  type RuoYiPageQueryBody,
  type RuoYiPageQueryInput,
} from './ruoyi.js';
