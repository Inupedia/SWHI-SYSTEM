import { spawn } from 'node:child_process';
import { mkdir, readdir, readFile, rm, stat, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { RunnerJobSpec } from './types.js';
import { hashFile, hashTree, treeSize } from './workspace.js';

export interface CommandResult {
  command: string;
  exitCode: number | null;
  stdout: string;
  stderr: string;
  durationMs: number;
  timedOut: boolean;
  aborted: boolean;
}

export interface IsolatedCommandOptions {
  signal?: AbortSignal;
  writablePaths?: string[];
  readOnlyPaths?: string[];
}

// Build/test processes have a whitelisted environment (no provider key) and run
// non-dumpable (`PR_SET_DUMPABLE=0`). Restrict procfs to `/proc/self` (opened via
// `O_PATH` before `execvp`, binding Landlock strictly to `/proc/<child_pid>`) plus
// benign kernel info files so Vitest thread workers can tear down without ever
// seeing `/proc/1/environ` or sibling DSH processes.
const LANDLOCK_READ_ROOTS = [
  '/app',
  '/usr',
  '/lib',
  '/bin',
  '/sbin',
  '/etc',
  '/dev',
  '/sys',
  '/ms-playwright',
  '/proc/self',
  '/proc/cpuinfo',
  '/proc/meminfo',
  '/proc/stat',
  '/proc/version',
];

export function isolatedCommandEnvironment(
  cwd: string,
  options: IsolatedCommandOptions = {}
): NodeJS.ProcessEnv {
  const home = path.join(cwd, '.factory', 'exec-home');
  const env: NodeJS.ProcessEnv = {
    PATH: '/usr/local/bin:/usr/bin:/bin',
    HOME: home,
    TMPDIR: path.join(home, 'tmp'),
    LANG: 'C.UTF-8',
    NODE_ENV: 'production',
    CI: '1',
    PLAYWRIGHT_BROWSERS_PATH: '/ms-playwright',
    FACTORY_LANDLOCK_RO: [...LANDLOCK_READ_ROOTS, ...(options.readOnlyPaths ?? [])].join(':'),
    FACTORY_LANDLOCK_RW: [...new Set([cwd, ...(options.writablePaths ?? []), path.join(home, 'tmp')])].join(':'),
  };
  return env;
}

export async function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  options: IsolatedCommandOptions = {}
): Promise<CommandResult> {
  const started = Date.now();
  const env = isolatedCommandEnvironment(cwd, options);
  const helper = process.env.FACTORY_LANDLOCK_EXEC ?? '/usr/local/bin/landlock-exec';
  return new Promise((resolve) => {
    const child = spawn(helper, [command, ...args], {
      cwd,
      env,
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    let aborted = Boolean(options.signal?.aborted);
    const limit = 200_000;
    child.stdout?.on('data', (chunk) => {
      if (stdout.length < limit) stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < limit) stderr += String(chunk);
    });
    let killTimer: NodeJS.Timeout | null = null;
    const terminate = (reason: 'timeout' | 'abort') => {
      if (reason === 'timeout') timedOut = true;
      else aborted = true;
      try {
        if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGTERM');
        else child.kill('SIGTERM');
      } catch {
        child.kill('SIGTERM');
      }
      killTimer = setTimeout(() => {
        try {
          if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
          else child.kill('SIGKILL');
        } catch {
          child.kill('SIGKILL');
        }
      }, 1_000);
      killTimer.unref?.();
    };
    const timer = setTimeout(() => terminate('timeout'), timeoutMs);
    const abortHandler = () => terminate('abort');
    options.signal?.addEventListener('abort', abortHandler, { once: true });
    if (aborted) terminate('abort');
    child.on('error', (error) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      options.signal?.removeEventListener('abort', abortHandler);
      resolve({
        command: `${command} ${args.join(' ')}`,
        exitCode: null,
        stdout,
        stderr: `${stderr}\n${error.message}`,
        durationMs: Date.now() - started,
        timedOut,
        aborted,
      });
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      if (killTimer) clearTimeout(killTimer);
      options.signal?.removeEventListener('abort', abortHandler);
      resolve({
        command: `${command} ${args.join(' ')}`,
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        timedOut,
        aborted,
      });
    });
  });
}

async function countFiles(root: string): Promise<number> {
  let count = 0;
  const walk = async (dir: string): Promise<void> => {
    const entries = await readdir(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (entry.isDirectory()) await walk(path.join(dir, entry.name));
      else if (entry.isFile()) count += 1;
    }
  };
  await walk(root);
  return count;
}

