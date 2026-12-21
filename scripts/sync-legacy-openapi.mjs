#!/usr/bin/env node
/**
 * Source-agnostic legacy enterprise OpenAPI sync & sanitizer.
 *
 * Supported sources (in order of recommendation):
 *   1. Direct Swagger / SpringDoc OpenAPI 3.x URLs (supports multiple URLs & swagger-config discovery):
 *        pnpm openapi:sync:legacy --swagger-url https://host/v3/api-docs
 *        pnpm openapi:sync:legacy --swagger-url https://host/v3/api-docs/swagger-config
 *        SWAGGER_URLS="https://host/sw-pm/v3/api-docs,https://host/system/v3/api-docs" pnpm openapi:sync:legacy
 *
 *   2. Local Swagger / OpenAPI JSON files (CI-safe, offline, supports multiple files):
 *        pnpm openapi:sync:legacy --input-file ./tmp/swagger-pm.json --input-file ./tmp/swagger-system.json
 *
 *   3. Apifox Open API fallback (manual local runs only, never wired into CI):
 *        APIFOX_ACCESS_TOKEN=<token> pnpm openapi:sync:legacy --apifox
 *
 * Splits & sanitizes the upstream specification into strict whitelisted legacy contracts:
 *   - contracts/openapi/legacy/enterprise-pm.json
 *   - contracts/openapi/legacy/enterprise-system-readonly.json
 *   - contracts/openapi/legacy/enterprise-resource.json
 */
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
const OUTPUT_DIR = path.join(REPO_ROOT, 'contracts', 'openapi', 'legacy');

const DEFAULT_PROJECT_ID = '9116383';
const DEFAULT_API_BASE = 'https://api.apifox.com';
const APIFOX_API_VERSION = '2024-03-28';

const HTTP_METHODS = ['get', 'put', 'post', 'delete', 'options', 'head', 'patch', 'trace'];
const CRUD_METHODS = new Set(['get', 'post', 'put', 'delete']);
const SYSTEM_READONLY_PREFIXES = ['/system/dict/', '/system/user/', '/system/dept/'];
const SYSTEM_FORBIDDEN_PREFIXES = ['/auth/', '/system/role/', '/system/menu/'];
const RESOURCE_OSS_PREFIX = '/resource/oss/';
// Explicit service-relative routes from the PM module. Do not import unrelated modules.
const PM_RELATIVE_ROUTES = new Set([
  '/deliverable/archiveAction',
  '/deliverable/batchDetails',
  '/deliverable/deliver',
  '/deliverable/pending',
  '/documentOverview/page',
  '/exchange/collect/packages',
  '/exchange/collect/page',
  '/exchange/collect/sign',
  '/exchange/details',
  '/exchange/provide/packages',
  '/exchange/provide/page',
  '/exchange/provide/saveDraft',
  '/exchange/provide/send',
  '/map/basemap/list',
  '/map/basemap/resetDefault',
  '/map/basemap/save',
  '/map/basemap/test',
  '/map/project/detail',
  '/map/projects',
  '/meeting/add',
  '/meeting/cancel',
  '/meeting/details',
  '/meeting/page',
  '/meeting/update',
  '/planNode/task/gantt',
  '/planNode/task/stagePlans/save',
  '/projectRoleCandidate/delete',
  '/projectRoleCandidate/list',
  '/projectRoleCandidate/save',
  '/projectSpecialty/history',
  '/sourceFolder/add',
  '/sourceFolder/delete',
  '/sourceFolder/tree',
  '/sourceFolder/update',
  '/surveyAssignee/notifyLogs',
  '/timeAdjustment/confirm',
  '/timeAdjustment/handle',
  '/timeAdjustment/page',
  '/timeAdjustment/submit',
  '/workbench/calendar',
  '/workbench/done/page',
  '/workbench/items',
  '/workbench/summary',
  '/workbench/todo/page',
]);
// Some exports keep "工程与项目建档" endpoints as service-relative paths without /sw-pm.
const PM_PROJECT_ARCHIVE_PREFIXES = ['/project/v1/', '/engineering/v1/'];
const OSS_FORBIDDEN_SEGMENT =
  /(?:config|setting|settings|properties|property|admin|sms|mail|email|wechat|weixin|push|notify|notification)/i;
const JAVA_DIRTY_DEFAULT_RE =
  /^\s*new\s+[A-Za-z_$][\w$.]*(?:\s*<[^<>]*>)?\s*(?:\([^)]*\)|\[\s*\]\s*\{[^}]*\})\s*;?\s*$/s;

const SCHEMA_SINGLE_CHILD_KEYS = [
  'additionalProperties',
  'not',
  'if',
  'then',
  'else',
  'contains',
  'propertyNames',
  'unevaluatedItems',
  'unevaluatedProperties',
  'contentSchema',
];
const SCHEMA_ARRAY_CHILD_KEYS = ['allOf', 'oneOf', 'anyOf', 'prefixItems'];
const SCHEMA_MAP_CHILD_KEYS = [
  'properties',
  'patternProperties',
  'dependentSchemas',
  '$defs',
  'definitions',
];

export const LEGACY_USAGE = `用法:
  # 方式 1（推荐）：直连后端 Swagger / SpringDoc OpenAPI 3.x URL（支持重复传多个，或直接传 swagger-config）
  pnpm openapi:sync:legacy --swagger-url <url> [--swagger-url <url2>] [--dry-run] [--no-generate-types]

  # 方式 2：读取本地导出的 Swagger / OpenAPI JSON（离线、可重复传多个文件）
  pnpm openapi:sync:legacy --input-file <openapi.json> [--input-file <openapi2.json>] [--dry-run] [--no-generate-types]

  # 方式 3（可选兜底）：从 Apifox Open API 导出（需环境变量 APIFOX_ACCESS_TOKEN）
  pnpm openapi:sync:legacy --apifox [--dry-run] [--no-generate-types]

选项:
  --swagger-url <url>    直拉 Swagger / OpenAPI 3.x JSON 或 SpringDoc swagger-config（可多次指定）
  --input-file <path>    离线模式：读取本地 OpenAPI JSON（可多次指定）
  --apifox               使用 Apifox Open API 导出（回退模式）
  --dry-run              仅校验并打印每个拆分文件的路由统计，不写盘、不生成类型/SDK
  --no-generate-types    写盘后跳过 pnpm api:types:generate（别名 --no-generate）
  --help, -h             显示帮助

环境变量:
  SWAGGER_URLS           逗号或空白分隔的 Swagger / OpenAPI URL 列表（未传 CLI 源参数时自动使用）
  SWAGGER_AUTH_HEADER    拉取 Swagger 时附带的 Authorization 头（可选，脱敏不打印）
  SWAGGER_BEARER_TOKEN   拉取 Swagger 时附带的 Bearer Token（可选，脱敏不打印）
  APIFOX_ACCESS_TOKEN    仅 --apifox 模式使用（可选）`;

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

