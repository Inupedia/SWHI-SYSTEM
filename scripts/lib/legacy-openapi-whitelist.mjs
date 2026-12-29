import { cloneJson, compareCodeUnit, isPlainObject } from './legacy-openapi-cli.mjs';
import { PM_RELATIVE_ROUTES } from './legacy-pm-relative-routes.mjs';

export const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const CRUD_METHODS = new Set(['get', 'post', 'put', 'delete']);
const SYSTEM_READONLY_PREFIXES = ['/system/dict/', '/system/user/', '/system/dept/'];
const SYSTEM_FORBIDDEN_PREFIXES = ['/auth/', '/system/role/', '/system/menu/'];
const RESOURCE_OSS_PREFIX = '/resource/oss/';

// Some exports keep "工程与项目建档" endpoints as service-relative paths without /sw-pm.
const PM_PROJECT_ARCHIVE_PREFIXES = ['/project/v1/', '/engineering/v1/'];
const OSS_FORBIDDEN_SEGMENT =
  /(?:config|setting|settings|properties|property|admin|sms|mail|email|wechat|weixin|push|notify|notification)/i;

export const SPLIT_CONFIGS = [
  {
    name: 'enterprise-pm',
    fileName: 'enterprise-pm.json',
    label:
      '/sw-pm/** + PM_RELATIVE_ROUTES + /project/v1/**, /engineering/v1/** (GET/POST/PUT/DELETE) -> /api/v1/ext/pm/*',
    allowedMethods: CRUD_METHODS,
    matchesPath: (pathKey) =>
      (pathKey.startsWith('/sw-pm/') && pathKey.length > '/sw-pm/'.length) ||
      PM_RELATIVE_ROUTES.has(pathKey) ||
      PM_PROJECT_ARCHIVE_PREFIXES.some(
        (prefix) => pathKey.startsWith(prefix) && pathKey.length > prefix.length
      ),
    isForbiddenPath: () => false,
    rewritePath: (pathKey) =>
      pathKey.startsWith('/sw-pm/')
        ? `/api/v1/ext/pm/${pathKey.slice('/sw-pm/'.length)}`
        : `/api/v1/ext/pm/${pathKey.slice(1)}`,
    canonicalUpstreamPath: (pathKey) =>
      pathKey.startsWith('/sw-pm/') ? pathKey : `/sw-pm/${pathKey.slice(1)}`,
    pathPriority: (pathKey) => (pathKey.startsWith('/sw-pm/') ? 0 : 1),
    validateRewrittenPath: (pathKey) => /^\/api\/v1\/ext\/pm\/.+/.test(pathKey),
  },
  {
    name: 'enterprise-system-readonly',
    fileName: 'enterprise-system-readonly.json',
    label: 'GET /system/{dict,user,dept}/** -> /api/v1/ext/system/* (read-only)',
    allowedMethods: new Set(['get']),
    matchesPath: (pathKey) =>
      SYSTEM_READONLY_PREFIXES.some(
        (prefix) => pathKey.startsWith(prefix) && pathKey.length > prefix.length
      ),
    isForbiddenPath: (pathKey) =>
      SYSTEM_FORBIDDEN_PREFIXES.some((prefix) => pathKey.startsWith(prefix)),
    rewritePath: (pathKey) => `/api/v1/ext/system/${pathKey.slice('/system/'.length)}`,
    validateRewrittenPath: (pathKey) =>
      /^\/api\/v1\/ext\/system\/(?:dict|user|dept)\/.+/.test(pathKey),
  },
  {
    name: 'enterprise-resource',
    fileName: 'enterprise-resource.json',
    label: '/resource/oss/** (GET/POST/PUT/DELETE) -> /api/v1/ext/resource/oss/*',
    allowedMethods: CRUD_METHODS,
    matchesPath: (pathKey) =>
      pathKey.startsWith(RESOURCE_OSS_PREFIX) && pathKey.length > RESOURCE_OSS_PREFIX.length,
    isForbiddenPath: (pathKey) =>
      OSS_FORBIDDEN_SEGMENT.test(pathKey.slice(RESOURCE_OSS_PREFIX.length)),
    rewritePath: (pathKey) =>
      `/api/v1/ext/resource/oss/${pathKey.slice(RESOURCE_OSS_PREFIX.length)}`,
    validateRewrittenPath: (pathKey) =>
      /^\/api\/v1\/ext\/resource\/oss\/.+/.test(pathKey) &&
      !OSS_FORBIDDEN_SEGMENT.test(pathKey.slice('/api/v1/ext/resource/oss/'.length)),
  },
];

