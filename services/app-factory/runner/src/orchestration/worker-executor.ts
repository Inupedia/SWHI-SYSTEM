import { createHash } from 'node:crypto';
import { copyFile, lstat, mkdir, readdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import { hashFile } from '../workspace.js';

export class EmptyWorkerArtifactsError extends Error {
  constructor(role: string, ownedPaths: string[]) {
    super(`Worker "${role}" 未在授权目录 (${ownedPaths.join(', ')}) 内产出任何有效文件`);
    this.name = 'EmptyWorkerArtifactsError';
  }
}

export class WorkerArtifactIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'WorkerArtifactIntegrityError';
  }
}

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
  bundleSha256: string;
  frozenDir: string;
  summary: string;
  workspaceDir: string;
  sessionId?: string;
  producedAt: string;
}

export interface IntegrationConflict {
  relativePath: string;
  roles: string[];
  frozenPaths: Record<string, string>;
  existingInMain: boolean;
}

export type IntegrationReceiptStatus = 'applied' | 'partially_applied' | 'conflicted' | 'resolved';

export interface IntegrationReceipt {
  taskId: string;
  role: string;
  inputArtifactSha256: string;
  status: IntegrationReceiptStatus;
  appliedFiles: string[];
  unresolvedConflicts: IntegrationConflict[];
  resolvedConflicts: string[];
  workspaceSha256: string;
  appliedAt: string;
}

export interface IntegrationResult {
  appliedFiles: string[];
  skippedAlreadyIntegrated: string[];
  conflicts: IntegrationConflict[];
  skippedOutOfScope: string[];
  receipts: IntegrationReceipt[];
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

async function assertNoSymlinkComponents(rootDir: string, relativePath: string): Promise<void> {
  const segments = normalizeRel(relativePath).split('/').filter(Boolean);
  let cursor = path.resolve(rootDir);
  for (const segment of segments) {
    cursor = path.join(cursor, segment);
    const info = await lstat(cursor).catch(() => null);
    if (!info) break;
    if (info.isSymbolicLink()) {
      throw new WorkerArtifactIntegrityError(`目标路径包含符号链接，拒绝写入：${relativePath}`);
    }
  }
}

function computeBundleDigest(role: string, files: WorkerProducedFile[]): string {
  const hash = createHash('sha256');
  hash.update(role);
  for (const file of files) {
    hash.update(`:${file.relativePath}:${file.sha256}:${file.size}`);
  }
  return hash.digest('hex');
}

function mergeConflicts(
  primary: IntegrationConflict[],
  carried: IntegrationConflict[]
): IntegrationConflict[] {
  const byPath = new Map<string, IntegrationConflict>();
  for (const conflict of [...carried, ...primary]) {
    const existing = byPath.get(conflict.relativePath);
    if (!existing) {
      byPath.set(conflict.relativePath, {
        relativePath: conflict.relativePath,
        roles: [...conflict.roles].sort(),
        frozenPaths: { ...conflict.frozenPaths },
        existingInMain: conflict.existingInMain,
      });
    } else {
      byPath.set(conflict.relativePath, {
        relativePath: conflict.relativePath,
        roles: [...new Set([...existing.roles, ...conflict.roles])].sort(),
        frozenPaths: { ...existing.frozenPaths, ...conflict.frozenPaths },
        existingInMain: existing.existingInMain || conflict.existingInMain,
      });
    }
  }
  return [...byPath.values()].sort((a, b) => a.relativePath.localeCompare(b.relativePath));
}

/**
 * Step 1: Collects real source/test files written by a worker inside its ownedPaths,
 * rejects empty outputs and symlinks, and copies them into an immutable frozen store
 * directory so subsequent integration never reads from the mutable worker workspace.
 */
export async function collectAndFreezeWorkerArtifacts(options: {
  role: string;
  taskId: string;
  ownedPaths: string[];
  workspaceDir: string;
  frozenStoreDir: string;
  sessionId?: string;
  fallbackSummary?: string;
}): Promise<WorkerArtifactBundle> {
  const candidates: Array<{ relativePath: string; sourcePath: string; size: number }> = [];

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
        candidates.push({
          relativePath: normalizeRel(rel),
          sourcePath: abs,
          size: info.size,
        });
      }
    }
  }

  await walk('');
  candidates.sort((a, b) => a.relativePath.localeCompare(b.relativePath));

  if (candidates.length === 0) {
    throw new EmptyWorkerArtifactsError(options.role, options.ownedPaths);
  }

  const frozenDir = path.resolve(options.frozenStoreDir);
  await rm(frozenDir, { recursive: true, force: true });
  await mkdir(frozenDir, { recursive: true });

  const files: WorkerProducedFile[] = [];
  for (const item of candidates) {
    const frozenTarget = path.join(frozenDir, item.relativePath);
    const relCheck = path.relative(frozenDir, frozenTarget);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      throw new WorkerArtifactIntegrityError(`非法冻结路径：${item.relativePath}`);
    }
    await mkdir(path.dirname(frozenTarget), { recursive: true });
    await copyFile(item.sourcePath, frozenTarget);
    const sha256 = await hashFile(frozenTarget);
    files.push({
      relativePath: item.relativePath,
      sha256,
      size: item.size,
    });
  }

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
    bundleSha256: computeBundleDigest(options.role, files),
    frozenDir,
    summary,
    workspaceDir: options.workspaceDir,
    sessionId: options.sessionId,
    producedAt: new Date().toISOString(),
  };
}

