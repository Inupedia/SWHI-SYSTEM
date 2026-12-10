#!/usr/bin/env node
/**
 * App Factory template cache preparation.
 *
 * Copies the five first-party SWHI packages that generated apps need into
 * `services/app-factory/engineering/templates/app-template/vendor/@swhi/*`,
 * rewrites their package manifests for standalone npm use, optionally installs
 * the template dependencies, and reports the resulting node_modules size.
 *
 * No external dependencies. Node 22+ ESM. Safe to re-run; the existing vendor
 * directory is only replaced after every source package has been validated and
 * a complete staged copy has been built.
 *
 * Usage:
 *   node scripts/app-factory-prepare-template.mjs [--repo-root <path>] [--install]
 *
 * Environment:
 *   APP_FACTORY_NPM_CACHE  optional npm cache directory used by --install
 *                          (default: <os-temp>/swhi-app-factory-npm-cache, kept out of
 *                          the template so workspace copies do not include the cache)
 */
import { spawnSync } from 'node:child_process';
import { cp, mkdir, readFile, readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import process from 'node:process';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_REPO_ROOT = path.resolve(SCRIPT_DIR, '..');

/** Source packages copied into the standalone template, in dependency order. */
const VENDORED_PACKAGES = [
  'system-contracts',
  'system-sdk',
  'system-theme',
  'system-theme-adapters',
  'system-ui',
];

const TEMPLATE_RELATIVE_PATH = 'services/app-factory/engineering/templates/app-template';
const VENDOR_SCOPE = '@swhi';

const EXCLUDED_DIRECTORY_NAMES = new Set([
  'node_modules',
  'dist',
  'coverage',
  '.turbo',
  '.git',
  '.vite',
  '.cache',
]);
const EXCLUDED_FILE_NAMES = new Set(['.DS_Store', 'package-lock.json', 'npm-debug.log']);
const EXCLUDED_SUFFIXES = ['.tsbuildinfo', '.log'];
const TSCONFIG_PATTERN = /^tsconfig(?:\.[a-z0-9-]+)?\.json$/i;
const LICENSE_PATTERN = /^(?:licen[cs]e|copying)(?:\.[a-z0-9]+)?$/i;

function printUsage() {
  console.log(
    [
      'Prepare the App Factory empty-template dependency cache.',
      '',
      'Usage:',
      '  node scripts/app-factory-prepare-template.mjs [options]',
      '',
      'Options:',
      '  --repo-root <path>  SWHI monorepo root (default: resolved from this script)',
      '  --install           run npm install --no-audit --no-fund inside the template',
      '  --help              show this message',
      '',
      'Environment:',
      '  APP_FACTORY_NPM_CACHE  npm cache directory for --install',
    ].join('\n')
  );
}

function parseArgs(argv) {
  const options = {
    repoRoot: DEFAULT_REPO_ROOT,
    install: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    const argument = argv[index];
    if (argument === '--install') {
      options.install = true;
    } else if (argument === '--help' || argument === '-h') {
      options.help = true;
    } else if (argument === '--repo-root') {
      const value = argv[index + 1];
      if (!value) throw new Error('--repo-root requires a path');
      options.repoRoot = path.resolve(value);
      index += 1;
    } else if (argument.startsWith('--repo-root=')) {
      const value = argument.slice('--repo-root='.length);
      if (!value) throw new Error('--repo-root requires a path');
      options.repoRoot = path.resolve(value);
    } else {
      throw new Error(`unknown argument: ${argument} (use --help)`);
    }
  }

  return options;
}

async function assertDirectory(directoryPath, label) {
  let info;
  try {
    info = await stat(directoryPath);
  } catch {
    throw new Error(`${label} does not exist: ${directoryPath}`);
  }
  if (!info.isDirectory()) throw new Error(`${label} is not a directory: ${directoryPath}`);
}

async function assertFile(filePath, label) {
  let info;
  try {
    info = await stat(filePath);
  } catch {
    throw new Error(`${label} does not exist: ${filePath}`);
  }
  if (!info.isFile()) throw new Error(`${label} is not a file: ${filePath}`);
}

function shouldCopyEntry(sourceRoot, sourcePath) {
  const relativePath = path.relative(sourceRoot, sourcePath);
  if (!relativePath) return true;

  const segments = relativePath.split(path.sep);
  if (segments.some((segment) => EXCLUDED_DIRECTORY_NAMES.has(segment))) return false;

  const baseName = path.basename(sourcePath);
  if (EXCLUDED_FILE_NAMES.has(baseName)) return false;
  if (TSCONFIG_PATTERN.test(baseName)) return false;
  if (EXCLUDED_SUFFIXES.some((suffix) => baseName.endsWith(suffix))) return false;

  return true;
}

async function copyPackageTree(sourceDirectory, destinationDirectory) {
  await cp(sourceDirectory, destinationDirectory, {
    recursive: true,
    filter: (sourcePath) => shouldCopyEntry(sourceDirectory, sourcePath),
  });
}

async function findLicenseFile(packageDirectory) {
  let entries;
  try {
    entries = await readdir(packageDirectory, { withFileTypes: true });
  } catch {
    return null;
  }

  for (const entry of entries) {
    if (!entry.isFile() || !LICENSE_PATTERN.test(entry.name)) continue;
    return path.join(packageDirectory, entry.name);
  }
  return null;
}

function rewriteSiblingDependencies(packageName, dependencies) {
  const rewritten = {};

  for (const [dependencyName, specifier] of Object.entries(dependencies ?? {})) {
    if (typeof specifier !== 'string') {
      throw new Error(`${packageName}: dependency ${dependencyName} has a non-string specifier`);
    }

    if (dependencyName.startsWith(`${VENDOR_SCOPE}/`)) {
      const sibling = dependencyName.slice(VENDOR_SCOPE.length + 1);
      if (!VENDORED_PACKAGES.includes(sibling)) {
        throw new Error(
          `${packageName}: unsupported first-party dependency ${dependencyName}; ` +
            'add it to VENDORED_PACKAGES before preparing the template'
        );
      }
      rewritten[dependencyName] = `file:../${sibling}`;
      continue;
    }

    if (specifier.startsWith('workspace:')) {
      throw new Error(
        `${packageName}: cannot vendor external workspace dependency ${dependencyName}@${specifier}`
      );
    }

    rewritten[dependencyName] = specifier;
  }

  return rewritten;
}

async function rewritePackageManifest(packageDirectory, packageName, packageDirName) {
  const manifestPath = path.join(packageDirectory, 'package.json');
  const raw = await readFile(manifestPath, 'utf8');
  let manifest;
  try {
    manifest = JSON.parse(raw);
  } catch (error) {
    throw new Error(`${packageName}: package.json is not valid JSON (${error.message})`);
  }

  if (manifest.name !== packageName) {
    throw new Error(`${packageName}: package.json has unexpected name ${String(manifest.name)}`);
  }

  const rewritten = { ...manifest };
  rewritten.private = true;
  rewritten.main = './src/index.ts';
  rewritten.types = './src/index.ts';

  if (packageDirName === 'system-ui') {
    // Keep the public subpath map (`./ui/*`, `./theme.css`, ...); it already points at TS/CSS sources.
    // Only ensure the package root still resolves for runtime and types.
    rewritten.exports = {
      ...(manifest.exports ?? {}),
      '.': './src/index.ts',
    };
  } else {
    rewritten.exports = {
      '.': {
        types: './src/index.ts',
        import: './src/index.ts',
        default: './src/index.ts',
      },
    };
  }

  rewritten.dependencies = rewriteSiblingDependencies(packageName, manifest.dependencies);
  rewritten.peerDependencies = rewriteSiblingDependencies(
    packageName,
    manifest.peerDependencies
  );

  if (rewritten.peerDependencies && Object.keys(rewritten.peerDependencies).length === 0) {
    delete rewritten.peerDependencies;
  }

  // Build/test scripts assume the monorepo tsconfig; they must not run inside the template.
  delete rewritten.scripts;
  rewritten.swhiVendor = {
    sourcePackage: packageName,
    sourceVersion: manifest.version ?? null,
    generatedBy: 'scripts/app-factory-prepare-template.mjs',
  };

  const serialized = `${JSON.stringify(rewritten, null, 2)}\n`;
  if (serialized.includes('workspace:')) {
    throw new Error(`${packageName}: workspace protocol survived manifest rewrite`);
  }
  await writeFile(manifestPath, serialized, 'utf8');

  return {
    name: packageName,
    version: manifest.version ?? null,
    dependencies: Object.keys(rewritten.dependencies ?? {}).length,
    peerDependencies: Object.keys(rewritten.peerDependencies ?? {}).length,
  };
}

async function copyLicense(packageDirectory, destinationDirectory, _packageName) {
  const licenseFile = await findLicenseFile(packageDirectory);
  if (!licenseFile) {
    return { copied: false, file: null };
  }
  const destination = path.join(destinationDirectory, path.basename(licenseFile));
  await cp(licenseFile, destination);
  return { copied: true, file: path.basename(licenseFile) };
}

async function listFilesWithSizes(rootDirectory) {
  let bytes = 0;
  let files = 0;
  let symlinks = 0;

  async function walk(directoryPath) {
    let entries;
    try {
      entries = await readdir(directoryPath, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      const entryPath = path.join(directoryPath, entry.name);
      if (entry.isDirectory()) {
        await walk(entryPath);
      } else if (entry.isSymbolicLink()) {
        symlinks += 1;
      } else if (entry.isFile()) {
        const info = await stat(entryPath);
        bytes += info.size;
        files += 1;
      }
    }
  }

  await walk(rootDirectory);
  return { bytes, files, symlinks };
}

function formatMiB(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} MiB`;
}

async function installDependencies(templateRoot) {
  const npmCheck = spawnSync('npm', ['--version'], {
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  if (npmCheck.error || npmCheck.status !== 0) {
    throw new Error(
      `npm is not available on PATH; install Node/npm before using --install${
        npmCheck.error ? ` (${npmCheck.error.message})` : ''
      }`
    );
  }

  const npmCache = path.resolve(
    process.env.APP_FACTORY_NPM_CACHE ||
      path.join(os.tmpdir(), 'swhi-app-factory-npm-cache')
  );
  await mkdir(npmCache, { recursive: true });

  console.log(`[prepare-template] npm ${npmCheck.stdout.trim()} install in ${templateRoot}`);
  console.log(`[prepare-template] npm cache: ${npmCache}`);

  const install = spawnSync('npm', ['install', '--no-audit', '--no-fund'], {
    cwd: templateRoot,
    stdio: 'inherit',
    env: {
      ...process.env,
      npm_config_cache: npmCache,
      npm_config_update_notifier: 'false',
      npm_config_fund: 'false',
      npm_config_audit: 'false',
    },
    shell: process.platform === 'win32',
  });

  if (install.error) {
    throw new Error(`npm install failed to start: ${install.error.message}`);
  }
  if (install.status !== 0) {
    throw new Error(`npm install failed with exit code ${install.status ?? 'unknown'}`);
  }

  const nodeModulesPath = path.join(templateRoot, 'node_modules');
  await assertDirectory(nodeModulesPath, 'installed node_modules');
  const size = await listFilesWithSizes(nodeModulesPath);
  console.log(
    `[prepare-template] node_modules: ${formatMiB(size.bytes)} across ${size.files} files ` +
      `(${size.symlinks} symlinks)`
  );

  return size;
}

async function swapVendorDirectory(stagedVendorRoot, vendorRoot) {
  let existing = false;
  try {
    const info = await stat(vendorRoot);
    existing = info.isDirectory();
  } catch {
    existing = false;
  }

  const backupRoot = `${vendorRoot}.backup-${process.pid}-${Date.now()}`;
  if (existing) await rename(vendorRoot, backupRoot);

  try {
    await rename(stagedVendorRoot, vendorRoot);
  } catch (error) {
    if (existing) {
      await rename(backupRoot, vendorRoot).catch(() => undefined);
    }
    throw error;
  }

  if (existing) {
    await rm(backupRoot, { recursive: true, force: true });
  }
}

async function prepare(options) {
  const repoRoot = path.resolve(options.repoRoot);
  const templateRoot = path.join(repoRoot, TEMPLATE_RELATIVE_PATH);

  await assertDirectory(repoRoot, 'repository root');
  await assertFile(path.join(templateRoot, 'package.json'), 'template package.json');

  const sources = [];
  for (const packageDirName of VENDORED_PACKAGES) {
    const sourceDirectory = path.join(repoRoot, 'packages', packageDirName);
    const packageName = `${VENDOR_SCOPE}/${packageDirName}`;
    await assertDirectory(sourceDirectory, `source package ${packageName}`);
    await assertFile(path.join(sourceDirectory, 'package.json'), `${packageName} package.json`);
    sources.push({ packageDirName, packageName, sourceDirectory });
  }

  const vendorRoot = path.join(templateRoot, 'vendor', VENDOR_SCOPE);
  const stagedVendorRoot = path.join(
    templateRoot,
    `.vendor-staging-${process.pid}-${Date.now()}`
  );

  await rm(stagedVendorRoot, { recursive: true, force: true });
  await mkdir(stagedVendorRoot, { recursive: true });

  const summaries = [];
  try {
    for (const source of sources) {
      const destinationDirectory = path.join(stagedVendorRoot, source.packageDirName);
      await copyPackageTree(source.sourceDirectory, destinationDirectory);
      await assertFile(
        path.join(destinationDirectory, 'package.json'),
        `staged ${source.packageName} package.json`
      );

      const manifest = await rewritePackageManifest(
        destinationDirectory,
        source.packageName,
        source.packageDirName
      );
      const license = await copyLicense(
        source.sourceDirectory,
        destinationDirectory,
        source.packageName
      );
      summaries.push({ ...manifest, license });
      console.log(
        `[prepare-template] staged ${source.packageName}@${manifest.version ?? 'unknown'} ` +
          `(${manifest.dependencies} runtime deps${license.copied ? `, ${license.file}` : ''})`
      );
    }

    await mkdir(path.dirname(vendorRoot), { recursive: true });
    await swapVendorDirectory(stagedVendorRoot, vendorRoot);
  } catch (error) {
    await rm(stagedVendorRoot, { recursive: true, force: true });
    throw error;
  }

  console.log(`[prepare-template] vendor cache ready: ${vendorRoot}`);

  let installed = null;
  if (options.install) {
    installed = await installDependencies(templateRoot);
  }

  const vendorSize = await listFilesWithSizes(vendorRoot);
  console.log(
    `[prepare-template] vendor: ${formatMiB(vendorSize.bytes)} across ${vendorSize.files} files`
  );
  if (!installed) {
    console.log(
      '[prepare-template] dependencies not installed; run with --install before using the template'
    );
  }

  return { repoRoot, templateRoot, vendorRoot, summaries, installed };
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help) {
    printUsage();
    return;
  }

  await prepare(options);
}

main().catch((error) => {
  const message = error instanceof Error ? error.message : String(error);
  console.error(`[prepare-template] FAILED: ${message}`);
  if (error instanceof Error && error.stack) {
    console.error(error.stack.split('\n').slice(1).join('\n'));
  }
  process.exitCode = 1;
});