export function parseArgs(argv, usageText = LEGACY_USAGE) {
  const inputFiles = [];
  const swaggerUrls = [];
  const options = {
    inputFile: null,
    inputFiles,
    swaggerUrls,
    useApifox: false,
    dryRun: false,
    generateTypes: true,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const arg = argv[index];
    if (arg === '--help' || arg === '-h') {
      options.help = true;
    } else if (arg === '--dry-run') {
      options.dryRun = true;
    } else if (arg === '--no-generate-types' || arg === '--no-generate') {
      options.generateTypes = false;
    } else if (arg === '--apifox') {
      options.useApifox = true;
    } else if (arg === '--input-file') {
      const value = argv[index + 1];
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      inputFiles.push(value);
      index += 1;
    } else if (arg.startsWith('--input-file=')) {
      const value = arg.slice('--input-file='.length);
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      inputFiles.push(value);
    } else if (arg === '--swagger-url') {
      const value = argv[index + 1];
      if (!value) throw new Error('❌ 缺少 --swagger-url 的地址参数');
      swaggerUrls.push(value);
      index += 1;
    } else if (arg.startsWith('--swagger-url=')) {
      const value = arg.slice('--swagger-url='.length);
      if (!value) throw new Error('❌ 缺少 --swagger-url 的地址参数');
      swaggerUrls.push(value);
    } else {
      throw new Error(`❌ 未知参数: ${arg}\n\n${usageText}`);
    }
  }

  options.inputFile = inputFiles.length > 0 ? inputFiles[inputFiles.length - 1] : null;
  return options;
}

export function missingSourceMessage() {
  return [
    '❌ 未指定 OpenAPI 契约来源。请选择以下任一方式：',
    '',
    '  1. 直连后端 Swagger / SpringDoc（推荐）：',
    '       pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs/swagger-config',
    '     或设置环境变量：',
    '       export SWAGGER_URLS="https://<host>/sw-pm/v3/api-docs,https://<host>/system/v3/api-docs"',
    '       pnpm openapi:sync:legacy',
    '',
    '  2. 本地导出的 Swagger / OpenAPI JSON（离线）：',
    '       pnpm openapi:sync:legacy --input-file ./tmp/swagger.json',
    '',
    '  3. Apifox Open API 回退导出：',
    '       export APIFOX_ACCESS_TOKEN="<your-token>"',
    '       pnpm openapi:sync:legacy --apifox',
  ].join('\n');
}

export function missingTokenMessage() {
  return [
    '❌ 缺少 APIFOX_ACCESS_TOKEN，无法调用 Apifox Open API 在线导出。',
    '',
    '本机手动运行步骤：',
    '  1. 在 Apifox「个人设置 / Open API」创建访问令牌，不要发送到聊天、日志或提交到 Git。',
    '  2. 仅在当前终端临时设置环境变量（不要写入 .env 或仓库文件）：',
    '       export APIFOX_ACCESS_TOKEN="<your-apifox-access-token>"',
    '     （可选）export APIFOX_PROJECT_ID=9116383',
    '     （可选）export APIFOX_API_BASE=https://api.apifox.com',
    '  3. 先演练校验：pnpm openapi:sync:legacy --apifox --dry-run',
    '  4. 正式同步：  pnpm openapi:sync:legacy --apifox',
    '',
    '推荐使用直连 Swagger（无需 Apifox 令牌）：',
    '  pnpm openapi:sync:legacy --swagger-url https://<gateway>/v3/api-docs --dry-run',
    '离线校验（无需令牌）：pnpm openapi:sync:legacy --input-file <openapi.json> --dry-run',
    '在线导出模式仅限本机手动执行，绝不接入 CI，也不要在缺少令牌时写入占位 JSON。',
  ].join('\n');
}

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function cloneJson(value) {
  return value === undefined ? undefined : JSON.parse(JSON.stringify(value));
}

function redactSecrets(text, ...secretsList) {
  if (typeof text !== 'string') return '';
  const secrets = new Set();
  for (const item of secretsList) {
    if (typeof item !== 'string') continue;
    const trimmed = item.trim();
    if (item.length > 0) secrets.add(item);
    if (trimmed.length > 0) secrets.add(trimmed);
  }
  let redacted = text;
  for (const secret of secrets) {
    redacted = redacted.split(secret).join('[REDACTED]');
  }
  return redacted;
}

function incrementCount(counter, key) {
  counter[key] = (counter[key] ?? 0) + 1;
}

function summarizeOperations(paths) {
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

function validateSourceDocument(doc) {
  if (!isPlainObject(doc)) {
    throw new Error('❌ OpenAPI 文档不是 JSON 对象');
  }
  if (typeof doc.swagger === 'string' && doc.swagger.startsWith('2.')) {
    throw new Error(
      '❌ 检测到 Swagger 2.0 文档，请改用 OpenAPI 3.x 端点（SpringDoc / Knife4j 通常为 /v3/api-docs 或 /v3/api-docs/swagger-config）'
    );
  }
  if (!isPlainObject(doc.paths)) {
    throw new Error('❌ OpenAPI 文档缺少有效的 paths 对象');
  }
  if (typeof doc.openapi !== 'string' || !doc.openapi.startsWith('3.')) {
    throw new Error('❌ OpenAPI 文档缺少有效的 openapi 3.x 版本字段');
  }
  return doc;
}

export function extractOpenApiDocument(payload) {
  let current = payload;
  if (typeof current === 'string') {
    try {
      current = JSON.parse(current);
    } catch (error) {
      throw new Error(
        `❌ OpenAPI 内容不是有效 JSON: ${error instanceof Error ? error.message : String(error)}`
      );
    }
  }

  for (let depth = 0; depth < 4; depth += 1) {
    if (!isPlainObject(current)) break;
    if (typeof current.swagger === 'string' && current.swagger.startsWith('2.')) {
      return validateSourceDocument(current);
    }
    if (isPlainObject(current.paths)) return validateSourceDocument(current);
    if (current.data !== undefined) {
      if (typeof current.data === 'string') {
        try {
          current = JSON.parse(current.data);
          continue;
        } catch {
          break;
        }
      }
      if (isPlainObject(current.data)) {
        if (isPlainObject(current.data.openapi) && isPlainObject(current.data.openapi.paths)) {
          current = current.data.openapi;
          continue;
        }
        current = current.data;
        continue;
      }
    }
    if (isPlainObject(current.openapi) && isPlainObject(current.openapi.paths)) {
      current = current.openapi;
      continue;
    }
    break;
  }

  if (!isPlainObject(current) || !isPlainObject(current.paths)) {
    throw new Error('❌ OpenAPI 文档缺少有效的 paths 对象');
  }
  return validateSourceDocument(current);
}

/**
 * Filter paths by a split whitelist, rewrite the public proxy prefix, preserve
 * the upstream path in x-swhi-upstream-path, and strip nested server overrides.
 */
function filterAndRewritePaths(sourcePaths, config) {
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

function matchesJsonSchemaType(value, type) {
  switch (type) {
    case 'string':
      return typeof value === 'string';
    case 'number':
      return typeof value === 'number' && Number.isFinite(value);
    case 'integer':
      return typeof value === 'number' && Number.isInteger(value);
    case 'boolean':
      return typeof value === 'boolean';
    case 'array':
      return Array.isArray(value);
    case 'object':
      return isPlainObject(value);
    case 'null':
      return value === null;
    default:
      return true;
  }
}

function declaredTypesOf(schema) {
  if (typeof schema.type === 'string') return [schema.type];
  if (Array.isArray(schema.type)) {
    return schema.type.filter((type) => typeof type === 'string');
  }
  return [];
}

function matchesDeclaredType(value, types) {
  return types.some((type) => matchesJsonSchemaType(value, type));
}

function normalizeDefault(schema) {
  if (!Object.prototype.hasOwnProperty.call(schema, 'default')) {
    return { action: 'keep' };
  }
  const value = schema.default;
  if (typeof value === 'string' && JAVA_DIRTY_DEFAULT_RE.test(value)) {
    return { action: 'remove' };
  }

  const types = declaredTypesOf(schema);
  if (types.length === 0) return { action: 'keep' };

  if (value === null) {
    if (types.includes('null') || schema.nullable === true) return { action: 'keep' };
    return { action: 'remove' };
  }

  if (matchesDeclaredType(value, types)) return { action: 'keep' };

  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (types.includes('array') && trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed) && matchesDeclaredType(parsed, types)) {
          return { action: 'replace', value: parsed };
        }
      } catch {
        // fall through to removal
      }
    }
    if (types.includes('object') && trimmed.startsWith('{')) {
      try {
        const parsed = JSON.parse(trimmed);
        if (isPlainObject(parsed) && matchesDeclaredType(parsed, types)) {
          return { action: 'replace', value: parsed };
        }
      } catch {
        // fall through to removal
      }
    }
    if (/^[+-]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?$/.test(trimmed)) {
      const numeric = Number(trimmed);
      if (Number.isFinite(numeric) && matchesDeclaredType(numeric, types)) {
        return { action: 'replace', value: numeric };
      }
    }
    if (trimmed === 'true' || trimmed === 'false') {
      const boolValue = trimmed === 'true';
      if (matchesDeclaredType(boolValue, types)) {
        return { action: 'replace', value: boolValue };
      }
    }
  }

  if (
    (typeof value === 'number' || typeof value === 'boolean') &&
    types.includes('string')
  ) {
    const stringValue = String(value);
    if (matchesDeclaredType(stringValue, types)) {
      return { action: 'replace', value: stringValue };
    }
  }

  return { action: 'remove' };
}

