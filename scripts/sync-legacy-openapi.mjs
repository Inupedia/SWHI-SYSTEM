#!/usr/bin/env node
/**
 * Source-agnostic legacy enterprise OpenAPI sync & sanitizer.
 *
 * Supported sources (in order of recommendation):
 *   1. Direct Swagger / SpringDoc OpenAPI 3.x URLs:
 *        pnpm openapi:sync:legacy --swagger-url https://host/v3/api-docs
 *        pnpm openapi:sync:legacy --swagger-url https://host/v3/api-docs/swagger-config
 *   2. Local Swagger / OpenAPI JSON files (offline):
 *        pnpm openapi:sync:legacy --input-file ./tmp/swagger-pm.json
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

import {
  LEGACY_USAGE,
  formatSplitStats,
  isPlainObject,
  missingSourceMessage,
  missingTokenMessage,
  parseArgs,
  parseEnvUrlList,
  redactSecrets,
} from './lib/legacy-openapi-cli.mjs';
import { buildSplitSpec, buildSplitSpecFromModuleDocs } from './lib/legacy-openapi-merge.mjs';
import { validateSourceDocument } from './lib/legacy-openapi-sanitize.mjs';
import {
  DEFAULT_API_BASE,
  DEFAULT_PROJECT_ID,
  exportOpenApiModulesFromApifox,
  fetchOpenApiFromSwaggerUrls,
  loadOpenApiFromFiles,
} from './lib/legacy-openapi-sources.mjs';
import { SPLIT_CONFIGS, validateSplitInvariants } from './lib/legacy-openapi-whitelist.mjs';

const SCRIPT_PATH = fileURLToPath(import.meta.url);
const REPO_ROOT = path.resolve(path.dirname(SCRIPT_PATH), '..');
const OUTPUT_DIR = path.join(REPO_ROOT, 'contracts', 'openapi', 'legacy');

export function buildSplitSpecs(doc) {
  const sourceDoc = validateSourceDocument(doc);
  return SPLIT_CONFIGS.map((config) => buildSplitSpec(sourceDoc, config));
}

export function buildSplitSpecsFromModules(moduleDocs) {
  const validated = moduleDocs.map((entry) => {
    if (!isPlainObject(entry) || !isPlainObject(entry.doc)) {
      throw new Error('❌ 模块导出列表项必须包含 doc 对象');
    }
    return {
      id: entry.id ?? null,
      name: entry.name ?? null,
      type: entry.type ?? null,
      doc: validateSourceDocument(entry.doc),
    };
  });
  return SPLIT_CONFIGS.map((config) => buildSplitSpecFromModuleDocs(validated, config));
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

  const splits = sourceDoc ? buildSplitSpecs(sourceDoc) : buildSplitSpecsFromModules(sourceDocs);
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