/**
 * Step 2: Idempotently integrates frozen worker artifacts into the main workspace.
 * - Skips bundles that already have a valid IntegrationReceipt (never overwrites
 *   later Integrator/Build edits during resume), while carrying forward any
 *   unresolvedConflicts recorded on that receipt so conflict context is never lost.
 * - Re-verifies every frozen file's SHA-256 before copying.
 * - Rejects symlinks anywhere along the target path using lstat.
 * - Records transactional IntegrationReceipt status (applied / partially_applied / conflicted).
 */
export async function applyWorkerIntegration(
  mainWorkspace: string,
  bundles: WorkerArtifactBundle[],
  existingReceipts: Record<string, IntegrationReceipt> = {}
): Promise<IntegrationResult> {
  const skippedAlreadyIntegrated: string[] = [];
  const carriedConflicts: IntegrationConflict[] = [];
  const pendingBundles: WorkerArtifactBundle[] = [];

  for (const bundle of bundles) {
    const receipt = existingReceipts[bundle.taskId];
    if (receipt && receipt.inputArtifactSha256 === bundle.bundleSha256) {
      skippedAlreadyIntegrated.push(bundle.taskId);
      if (Array.isArray(receipt.unresolvedConflicts) && receipt.unresolvedConflicts.length > 0) {
        carriedConflicts.push(...receipt.unresolvedConflicts);
      }
      continue;
    }
    pendingBundles.push(bundle);
  }

  const fileOwners = new Map<string, Array<{ bundle: WorkerArtifactBundle; file: WorkerProducedFile }>>();
  const skippedOutOfScope: string[] = [];

  for (const bundle of pendingBundles) {
    for (const file of bundle.files) {
      if (!isPathOwned(file.relativePath, bundle.ownedPaths)) {
        skippedOutOfScope.push(`${bundle.role}:${file.relativePath}`);
        continue;
      }
      const list = fileOwners.get(file.relativePath) ?? [];
      list.push({ bundle, file });
      fileOwners.set(file.relativePath, list);
    }
  }

  const appliedFiles: string[] = [];
  const newConflicts: IntegrationConflict[] = [];
  const appliedByTask = new Map<string, string[]>();
  const conflictsByTask = new Map<string, IntegrationConflict[]>();

  for (const [relativePath, owners] of fileOwners.entries()) {
    const target = path.resolve(mainWorkspace, relativePath);
    const relCheck = path.relative(path.resolve(mainWorkspace), target);
    if (!relCheck || relCheck.startsWith('..') || path.isAbsolute(relCheck)) {
      skippedOutOfScope.push(`${owners[0]!.bundle.role}:${relativePath}`);
      continue;
    }

    await assertNoSymlinkComponents(mainWorkspace, relativePath);

    if (owners.length > 1) {
      const frozenPaths: Record<string, string> = {};
      for (const owner of owners) {
        frozenPaths[owner.bundle.role] = path.join(owner.bundle.frozenDir, relativePath);
      }
      const targetInfo = await lstat(target).catch(() => null);
      const conflict: IntegrationConflict = {
        relativePath,
        roles: owners.map((o) => o.bundle.role).sort(),
        frozenPaths,
        existingInMain: Boolean(targetInfo),
      };
      newConflicts.push(conflict);
      for (const owner of owners) {
        const list = conflictsByTask.get(owner.bundle.taskId) ?? [];
        list.push(conflict);
        conflictsByTask.set(owner.bundle.taskId, list);
      }
      continue;
    }

    const { bundle, file } = owners[0]!;
    const frozenSource = path.join(bundle.frozenDir, relativePath);
    const sourceInfo = await lstat(frozenSource).catch(() => null);
    if (!sourceInfo || !sourceInfo.isFile() || sourceInfo.isSymbolicLink()) {
      throw new WorkerArtifactIntegrityError(`冻结制品缺失或非普通文件：${bundle.role}:${relativePath}`);
    }
    const actualSha = await hashFile(frozenSource);
    if (actualSha !== file.sha256) {
      throw new WorkerArtifactIntegrityError(
        `冻结制品 SHA-256 校验失败（可能已被篡改）：${bundle.role}:${relativePath}`
      );
    }

    const targetInfo = await lstat(target).catch(() => null);
    if (targetInfo) {
      if (targetInfo.isSymbolicLink() || !targetInfo.isFile()) {
        throw new WorkerArtifactIntegrityError(`目标路径不是普通文件或包含符号链接：${relativePath}`);
      }
      const existingSha = await hashFile(target);
      if (existingSha !== file.sha256) {
        const conflict: IntegrationConflict = {
          relativePath,
          roles: [bundle.role],
          frozenPaths: { [bundle.role]: frozenSource },
          existingInMain: true,
        };
        newConflicts.push(conflict);
        const list = conflictsByTask.get(bundle.taskId) ?? [];
        list.push(conflict);
        conflictsByTask.set(bundle.taskId, list);
        continue;
      }
      // Identical content already in place; treat as applied without rewriting.
      appliedFiles.push(relativePath);
      const taskFiles = appliedByTask.get(bundle.taskId) ?? [];
      taskFiles.push(relativePath);
      appliedByTask.set(bundle.taskId, taskFiles);
      continue;
    }

    await mkdir(path.dirname(target), { recursive: true });
    await copyFile(frozenSource, target);
    appliedFiles.push(relativePath);
    const taskFiles = appliedByTask.get(bundle.taskId) ?? [];
    taskFiles.push(relativePath);
    appliedByTask.set(bundle.taskId, taskFiles);
  }

  appliedFiles.sort();
  const conflicts = mergeConflicts(newConflicts, carriedConflicts);

  const receipts: IntegrationReceipt[] = [];
  for (const bundle of pendingBundles) {
    const taskApplied = (appliedByTask.get(bundle.taskId) ?? []).sort();
    const taskConflicts = (conflictsByTask.get(bundle.taskId) ?? []).sort((a, b) =>
      a.relativePath.localeCompare(b.relativePath)
    );
    const wsHash = createHash('sha256');
    for (const rel of taskApplied) {
      const target = path.resolve(mainWorkspace, rel);
      const sha = await hashFile(target).catch(() => '');
      wsHash.update(`${rel}:${sha}:`);
    }
    const status: IntegrationReceiptStatus =
      taskConflicts.length === 0
        ? 'applied'
        : taskApplied.length > 0
          ? 'partially_applied'
          : 'conflicted';
    receipts.push({
      taskId: bundle.taskId,
      role: bundle.role,
      inputArtifactSha256: bundle.bundleSha256,
      status,
      appliedFiles: taskApplied,
      unresolvedConflicts: taskConflicts,
      resolvedConflicts: [],
      workspaceSha256: wsHash.digest('hex'),
      appliedAt: new Date().toISOString(),
    });
  }

  return {
    appliedFiles,
    skippedAlreadyIntegrated,
    conflicts,
    skippedOutOfScope,
    receipts,
  };
}