function applySchemaRules(schema, stats) {
  if (!isPlainObject(schema)) return;

  const type = schema.type;
  const isIntegerType =
    type === 'integer' || (Array.isArray(type) && type.includes('integer'));
  if (schema.format === 'int64' && isIntegerType) {
    if (Array.isArray(type)) {
      const mappedTypes = [];
      for (const item of type) {
        const mapped = item === 'integer' ? 'string' : item;
        if (!mappedTypes.includes(mapped)) mappedTypes.push(mapped);
      }
      schema.type = mappedTypes;
    } else {
      schema.type = 'string';
    }
    delete schema.format;
    schema['x-swhi-original-format'] = 'int64';
    stats.int64Converted += 1;
  }

  const defaultDecision = normalizeDefault(schema);
  if (defaultDecision.action === 'remove') {
    delete schema.default;
    stats.cleanedDefaults += 1;
  } else if (defaultDecision.action === 'replace') {
    schema.default = defaultDecision.value;
    stats.cleanedDefaults += 1;
  }
}

function cleanSchema(schema, stats, seen) {
  if (!isPlainObject(schema)) return;
  if (seen.has(schema)) return;
  seen.add(schema);

  applySchemaRules(schema, stats);

  for (const key of SCHEMA_SINGLE_CHILD_KEYS) {
    const child = schema[key];
    if (isPlainObject(child)) cleanSchema(child, stats, seen);
  }
  for (const key of SCHEMA_ARRAY_CHILD_KEYS) {
    const children = schema[key];
    if (!Array.isArray(children)) continue;
    for (const child of children) {
      if (isPlainObject(child)) cleanSchema(child, stats, seen);
    }
  }
  if (Array.isArray(schema.items)) {
    for (const child of schema.items) {
      if (isPlainObject(child)) cleanSchema(child, stats, seen);
    }
  } else if (isPlainObject(schema.items)) {
    cleanSchema(schema.items, stats, seen);
  }
  for (const key of SCHEMA_MAP_CHILD_KEYS) {
    const map = schema[key];
    if (!isPlainObject(map)) continue;
    for (const child of Object.values(map)) {
      if (isPlainObject(child)) cleanSchema(child, stats, seen);
    }
  }
}

function cleanContent(content, stats, seen) {
  if (!isPlainObject(content)) return;
  for (const media of Object.values(content)) {
    if (!isPlainObject(media)) continue;
    if (isPlainObject(media.schema)) cleanSchema(media.schema, stats, seen);
    if (isPlainObject(media.encoding)) {
      for (const encoding of Object.values(media.encoding)) {
        if (isPlainObject(encoding) && isPlainObject(encoding.headers)) {
          cleanHeaders(encoding.headers, stats, seen);
        }
      }
    }
  }
}

function cleanParameters(parameters, stats, seen) {
  if (!Array.isArray(parameters)) return;
  for (const parameter of parameters) {
    if (!isPlainObject(parameter)) continue;
    if (typeof parameter.$ref === 'string') continue;
    if (isPlainObject(parameter.schema)) {
      cleanSchema(parameter.schema, stats, seen);
    } else if (typeof parameter.type === 'string' || 'default' in parameter) {
      applySchemaRules(parameter, stats);
    }
    cleanContent(parameter.content, stats, seen);
  }
}

function cleanHeaders(headers, stats, seen) {
  if (!isPlainObject(headers)) return;
  for (const header of Object.values(headers)) {
    if (!isPlainObject(header) || typeof header.$ref === 'string') continue;
    if (isPlainObject(header.schema)) {
      cleanSchema(header.schema, stats, seen);
    } else if (typeof header.type === 'string' || 'default' in header) {
      applySchemaRules(header, stats);
    }
    cleanContent(header.content, stats, seen);
  }
}

function cleanRequestBody(requestBody, stats, seen) {
  if (!isPlainObject(requestBody) || typeof requestBody.$ref === 'string') return;
  cleanContent(requestBody.content, stats, seen);
}

function cleanResponse(response, stats, seen) {
  if (!isPlainObject(response) || typeof response.$ref === 'string') return;
  cleanHeaders(response.headers, stats, seen);
  cleanContent(response.content, stats, seen);
}

function cleanCallback(callback, stats, seen) {
  if (!isPlainObject(callback) || typeof callback.$ref === 'string') return;
  for (const expression of Object.values(callback)) {
    if (!isPlainObject(expression) || typeof expression.$ref === 'string') continue;
    cleanPathItem(expression, stats, seen);
  }
}

function cleanOperation(operation, stats, seen) {
  if (!isPlainObject(operation)) return;
  cleanParameters(operation.parameters, stats, seen);
  cleanRequestBody(operation.requestBody, stats, seen);
  if (isPlainObject(operation.responses)) {
    for (const response of Object.values(operation.responses)) {
      cleanResponse(response, stats, seen);
    }
  }
  if (isPlainObject(operation.callbacks)) {
    for (const callback of Object.values(operation.callbacks)) {
      cleanCallback(callback, stats, seen);
    }
  }
}

function cleanPathItem(pathItem, stats, seen) {
  if (!isPlainObject(pathItem)) return;
  cleanParameters(pathItem.parameters, stats, seen);
  for (const method of HTTP_METHODS) {
    if (isPlainObject(pathItem[method])) {
      cleanOperation(pathItem[method], stats, seen);
    }
  }
}