export function incrementCount(counter, key) {
  counter[key] = (counter[key] ?? 0) + 1;
}

export function summarizeOperations(paths) {
  const methodCounts = {};
  let includedOperations = 0;
  for (const pathItem of Object.values(paths)) {
    if (!isPlainObject(pathItem)) continue;
    for (const method of HTTP_METHODS) {
      if (!isPlainObject(pathItem[method])) continue;
      includedOperations += 1;
      incrementCount(methodCounts, method);
    }
  }
  return { includedOperations, methodCounts };
}

/**
 * Filter paths by a split whitelist, rewrite the public proxy prefix, preserve
 * the upstream path in x-swhi-upstream-path, and strip nested server overrides.
 */
export function filterAndRewritePaths(sourcePaths, config) {
  const nextPaths = {};
  const pathOrigins = new Map();
  const methodOrigins = new Map();
  const stats = {
    includedOperations: 0,
    skippedOperations: 0,
    methodCounts: {},
    skippedReasons: {},
  };

  const sortedPaths = Object.keys(sourcePaths ?? {}).sort(compareCodeUnit);
  for (const originalPath of sortedPaths) {
    const pathItem = sourcePaths[originalPath];
    if (!isPlainObject(pathItem)) continue;
    const methodsInPath = HTTP_METHODS.filter((method) => isPlainObject(pathItem[method]));
    if (methodsInPath.length === 0) continue;

    if (!config.matchesPath(originalPath)) {
      stats.skippedOperations += methodsInPath.length;
      incrementCount(stats.skippedReasons, 'path-not-allowed');
      continue;
    }
    if (config.isForbiddenPath(originalPath)) {
      stats.skippedOperations += methodsInPath.length;
      incrementCount(stats.skippedReasons, 'forbidden-path');
      continue;
    }

    const rewrittenPath = config.rewritePath(originalPath);
    const upstreamPath =
      typeof config.canonicalUpstreamPath === 'function'
        ? config.canonicalUpstreamPath(originalPath)
        : originalPath;
    const priority =
      typeof config.pathPriority === 'function' ? config.pathPriority(originalPath) : 0;
    const keptItem = {};
    if (pathItem.$ref !== undefined) keptItem.$ref = pathItem.$ref;
    if (pathItem.summary !== undefined) keptItem.summary = pathItem.summary;
    if (pathItem.description !== undefined) keptItem.description = pathItem.description;
    if (Array.isArray(pathItem.parameters)) keptItem.parameters = cloneJson(pathItem.parameters);

    let includedInPath = false;
    for (const method of HTTP_METHODS) {
      if (!Object.prototype.hasOwnProperty.call(pathItem, method)) continue;
      const operation = pathItem[method];
      if (!config.allowedMethods.has(method)) {
        stats.skippedOperations += 1;
        incrementCount(stats.skippedReasons, 'method-not-allowed');
        continue;
      }
      if (!isPlainObject(operation)) {
        stats.skippedOperations += 1;
        incrementCount(stats.skippedReasons, 'invalid-operation');
        continue;
      }
      const clonedOperation = cloneJson(operation);
      delete clonedOperation.servers;
      clonedOperation['x-swhi-upstream-path'] = upstreamPath;
      keptItem[method] = clonedOperation;
      includedInPath = true;
    }

    if (!includedInPath) continue;
    delete keptItem.servers;
    keptItem['x-swhi-upstream-path'] = upstreamPath;

    const existing = nextPaths[rewrittenPath];
    if (existing) {
      if (existing['x-swhi-upstream-path'] !== upstreamPath) {
        throw new Error(
          `❌ 路径重写冲突: "${originalPath}" 与 "${pathOrigins.get(rewrittenPath)?.originalPath ?? 'unknown'}" 同时映射到 "${rewrittenPath}" 且上游路径不同`
        );
      }
      const existingPathPriority = pathOrigins.get(rewrittenPath)?.priority ?? 0;
      for (const method of HTTP_METHODS) {
        if (!keptItem[method]) continue;
        const originKey = `${rewrittenPath}\u0000${method}`;
        if (!existing[method]) {
          existing[method] = keptItem[method];
          methodOrigins.set(originKey, { originalPath, priority });
          continue;
        }
        const existingPriority = methodOrigins.get(originKey)?.priority ?? 0;
        if (priority > existingPriority) {
          existing[method] = keptItem[method];
          methodOrigins.set(originKey, { originalPath, priority });
        } else if (priority < existingPriority) {
          // Keep the higher-priority operation.
        } else {
          throw new Error(
            `❌ 路径重写冲突: "${originalPath}" 与其他上游路径同时映射到 "${rewrittenPath}" (${method.toUpperCase()})`
          );
        }
        stats.skippedOperations += 1;
        incrementCount(stats.skippedReasons, 'rewritten-path-collision');
      }
      if (priority > existingPathPriority) {
        if (keptItem.$ref !== undefined) existing.$ref = keptItem.$ref;
        if (keptItem.summary !== undefined) existing.summary = keptItem.summary;
        if (keptItem.description !== undefined) existing.description = keptItem.description;
        if (keptItem.parameters !== undefined) existing.parameters = keptItem.parameters;
        pathOrigins.set(rewrittenPath, { originalPath, priority });
      }
    } else {
      nextPaths[rewrittenPath] = keptItem;
      pathOrigins.set(rewrittenPath, { originalPath, priority });
      for (const method of HTTP_METHODS) {
        if (keptItem[method]) {
          methodOrigins.set(`${rewrittenPath}\u0000${method}`, { originalPath, priority });
        }
      }
    }
  }

  const { includedOperations, methodCounts } = summarizeOperations(nextPaths);
  stats.includedOperations = includedOperations;
  stats.methodCounts = methodCounts;

  return { paths: nextPaths, stats, pathOrigins, methodOrigins };
}