/**
 * Marks all previously unresolved integration conflicts as resolved once
 * Integrator/Build finishes and passes verification.
 */
export function markIntegrationConflictsResolved(
  receipts: Record<string, IntegrationReceipt>
): Record<string, IntegrationReceipt> {
  const next: Record<string, IntegrationReceipt> = {};
  for (const [taskId, receipt] of Object.entries(receipts)) {
    const unresolved = receipt.unresolvedConflicts ?? [];
    if (unresolved.length > 0 || receipt.status === 'conflicted' || receipt.status === 'partially_applied') {
      next[taskId] = {
        ...receipt,
        status: 'resolved',
        resolvedConflicts: [
          ...new Set([...(receipt.resolvedConflicts ?? []), ...unresolved.map((c) => c.relativePath)]),
        ].sort(),
        unresolvedConflicts: [],
      };
    } else {
      next[taskId] = receipt;
    }
  }
  return next;
}

/**
 * Step 3: Pure, read-only handoff formatter for the Integrator / Build Agent.
 * Never writes or mutates any files on disk. Always surfaces any unresolved
 * conflicts persisted in IntegrationReceipts across restarts.
 */
export function renderIntegrationHandoff(
  bundles: WorkerArtifactBundle[],
  integration: Pick<IntegrationResult, 'appliedFiles' | 'skippedAlreadyIntegrated' | 'conflicts'>,
  receipts: Record<string, IntegrationReceipt>
): string {
  if (bundles.length === 0) return '';
  const persistedConflicts = Object.values(receipts).flatMap((r) => r.unresolvedConflicts ?? []);
  const allConflicts = mergeConflicts(integration.conflicts, persistedConflicts);
  return (
    '\nWorker artifact integration manifest (frozen artifacts applied idempotently; resolve any listed conflicts using their read-only frozenPaths and complete wiring):\n' +
    JSON.stringify({
      appliedFiles: integration.appliedFiles,
      skippedAlreadyIntegrated: integration.skippedAlreadyIntegrated,
      conflicts: allConflicts,
      receipts: Object.values(receipts).map((r) => ({
        taskId: r.taskId,
        role: r.role,
        status: r.status ?? 'applied',
        inputArtifactSha256: r.inputArtifactSha256.slice(0, 12),
        appliedCount: r.appliedFiles.length,
        unresolvedConflictCount: (r.unresolvedConflicts ?? []).length,
        resolvedConflictCount: (r.resolvedConflicts ?? []).length,
        appliedAt: r.appliedAt,
      })),
      summaries: bundles.map((b) => ({
        role: b.role,
        ownedPaths: b.ownedPaths,
        fileCount: b.files.length,
        summary: b.summary,
      })),
    })
  );
}