function cleanRetainedSchemas(paths, components, stats) {
  const seen = new WeakSet();
  for (const pathItem of Object.values(paths)) {
    cleanPathItem(pathItem, stats, seen);
  }
  if (!isPlainObject(components)) return;
  if (isPlainObject(components.schemas)) {
    for (const schema of Object.values(components.schemas)) {
      cleanSchema(schema, stats, seen);
    }
  }
  if (isPlainObject(components.parameters)) {
    for (const parameter of Object.values(components.parameters)) {
      if (!isPlainObject(parameter)) continue;
      if (typeof parameter.$ref === 'string') continue;
      if (isPlainObject(parameter.schema)) {
        cleanSchema(parameter.schema, stats, seen);
      } else if (typeof parameter.type === 'string' || 'default' in parameter) {
        applySchemaRules(parameter, stats);
      }
      cleanContent(parameter.content, stats, seen);
    }
  }
  if (isPlainObject(components.responses)) {
    for (const response of Object.values(components.responses)) {
      cleanResponse(response, stats, seen);
    }
  }
  if (isPlainObject(components.requestBodies)) {
    for (const requestBody of Object.values(components.requestBodies)) {
      cleanRequestBody(requestBody, stats, seen);
    }
  }
  if (isPlainObject(components.headers)) {
    cleanHeaders(components.headers, stats, seen);
  }
  if (isPlainObject(components.callbacks)) {
    for (const callback of Object.values(components.callbacks)) {
      cleanCallback(callback, stats, seen);
    }
  }
  if (isPlainObject(components.pathItems)) {
    for (const pathItem of Object.values(components.pathItems)) {
      cleanPathItem(pathItem, stats, seen);
    }
  }
}

function decodePointerToken(token) {
  let decoded = token;
  try {
    decoded = decodeURIComponent(token);
  } catch {
    // Keep the raw token when percent escapes are malformed.
  }
  return decoded.replace(/~1/g, '/').replace(/~0/g, '~');
}

function extractComponentRefKey(value) {
  if (typeof value !== 'string' || !value.startsWith('#/components/')) return null;
  const segments = value.slice('#/components/'.length).split('/');
  if (segments.length < 2) return null;
  const section = decodePointerToken(segments[0]);
  const name = decodePointerToken(segments[1]);
  if (!section || !name) return null;
  return `${section}\u0000${name}`;
}

function collectComponentRefs(value, refs) {
  if (Array.isArray(value)) {
    for (const item of value) collectComponentRefs(item, refs);
    return;
  }
  if (!isPlainObject(value)) return;
  for (const [key, entry] of Object.entries(value)) {
    if (key === '$ref' || key === 'operationRef') {
      const refKey = extractComponentRefKey(entry);
      if (refKey) refs.add(refKey);
      continue;
    }
    if (key === 'mapping' && isPlainObject(entry)) {
      for (const mapped of Object.values(entry)) {
        const refKey = extractComponentRefKey(mapped);
        if (refKey) refs.add(refKey);
      }
    }
    collectComponentRefs(entry, refs);
  }
}

function pruneComponents(components, paths) {
  if (!isPlainObject(components)) {
    return { components: undefined, prunedSchemas: 0, keptSchemas: 0 };
  }
  const sourceComponents = cloneJson(components);
  const reachable = new Set();
  const queue = [];

  const enqueueFrom = (value) => {
    const refs = new Set();
    collectComponentRefs(value, refs);
    for (const refKey of refs) {
      if (reachable.has(refKey)) continue;
      reachable.add(refKey);
      queue.push(refKey);
    }
  };

  enqueueFrom(paths);
  while (queue.length > 0) {
    const refKey = queue.shift();
    const [section, name] = refKey.split('\u0000');
    const sectionMap = sourceComponents[section];
    if (!isPlainObject(sectionMap)) continue;
    const entry = sectionMap[name];
    if (entry === undefined) continue;
    enqueueFrom(entry);
  }

  const pruned = {};
  let keptSchemas = 0;
  let prunedSchemas = 0;
  for (const [section, sectionMap] of Object.entries(sourceComponents)) {
    if (!isPlainObject(sectionMap)) {
      pruned[section] = sectionMap;
      continue;
    }
    if (section === 'securitySchemes') {
      pruned[section] = sectionMap;
      continue;
    }
    const keptEntries = {};
    for (const [name, entry] of Object.entries(sectionMap)) {
      if (reachable.has(`${section}\u0000${name}`)) {
        keptEntries[name] = entry;
      }
    }
    if (section === 'schemas') {
      keptSchemas = Object.keys(keptEntries).length;
      prunedSchemas = Object.keys(sectionMap).length - keptSchemas;
    }
    if (Object.keys(keptEntries).length > 0) {
      pruned[section] = keptEntries;
    }
  }

  return {
    components: Object.keys(pruned).length > 0 ? pruned : undefined,
    prunedSchemas,
    keptSchemas,
  };
}

function buildOperationId(method, pathKey) {
  const tokens = pathKey
    .split(/[^A-Za-z0-9]+/)
    .filter(Boolean)
    .map((token) => token.charAt(0).toUpperCase() + token.slice(1));
  return `${method.toLowerCase()}${tokens.join('') || 'Root'}`;
}

function dedupeOperationIds(paths) {
  const entries = [];
  for (const pathKey of Object.keys(paths).sort(compareCodeUnit)) {
    const pathItem = paths[pathKey];
    if (!isPlainObject(pathItem)) continue;
    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (!isPlainObject(operation)) continue;
      entries.push({ pathKey, method, operation });
    }
  }

  const counts = new Map();
  for (const { operation } of entries) {
    if (typeof operation.operationId === 'string' && operation.operationId.length > 0) {
      counts.set(operation.operationId, (counts.get(operation.operationId) ?? 0) + 1);
    }
  }

  const usedIds = new Set();
  for (const [operationId, count] of counts.entries()) {
    if (count === 1) usedIds.add(operationId);
  }

  let renamed = 0;
  for (const { pathKey, method, operation } of entries) {
    const originalId = operation.operationId;
    const isDuplicate =
      typeof originalId === 'string' &&
      originalId.length > 0 &&
      (counts.get(originalId) ?? 0) > 1;
    if (!isDuplicate) continue;

    const base = buildOperationId(method, pathKey);
    let candidate = base;
    let suffix = 2;
    while (usedIds.has(candidate)) {
      candidate = `${base}_${suffix}`;
      suffix += 1;
    }
    usedIds.add(candidate);
    operation.operationId = candidate;
    renamed += 1;
  }

  return { renamed };
}

function sortDeep(value) {
  if (Array.isArray(value)) return value.map((item) => sortDeep(item));
  if (!isPlainObject(value)) return value;
  const sorted = {};
  for (const key of Object.keys(value).sort(compareCodeUnit)) {
    const entry = value[key];
    if (entry !== undefined) sorted[key] = sortDeep(entry);
  }
  return sorted;
}

