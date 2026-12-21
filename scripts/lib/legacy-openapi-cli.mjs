export function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

export function parseEnvUrlList(value) {
  if (typeof value !== 'string' || !value.trim()) return [];
  return value
    .split(/[\s,]+/)
    .map((item) => item.trim())
    .filter(Boolean);
}

function formatCountMap(counter) {
  const entries = Object.entries(counter).sort(([a], [b]) => compareCodeUnit(a, b));
  if (entries.length === 0) return 'none';
  return entries.map(([key, count]) => `${key} ${count}`).join(', ');
}

export function formatSplitStats(split) {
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
