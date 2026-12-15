import {
  createSwhiApiClient,
  type SwhiApiClient,
  type SwhiApiClientOptions,
} from '../core.js';
import type { components, operations, paths } from '../generated/legacy/enterprise-pm.js';
import { createRuoYiQuerySerializer } from './ruoyi.js';

export type { components, operations, paths };
export type EnterprisePmPaths = paths;
export type EnterprisePmComponents = components;
export type EnterprisePmOperations = operations;

export type EnterprisePmClient = SwhiApiClient<paths>;

export type PmEngineeringBo = components['schemas']['PmEngineeringBo'];
export type PmEngineeringVo = components['schemas']['PmEngineeringVo'];
export type PmProjectBo = components['schemas']['PmProjectBo'];
export type PmProjectVo = components['schemas']['PmProjectVo'];
export type PageQueryBo = components['schemas']['PageQueryBo'];
export type QueryBo = components['schemas']['QueryBo'];
export type ConditionBo = components['schemas']['ConditionBo'];
export type PageDataVoPmEngineeringVo = components['schemas']['PageDataVoPmEngineeringVo'];
export type PageDataVoPmProjectVo = components['schemas']['PageDataVoPmProjectVo'];
export type RPmEngineeringVo = components['schemas']['RPmEngineeringVo'];
export type RPmProjectVo = components['schemas']['RPmProjectVo'];

export function createEnterprisePmApiClient(
  options: SwhiApiClientOptions = {}
): EnterprisePmClient {
  return createSwhiApiClient<paths>({
    querySerializer: createRuoYiQuerySerializer(),
    ...options,
  });
}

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
