import { mkdir, rename, writeFile } from 'node:fs/promises';
import path from 'node:path';
import type { ArtifactRef, StageResult, UsageSummary } from '../types.js';
import type { ExecutionMode, WorkerRole } from '../orchestration.js';
import type { EngineeringTask } from '../orchestration/task-graph.js';
import type { IntegrationReceipt, WorkerArtifactBundle } from '../orchestration/worker-executor.js';
import type { StructuredFailedCheck } from '../context/ledger.js';
import type { FrozenModelPolicySnapshot } from './model-router.js';
import type { ResourceBudgetSnapshot } from './resource-budget.js';
import type { SerializedProgressMonitor } from '../progress.js';
import { exists, readJson } from '../workspace.js';

export interface JobCheckpointData {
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

  async save(data: JobCheckpointData): Promise<void> {
    await mkdir(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.tmp`;
    await writeFile(tmp, JSON.stringify(data));
    await rename(tmp, this.filePath);
  }

  async load(expected: {
    jobId: string;
    requirementSha256: string;
    templateSha256: string;
    workspacePath: string;
  }): Promise<JobCheckpointData | null> {
    if (!(await exists(this.filePath))) return null;
    const checkpoint = await readJson<JobCheckpointData>(this.filePath);
    if (
      !checkpoint ||
      checkpoint.jobId !== expected.jobId ||
      checkpoint.requirementSha256 !== expected.requirementSha256 ||
      checkpoint.templateSha256 !== expected.templateSha256 ||
      !(await exists(expected.workspacePath))
    ) {
      throw new Error('任务检查点与当前工作区或工程模板不匹配');
    }
    return checkpoint;
  }
}