function buildSplitSpec(sourceDoc, config) {
  const pathsResult = filterAndRewritePaths(sourceDoc.paths, config);
  const pruned = pruneComponents(sourceDoc.components, pathsResult.paths);
  const cleanStats = { cleanedDefaults: 0, int64Converted: 0 };
  cleanRetainedSchemas(pathsResult.paths, pruned.components, cleanStats);
  const dedupeStats = dedupeOperationIds(pathsResult.paths);

  const spec = {};
  for (const [key, value] of Object.entries(sourceDoc)) {
    if (
      key === 'paths' ||
      key === 'components' ||
      key === 'servers' ||
      key === 'webhooks'
    ) {
      continue;
    }
    spec[key] = cloneJson(value);
  }
  spec.paths = pathsResult.paths;
  if (pruned.components) spec.components = pruned.components;
  spec.servers = [{ url: '/' }];

  const canonicalSpec = sortDeep(spec);
  const stats = {
    includedPaths: Object.keys(pathsResult.paths).length,
    includedOperations: pathsResult.stats.includedOperations,
    skippedOperations: pathsResult.stats.skippedOperations,
    methodCounts: sortDeep(pathsResult.stats.methodCounts),
    skippedReasons: sortDeep(pathsResult.stats.skippedReasons),
    cleanedDefaults: cleanStats.cleanedDefaults,
    int64Converted: cleanStats.int64Converted,
    prunedSchemas: pruned.prunedSchemas,
    keptSchemas: pruned.keptSchemas,
    dedupedOperationIds: dedupeStats.renamed,
  };

  return {
    name: config.name,
    fileName: config.fileName,
    spec: canonicalSpec,
    serialized: `${JSON.stringify(canonicalSpec, null, 2)}\n`,
    stats,
  };
}

export function buildSplitSpecs(doc) {
  const sourceDoc = validateSourceDocument(doc);
  return SPLIT_CONFIGS.map((config) => buildSplitSpec(sourceDoc, config));
}

function deepEqualJson(a, b) {
  return JSON.stringify(sortDeep(a)) === JSON.stringify(sortDeep(b));
}

function mergeComponentsInto(target, incoming, sourceLabel) {
  for (const [section, sectionMap] of Object.entries(incoming)) {
    if (!isPlainObject(sectionMap)) {
      if (!(section in target)) target[section] = cloneJson(sectionMap);
      continue;
    }
    if (!isPlainObject(target[section])) target[section] = {};
    for (const [name, entry] of Object.entries(sectionMap)) {
      if (!(name in target[section])) {
        target[section][name] = entry;
        continue;
      }
      if (!deepEqualJson(target[section][name], entry)) {
        throw new Error(
          `❌ 组件冲突: components.${section}.${name} 在模块「${sourceLabel}」与其他已合并模块定义不一致`
        );
      }
    }
  }
}

function buildSplitSpecFromModuleDocs(moduleDocs, config) {
  const filteredModules = moduleDocs.map((entry) => {
    const result = filterAndRewritePaths(entry.doc.paths, config);
    return {
      ...entry,
      paths: result.paths,
      stats: result.stats,
      pathOrigins: result.pathOrigins,
      methodOrigins: result.methodOrigins,
    };
  });

  const paths = {};
  const pathMeta = new Map();
  const mergedMethodOrigins = new Map();
  const skippedReasons = {};
  let skippedOperations = 0;

  for (const [moduleIndex, mod] of filteredModules.entries()) {
    const moduleLabel = mod.name || String(mod.id ?? moduleIndex);
    skippedOperations += mod.stats.skippedOperations;
    for (const [reason, count] of Object.entries(mod.stats.skippedReasons)) {
      skippedReasons[reason] = (skippedReasons[reason] ?? 0) + count;
    }

    for (const pathKey of Object.keys(mod.paths)) {
      const incoming = mod.paths[pathKey];
      const incomingPathOrigin = mod.pathOrigins.get(pathKey) ?? {
        originalPath: pathKey,
        priority: 0,
      };
      const existing = paths[pathKey];

      if (!existing) {
        paths[pathKey] = cloneJson(incoming);
        pathMeta.set(pathKey, {
          originalPath: incomingPathOrigin.originalPath,
          priority: incomingPathOrigin.priority,
          upstreamPath: incoming['x-swhi-upstream-path'],
        });
        for (const method of HTTP_METHODS) {
          if (!incoming[method]) continue;
          const methodOrigin = mod.methodOrigins.get(`${pathKey}\u0000${method}`);
          mergedMethodOrigins.set(`${pathKey}\u0000${method}`, {
            moduleIndex,
            originalPath: methodOrigin?.originalPath ?? incomingPathOrigin.originalPath,
            priority: methodOrigin?.priority ?? incomingPathOrigin.priority,
          });
        }
        continue;
      }

      if (existing['x-swhi-upstream-path'] !== incoming['x-swhi-upstream-path']) {
        throw new Error(
          `❌ 路径重写冲突: 模块「${moduleLabel}」的 "${incomingPathOrigin.originalPath}" 与已有上游路径 "${existing['x-swhi-upstream-path']}" 同时映射到 "${pathKey}"`
        );
      }

      const existingPathMeta = pathMeta.get(pathKey);
      if (incomingPathOrigin.priority > (existingPathMeta?.priority ?? 0)) {
        if (incoming.$ref !== undefined) existing.$ref = cloneJson(incoming.$ref);
        if (incoming.summary !== undefined) existing.summary = cloneJson(incoming.summary);
        if (incoming.description !== undefined) {
          existing.description = cloneJson(incoming.description);
        }
        if (incoming.parameters !== undefined) {
          existing.parameters = cloneJson(incoming.parameters);
        }
        pathMeta.set(pathKey, {
          originalPath: incomingPathOrigin.originalPath,
          priority: incomingPathOrigin.priority,
          upstreamPath: incoming['x-swhi-upstream-path'],
        });
      }

      for (const method of HTTP_METHODS) {
        if (!incoming[method]) continue;
        const originKey = `${pathKey}\u0000${method}`;
        const methodOrigin = mod.methodOrigins.get(originKey);
        const incomingPriority =
          methodOrigin?.priority ?? incomingPathOrigin.priority ?? 0;
        const incomingOriginalPath =
          methodOrigin?.originalPath ?? incomingPathOrigin.originalPath;
        if (!existing[method]) {
          existing[method] = cloneJson(incoming[method]);
          mergedMethodOrigins.set(originKey, {
            moduleIndex,
            originalPath: incomingOriginalPath,
            priority: incomingPriority,
          });
          continue;
        }

        const existingOrigin = mergedMethodOrigins.get(originKey);
        const existingPriority = existingOrigin?.priority ?? 0;
        if (incomingPriority > existingPriority) {
          existing[method] = cloneJson(incoming[method]);
          mergedMethodOrigins.set(originKey, {
            moduleIndex,
            originalPath: incomingOriginalPath,
            priority: incomingPriority,
          });
        } else if (incomingPriority < existingPriority) {
          // Keep the higher-priority operation.
        } else {
          throw new Error(
            `❌ 路径重写冲突: 模块「${moduleLabel}」的 "${incomingOriginalPath}" 与其他上游路径同时映射到 "${pathKey}" (${method.toUpperCase()})`
          );
        }
        skippedOperations += 1;
        incrementCount(skippedReasons, 'module-path-collision');
      }
    }
  }

  const contributingIndexes = new Set();
  for (const origin of mergedMethodOrigins.values()) {
    contributingIndexes.add(origin.moduleIndex);
  }
  let componentModuleIndexes = [...contributingIndexes].sort((a, b) => a - b);
  if (componentModuleIndexes.length === 0 && filteredModules.length > 0) {
    componentModuleIndexes = [0];
  }

  const mergedComponents = {};
  let prunedSchemas = 0;
  for (const moduleIndex of componentModuleIndexes) {
    const mod = filteredModules[moduleIndex];
    const modulePathsView = {};
    for (const [pathKey, pathItem] of Object.entries(paths)) {
      const methods = HTTP_METHODS.filter(
        (method) =>
          mergedMethodOrigins.get(`${pathKey}\u0000${method}`)?.moduleIndex === moduleIndex
      );
      if (methods.length === 0) continue;
      const viewItem = {};
      if (pathItem.$ref !== undefined) viewItem.$ref = pathItem.$ref;
      if (pathItem.parameters !== undefined) {
        viewItem.parameters = cloneJson(pathItem.parameters);
      }
      for (const method of methods) viewItem[method] = pathItem[method];
      modulePathsView[pathKey] = viewItem;
    }
    const pruned = pruneComponents(mod.doc.components, modulePathsView);
    prunedSchemas += pruned.prunedSchemas;
    if (pruned.components) {
      mergeComponentsInto(
        mergedComponents,
        pruned.components,
        mod.name || String(mod.id ?? moduleIndex)
      );
    }
  }
  const finalComponents =
    Object.keys(mergedComponents).length > 0 ? mergedComponents : undefined;

  const cleanStats = { cleanedDefaults: 0, int64Converted: 0 };
  cleanRetainedSchemas(paths, finalComponents, cleanStats);
  const dedupeStats = dedupeOperationIds(paths);
  const { includedOperations, methodCounts } = summarizeOperations(paths);

  const metadataModule = filteredModules[componentModuleIndexes[0] ?? 0];
  const metadataDoc = metadataModule?.doc ?? {};
  const spec = {};
  for (const [key, value] of Object.entries(metadataDoc)) {
    if (
      key === 'paths' ||
      key === 'components' ||
      key === 'servers' ||
      key === 'webhooks'
    ) {
      continue;
    }
    spec[key] = cloneJson(value);
  }
  spec.paths = paths;
  if (finalComponents) spec.components = finalComponents;
  spec.servers = [{ url: '/' }];

  const canonicalSpec = sortDeep(spec);
  const stats = {
    includedPaths: Object.keys(paths).length,
    includedOperations,
    skippedOperations,
    methodCounts: sortDeep(methodCounts),
    skippedReasons: sortDeep(skippedReasons),
    cleanedDefaults: cleanStats.cleanedDefaults,
    int64Converted: cleanStats.int64Converted,
    prunedSchemas,
    keptSchemas: Object.keys(finalComponents?.schemas ?? {}).length,
    dedupedOperationIds: dedupeStats.renamed,
  };

  return {
    name: config.name,
    fileName: config.fileName,
    spec: canonicalSpec,
    serialized: `${JSON.stringify(canonicalSpec, null, 2)}\n`,
    stats,
  };
}

