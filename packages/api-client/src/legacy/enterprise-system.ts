import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from '../core.js';
import type {
  components,
  operations,
  paths,
} from '../generated/legacy/enterprise-system-readonly.js';
import { createRuoYiQuerySerializer } from './ruoyi.js';

export type { components, operations, paths };
export type EnterpriseSystemPaths = paths;
export type EnterpriseSystemComponents = components;
export type EnterpriseSystemOperations = operations;

export type EnterpriseSystemClient = SwhiApiClient<paths>;

export type SysDictDataVo = components['schemas']['SysDictDataVo'];
export type SysDictTypeVo = components['schemas']['SysDictTypeVo'];
export type SysUserVo = components['schemas']['SysUserVo'];
export type SysUserTreeVo = components['schemas']['SysUserTreeVo'];
export type SysDeptVo = components['schemas']['SysDeptVo'];
export type SysDeptAndUserVo = components['schemas']['SysDeptAndUserVo'];
export type DeptUserTreeSelectVo = components['schemas']['DeptUserTreeSelectVo'];
export type SystemPageQuery = components['schemas']['PageQuery'];
export type PageDataVoSysUserVo = components['schemas']['PageDataVoSysUserVo'];

export function createEnterpriseSystemApiClient(
  options: SwhiApiClientOptions = {}
): EnterpriseSystemClient {
  return createSwhiApiClient<paths>({
    querySerializer: createRuoYiQuerySerializer(),
    ...options,
  });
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
