import type { components, operations, paths } from '../generated/legacy/enterprise-pm.js';
import {
  createEnterprisePmSdk,
  type EnterprisePmSdk,
} from '../generated/legacy/enterprise-pm.sdk.js';

export type { components, operations, paths };
export type * from '../generated/legacy/enterprise-pm.sdk.js';
export type EnterprisePmPaths = paths;
export type EnterprisePmComponents = components;
export type EnterprisePmOperations = operations;

export { createEnterprisePmSdk, type EnterprisePmSdk };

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
