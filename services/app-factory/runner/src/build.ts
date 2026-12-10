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
}

export async function runCommand(
  command: string,
  args: string[],
  cwd: string,
  timeoutMs: number,
  env: NodeJS.ProcessEnv = {}
): Promise<CommandResult> {
  const started = Date.now();
  return new Promise((resolve) => {
    const child = spawn(command, args, {
      cwd,
      env: { ...process.env, NODE_ENV: 'production', CI: '1', ...env },
      detached: process.platform !== 'win32',
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    let timedOut = false;
    const limit = 200_000;
    child.stdout?.on('data', (chunk) => {
      if (stdout.length < limit) stdout += String(chunk);
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < limit) stderr += String(chunk);
    });
    const timer = setTimeout(() => {
      timedOut = true;
      try {
        if (child.pid && process.platform !== 'win32') process.kill(-child.pid, 'SIGKILL');
        else child.kill('SIGKILL');
      } catch {
        child.kill('SIGKILL');
      }
    }, timeoutMs);
    child.on('error', (error) => {
      clearTimeout(timer);
      resolve({
        command: `${command} ${args.join(' ')}`,
        exitCode: null,
        stdout,
        stderr: `${stderr}\n${error.message}`,
        durationMs: Date.now() - started,
        timedOut,
      });
    });
    child.on('close', (exitCode) => {
      clearTimeout(timer);
      resolve({
        command: `${command} ${args.join(' ')}`,
        exitCode,
        stdout,
        stderr,
        durationMs: Date.now() - started,
        timedOut,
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
  report: Record<string, unknown>;
  distPath: string | null;
  logs: string;
}


/**
 * Deterministic visual baseline for every generated app. The model owns the
 * component tree; the platform guarantees a readable page backdrop, a
 * scrollable minimum window and a visible scrollbar so theme tokens can never
 * be rendered dark-on-dark or clip the primary action.
 */
async function injectVisualGuard(distDirectory: string): Promise<void> {
  const indexPath = path.join(distDirectory, 'index.html');
  let html: string;
  try {
    html = await readFile(indexPath, 'utf8');
  } catch {
    return;
  }
  const guard = `<style id="factory-runtime-guard">
html, body { height: auto !important; min-height: 100% !important; overflow-y: auto !important; background-color: var(--background, #ffffff) !important; color: var(--foreground, #111827) !important; }
html[data-theme="light"] body { background-color: #ffffff !important; color: #111827 !important; }
html[data-theme="dark"] body { background-color: #0b1220 !important; color: #e5e7eb !important; }
body::-webkit-scrollbar { width: 10px; }
body::-webkit-scrollbar-thumb { background: #94a3b8; border-radius: 999px; }
</style>`;
  if (html.includes('id="factory-runtime-guard"')) return;
  html = html.includes('</head>') ? html.replace('</head>', `${guard}</head>`) : `${guard}${html}`;
  await writeFile(indexPath, html, 'utf8');
}

export async function buildApp(
  workspace: string,
  artifactDir: string,
  spec: RunnerJobSpec
): Promise<BuildOutcome> {
  const logsDir = path.join(artifactDir, 'logs');
  await mkdir(logsDir, { recursive: true });
  const distSource = path.join(workspace, 'dist');
  await rm(distSource, { recursive: true, force: true });
  const result = await runCommand(
    './node_modules/.bin/vite',
    ['build', '--logLevel', 'warn'],
    workspace,
    240_000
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

  await injectVisualGuard(distSource);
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

export interface UnitTestOutcome {
  success: boolean;
  summary: Record<string, unknown>;
  reportPath: string;
}

export async function runUnitTests(
  workspace: string,
  artifactDir: string
): Promise<UnitTestOutcome> {
  const logsDir = path.join(artifactDir, 'logs');
  await mkdir(logsDir, { recursive: true });
  const outputFile = path.join(artifactDir, 'unit-tests.json');
  await rm(outputFile, { force: true });
  const result = await runCommand(
    './node_modules/.bin/vitest',
    ['run', '--reporter=json', `--outputFile=${outputFile}`],
    workspace,
    180_000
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
  const numFailed =
    typeof parsed?.numFailedTests === 'number'
      ? parsed.numFailedTests
      : typeof parsed?.numFailed === 'number'
        ? parsed.numFailed
        : null;
  const success = result.exitCode === 0 && (numFailed === null || numFailed === 0);
  return {
    success,
    summary: {
      exitCode: result.exitCode,
      timedOut: result.timedOut,
      durationMs: result.durationMs,
      numPassedTests: parsed?.numPassedTests ?? null,
      numFailedTests: numFailed,
      outputFile: 'unit-tests.json',
    },
    reportPath: outputFile,
  };
}