export function validateSplitInvariants(split, config) {
  const { spec } = split;
  if (!Array.isArray(spec.servers) || spec.servers.length !== 1 || spec.servers[0]?.url !== '/') {
    throw new Error(`❌ ${split.fileName}: servers 必须统一为 [{ "url": "/" }]`);
  }

  const operationIds = new Map();
  const remainingInt64 = [];
  const scanInt64 = (value) => {
    if (Array.isArray(value)) {
      for (const item of value) scanInt64(item);
      return;
    }
    if (!isPlainObject(value)) return;
    const isIntegerType =
      value.type === 'integer' ||
      (Array.isArray(value.type) && value.type.includes('integer'));
    if (isIntegerType && value.format === 'int64') {
      remainingInt64.push(value);
    }
    for (const entry of Object.values(value)) scanInt64(entry);
  };

  for (const [pathKey, pathItem] of Object.entries(spec.paths ?? {})) {
    if (!config.validateRewrittenPath(pathKey)) {
      throw new Error(`❌ ${split.fileName}: 路径未通过白名单校验: ${pathKey}`);
    }
    if (!isPlainObject(pathItem)) continue;
    for (const method of HTTP_METHODS) {
      if (!Object.prototype.hasOwnProperty.call(pathItem, method)) continue;
      if (!config.allowedMethods.has(method)) {
        throw new Error(
          `❌ ${split.fileName}: 不允许的方法 ${method.toUpperCase()} ${pathKey}`
        );
      }
      const operation = pathItem[method];
      if (!isPlainObject(operation)) continue;
      if (typeof operation.operationId === 'string' && operation.operationId.length > 0) {
        const duplicateOf = operationIds.get(operation.operationId);
        if (duplicateOf) {
          throw new Error(
            `❌ ${split.fileName}: operationId 仍然重复 "${operation.operationId}" (${method.toUpperCase()} ${pathKey} 与 ${duplicateOf})`
          );
        }
        operationIds.set(operation.operationId, `${method.toUpperCase()} ${pathKey}`);
      }
    }
  }

  scanInt64(spec);
  if (remainingInt64.length > 0) {
    throw new Error(
      `❌ ${split.fileName}: 仍有 ${remainingInt64.length} 处 type=integer/format=int64 未转换为 decimal string`
    );
  }
}
