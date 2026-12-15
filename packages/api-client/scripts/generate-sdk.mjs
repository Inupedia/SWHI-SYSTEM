/**
 * Unified, deterministic OpenAPI -> callable TypeScript SDK generator.
 *
 * Supports both:
 * 1. Native SWHI REST OpenAPI 3.x specs (e.g. `platform-api.json` -> `platform-api.sdk.ts`)
 *    backed by `createSwhiTransport`
 * 2. Legacy enterprise RuoYi OpenAPI 3.x specs (`legacy/*.json` -> `legacy/*.sdk.ts`)
 *    backed by `createRuoYiTransport`
 */

const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'head', 'options'];

const VALID_JS_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
const RESERVED_WORDS = new Set([
  'break',
  'case',
  'catch',
  'class',
  'const',
  'continue',
  'debugger',
  'default',
  'delete',
  'do',
  'else',
  'enum',
  'export',
  'extends',
  'false',
  'finally',
  'for',
  'function',
  'if',
  'import',
  'in',
  'instanceof',
  'new',
  'null',
  'return',
  'super',
  'switch',
  'this',
  'throw',
  'true',
  'try',
  'typeof',
  'var',
  'void',
  'while',
  'with',
  'yield',
]);

/**
 * Specs that emit callable SDK modules alongside `openapi-typescript` `.d.ts` files.
 */
