#!/usr/bin/env node
/**
 * Deterministic, offline OpenAPI -> TypeScript (.d.ts) generator and drift checker.
 *
 * Discovers all specs under:
 *   - contracts/openapi/*.json
 *   - contracts/openapi/legacy/*.json (and any nested subdirectories)
 *
 * Generates corresponding files under:
 *   - packages/api-client/src/generated/<relative-name>.d.ts
 *
 * Usage:
 *   node packages/api-client/scripts/generate-types.mjs [--spec <name>]
 *   node packages/api-client/scripts/generate-types.mjs --check [--spec <name>]
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import openapiTS, { astToString } from 'openapi-typescript';
import { generateSdkSource, SDK_SPECS } from './generate-sdk.mjs';

const PKG_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const ROOT_DIR = path.resolve(PKG_DIR, '..', '..');
const CONTRACTS_DIR = path.join(ROOT_DIR, 'contracts', 'openapi');
const GENERATED_DIR = path.join(PKG_DIR, 'src', 'generated');

function compareCodeUnit(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function toPosix(relPath) {
  return relPath.split(path.sep).join('/');
}

function walkFiles(dir, predicate, baseDir = dir, acc = []) {
  if (!fs.existsSync(dir)) return acc;
  const entries = fs
    .readdirSync(dir, { withFileTypes: true })
    .sort((a, b) => compareCodeUnit(a.name, b.name));
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      walkFiles(full, predicate, baseDir, acc);
    } else if (entry.isFile() && predicate(entry.name)) {
      acc.push(toPosix(path.relative(baseDir, full)));
    }
  }
  return acc;
}

function parseArgs(argv) {
  let check = false;
  let specFilter = null;
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--check') {
      check = true;
    } else if (arg === '--spec') {
      specFilter = argv[i + 1] ?? null;
      i += 1;
      if (!specFilter) {
        throw new Error('Missing value for --spec');
      }
    } else {
      throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return { check, specFilter };
}

function specRelToOutputRel(specRel) {
  return specRel.replace(/\.json$/i, '.d.ts');
}

function specRelToName(specRel) {
  return specRel.replace(/\.json$/i, '');
}

async function generateDts(specRel, parsed) {
  const ast = await openapiTS(parsed, {
    alphabetize: true,
    silent: true,
  });
  const body = astToString(ast).replace(/\r\n/g, '\n').trimEnd();
  const header = [
    '/* eslint-disable */',
    '/**',
    ` * Auto-generated from contracts/openapi/${specRel} by @swhi/api-client.`,
    ' * Do not edit manually. Run "pnpm api:types:generate" to regenerate.',
    ' */',
    '',
  ].join('\n');

  return `${header}${body}\n`;
}

async function main() {
  const { check, specFilter } = parseArgs(process.argv.slice(2));
  const discoveredSpecs = walkFiles(CONTRACTS_DIR, (name) => name.endsWith('.json'));

  if (discoveredSpecs.length === 0) {
    throw new Error(`No OpenAPI JSON specifications found under ${path.relative(ROOT_DIR, CONTRACTS_DIR)}`);
  }

  const targetSpecs = specFilter
    ? discoveredSpecs.filter((rel) => specRelToName(rel) === specFilter || rel === specFilter)
    : discoveredSpecs;

  if (targetSpecs.length === 0) {
    throw new Error(
      `Unknown OpenAPI spec "${specFilter}". Discovered specs: ${discoveredSpecs.map(specRelToName).join(', ')}`
    );
  }

  const expectedOutputs = new Set(discoveredSpecs.map(specRelToOutputRel));
  for (const specRel of discoveredSpecs) {
    const sdkConfig = SDK_SPECS[specRel];
    if (sdkConfig) {
      expectedOutputs.add(sdkConfig.outputRel);
    }
  }
  const drifted = [];

  for (const specRel of targetSpecs) {
    const absSpec = path.join(CONTRACTS_DIR, ...specRel.split('/'));
    const raw = fs.readFileSync(absSpec, 'utf8');
    const parsed = JSON.parse(raw);

    const outRel = specRelToOutputRel(specRel);
    const absOut = path.join(GENERATED_DIR, ...outRel.split('/'));
    const repoOutRel = toPosix(path.relative(ROOT_DIR, absOut));
    const generated = await generateDts(specRel, parsed);

    if (check) {
      if (!fs.existsSync(absOut)) {
        drifted.push(`${repoOutRel} (missing)`);
      } else {
        const existing = fs.readFileSync(absOut, 'utf8').replace(/\r\n/g, '\n');
        if (existing !== generated) {
          drifted.push(`${repoOutRel} (out of date)`);
        } else {
          console.log(`✅ API types up to date: ${repoOutRel} <- contracts/openapi/${specRel}`);
        }
      }
    } else {
      fs.mkdirSync(path.dirname(absOut), { recursive: true });
      fs.writeFileSync(absOut, generated, 'utf8');
      console.log(`✅ Generated API types: ${repoOutRel} <- contracts/openapi/${specRel}`);
    }

    const sdkResult = generateSdkSource(specRel, parsed);
    if (sdkResult) {
      const absSdkOut = path.join(GENERATED_DIR, ...sdkResult.outputRel.split('/'));
      const repoSdkOutRel = toPosix(path.relative(ROOT_DIR, absSdkOut));
      if (check) {
        if (!fs.existsSync(absSdkOut)) {
          drifted.push(`${repoSdkOutRel} (missing)`);
        } else {
          const existingSdk = fs.readFileSync(absSdkOut, 'utf8').replace(/\r\n/g, '\n');
          if (existingSdk !== sdkResult.content) {
            drifted.push(`${repoSdkOutRel} (out of date)`);
          } else {
            console.log(`✅ API SDK up to date: ${repoSdkOutRel} (${sdkResult.methodCount} methods)`);
          }
        }
      } else {
        fs.mkdirSync(path.dirname(absSdkOut), { recursive: true });
        fs.writeFileSync(absSdkOut, sdkResult.content, 'utf8');
        console.log(
          `✅ Generated API SDK: ${repoSdkOutRel} (${sdkResult.groupCount} groups, ${sdkResult.methodCount} methods, ${sdkResult.schemaCount} schemas)`
        );
      }
    }
  }

  // Detect or clean up orphaned generated .d.ts / .sdk.ts files when running full discovery
  if (!specFilter) {
    const existingOutputs = walkFiles(
      GENERATED_DIR,
      (name) => name.endsWith('.d.ts') || name.endsWith('.sdk.ts')
    );
    for (const outRel of existingOutputs) {
      if (expectedOutputs.has(outRel)) continue;
      const absOut = path.join(GENERATED_DIR, ...outRel.split('/'));
      const repoOutRel = toPosix(path.relative(ROOT_DIR, absOut));
      if (check) {
        drifted.push(`${repoOutRel} (stale — source OpenAPI spec removed)`);
      } else {
        fs.rmSync(absOut, { force: true });
        console.log(`🧹 Removed stale generated API file: ${repoOutRel}`);
      }
    }
  }

  if (drifted.length > 0) {
    console.error(
      `❌ OpenAPI TypeScript type drift detected:\n${drifted.map((d) => `  - ${d}`).join('\n')}\n\nRun "pnpm api:types:generate" and commit the updated files under packages/api-client/src/generated/.`
    );
    process.exit(1);
  }
}

main().catch((err) => {
  console.error(`❌ API type generation failed: ${err instanceof Error ? err.message : String(err)}`);
  process.exit(1);
});