export function buildSplitSpecsFromModules(moduleDocs) {
  const validated = moduleDocs.map((entry) => {
    if (!isPlainObject(entry) || !isPlainObject(entry.doc)) {
      throw new Error('❌ 模块导出列表项必须包含 doc 对象');
    }
    return {
      id: entry.id ?? null,
      name: entry.name ?? null,
      doc: validateSourceDocument(entry.doc),
    };
  });
  return SPLIT_CONFIGS.map((config) =>
    buildSplitSpecFromModuleDocs(validated, config)
  );
}

function validateSplitInvariants(split, config) {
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

// ============================================================================
// Source Adapter 1: Direct Swagger / SpringDoc OpenAPI URLs
// ============================================================================

function resolveSwaggerAuthHeader(authHeader, bearerToken) {
  if (typeof authHeader === 'string' && authHeader.trim().length > 0) {
    return authHeader.trim();
  }
  if (typeof bearerToken === 'string' && bearerToken.trim().length > 0) {
    const trimmed = bearerToken.trim();
    return /^bearer\s+/i.test(trimmed) ? trimmed : `Bearer ${trimmed}`;
  }
  return null;
}

function isSpringDocSwaggerConfig(payload) {
  return (
    isPlainObject(payload) &&
    !isPlainObject(payload.paths) &&
    Array.isArray(payload.urls) &&
    payload.urls.some((item) => isPlainObject(item) && typeof item.url === 'string' && item.url.trim().length > 0)
  );
}

async function fetchJsonFromUrl(url, { authorization, fetchImpl }) {
  const headers = { Accept: 'application/json' };
  if (authorization) headers.Authorization = authorization;

  let response;
  try {
    response = await fetchImpl(url, { method: 'GET', headers });
  } catch (error) {
    throw new Error(
      `❌ 拉取 Swagger / OpenAPI 失败 (${url}): ${redactSecrets(
        error instanceof Error ? error.message : String(error),
        authorization
      )}`
    );
  }

  const text = await response.text();
  const ok =
    typeof response.ok === 'boolean'
      ? response.ok
      : response.status >= 200 && response.status < 300;
  if (!ok) {
    const snippet = redactSecrets(text.trim().slice(0, 500), authorization);
    throw new Error(
      `❌ 拉取 Swagger / OpenAPI 失败 (${url}, HTTP ${String(response.status)})${snippet ? `: ${snippet}` : ''}`
    );
  }

  try {
    return JSON.parse(text.replace(/^\uFEFF/, ''));
  } catch {
    throw new Error(`❌ Swagger / OpenAPI 响应不是有效 JSON (${url})`);
  }
}

/**
 * Fetches one or more Swagger / OpenAPI 3.x endpoints.
 * Automatically expands SpringDoc / Knife4j `swagger-config` payloads (`{ urls: [{ name, url }] }`).
 */
export async function fetchOpenApiFromSwaggerUrls({
  urls,
  authHeader,
  bearerToken,
  fetchImpl = globalThis.fetch,
}) {
  const normalizedUrls = (Array.isArray(urls) ? urls : [urls])
    .map((u) => (typeof u === 'string' ? u.trim() : ''))
    .filter(Boolean);
  if (normalizedUrls.length === 0) {
    throw new Error('❌ 未提供有效的 --swagger-url 地址');
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const authorization = resolveSwaggerAuthHeader(authHeader, bearerToken);
  const documents = [];
  const visitedUrls = new Set();

  for (const rawUrl of normalizedUrls) {
    let parsedUrl;
    try {
      parsedUrl = new URL(rawUrl);
    } catch {
      throw new Error(`❌ 无效的 Swagger URL: ${rawUrl}`);
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error(`❌ 仅支持 http/https 协议的 Swagger URL: ${rawUrl}`);
    }
    const canonicalUrl = parsedUrl.toString();
    if (visitedUrls.has(canonicalUrl)) continue;
    visitedUrls.add(canonicalUrl);

    const payload = await fetchJsonFromUrl(canonicalUrl, { authorization, fetchImpl });

    if (isSpringDocSwaggerConfig(payload)) {
      for (const entry of payload.urls) {
        if (!isPlainObject(entry) || typeof entry.url !== 'string' || !entry.url.trim()) continue;
        const resolvedChildUrl = new URL(entry.url.trim(), canonicalUrl).toString();
        if (visitedUrls.has(resolvedChildUrl)) continue;
        visitedUrls.add(resolvedChildUrl);
        const childPayload = await fetchJsonFromUrl(resolvedChildUrl, { authorization, fetchImpl });
        const doc = extractOpenApiDocument(childPayload);
        documents.push({
          id: resolvedChildUrl,
          name: typeof entry.name === 'string' && entry.name.trim() ? entry.name.trim() : resolvedChildUrl,
          doc,
        });
      }
      continue;
    }

    const doc = extractOpenApiDocument(payload);
    documents.push({
      id: canonicalUrl,
      name: doc.info?.title || canonicalUrl,
      doc,
    });
  }

  if (documents.length === 0) {
    throw new Error('❌ 未从 Swagger URL 获取到任何有效的 OpenAPI 3.x 文档');
  }
  return documents;
}

// ============================================================================
// Source Adapter 2: Local JSON Files
// ============================================================================

function loadOpenApiFromFiles(inputFiles) {
  const documents = [];
  for (const file of inputFiles) {
    const absoluteInput = path.resolve(process.cwd(), file);
    if (!fs.existsSync(absoluteInput)) {
      throw new Error(`❌ 离线输入文件不存在: ${absoluteInput}`);
    }
    const rawText = fs.readFileSync(absoluteInput, 'utf8').replace(/^\uFEFF/, '');
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch (error) {
      throw new Error(
        `❌ 离线输入文件不是有效 JSON: ${absoluteInput} (${
          error instanceof Error ? error.message : String(error)
        })`
      );
    }
    const doc = extractOpenApiDocument(parsed);
    documents.push({
      id: absoluteInput,
      name: path.basename(file),
      doc,
    });
  }
  return documents;
}

// ============================================================================
// Source Adapter 3: Apifox Open API (Optional Fallback)
// ============================================================================

export async function exportOpenApiFromApifox({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
  moduleId,
}) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error(missingTokenMessage());
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/v1/projects/${encodeURIComponent(projectId)}/export-openapi`;
  const requestHeaders = {
    Authorization: `Bearer ${token.trim()}`,
    'X-Apifox-Api-Version': APIFOX_API_VERSION,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const requestBody = {
    ...(moduleId === undefined ? {} : { moduleId }),
    scope: { type: 'ALL' },
    options: {
      includeApifoxExtensionProperties: false,
      addFoldersToTags: true,
    },
    oasVersion: '3.1',
    exportFormat: 'JSON',
  };

  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: requestHeaders,
      body: JSON.stringify(requestBody),
    });
  } catch (error) {
    throw new Error(
      `❌ 调用 Apifox Open API 失败: ${redactSecrets(
        error instanceof Error ? error.message : String(error),
        token
      )}`
    );
  }

  const responseText = await response.text();
  const ok =
    typeof response.ok === 'boolean'
      ? response.ok
      : response.status >= 200 && response.status < 300;
  if (!ok) {
    const snippet = redactSecrets(responseText.trim().slice(0, 500), token);
    throw new Error(
      `❌ Apifox Open API 导出失败 (HTTP ${String(response.status)})${snippet ? `: ${snippet}` : ''}`
    );
  }

  let payload;
  try {
    payload = JSON.parse(responseText);
  } catch {
    throw new Error('❌ Apifox Open API 返回的内容不是有效 JSON');
  }
  return extractOpenApiDocument(payload);
}

async function listApifoxModules({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
}) {
  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/api/v1/projects/${encodeURIComponent(projectId)}/modules`;
  const requestHeaders = {
    Authorization: `Bearer ${token.trim()}`,
    'X-Apifox-Api-Version': APIFOX_API_VERSION,
    Accept: 'application/json',
  };
  try {
    const response = await fetchImpl(url, {
      method: 'GET',
      headers: requestHeaders,
    });
    const ok =
      typeof response.ok === 'boolean'
        ? response.ok
        : response.status >= 200 && response.status < 300;
    if (!ok) return null;
    const payload = JSON.parse(await response.text());
    if (!isPlainObject(payload) || payload.success !== true || !Array.isArray(payload.data)) {
      return null;
    }
    const modules = [];
    for (const item of payload.data) {
      if (!isPlainObject(item)) continue;
      if (typeof item.id !== 'number' && typeof item.id !== 'string') continue;
      if (String(item.id).length === 0) continue;
      modules.push({
        id: item.id,
        name: typeof item.name === 'string' ? item.name : '',
        type: typeof item.type === 'string' ? item.type : '',
      });
    }
    return modules.length > 0 ? modules : null;
  } catch {
    return null;
  }
}

export async function exportOpenApiModulesFromApifox({
  token,
  projectId = DEFAULT_PROJECT_ID,
  apiBase = DEFAULT_API_BASE,
  fetchImpl = globalThis.fetch,
}) {
  if (typeof token !== 'string' || token.trim().length === 0) {
    throw new Error(missingTokenMessage());
  }
  if (typeof fetchImpl !== 'function') {
    throw new Error('❌ 当前 Node 运行时不支持 fetch，请使用 Node 22 或更高版本');
  }

  const modules = await listApifoxModules({
    token,
    projectId,
    apiBase,
    fetchImpl,
  });
  if (!modules) {
    const doc = await exportOpenApiFromApifox({
      token,
      projectId,
      apiBase,
      fetchImpl,
    });
    return [{ id: null, name: null, type: null, doc }];
  }

  const sortedModules = [...modules].sort((a, b) => {
    const aNumber = Number(a.id);
    const bNumber = Number(b.id);
    if (Number.isFinite(aNumber) && Number.isFinite(bNumber) && aNumber !== bNumber) {
      return aNumber - bNumber;
    }
    return compareCodeUnit(String(a.id), String(b.id));
  });

  const documents = [];
  for (const mod of sortedModules) {
    let doc;
    try {
      doc = await exportOpenApiFromApifox({
        token,
        projectId,
        apiBase,
        fetchImpl,
        moduleId: mod.id,
      });
    } catch (error) {
      const rawMessage = error instanceof Error ? error.message : String(error);
      throw new Error(
        `❌ Apifox 模块「${mod.name || String(mod.id)}」导出失败: ${redactSecrets(rawMessage, token)}`
      );
    }
    documents.push({
      id: mod.id,
      name: mod.name,
      type: mod.type,
      doc: validateSourceDocument(doc),
    });
  }
  return documents;
}

// ============================================================================
// Sync Orchestrator
// ============================================================================

function parseEnvUrlList(value) {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function runPnpmGenerateTypes() {
  const pnpmCommand = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';
  const result = spawnSync(pnpmCommand, ['api:types:generate'], {
    cwd: REPO_ROOT,
    stdio: 'inherit',
    env: process.env,
  });
  if (result.error) {
    throw new Error(`❌ 无法调用 pnpm api:types:generate: ${result.error.message}`);
  }
  if (result.status !== 0) {
    throw new Error(`❌ pnpm api:types:generate 失败 (exit ${String(result.status)})`);
  }
}

function formatCountMap(counter) {
  const entries = Object.entries(counter).sort(([a], [b]) => compareCodeUnit(a, b));
  if (entries.length === 0) return 'none';
  return entries.map(([key, count]) => `${key} ${count}`).join(', ');
}

function formatSplitStats(split) {
  const stats = split.stats;
  return [
    `${split.fileName}: ${stats.includedOperations} routes across ${stats.includedPaths} paths`,
    `[${formatCountMap(stats.methodCounts)}]`,
    `skipped ${stats.skippedOperations} [${formatCountMap(stats.skippedReasons)}]`,
    `schemas kept ${stats.keptSchemas}/pruned ${stats.prunedSchemas}`,
    `defaults cleaned ${stats.cleanedDefaults}`,
    `int64->string ${stats.int64Converted}`,
    `operationId renamed ${stats.dedupedOperationIds}`,
  ].join('; ');
}

export async function runSync(options = {}) {
  const {
    inputFile = null,
    inputFiles: rawInputFiles = [],
    swaggerUrls: rawSwaggerUrls = [],
    useApifox = false,
    defaultSource = 'auto',
    dryRun = false,
    generateTypes = true,
    token = process.env.APIFOX_ACCESS_TOKEN,
    projectId = process.env.APIFOX_PROJECT_ID || DEFAULT_PROJECT_ID,
    apiBase = process.env.APIFOX_API_BASE || DEFAULT_API_BASE,
    swaggerAuthHeader = process.env.SWAGGER_AUTH_HEADER,
    swaggerBearerToken = process.env.SWAGGER_BEARER_TOKEN,
    envSwaggerUrls = process.env.SWAGGER_URLS,
    outDir = OUTPUT_DIR,
    fetchImpl = globalThis.fetch,
    generateTypesRunner = runPnpmGenerateTypes,
    log = console.log,
  } = options;

  const normalizedInputFiles = [
    ...(Array.isArray(rawInputFiles) ? rawInputFiles : []),
    ...(inputFile && !(Array.isArray(rawInputFiles) && rawInputFiles.includes(inputFile))
      ? [inputFile]
      : []),
  ].filter(Boolean);

  const normalizedSwaggerUrls = [
    ...(Array.isArray(rawSwaggerUrls) ? rawSwaggerUrls : []),
  ].filter(Boolean);

  let effectiveSwaggerUrls = normalizedSwaggerUrls;
  if (
    effectiveSwaggerUrls.length === 0 &&
    normalizedInputFiles.length === 0 &&
    !useApifox &&
    defaultSource !== 'apifox'
  ) {
    effectiveSwaggerUrls = parseEnvUrlList(envSwaggerUrls);
  }

  let sourceDoc = null;
  let sourceDocs = null;
  let sourceLabel = '';

  if (normalizedInputFiles.length > 0) {
    const loaded = loadOpenApiFromFiles(normalizedInputFiles);
    if (loaded.length === 1) {
      sourceDoc = loaded[0].doc;
      sourceLabel = `offline:${normalizedInputFiles[0]}`;
    } else {
      sourceDocs = loaded;
      sourceLabel = `offline:${loaded.length} files`;
    }
  } else if (effectiveSwaggerUrls.length > 0) {
    const fetched = await fetchOpenApiFromSwaggerUrls({
      urls: effectiveSwaggerUrls,
      authHeader: swaggerAuthHeader,
      bearerToken: swaggerBearerToken,
      fetchImpl,
    });
    if (fetched.length === 1) {
      sourceDoc = fetched[0].doc;
      sourceLabel = `swagger:${effectiveSwaggerUrls[0]}`;
    } else {
      sourceDocs = fetched;
      sourceLabel = `swagger:${fetched.length} specs`;
    }
  } else if (useApifox || defaultSource === 'apifox') {
    if (typeof token !== 'string' || token.trim().length === 0) {
      throw new Error(missingTokenMessage());
    }
    const exportedModules = await exportOpenApiModulesFromApifox({
      token: token.trim(),
      projectId: projectId || DEFAULT_PROJECT_ID,
      apiBase: apiBase || DEFAULT_API_BASE,
      fetchImpl,
    });
    if (exportedModules.length === 1) {
      sourceDoc = validateSourceDocument(exportedModules[0].doc);
      sourceLabel = 'apifox-online';
    } else {
      sourceDocs = exportedModules.map((entry) => ({
        ...entry,
        doc: validateSourceDocument(entry.doc),
      }));
      sourceLabel = `apifox-online:${sourceDocs.length} modules`;
    }
  } else {
    throw new Error(missingSourceMessage());
  }

  const splits = sourceDoc
    ? SPLIT_CONFIGS.map((config) => buildSplitSpec(sourceDoc, config))
    : buildSplitSpecsFromModules(sourceDocs);
  for (const [index, split] of splits.entries()) {
    validateSplitInvariants(split, SPLIT_CONFIGS[index]);
  }

  log(`${dryRun ? '[dry-run]' : 'ℹ️'} Legacy enterprise OpenAPI sync (${sourceLabel}):`);
  if (sourceDocs) {
    log(
      `${dryRun ? '[dry-run] ' : ''}sources: ${sourceDocs
        .map((entry) => entry.name || String(entry.id))
        .join(', ')}`
    );
  }
  for (const split of splits) {
    log(`${dryRun ? '[dry-run] ' : ''}- ${formatSplitStats(split)}`);
  }

  if (dryRun) {
    log('[dry-run] 校验通过：未写入任何文件，也未调用 pnpm api:types:generate。');
    return { splits, dryRun: true, wroteFiles: false, generatedTypes: false };
  }

  fs.mkdirSync(outDir, { recursive: true });
  for (const split of splits) {
    const outputPath = path.join(outDir, split.fileName);
    fs.writeFileSync(outputPath, split.serialized, 'utf8');
    const displayPath = path.relative(REPO_ROOT, outputPath) || outputPath;
    log(`✅ Wrote ${displayPath} (${split.stats.includedOperations} routes)`);
  }

  let generatedTypes = false;
  if (generateTypes) {
    log('▶ 调用 pnpm api:types:generate 生成 @swhi/api-client 类型与 SDK...');
    await generateTypesRunner();
    generatedTypes = true;
    log('✅ pnpm api:types:generate 通过');
  } else {
    log('ℹ️ 已按 --no-generate-types 跳过 pnpm api:types:generate');
  }

  return { splits, dryRun: false, wroteFiles: true, generatedTypes };
}

async function main() {
  const cliOptions = parseArgs(process.argv.slice(2), LEGACY_USAGE);
  if (cliOptions.help) {
    console.log(LEGACY_USAGE);
    return;
  }
  await runSync({
    inputFiles: cliOptions.inputFiles,
    swaggerUrls: cliOptions.swaggerUrls,
    useApifox: cliOptions.useApifox,
    defaultSource: 'auto',
    dryRun: cliOptions.dryRun,
    generateTypes: cliOptions.generateTypes,
  });
}

const isMainEntry =
  typeof process.argv[1] === 'string' &&
  path.resolve(process.argv[1]) === path.resolve(SCRIPT_PATH);

if (isMainEntry) {
  main().catch((error) => {
    const rawMessage = error instanceof Error ? error.message : String(error);
    const message = redactSecrets(
      rawMessage,
      process.env.APIFOX_ACCESS_TOKEN,
      process.env.SWAGGER_AUTH_HEADER,
      process.env.SWAGGER_BEARER_TOKEN
    );
    console.error(message.startsWith('❌') ? message : `❌ OpenAPI 同步失败: ${message}`);
    process.exitCode = 1;
  });
}
