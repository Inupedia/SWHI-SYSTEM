/* eslint-disable */
/**
 * Auto-generated callable SDK from contracts/openapi/legacy/enterprise-resource.json by @swhi/api-client.
 * Do not edit manually. Run "pnpm api:types:generate" to regenerate.
 */
import type { components, operations, paths } from "./enterprise-resource.js";
import { createRuoYiTransport, type RuoYiCallOptions, type RuoYiTransport, type RuoYiTransportOptions } from "../../legacy/transport.js";

export type { components, operations, paths };

export type ChunkFileVo = components['schemas']["ChunkFileVo"];
export type PageDataVoSysOssVo = components['schemas']["PageDataVoSysOssVo"];
export type PageQuery = components['schemas']["PageQuery"];
export type PartitioningFileBo = components['schemas']["PartitioningFileBo"];
export type PartitioningFileVo = components['schemas']["PartitioningFileVo"];
export type RChunkFileVo = components['schemas']["RChunkFileVo"];
export type RListSysOssVo = components['schemas']["RListSysOssVo"];
export type RPartitioningFileVo = components['schemas']["RPartitioningFileVo"];
export type RString = components['schemas']["RString"];
export type RSysOssUploadVo = components['schemas']["RSysOssUploadVo"];
export type RSysOssVo = components['schemas']["RSysOssVo"];
export type RVoid = components['schemas']["RVoid"];
export type SysOssBo = components['schemas']["SysOssBo"];
export type SysOssUploadVo = components['schemas']["SysOssUploadVo"];
export type SysOssVo = components['schemas']["SysOssVo"];
export type UpFile = components['schemas']["UpFile"];

export function createEnterpriseResourceSdk(
  transportOrOptions: RuoYiTransport<paths> | RuoYiTransportOptions = {}
) {
  const transport: RuoYiTransport<paths> =
    'client' in transportOrOptions && 'data' in transportOrOptions
      ? transportOrOptions
      : createRuoYiTransport<paths>(transportOrOptions);

  return {
    /** Underlying RuoYi transport (access `.client` or `.csrf` as escape hatch). */
    transport,
    oss: {
      /** 下载OSS对象存储 (GET /resource/oss/download/{ossId}) */
      downloadByOssId: (params: NonNullable<paths["/api/v1/ext/resource/oss/download/{ossId}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.blob("get", "/api/v1/ext/resource/oss/download/{ossId}", { params: { path: params } }, options),
      /** 查询OSS对象存储列表 (GET /resource/oss/list) */
      list: (query: NonNullable<paths["/api/v1/ext/resource/oss/list"]["get"]['parameters']['query']>, options?: RuoYiCallOptions) =>
        transport.page<NonNullable<components['schemas']["PageDataVoSysOssVo"]['rows']>[number]>("get", "/api/v1/ext/resource/oss/list", { params: { query } }, options),
      /** 查询OSS对象基于id串 (GET /resource/oss/listByIds/{ossIds}) */
      listByIds: (params: NonNullable<paths["/api/v1/ext/resource/oss/listByIds/{ossIds}"]["get"]['parameters']['path']>, options?: RuoYiCallOptions) =>
        transport.list<NonNullable<components['schemas']["RListSysOssVo"]['data']>[number]>("get", "/api/v1/ext/resource/oss/listByIds/{ossIds}", { params: { path: params } }, options),
      /** 上传OSS对象存储 (POST /resource/oss/upload) */
      upload: (input?: { query?: NonNullable<paths["/api/v1/ext/resource/oss/upload"]["post"]['parameters']['query']>; body?: FormData }, options?: RuoYiCallOptions) =>
        transport.data<NonNullable<components['schemas']["RSysOssUploadVo"]['data']>>("post", "/api/v1/ext/resource/oss/upload", { params: { ...(input?.query !== undefined ? { query: input.query } : {}) }, ...(input?.body !== undefined ? { body: input.body } : {}) }, options),
    },
  };
}

export type EnterpriseResourceSdk = ReturnType<typeof createEnterpriseResourceSdk>;
