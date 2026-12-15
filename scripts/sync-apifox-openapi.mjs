#!/usr/bin/env node
/**
 * Apifox OpenAPI online export / offline sync & sanitizer for legacy enterprise modules.
 *
 * Default (online) mode is for manual local runs only and NEVER wired into CI:
 *   APIFOX_ACCESS_TOKEN=<token> pnpm openapi:sync:apifox
 *
 * Offline mode (CI-safe, no token required):
 *   pnpm openapi:sync:apifox --input-file <openapi.json> [--dry-run] [--no-generate-types]
 *
 * Splits the Apifox 9116383 export into strict whitelisted legacy contracts:
 *   - contracts/openapi/legacy/enterprise-pm.json
 *   - contracts/openapi/legacy/enterprise-system-readonly.json
 *   - contracts/openapi/legacy/enterprise-resource.json
 *
 * The APIFOX_ACCESS_TOKEN is only read from the process environment, is never
 * written to disk/logs, and is redacted from any error output.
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

const USAGE = `用法:
  pnpm openapi:sync:apifox [--dry-run] [--no-generate-types]
  pnpm openapi:sync:apifox --input-file <openapi.json> [--dry-run] [--no-generate-types]

选项:
  --input-file <path>    离线模式：读取本地 OpenAPI JSON 执行完全一致的清洗与拆分
  --dry-run              仅校验并打印每个拆分文件的路由统计，不写盘、不生成类型
  --no-generate-types    写盘后跳过 pnpm api:types:generate（默认写盘后自动调用）
  --help, -h             显示帮助

在线导出默认项目 9116383，仅从环境变量读取 APIFOX_ACCESS_TOKEN / APIFOX_PROJECT_ID / APIFOX_API_BASE。`;

export const SPLIT_CONFIGS = [
  {
    name: 'enterprise-pm',
    fileName: 'enterprise-pm.json',
    label: '/sw-pm/** (GET/POST/PUT/DELETE) -> /api/v1/ext/pm/*',
    allowedMethods: CRUD_METHODS,
    matchesPath: (pathKey) =>
      pathKey.startsWith('/sw-pm/') && pathKey.length > '/sw-pm/'.length,
    isForbiddenPath: () => false,
    rewritePath: (pathKey) => `/api/v1/ext/pm/${pathKey.slice('/sw-pm/'.length)}`,
    validateRewrittenPath: (pathKey) => /^\/api\/v1\/ext\/pm\/.+/.test(pathKey),
  },
  {
    name: 'enterprise-system-readonly',
    fileName: 'enterprise-system-readonly.json',
    label:
      'GET /system/{dict,user,dept}/** -> /api/v1/ext/system/* (read-only)',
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
      pathKey.startsWith(RESOURCE_OSS_PREFIX) &&
      pathKey.length > RESOURCE_OSS_PREFIX.length,
    isForbiddenPath: (pathKey) =>
      OSS_FORBIDDEN_SEGMENT.test(pathKey.slice(RESOURCE_OSS_PREFIX.length)),
    rewritePath: (pathKey) =>
      `/api/v1/ext/resource/oss/${pathKey.slice(RESOURCE_OSS_PREFIX.length)}`,
    validateRewrittenPath: (pathKey) =>
      /^\/api\/v1\/ext\/resource\/oss\/.+/.test(pathKey) &&
      !OSS_FORBIDDEN_SEGMENT.test(pathKey.slice('/api/v1/ext/resource/oss/'.length)),
  },
];

export function parseArgs(argv) {
  const options = {
    inputFile: null,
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
    } else if (arg === '--no-generate-types') {
      options.generateTypes = false;
    } else if (arg === '--input-file') {
      const value = argv[index + 1];
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      options.inputFile = value;
      index += 1;
    } else if (arg.startsWith('--input-file=')) {
      const value = arg.slice('--input-file='.length);
      if (!value) throw new Error('❌ 缺少 --input-file 的路径参数');
      options.inputFile = value;
    } else {
      throw new Error(`❌ 未知参数: ${arg}\n\n${USAGE}`);
    }
  }

  return options;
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
    '  3. 先演练校验：pnpm openapi:sync:apifox --dry-run',
    '  4. 正式同步：  pnpm openapi:sync:apifox',
    '',
    '离线校验（无需令牌）：pnpm openapi:sync:apifox --input-file <openapi.json> --dry-run',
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

function redactSecrets(text, token) {
  if (typeof text !== 'string') return '';
  if (typeof token !== 'string' || token.length === 0) return text;
  const secrets = new Set([token, token.trim()].filter((secret) => secret.length > 0));
  let redacted = text;
  for (const secret of secrets) {
    redacted = redacted.split(secret).join('[REDACTED]');
  }
  return redacted;
}

function incrementCount(counter, key) {
  counter[key] = (counter[key] ?? 0) + 1;
}

function validateSourceDocument(doc) {
  if (!isPlainObject(doc)) {
    throw new Error('❌ OpenAPI 文档不是 JSON 对象');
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
      clonedOperation['x-swhi-upstream-path'] = originalPath;
      keptItem[method] = clonedOperation;
      includedInPath = true;
      stats.includedOperations += 1;
      incrementCount(stats.methodCounts, method);
    }

    if (!includedInPath) continue;
    delete keptItem.servers;
    keptItem['x-swhi-upstream-path'] = originalPath;

    const existing = nextPaths[rewrittenPath];
    if (existing) {
      for (const method of HTTP_METHODS) {
        if (keptItem[method] && existing[method]) {
          throw new Error(
            `❌ 路径重写冲突: "${originalPath}" 与其他上游路径同时映射到 "${rewrittenPath}" (${method.toUpperCase()})`
          );
        }
      }
      for (const method of HTTP_METHODS) {
        if (keptItem[method]) existing[method] = keptItem[method];
      }
    } else {
      nextPaths[rewrittenPath] = keptItem;
    }
  }

  return { paths: nextPaths, stats };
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

/**
 * Normalize invalid Java placeholder defaults (e.g. type: "array" with
 * default: "new ArrayList<>()") into valid JSON Schema 2020-12 values.
 */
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