export interface BuildOutcome {
  success: boolean;
  report: Record<string, unknown> & {
    sourceSha256: string;
    manifestSha256: string | null;
    distSha256: string | null;
  };
  distPath: string | null;
  logs: string;
}


export async function buildApp(
  workspace: string,
  artifactDir: string,
  spec: RunnerJobSpec,
  signal?: AbortSignal
): Promise<BuildOutcome> {
  const logsDir = path.join(artifactDir, 'logs');
  await mkdir(logsDir, { recursive: true });
  const execHome = path.join(workspace, '.factory', 'exec-home');
  await mkdir(path.join(execHome, 'tmp'), { recursive: true });
  const distSource = path.join(workspace, 'dist');
  await rm(distSource, { recursive: true, force: true });
  const result = await runCommand(
    './node_modules/.bin/vite',
    ['build', '--logLevel', 'warn'],
    workspace,
    240_000,
    { signal }
  );
  const logs = `$ ${result.command}\nexit=${result.exitCode} timedOut=${result.timedOut}\n\n${result.stdout}\n${result.stderr}`;
  await writeFile(path.join(logsDir, 'vite-build.log'), logs, 'utf8');

  const manifestInfo = await stat(path.join(workspace, 'app.manifest.json')).catch(() => null);
  const manifestSha256 = manifestInfo
    ? await hashFile(path.join(workspace, 'app.manifest.json'))
    : null;
  const sourceSha256 = await hashTree(workspace);
  const rootIndex = await stat(path.join(distSource, 'index.html')).catch(() => null);

  if (result.exitCode !== 0 || !rootIndex) {
    const report = {
      schemaVersion: 1,
      success: false,
      toolchain: {
        node: process.version,
        vite: 'workspace',
        packageManager: 'npm-cache',
      },
      sourceSha256,
      distSha256: null,
      manifestSha256,
      files: 0,
      bytes: 0,
      durationMs: result.durationMs,
      commands: [result.command],
      error: (result.stderr || result.stdout || 'build failed').slice(0, 1000),
    };
    await writeFile(
      path.join(artifactDir, 'build-report.json'),
      `${JSON.stringify(report, null, 2)}\n`,
      'utf8'
    );
    return { success: false, report, distPath: null, logs };
  }

  const distPath = path.join(artifactDir, 'dist');
  await rm(distPath, { recursive: true, force: true });
  await mkdir(distPath, { recursive: true });
  const { cp } = await import('node:fs/promises');
  await cp(distSource, distPath, { recursive: true });

  const distSha256 = await hashTree(distPath);
  const bytes = await treeSize(distPath, new Set());
  const files = await countFiles(distPath);
  const report = {
    schemaVersion: 1,
    success: true,
    toolchain: {
      node: process.version,
      vite: 'workspace',
      packageManager: 'npm-cache',
    },
    sourceSha256,
    distSha256,
    manifestSha256,
    distRelativePath: path.relative(spec.artifactRoot, distPath).split(path.sep).join('/'),
    files,
    bytes,
    durationMs: result.durationMs,
    commands: [result.command],
    logsRelativePath: 'logs/vite-build.log',
  };
  await writeFile(
    path.join(artifactDir, 'build-report.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8'
  );
  return { success: true, report, distPath, logs };
}

export interface PrototypeBuildOutcome {
  success: boolean;
  distSha256: string | null;
  relativePath: string | null;
  durationMs: number;
  error?: string;
}

/**
 * Best-effort Design-stage Vite build into `artifactDir/prototype-dist`.
 * Never overwrites `build-report.json` or the final candidate `dist/`.
 */
export async function buildPrototype(
  workspace: string,
  artifactDir: string,
  spec: RunnerJobSpec,
  signal?: AbortSignal
): Promise<PrototypeBuildOutcome> {
  const execHome = path.join(workspace, '.factory', 'exec-home');
  await mkdir(path.join(execHome, 'tmp'), { recursive: true });
  const distSource = path.join(workspace, 'dist');
  await rm(distSource, { recursive: true, force: true });
  const result = await runCommand(
    './node_modules/.bin/vite',
    ['build', '--logLevel', 'error'],
    workspace,
    120_000,
    { signal }
  );
  const rootIndex = await stat(path.join(distSource, 'index.html')).catch(() => null);
  if (result.exitCode !== 0 || !rootIndex) {
    return {
      success: false,
      distSha256: null,
      relativePath: null,
      durationMs: result.durationMs,
      error: (result.stderr || result.stdout || 'prototype build failed').slice(0, 400),
    };
  }
  const protoDir = path.join(artifactDir, 'prototype-dist');
  await rm(protoDir, { recursive: true, force: true });
  await mkdir(protoDir, { recursive: true });
  const { cp } = await import('node:fs/promises');
  await cp(distSource, protoDir, { recursive: true });
  const distSha256 = await hashTree(protoDir);
  const relativePath = path.relative(spec.artifactRoot, protoDir).split(path.sep).join('/');
  return {
    success: true,
    distSha256,
    relativePath,
    durationMs: result.durationMs,
  };
}

export interface UnitTestOutcome {
  success: boolean;
  summary: Record<string, unknown>;
  reportPath: string;
}

export async function runUnitTests(
  workspace: string,
  artifactDir: string,
  signal?: AbortSignal
): Promise<UnitTestOutcome> {
  const logsDir = path.join(artifactDir, 'logs');
  await mkdir(logsDir, { recursive: true });
  const outputFile = path.join(workspace, '.factory', 'runner-unit-tests.json');
  const trustedOutputFile = path.join(artifactDir, 'unit-tests.json');
  await rm(outputFile, { force: true });
  await rm(trustedOutputFile, { force: true });
  await mkdir(path.join(workspace, '.factory', 'exec-home', 'tmp'), { recursive: true });
  // Invoke Node directly: Landlock execute checks are more reliable for the
  // allowlisted Node binary than for an npm `.bin` shebang symlink. The agent
  // has no `.bin/vitest` entry; the trusted Runner owns unit-test execution.
  const result = await runCommand(
    process.execPath,
    [
      './node_modules/vitest/vitest.mjs',
      'run',
      '--pool=threads',
      '--reporter=json',
      `--outputFile=${outputFile}`,
    ],
    workspace,
    180_000,
    { signal }
  );
  await writeFile(
    path.join(logsDir, 'vitest.log'),
    `$ ${result.command}\nexit=${result.exitCode} timedOut=${result.timedOut}\n\n${result.stdout}\n${result.stderr}`,
    'utf8'
  );
  let parsed: Record<string, unknown> | null = null;
  try {
    parsed = JSON.parse(await readFile(outputFile, 'utf8')) as Record<string, unknown>;
  } catch {
    parsed = null;
  }
  await rm(outputFile, { force: true }).catch(() => {});
  const numFailed =
    typeof parsed?.numFailedTests === 'number'
      ? parsed.numFailedTests
      : typeof parsed?.numFailed === 'number'
        ? parsed.numFailed
        : null;
  const failures: Array<{ title: string; message: string }> = [];
  const testResults = Array.isArray(parsed?.testResults) ? parsed.testResults : [];
  for (const file of testResults as Array<Record<string, unknown>>) {
    const assertions = Array.isArray(file.assertionResults) ? file.assertionResults : [];
    for (const assertion of assertions as Array<Record<string, unknown>>) {
      if (assertion.status !== 'failed') continue;
      const messages = Array.isArray(assertion.failureMessages)
        ? assertion.failureMessages.filter((item): item is string => typeof item === 'string')
        : [];
      failures.push({
        title: String(assertion.fullName ?? assertion.title ?? 'unknown test').slice(0, 200),
        message: messages.join('\n').slice(0, 800),
      });
      if (failures.length >= 12) break;
    }
    if (failures.length >= 12) break;
  }
  const success = result.exitCode === 0 && (numFailed === null || numFailed === 0);
  await writeFile(trustedOutputFile, `${JSON.stringify({
    schemaVersion: 1,
    success,
    exitCode: result.exitCode,
    timedOut: result.timedOut,
    aborted: result.aborted,
    durationMs: result.durationMs,
    numPassedTests: parsed?.numPassedTests ?? null,
    numFailedTests: numFailed,
    failures,
  }, null, 2)}\n`, 'utf8');
  return {
    success,
    summary: {
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      aborted: result.aborted,
      durationMs: result.durationMs,
      numPassedTests: parsed?.numPassedTests ?? null,
      numFailedTests: numFailed,
      failures,
      outputFile: 'unit-tests.json',
    },
    reportPath: outputFile,
  };
}
