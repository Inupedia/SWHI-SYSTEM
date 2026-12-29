import { isPlainObject } from './legacy-openapi-cli.mjs';
import { HTTP_METHODS } from './legacy-openapi-whitelist.mjs';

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

export function validateSourceDocument(doc) {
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

  if ((typeof value === 'number' || typeof value === 'boolean') && types.includes('string')) {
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
  const isIntegerType = type === 'integer' || (Array.isArray(type) && type.includes('integer'));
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
  if (!isPlainObject(schema) || seen.has(schema)) return;
  seen.add(schema);

  applySchemaRules(schema, stats);

  for (const key of SCHEMA_SINGLE_CHILD_KEYS) {
    if (isPlainObject(schema[key])) cleanSchema(schema[key], stats, seen);
  }
  for (const key of SCHEMA_ARRAY_CHILD_KEYS) {
    if (!Array.isArray(schema[key])) continue;
    for (const child of schema[key]) {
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
    if (!isPlainObject(schema[key])) continue;
    for (const child of Object.values(schema[key])) {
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
    if (!isPlainObject(parameter) || typeof parameter.$ref === 'string') continue;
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

export function cleanRetainedSchemas(paths, components, stats) {
  const seen = new WeakSet();
  for (const pathItem of Object.values(paths)) {
    cleanPathItem(pathItem, stats, seen);
  }
  if (!isPlainObject(components)) return;
  if (isPlainObject(components.schemas)) {
    for (const schema of Object.values(components.schemas)) cleanSchema(schema, stats, seen);
  }
  if (isPlainObject(components.parameters)) {
    cleanParameters(Object.values(components.parameters), stats, seen);
  }
  if (isPlainObject(components.responses)) {
    for (const response of Object.values(components.responses)) cleanResponse(response, stats, seen);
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
    for (const callback of Object.values(components.callbacks)) cleanCallback(callback, stats, seen);
  }
  if (isPlainObject(components.pathItems)) {
    for (const pathItem of Object.values(components.pathItems)) cleanPathItem(pathItem, stats, seen);
  }
}