/**
 * Keep only components reachable from retained paths (transitively through
 * other components). securitySchemes are preserved because OpenAPI security
 * requirements reference them by name rather than via $ref.
 */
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

/**
 * Deterministically rename every operation sharing a duplicate operationId
 * using its (method, rewritten path), guaranteeing uniqueness within a spec.
 */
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

export async function exportOpenApiFromApifox({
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

  const base = apiBase.replace(/\/+$/, '');
  const url = `${base}/v1/projects/${encodeURIComponent(projectId)}/export-openapi`;
  const requestHeaders = {
    Authorization: `Bearer ${token.trim()}`,
    'X-Apifox-Api-Version': APIFOX_API_VERSION,
    'Content-Type': 'application/json',
    Accept: 'application/json',
  };
  const requestBody = {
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
    dryRun = false,
    generateTypes = true,
    token = process.env.APIFOX_ACCESS_TOKEN,
    projectId = process.env.APIFOX_PROJECT_ID || DEFAULT_PROJECT_ID,
    apiBase = process.env.APIFOX_API_BASE || DEFAULT_API_BASE,
    outDir = OUTPUT_DIR,
    fetchImpl = globalThis.fetch,
    generateTypesRunner = runPnpmGenerateTypes,
    log = console.log,
  } = options;

  let sourceDoc;
  if (inputFile) {
    const absoluteInput = path.resolve(process.cwd(), inputFile);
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
    sourceDoc = extractOpenApiDocument(parsed);
  } else {
    if (typeof token !== 'string' || token.trim().length === 0) {
      throw new Error(missingTokenMessage());
    }
    const exported = await exportOpenApiFromApifox({
      token: token.trim(),
      projectId: projectId || DEFAULT_PROJECT_ID,
      apiBase: apiBase || DEFAULT_API_BASE,
      fetchImpl,
    });
    sourceDoc = validateSourceDocument(exported);
  }

  const splits = SPLIT_CONFIGS.map((config) => buildSplitSpec(sourceDoc, config));
  for (const [index, split] of splits.entries()) {
    validateSplitInvariants(split, SPLIT_CONFIGS[index]);
  }

  const sourceLabel = inputFile ? `offline:${inputFile}` : 'apifox-online';
  log(
    `${dryRun ? '[dry-run]' : 'ℹ️'} Apifox 9116383 legacy OpenAPI sync (${sourceLabel}):`
  );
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
    log('▶ 调用 pnpm api:types:generate 验证 @swhi/api-client 管线兼容性...');
    await generateTypesRunner();
    generatedTypes = true;
    log('✅ pnpm api:types:generate 通过');
  } else {
    log('ℹ️ 已按 --no-generate-types 跳过 pnpm api:types:generate');
  }

  return { splits, dryRun: false, wroteFiles: true, generatedTypes };
}

async function main() {
  const cliOptions = parseArgs(process.argv.slice(2));
  if (cliOptions.help) {
    console.log(USAGE);
    return;
  }
  await runSync({
    inputFile: cliOptions.inputFile,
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
    const message = redactSecrets(rawMessage, process.env.APIFOX_ACCESS_TOKEN);
    console.error(
      message.startsWith('❌') ? message : `❌ Apifox OpenAPI 同步失败: ${message}`
    );
    process.exitCode = 1;
  });
}
