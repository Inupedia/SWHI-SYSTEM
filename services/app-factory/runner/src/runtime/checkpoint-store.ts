import { copyFile, mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import type { ArtifactRef, StageResult, UsageSummary } from '../types.js';
import type { ExecutionMode, WorkerRole } from '../orchestration.js';
import type { EngineeringTask } from '../orchestration/task-graph.js';
import type { IntegrationReceipt, WorkerArtifactBundle } from '../orchestration/worker-executor.js';
import type { StructuredFailedCheck } from '../context/ledger.js';
import type { FrozenModelPolicySnapshot } from './model-router.js';
import type { ResourceBudgetSnapshot } from './resource-budget.js';
import type { SerializedProgressMonitor } from '../progress.js';
import { exists, hashFile } from '../workspace.js';
import { CorruptedCheckpointError } from './error-classifier.js';

export const CHECKPOINT_SCHEMA_VERSION = 2;

const UsageSummarySchema = z.object({
  modelCalls: z.number().int().min(0),
  inputTokens: z.number().int().min(0),
  outputTokens: z.number().int().min(0),
  totalTokens: z.number().int().min(0),
  subagents: z.number().int().min(0),
});

const EngineeringTaskSchema = z.object({
  id: z.string().min(1),
  role: z.string().min(1),
  dependencies: z.array(z.string()),
  status: z.enum(['pending', 'ready', 'running', 'succeeded', 'failed', 'blocked', 'interrupted', 'invalidated']),
  inputArtifacts: z.array(z.any()).default([]),
  outputArtifacts: z.array(z.any()).default([]),
  ownedPaths: z.array(z.string()).default([]),
  acceptanceRefs: z.array(z.string()).default([]),
  sessionId: z.string().optional(),
  attempt: z.number().int().min(0).default(0),
  lastError: z.string().optional(),
  retryableFailure: z.boolean().optional(),
  maxAttempts: z.number().int().min(0).optional(),
});

const IntegrationConflictSchema = z.object({
  relativePath: z.string().min(1),
  roles: z.array(z.string()),
  frozenPaths: z.record(z.string(), z.string()),
  existingInMain: z.boolean(),
});

const IntegrationReceiptSchema = z.object({
  taskId: z.string().min(1),
  role: z.string().min(1),
  inputArtifactSha256: z.string().min(1),
  status: z.enum(['applied', 'partially_applied', 'conflicted', 'resolved']).default('applied'),
  appliedFiles: z.array(z.string()).default([]),
  unresolvedConflicts: z.array(IntegrationConflictSchema).default([]),
  resolvedConflicts: z.array(z.string()).default([]),
  workspaceSha256: z.string().default(''),
  appliedAt: z.string().default(''),
});

export const JobCheckpointSchema = z.object({
  schemaVersion: z.number().int().min(1).max(CHECKPOINT_SCHEMA_VERSION).default(1),
  leaseEpoch: z.number().int().min(0).default(0),
  jobId: z.string().min(1),
  stage: z.enum(['design', 'build', 'ship']),
  ledger: z
    .object({
      mode: z.enum(['direct', 'standard', 'coordinator']),
      changedFiles: z.array(z.string()).default([]),
    })
    .passthrough()
    .optional(),
  tasks: z.array(EngineeringTaskSchema).optional(),
  modelPolicy: z.any().optional(),
  resourceBudget: z.any().optional(),
  progressMonitors: z.record(z.string(), z.any()).optional(),
  workerBundles: z.record(z.string(), z.any()).optional(),
  integrationReceipts: z.record(z.string(), IntegrationReceiptSchema).optional(),
  failedChecks: z.array(z.any()).optional(),
  escalated: z.boolean().optional(),
  softLimitReported: z.boolean().optional(),
  occurrences: z.array(z.tuple([z.string(), z.number()])).optional(),
  completedStages: z.array(z.string()).optional(),
  workspacePath: z.string().optional(),
  requirementSha256: z.string().min(1),
  templateSha256: z.string().min(1),
  stages: z.array(z.any()).default([]),
  usage: UsageSummarySchema,
  designSessionId: z.string().nullable().default(null),
  buildSessionId: z.string().nullable().default(null),
  sessionIds: z
    .object({
      design: z.string().nullable().optional(),
      build: z.string().nullable().optional(),
    })
    .optional(),
  passedGates: z.array(z.string()).optional(),
  unresolvedFindings: z.array(z.string()).optional(),
  buildDirty: z.boolean().optional(),
  frozenCriteriaSha256: z.string().nullable().default(null),
  designDraftCriteriaSha256: z.string().nullable().default(null),
  skills: z.array(z.string()).default([]),
  artifacts: z.array(z.any()).default([]),
  updatedAt: z.string().optional(),
});

export interface JobCheckpointData {
  schemaVersion?: number;
  leaseEpoch?: number;
  jobId: string;
  stage: 'design' | 'build' | 'ship';
  ledger?: { mode: ExecutionMode; changedFiles: string[]; [key: string]: unknown };
  tasks?: EngineeringTask[];
  modelPolicy?: FrozenModelPolicySnapshot;
  resourceBudget?: ResourceBudgetSnapshot;
  progressMonitors?: Record<string, SerializedProgressMonitor>;
  workerBundles?: Partial<Record<WorkerRole, WorkerArtifactBundle>>;
  integrationReceipts?: Record<string, IntegrationReceipt>;
  failedChecks?: StructuredFailedCheck[];
  escalated?: boolean;
  softLimitReported?: boolean;
  occurrences?: [string, number][];
  completedStages?: string[];
  workspacePath?: string;
  requirementSha256: string;
  templateSha256: string;
  stages: StageResult[];
  usage: UsageSummary;
  designSessionId: string | null;
  buildSessionId: string | null;
  sessionIds?: { design?: string | null; build?: string | null };
  passedGates?: string[];
  unresolvedFindings?: string[];
  buildDirty?: boolean;
  frozenCriteriaSha256: string | null;
  designDraftCriteriaSha256: string | null;
  skills: string[];
  artifacts: ArtifactRef[];
  updatedAt?: string;
}

export class CheckpointStore {
  readonly filePath: string;

  constructor(artifactRoot: string, jobId: string) {
    this.filePath = path.join(artifactRoot, 'checkpoints', `${jobId}.json`);
  }

  private async preserveCorruptedDiagnostic(): Promise<string | undefined> {
    try {
      const diagPath = `${this.filePath}.corrupted.${Date.now()}.json`;
      await copyFile(this.filePath, diagPath);
      return diagPath;
    } catch {
      return undefined;
    }
  }

  async save(data: JobCheckpointData): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const nextEpoch = Math.max(0, Math.floor(data.leaseEpoch ?? 0));
    if (await exists(this.filePath)) {
      try {
        const raw = JSON.parse(await readFile(this.filePath, 'utf8')) as { leaseEpoch?: unknown };
        const existingEpoch = typeof raw?.leaseEpoch === 'number' && Number.isFinite(raw.leaseEpoch) ? raw.leaseEpoch : 0;
        if (nextEpoch < existingEpoch) {
          throw new Error(
            `拒绝写入过期的检查点：当前租约代次 (${nextEpoch}) 小于磁盘检查点代次 (${existingEpoch})`
          );
        }
      } catch (error) {
        if (error instanceof Error && error.message.startsWith('拒绝写入过期的检查点')) {
          throw error;
        }
        // Ignore unparseable prior file when overwriting with a valid new checkpoint.
      }
    }
    const payload: JobCheckpointData = {
      ...data,
      schemaVersion: CHECKPOINT_SCHEMA_VERSION,
      leaseEpoch: nextEpoch,
    };
    const tmp = `${this.filePath}.tmp`;
    await writeFile(tmp, JSON.stringify(payload));
    await rename(tmp, this.filePath);
  }

  async load(expected: {
    jobId: string;
    requirementSha256: string;
    templateSha256: string;
    workspacePath: string;
    artifactDir?: string;
    leaseEpoch?: number;
  }): Promise<JobCheckpointData | null> {
    if (!(await exists(this.filePath))) return null;

    let rawJson: unknown;
    try {
      rawJson = JSON.parse(await readFile(this.filePath, 'utf8'));
    } catch (error) {
      const diag = await this.preserveCorruptedDiagnostic();
      throw new CorruptedCheckpointError(
        `任务检查点 JSON 已损坏，无法恢复（已保留诊断副本）：${error instanceof Error ? error.message.slice(0, 160) : 'parse error'}`,
        diag
      );
    }

    const parsed = JobCheckpointSchema.safeParse(rawJson);
    if (!parsed.success) {
      const diag = await this.preserveCorruptedDiagnostic();
      const firstIssue = parsed.error.issues[0];
      const issuePath = firstIssue?.path?.join('.') || 'root';
      throw new CorruptedCheckpointError(
        `任务检查点数据结构校验失败（${issuePath}: ${firstIssue?.message ?? 'invalid'}），已保留诊断副本`,
        diag
      );
    }

    const checkpoint = parsed.data as unknown as JobCheckpointData;
    checkpoint.schemaVersion = CHECKPOINT_SCHEMA_VERSION;

    if (
      checkpoint.jobId !== expected.jobId ||
      checkpoint.requirementSha256 !== expected.requirementSha256 ||
      checkpoint.templateSha256 !== expected.templateSha256 ||
      !(await exists(expected.workspacePath))
    ) {
      throw new Error('任务检查点与当前工作区或工程模板不匹配');
    }

    if (
      checkpoint.workspacePath &&
      path.resolve(checkpoint.workspacePath) !== path.resolve(expected.workspacePath)
    ) {
      throw new Error('任务检查点绑定的工作区路径与当前工作区不一致');
    }

    if (
      expected.leaseEpoch !== undefined &&
      checkpoint.leaseEpoch !== undefined &&
      expected.leaseEpoch < checkpoint.leaseEpoch
    ) {
      throw new Error(
        `当前 Runner 租约代次 (${expected.leaseEpoch}) 落后于检查点代次 (${checkpoint.leaseEpoch})，拒绝恢复`
      );
    }

    if (expected.artifactDir && checkpoint.frozenCriteriaSha256) {
      const criteriaPath = path.join(expected.artifactDir, 'design', 'frozen-acceptance-criteria.json');
      const actualHash = await hashFile(criteriaPath).catch(() => '');
      if (actualHash !== checkpoint.frozenCriteriaSha256) {
        const diag = await this.preserveCorruptedDiagnostic();
        throw new CorruptedCheckpointError(
          '检查点记录的冻结验收标准制品缺失或摘要不匹配，已阻止恢复',
          diag
        );
      }
    }

    return checkpoint;
  }
}
