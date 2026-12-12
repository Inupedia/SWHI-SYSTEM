import { copyFile, lstat, mkdir, readdir, readFile } from 'node:fs/promises';
import path from 'node:path';
import { hashFile } from '../workspace.js';

export interface WorkerProducedFile {
  relativePath: string;
  sha256: string;
  size: number;
}

export interface WorkerArtifactBundle {
  role: string;
  taskId: string;
  ownedPaths: string[];
  files: WorkerProducedFile[];
  summary: string;
  workspaceDir: string;
  sessionId?: string;
  producedAt: string;
}

export interface IntegrationConflict {
  relativePath: string;
  roles: string[];
}

export interface IntegrationResult {
  appliedFiles: string[];
  conflicts: IntegrationConflict[];
  skippedOutOfScope: string[];
}

function normalizeRel(filePath: string): string {
  return filePath.split(path.sep).join('/').replace(/^\/+/, '');
}

export function isPathOwned(relativePath: string, ownedPaths: string[]): boolean {
  const normalized = normalizeRel(relativePath);
  if (!normalized || normalized.startsWith('..') || normalized.includes('/../')) return false;
  return ownedPaths.some((owned) => {
    const clean = normalizeRel(owned).replace(/\/+$/, '');
    return normalized === clean || normalized.startsWith(`${clean}/`);
  });
}

/**
 * Collects real source/test files written by a worker inside its ownedPaths,
 * rejecting symlinks and out-of-scope paths.
 */
export async function collectWorkerArtifacts(options: {
  role: string;
  taskId: string;
  ownedPaths: string[];
  workspaceDir: string;
  sessionId?: string;
  fallbackSummary?: string;
}): Promise<WorkerArtifactBundle> {
  const files: WorkerProducedFile[] = [];

  async function walk(relDir: string): Promise<void> {
    const fullDir = relDir ? path.join(options.workspaceDir, relDir) : options.workspaceDir;
    const entries = await readdir(fullDir, { withFileTypes: true }).catch(() => []);
    for (const entry of entries) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue;
      const rel = relDir ? `${relDir}/${entry.name}` : entry.name;
      const abs = path.join(options.workspaceDir, rel);
      const info = await lstat(abs).catch(() => null);
      if (!info || info.isSymbolicLink()) continue;
      if (info.isDirectory()) {
        await walk(rel);
      } else if (info.isFile() && isPathOwned(rel, options.ownedPaths)) {
        files.push({
          relativePath: normalizeRel(rel),
          sha256: await hashFile(abs),
          size: info.size,
        });
      }
    }
  }

  await walk('');
  files.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  let summary = '';
  const summaryPath = path.join(options.workspaceDir, '.factory', 'worker-summary.json');
  const rawSummary = await readFile(summaryPath, 'utf8').catch(() => '');
  if (rawSummary) {
    try {
      const parsed = JSON.parse(rawSummary) as { summary?: unknown };
      if (typeof parsed.summary === 'string') summary = parsed.summary.trim().slice(0, 1200);
    } catch {
      // fall through to fallbackSummary
    }
  }
  if (!summary && options.fallbackSummary) {
    summary = options.fallbackSummary.trim().slice(0, 1200);
  }

  return {
    role: options.role,
    taskId: options.taskId,
    ownedPaths: [...options.ownedPaths],
    files,
    summary,
    workspaceDir: options.workspaceDir,
    sessionId: options.sessionId,
    producedAt: new Date().toISOString(),
  };
}

/**
 * Integrates non-conflicting worker-produced files into the main workspace.
 * Files touched by multiple workers are recorded as explicit conflicts for
 * the Integrator session to resolve instead of silently overwriting.
 */
export async function integrateWorkerArtifacts(
  mainWorkspace: string,
  bundles: WorkerArtifactBundle[]
): Promise<IntegrationResult> {
  const fileOwners = new Map<string, WorkerArtifactBundle[]>();
  const skippedOutOfScope: string[] = [];

  for (const bundle of bundles) {
    for (const file of bundle.files) {
      if (!isPathOwned(file.relativePath, bundle.ownedPaths)) {
        skippedOutOfScope.push(`${bundle.role}:${file.relativePath}`);
        continue;
      }
      const list = fileOwners.get(file.relativePath) ?? [];
      list.push(bundle);
      fileOwners.set(file.relativePath, list);
    }
  }

  const appliedFiles: string[] = [];
  const conflicts: IntegrationConflict[] = [];

  for (const [relativePath, owners] of fileOwners.entries()) {
    if (owners.length > 1) {
      conflicts.push({ relativePath, roles: owners.map((b) => b.role) });
      continue;
    }
    const owner = owners[0]!;
    const source = path.join(owner.workspaceDir, relativePath);
    const target = path.join(mainWorkspace, relativePath);
    const relCheck = path.relative(mainWorkspace, target);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      skippedOutOfScope.push(`${owner.role}:${relativePath}`);
      continue;
    }
    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(source, target);
    appliedFiles.push(relativePath);
  }

  appliedFiles.sort();
  conflicts.sort((a, b) => a.relativePath.localeCompare(b.relativePath));
  return { appliedFiles, conflicts, skippedOutOfScope };
}