export const SDK_SPECS = {
  'platform-api.json': {
    mode: 'rest',
    outputRel: 'platform-api.sdk.ts',
    dtsImport: './platform-api.js',
    transportImport: '../transport.js',
    stripPrefix: '/api/v1/',
    factoryName: 'createPlatformSdk',
    typeName: 'PlatformSdk',
    allowPaths: null,
  },
  'legacy/enterprise-pm.json': {
    mode: 'ruoyi',
    outputRel: 'legacy/enterprise-pm.sdk.ts',
    dtsImport: './enterprise-pm.js',
    transportImport: '../../legacy/transport.js',
    ruoyiImport: '../../legacy/ruoyi.js',
    stripPrefix: '/api/v1/ext/pm/',
    factoryName: 'createEnterprisePmSdk',
    typeName: 'EnterprisePmSdk',
    allowPaths: null,
  },
  'legacy/enterprise-system-readonly.json': {
    mode: 'ruoyi',
    outputRel: 'legacy/enterprise-system-readonly.sdk.ts',
    dtsImport: './enterprise-system-readonly.js',
    transportImport: '../../legacy/transport.js',
    ruoyiImport: '../../legacy/ruoyi.js',
    stripPrefix: '/api/v1/ext/system/',
    factoryName: 'createEnterpriseSystemSdk',
    typeName: 'EnterpriseSystemSdk',
    allowPaths: null,
  },
  'legacy/enterprise-resource.json': {
    mode: 'ruoyi',
    outputRel: 'legacy/enterprise-resource.sdk.ts',
    dtsImport: './enterprise-resource.js',
    transportImport: '../../legacy/transport.js',
    ruoyiImport: '../../legacy/ruoyi.js',
    stripPrefix: '/api/v1/ext/resource/',
    factoryName: 'createEnterpriseResourceSdk',
    typeName: 'EnterpriseResourceSdk',
    // Strictly aligned with `services/production-api/src/ext/policy.ts`.
    allowPaths: new Set([
      '/api/v1/ext/resource/oss/upload',
      '/api/v1/ext/resource/oss/list',
      '/api/v1/ext/resource/oss/listByIds/{ossIds}',
      '/api/v1/ext/resource/oss/download/{ossId}',
    ]),
  },
};

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function isPlainObject(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function upperFirst(str) {
  if (!str) return '';
  return str.charAt(0).toUpperCase() + str.slice(1);
}

function lowerFirst(str) {
  if (!str) return '';
  return str.charAt(0).toLowerCase() + str.slice(1);
}

function sanitizeSegmentTokens(raw) {
  return raw.split(/[^A-Za-z0-9]+/).filter(Boolean);
}

function toCamelCase(tokens) {
  if (tokens.length === 0) return 'call';
  return tokens.map((tok, idx) => (idx === 0 ? lowerFirst(tok) : upperFirst(tok))).join('');
}

function toSafeIdentifier(raw, fallback = 'op') {
  const cleaned = raw.replace(/[^A-Za-z0-9_$]/g, '');
  if (!cleaned) return fallback;
  return /^[0-9]/.test(cleaned) ? `_${cleaned}` : cleaned;
}

function formatPropertyKey(name) {
  if (VALID_JS_IDENTIFIER.test(name)) {
    return name;
  }
  return JSON.stringify(name);
}

function escapeJsDoc(text) {
  return String(text)
    .replace(/\r\n/g, '\n')
    .replace(/\*\//g, '*\\/')
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .join(' — ');
}

function resolveRefName(ref) {
  if (typeof ref !== 'string') return null;
  const prefix = '#/components/schemas/';
  if (!ref.startsWith(prefix)) return null;
  return decodeURIComponent(ref.slice(prefix.length));
}

function collectParameters(pathItem, operation, components) {
  const combined = [
    ...(Array.isArray(pathItem.parameters) ? pathItem.parameters : []),
    ...(Array.isArray(operation.parameters) ? operation.parameters : []),
  ];
  const byKey = new Map();
  for (const rawParam of combined) {
    let param = rawParam;
    if (isPlainObject(param) && typeof param.$ref === 'string') {
      const refPrefix = '#/components/parameters/';
      if (param.$ref.startsWith(refPrefix)) {
        const refName = decodeURIComponent(param.$ref.slice(refPrefix.length));
        param = components?.parameters?.[refName];
      }
    }
    if (!isPlainObject(param) || typeof param.name !== 'string' || typeof param.in !== 'string') {
      continue;
    }
    byKey.set(`${param.in}:${param.name}`, param);
  }

  const result = { path: [], query: [], header: [] };
  for (const param of byKey.values()) {
    if (param.in === 'path') result.path.push(param);
    else if (param.in === 'query') result.query.push(param);
    else if (param.in === 'header') result.header.push(param);
  }
  return result;
}

function detectRequestBody(operation, components) {
  let reqBody = operation.requestBody;
  if (isPlainObject(reqBody) && typeof reqBody.$ref === 'string') {
    const refPrefix = '#/components/requestBodies/';
    if (reqBody.$ref.startsWith(refPrefix)) {
      const refName = decodeURIComponent(reqBody.$ref.slice(refPrefix.length));
      reqBody = components?.requestBodies?.[refName];
    }
  }
  if (!isPlainObject(reqBody) || !isPlainObject(reqBody.content)) {
    return { kind: 'none', required: false, mediaType: null, schemaRefName: null };
  }
  const content = reqBody.content;
  const required = reqBody.required === true;
  if (isPlainObject(content['multipart/form-data'])) {
    return {
      kind: 'multipart',
      required,
      mediaType: 'multipart/form-data',
      schemaRefName: resolveRefName(content['multipart/form-data']?.schema?.$ref),
    };
  }
  const jsonKey = Object.keys(content).find(
    (k) => k === 'application/json' || k.endsWith('+json')
  );
  if (jsonKey && isPlainObject(content[jsonKey])) {
    return {
      kind: 'json',
      required,
      mediaType: jsonKey,
      schemaRefName: resolveRefName(content[jsonKey]?.schema?.$ref),
    };
  }
  const firstKey = Object.keys(content)[0];
  if (firstKey && isPlainObject(content[firstKey])) {
    return {
      kind: 'json',
      required,
      mediaType: firstKey,
      schemaRefName: resolveRefName(content[firstKey]?.schema?.$ref),
    };
  }
  return { kind: 'none', required: false, mediaType: null, schemaRefName: null };
}

function detectRuoYiResponseKind(pathKey, operation, components) {
  const responses = operation.responses;
  const okResp = isPlainObject(responses)
    ? responses['200'] ?? responses['201'] ?? responses.default
    : null;

  let resolvedResp = okResp;
  if (isPlainObject(resolvedResp) && typeof resolvedResp.$ref === 'string') {
    const refPrefix = '#/components/responses/';
    if (resolvedResp.$ref.startsWith(refPrefix)) {
      const refName = decodeURIComponent(resolvedResp.$ref.slice(refPrefix.length));
      resolvedResp = components?.responses?.[refName];
    }
  }

  const content = isPlainObject(resolvedResp?.content) ? resolvedResp.content : null;
  const mediaKeys = content ? Object.keys(content) : [];
  const firstMedia = mediaKeys.length > 0 ? content[mediaKeys[0]] : null;
  const schema = isPlainObject(firstMedia?.schema) ? firstMedia.schema : null;

  if (schema?.$ref) {
    const schemaName = resolveRefName(schema.$ref);
    const def = schemaName ? components?.schemas?.[schemaName] : null;
    const props = isPlainObject(def?.properties) ? def.properties : {};

    if (
      schemaName &&
      Object.prototype.hasOwnProperty.call(props, 'rows') &&
      Object.prototype.hasOwnProperty.call(props, 'total')
    ) {
      return {
        kind: 'page',
        rowTypeExpr: `NonNullable<components['schemas'][${JSON.stringify(schemaName)}]['rows']>[number]`,
      };
    }

    if (schemaName === 'RVoid') {
      return { kind: 'void' };
    }

    if (
      schemaName &&
      Object.prototype.hasOwnProperty.call(props, 'code') &&
      Object.prototype.hasOwnProperty.call(props, 'data')
    ) {
      const dataProp = props.data;
      if (isPlainObject(dataProp) && dataProp.type === 'array') {
        return {
          kind: 'list',
          itemTypeExpr: `NonNullable<components['schemas'][${JSON.stringify(schemaName)}]['data']>[number]`,
        };
      }
      return {
        kind: 'data',
        dataTypeExpr: `NonNullable<components['schemas'][${JSON.stringify(schemaName)}]['data']>`,
      };
    }

    if (schemaName) {
      return {
        kind: 'data',
        dataTypeExpr: `components['schemas'][${JSON.stringify(schemaName)}]`,
      };
    }
  }

  if (schema && schema.type === 'string' && schema.format === 'binary') {
    return { kind: 'blob' };
  }

  if (
    !content &&
    /(?:\/download(?:\/|$)|\/export(?:\/|$)|\/importTemplate(?:\/|$))/.test(pathKey)
  ) {
    return { kind: 'blob' };
  }

  if (!content) {
    return { kind: 'void' };
  }

  return { kind: 'data', dataTypeExpr: 'unknown' };
}

function detectRestSuccessType(pathKey, method, operation) {
  const responses = isPlainObject(operation.responses) ? operation.responses : {};
  const successCode = Object.keys(responses)
    .filter((code) => /^2\d\d$/.test(code))
    .sort(compareCodeUnit)[0];

  if (!successCode) {
    return 'void';
  }
  const resp = responses[successCode];
  const content = isPlainObject(resp?.content) ? resp.content : null;
  if (!content) {
    return 'void';
  }
  const mediaKey =
    Object.keys(content).find((k) => k === 'application/json' || k.endsWith('+json')) ??
    Object.keys(content)[0];
  if (!mediaKey) {
    return 'void';
  }
  const numericCode = Number(successCode);
  return `paths[${JSON.stringify(pathKey)}][${JSON.stringify(method)}]['responses'][${numericCode}]['content'][${JSON.stringify(mediaKey)}]`;
}

function buildBaseMethodName(restSegments, method, stripV1) {
  const segments =
    stripV1 && restSegments.length > 1 && restSegments[0] === 'v1'
      ? restSegments.slice(1)
      : restSegments;

  if (segments.length === 0) {
    return method.toLowerCase();
  }

  const tokens = [];
  for (const seg of segments) {
    const paramMatch = /^\{([^}]+)\}$/.exec(seg);
    if (paramMatch) {
      const paramTokens = sanitizeSegmentTokens(paramMatch[1]);
      const prevToken = tokens.length > 0 ? tokens[tokens.length - 1] : '';
      if (prevToken && /By[A-Z][A-Za-z0-9]*$/.test(prevToken)) {
        continue;
      }
      tokens.push('by', ...paramTokens);
    } else {
      tokens.push(...sanitizeSegmentTokens(seg));
    }
  }

  return toSafeIdentifier(toCamelCase(tokens), method.toLowerCase());
}

function buildGroupedOperations(spec, config) {
  const rawEntries = [];
  const sortedPaths = Object.keys(spec.paths ?? {}).sort(compareCodeUnit);

  for (const pathKey of sortedPaths) {
    if (config.allowPaths && !config.allowPaths.has(pathKey)) {
      continue;
    }
    const pathItem = spec.paths[pathKey];
    if (!isPlainObject(pathItem)) continue;

    const relative = pathKey.startsWith(config.stripPrefix)
      ? pathKey.slice(config.stripPrefix.length)
      : pathKey.replace(/^\/+/, '');
    const segments = relative.split('/').filter(Boolean);
    const groupName = toSafeIdentifier(
      toCamelCase(sanitizeSegmentTokens(segments[0] ?? 'root')),
      'root'
    );
    const restSegments = segments.slice(1);

    for (const method of HTTP_METHODS) {
      const operation = pathItem[method];
      if (!isPlainObject(operation)) continue;
      rawEntries.push({
        groupName,
        restSegments,
        pathKey,
        method,
        pathItem,
        operation,
      });
    }
  }

  const groups = new Map();
  for (const entry of rawEntries) {
    if (!groups.has(entry.groupName)) groups.set(entry.groupName, []);
    groups.get(entry.groupName).push(entry);
  }

  const resolvedGroups = [];
  for (const groupName of [...groups.keys()].sort(compareCodeUnit)) {
    const entries = groups.get(groupName);
    const usedNames = new Set();
    const methods = [];

    if (config.mode === 'rest') {
      // Native SWHI OpenAPI specs carry clean English camelCase operationIds (e.g. listAdminUsers).
      for (const entry of entries) {
        const rawOpId =
          typeof entry.operation.operationId === 'string' &&
          VALID_JS_IDENTIFIER.test(entry.operation.operationId) &&
          !RESERVED_WORDS.has(entry.operation.operationId)
            ? entry.operation.operationId
            : buildBaseMethodName(entry.restSegments, entry.method, false);

        let finalName = rawOpId;
        let suffix = 2;
        while (usedNames.has(finalName)) {
          finalName = `${rawOpId}${suffix}`;
          suffix += 1;
        }
        usedNames.add(finalName);
        methods.push({ ...entry, methodName: finalName });
      }
    } else {
      const strippedCounts = new Map();
      for (const entry of entries) {
        const candidate = buildBaseMethodName(entry.restSegments, entry.method, true);
        strippedCounts.set(candidate, (strippedCounts.get(candidate) ?? 0) + 1);
      }

      for (const entry of entries) {
        const strippedCandidate = buildBaseMethodName(entry.restSegments, entry.method, true);
        const keepV1 = (strippedCounts.get(strippedCandidate) ?? 0) > 1;
        let methodName = keepV1
          ? buildBaseMethodName(entry.restSegments, entry.method, false)
          : strippedCandidate;

        if (usedNames.has(methodName)) {
          methodName = `${entry.method.toLowerCase()}${upperFirst(methodName)}`;
        }
        let suffix = 2;
        let finalName = methodName;
        while (usedNames.has(finalName)) {
          finalName = `${methodName}${suffix}`;
          suffix += 1;
        }
        usedNames.add(finalName);
        methods.push({ ...entry, methodName: finalName });
      }
    }

    methods.sort((a, b) => compareCodeUnit(a.methodName, b.methodName));
    resolvedGroups.push({ groupName, methods });
  }

  return resolvedGroups;
}

function buildMethodInputs(entry, components, mode, callOptionsType) {
  const { pathKey, method, pathItem, operation } = entry;
  const params = collectParameters(pathItem, operation, components);
  const reqBody = detectRequestBody(operation, components);

  const hasPath = params.path.length > 0;
  const hasQuery = params.query.length > 0;
  const hasHeader = params.header.length > 0;
  const hasBody = reqBody.kind !== 'none';

  const queryRequired = params.query.some((p) => p.required === true);
  const headerRequired = params.header.some((p) => p.required === true);

  const opTypeBase = `paths[${JSON.stringify(pathKey)}][${JSON.stringify(method)}]`;
  const pathParamType = `NonNullable<${opTypeBase}['parameters']['path']>`;
  const queryParamType = `NonNullable<${opTypeBase}['parameters']['query']>`;
  const headerParamType = `NonNullable<${opTypeBase}['parameters']['header']>`;
  const jsonBodyType =
    reqBody.kind === 'json'
      ? `NonNullable<${opTypeBase}['requestBody']>['content'][${JSON.stringify(reqBody.mediaType)}]`
      : null;

  const isPageQueryBo =
    mode === 'ruoyi' && reqBody.kind === 'json' && reqBody.schemaRefName === 'PageQueryBo';

  const activeDimensions = [hasPath, hasQuery, hasHeader, hasBody].filter(Boolean).length;

  let paramSignature = `options?: ${callOptionsType}`;
  let transportInputExpr = 'undefined';

  if (activeDimensions === 0) {
    paramSignature = `options?: ${callOptionsType}`;
    transportInputExpr = 'undefined';
  } else if (activeDimensions === 1 && hasBody) {
    if (reqBody.kind === 'multipart') {
      paramSignature = `body: FormData, options?: ${callOptionsType}`;
      transportInputExpr = '{ body }';
    } else if (isPageQueryBo) {
      paramSignature = `body?: RuoYiPageQueryInput | ${jsonBodyType}, options?: ${callOptionsType}`;
      transportInputExpr = '{ body: createRuoYiPageQuery(body) }';
    } else if (reqBody.required) {
      paramSignature = `body: ${jsonBodyType}, options?: ${callOptionsType}`;
      transportInputExpr = '{ body }';
    } else {
      paramSignature = `body?: ${jsonBodyType}, options?: ${callOptionsType}`;
      transportInputExpr = 'body !== undefined ? { body } : undefined';
    }
  } else if (activeDimensions === 1 && hasPath) {
    paramSignature = `params: ${pathParamType}, options?: ${callOptionsType}`;
    transportInputExpr = '{ params: { path: params } }';
  } else if (activeDimensions === 1 && hasQuery) {
    if (queryRequired) {
      paramSignature = `query: ${queryParamType}, options?: ${callOptionsType}`;
      transportInputExpr = '{ params: { query } }';
    } else {
      paramSignature = `query?: ${queryParamType}, options?: ${callOptionsType}`;
      transportInputExpr = 'query !== undefined ? { params: { query } } : undefined';
    }
  } else if (activeDimensions === 1 && hasHeader) {
    if (headerRequired) {
      paramSignature = `header: ${headerParamType}, options?: ${callOptionsType}`;
      transportInputExpr = '{ params: { header } }';
    } else {
      paramSignature = `header?: ${headerParamType}, options?: ${callOptionsType}`;
      transportInputExpr = 'header !== undefined ? { params: { header } } : undefined';
    }
  } else {
    const fields = [];
    const anyRequired = hasPath || queryRequired || headerRequired || reqBody.required;
    if (hasPath) fields.push(`path: ${pathParamType}`);
    if (hasQuery) fields.push(`query${queryRequired ? '' : '?'}: ${queryParamType}`);
    if (hasHeader) fields.push(`header${headerRequired ? '' : '?'}: ${headerParamType}`);
    if (hasBody) {
      if (reqBody.kind === 'multipart') {
        fields.push(`body${reqBody.required ? '' : '?'}: FormData`);
      } else if (isPageQueryBo) {
        fields.push(`body?: RuoYiPageQueryInput | ${jsonBodyType}`);
      } else {
        fields.push(`body${reqBody.required ? '' : '?'}: ${jsonBodyType}`);
      }
    }
    const inputType = `{ ${fields.join('; ')} }`;
    paramSignature = `input${anyRequired ? '' : '?'}: ${inputType}, options?: ${callOptionsType}`;

    const paramParts = [];
    if (hasPath) paramParts.push('...(input?.path !== undefined ? { path: input.path } : {})');
    if (hasQuery) paramParts.push('...(input?.query !== undefined ? { query: input.query } : {})');
    if (hasHeader) paramParts.push('...(input?.header !== undefined ? { header: input.header } : {})');
    const bodyPart = hasBody
      ? isPageQueryBo
        ? ', body: createRuoYiPageQuery(input?.body)'
        : ', ...(input?.body !== undefined ? { body: input.body } : {})'
      : '';
    const paramsObj = paramParts.length > 0 ? `params: { ${paramParts.join(', ')} }` : '';
    transportInputExpr = `{ ${paramsObj}${bodyPart} }`;
  }

  return { paramSignature, transportInputExpr };
}

function buildMethodCode(entry, components, mode) {
  const { pathKey, method, operation, methodName } = entry;
  const callOptionsType = mode === 'rest' ? 'SwhiCallOptions' : 'RuoYiCallOptions';
  const { paramSignature, transportInputExpr } = buildMethodInputs(
    entry,
    components,
    mode,
    callOptionsType
  );

  let callExpr;
  if (mode === 'rest') {
    const returnType = detectRestSuccessType(pathKey, method, operation);
    callExpr = `transport.request<${returnType}>(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
  } else {
    const resp = detectRuoYiResponseKind(pathKey, operation, components);
    switch (resp.kind) {
      case 'page':
        callExpr = `transport.page<${resp.rowTypeExpr}>(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
        break;
      case 'list':
        callExpr = `transport.list<${resp.itemTypeExpr}>(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
        break;
      case 'data':
        callExpr = `transport.data<${resp.dataTypeExpr}>(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
        break;
      case 'blob':
        callExpr = `transport.blob(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
        break;
      case 'void':
      default:
        callExpr = `transport.void(${JSON.stringify(method)}, ${JSON.stringify(pathKey)}, ${transportInputExpr}, options)`;
        break;
    }
  }

  const displayPath =
    typeof operation['x-swhi-upstream-path'] === 'string'
      ? operation['x-swhi-upstream-path']
      : pathKey;
  const summaryText = typeof operation.summary === 'string' ? escapeJsDoc(operation.summary) : '';
  const jsDocLine = summaryText
    ? `${summaryText} (${method.toUpperCase()} ${displayPath})`
    : `${method.toUpperCase()} ${displayPath}`;

  return [
    `      /** ${jsDocLine} */`,
    `      ${formatPropertyKey(methodName)}: (${paramSignature}) =>`,
    `        ${callExpr},`,
  ].join('\n');
}

/**
 * Generates deterministic TypeScript SDK source for any registered OpenAPI JSON spec.
 */
export function generateSdkSource(specRel, parsedSpec) {
  const config = SDK_SPECS[specRel];
  if (!config) return null;

  const schemas = isPlainObject(parsedSpec.components?.schemas)
    ? parsedSpec.components.schemas
    : {};
  const schemaNames = Object.keys(schemas)
    .filter((name) => VALID_JS_IDENTIFIER.test(name) && !RESERVED_WORDS.has(name))
    .sort(compareCodeUnit);

  const grouped = buildGroupedOperations(parsedSpec, config);
  const usesPageQueryHelper =
    config.mode === 'ruoyi' &&
    grouped.some((g) =>
      g.methods.some(
        (m) => detectRequestBody(m.operation, parsedSpec.components).schemaRefName === 'PageQueryBo'
      )
    );

  const lines = [
    '/* eslint-disable */',
    '/**',
    ` * Auto-generated callable SDK from contracts/openapi/${specRel} by @swhi/api-client.`,
    ' * Do not edit manually. Run "pnpm api:types:generate" to regenerate.',
    ' */',
    `import type { components, operations, paths } from ${JSON.stringify(config.dtsImport)};`,
  ];

  if (config.mode === 'rest') {
    lines.push(
      `import { createSwhiTransport, type SwhiCallOptions, type SwhiTransport, type SwhiTransportOptions } from ${JSON.stringify(config.transportImport)};`
    );
  } else {
    if (usesPageQueryHelper) {
      lines.push(
        `import { createRuoYiPageQuery, type RuoYiPageQueryInput } from ${JSON.stringify(config.ruoyiImport)};`
      );
    }
    lines.push(
      `import { createRuoYiTransport, type RuoYiCallOptions, type RuoYiTransport, type RuoYiTransportOptions } from ${JSON.stringify(config.transportImport)};`
    );
  }

  lines.push('', 'export type { components, operations, paths };', '');

  if (schemaNames.length > 0) {
    for (const name of schemaNames) {
      lines.push(`export type ${name} = components['schemas'][${JSON.stringify(name)}];`);
    }
    lines.push('');
  }

  if (config.mode === 'rest') {
    lines.push(
      `export function ${config.factoryName}(`,
      `  transportOrOptions: SwhiTransport<paths> | SwhiTransportOptions = {}`,
      `) {`,
      `  const transport: SwhiTransport<paths> =`,
      `    'client' in transportOrOptions && 'request' in transportOrOptions`,
      `      ? transportOrOptions`,
      `      : createSwhiTransport<paths>(transportOrOptions);`,
      '',
      '  return {',
      '    /** Underlying SWHI transport (access `.client` or `.csrf` as escape hatch). */',
      '    transport,'
    );
  } else {
    lines.push(
      `export function ${config.factoryName}(`,
      `  transportOrOptions: RuoYiTransport<paths> | RuoYiTransportOptions = {}`,
      `) {`,
      `  const transport: RuoYiTransport<paths> =`,
      `    'client' in transportOrOptions && 'data' in transportOrOptions`,
      `      ? transportOrOptions`,
      `      : createRuoYiTransport<paths>(transportOrOptions);`,
      '',
      '  return {',
      '    /** Underlying RuoYi transport (access `.client` or `.csrf` as escape hatch). */',
      '    transport,'
    );
  }

  for (const { groupName, methods } of grouped) {
    lines.push(`    ${formatPropertyKey(groupName)}: {`);
    for (const entry of methods) {
      lines.push(buildMethodCode(entry, parsedSpec.components, config.mode));
    }
    lines.push('    },');
  }

  lines.push(
    '  };',
    '}',
    '',
    `export type ${config.typeName} = ReturnType<typeof ${config.factoryName}>;`,
    ''
  );

  return {
    outputRel: config.outputRel,
    content: lines.join('\n'),
    groupCount: grouped.length,
    methodCount: grouped.reduce((sum, g) => sum + g.methods.length, 0),
    schemaCount: schemaNames.length,
  };
}
