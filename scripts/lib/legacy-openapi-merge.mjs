import { cloneJson, compareCodeUnit, isPlainObject } from './legacy-openapi-cli.mjs';
import { cleanRetainedSchemas } from './legacy-openapi-sanitize.mjs';
import {
  HTTP_METHODS,
  filterAndRewritePaths,
  incrementCount,
  summarizeOperations,
} from './legacy-openapi-whitelist.mjs';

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

export function pruneComponents(components, paths) {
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
      if (reachable.has(`${section}\u0000${name}`)) keptEntries[name] = entry;
    }
    if (section === 'schemas') {
      keptSchemas = Object.keys(keptEntries).length;
      prunedSchemas = Object.keys(sectionMap).length - keptSchemas;
    }
    if (Object.keys(keptEntries).length > 0) pruned[section] = keptEntries;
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

export function dedupeOperationIds(paths) {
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

export function sortDeep(value) {
  if (Array.isArray(value)) return value.map((item) => sortDeep(item));
  if (!isPlainObject(value)) return value;
  const sorted = {};
  for (const key of Object.keys(value).sort(compareCodeUnit)) {
    const entry = value[key];
    if (entry !== undefined) sorted[key] = sortDeep(entry);
  }
  return sorted;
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

export function buildSplitSpec(sourceDoc, config) {
  const pathsResult = filterAndRewritePaths(sourceDoc.paths, config);
  const pruned = pruneComponents(sourceDoc.components, pathsResult.paths);
  const cleanStats = { cleanedDefaults: 0, int64Converted: 0 };
  cleanRetainedSchemas(pathsResult.paths, pruned.components, cleanStats);
  const dedupeStats = dedupeOperationIds(pathsResult.paths);

  const spec = {};
  for (const [key, value] of Object.entries(sourceDoc)) {
    if (key === 'paths' || key === 'components' || key === 'servers' || key === 'webhooks') {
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

export function buildSplitSpecFromModuleDocs(moduleDocs, config) {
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
        const incomingPriority = methodOrigin?.priority ?? incomingPathOrigin.priority ?? 0;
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
    if (key === 'paths' || key === 'components' || key === 'servers' || key === 'webhooks') {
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
