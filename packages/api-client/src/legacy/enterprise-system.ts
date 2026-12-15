import type {
  components,
  operations,
  paths,
} from '../generated/legacy/enterprise-system-readonly.js';
import {
  createEnterpriseSystemSdk,
  type EnterpriseSystemSdk,
} from '../generated/legacy/enterprise-system-readonly.sdk.js';

export type { components, operations, paths };
export type * from '../generated/legacy/enterprise-system-readonly.sdk.js';
export type EnterpriseSystemPaths = paths;
export type EnterpriseSystemComponents = components;
export type EnterpriseSystemOperations = operations;
export type SystemPageQuery = components['schemas']['PageQuery'];

export { createEnterpriseSystemSdk, type EnterpriseSystemSdk };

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
