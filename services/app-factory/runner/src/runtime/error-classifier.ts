import { AgentAbortedError, ProviderAuthError, ProviderUnavailableError } from '../dsh.js';
import { NoProgressError } from '../progress.js';
import { EmptyWorkerArtifactsError, WorkerArtifactIntegrityError } from '../orchestration/worker-executor.js';

export class ModelMigrationRequiredError extends Error {
  readonly code = 'model_migration_required';
  constructor(message: string) {
    super(message);
    this.name = 'ModelMigrationRequiredError';
  }
}

export class CorruptedCheckpointError extends Error {
  readonly code = 'corrupted_checkpoint';
  readonly diagnosticPath?: string;
  constructor(message: string, diagnosticPath?: string) {
    super(message);
    this.name = 'CorruptedCheckpointError';
    this.diagnosticPath = diagnosticPath;
  }
}

export class WorkerSecurityError extends Error {
  readonly code = 'workspace_violation';
  constructor(message: string) {
    super(message);
    this.name = 'WorkerSecurityError';
  }
}

export type WorkerErrorTaskStatus = 'interrupted' | 'blocked' | 'failed';
export type JobErrorOutcomeStatus = 'blocked' | 'failed' | 'cancelled';

export interface ClassifiedExecutionError {
  code: string;
  message: string;
  jobStatus: JobErrorOutcomeStatus;
  retryable: boolean;
  workerTaskStatus: WorkerErrorTaskStatus;
  workerRetryable: boolean;
  maxWorkerRetries: number;
}

const TRANSIENT_NETWORK_PATTERN =
  /ECONNRESET|ECONNREFUSED|ETIMEDOUT|EAI_AGAIN|ENOTFOUND|EPIPE|socket hang up|fetch failed|network timeout|temporarily unavailable|502|503|504|429/i;

export function isTransientNetworkError(error: unknown): boolean {
  if (error instanceof ProviderUnavailableError) return true;
  const message = error instanceof Error ? `${error.name}: ${error.message}` : String(error ?? '');
  return TRANSIENT_NETWORK_PATTERN.test(message);
}

/**
 * Single authoritative error classifier shared by both Worker task execution
 * and Job-level completion handling. Ensures Worker task state and Job recovery
 * status never contradict each other on resume.
 */
export function classifyExecutionError(
  error: unknown,
  context?: {
    aborted?: boolean;
    abortReason?: unknown;
    cancelled?: boolean;
    budget?: { code: string; message: string } | null;
  }
): ClassifiedExecutionError {
  const rawMessage = error instanceof Error ? error.message.slice(0, 600) : String(error ?? 'Runner 执行失败').slice(0, 600);
  const aborted = Boolean(context?.aborted || error instanceof AgentAbortedError);
  const budget = context?.budget ?? null;

  if (context?.cancelled || context?.abortReason === 'cancelled' || budget?.code === 'cancelled') {
    return {
      code: 'cancelled',
      message: budget?.message ?? '任务已取消',
      jobStatus: 'cancelled',
      retryable: false,
      workerTaskStatus: 'interrupted',
      workerRetryable: false,
      maxWorkerRetries: 0,
    };
  }

  if (budget?.code === 'budget_exhausted' || context?.abortReason === 'budget_exhausted') {
    return {
      code: 'budget_exhausted',
      message: budget?.message ?? '模型调用或 Token 预算已耗尽',
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'blocked',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (budget?.code === 'deadline_exceeded' || context?.abortReason === 'deadline_exceeded') {
    return {
      code: 'deadline_exceeded',
      message: budget?.message ?? '任务超过截止时间，已停止模型调用',
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'interrupted',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (aborted) {
    const code = budget?.code ?? String(context?.abortReason ?? 'runner_lost');
    return {
      code,
      message: budget?.message ?? (code === 'runner_lost' ? 'Runner 已中断，任务可从检查点继续' : rawMessage),
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'interrupted',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (error instanceof ModelMigrationRequiredError) {
    return {
      code: 'model_migration_required',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'blocked',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (error instanceof CorruptedCheckpointError) {
    return {
      code: 'corrupted_checkpoint',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: false,
      workerTaskStatus: 'blocked',
      workerRetryable: false,
      maxWorkerRetries: 0,
    };
  }

  if (error instanceof ProviderAuthError) {
    return {
      code: 'provider_auth_failed',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'blocked',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (isTransientNetworkError(error)) {
    return {
      code: 'provider_unavailable',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'interrupted',
      workerRetryable: true,
      maxWorkerRetries: 0,
    };
  }

  if (error instanceof EmptyWorkerArtifactsError) {
    return {
      code: 'artifact_missing',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'failed',
      workerRetryable: true,
      maxWorkerRetries: 2,
    };
  }

  if (error instanceof WorkerSecurityError || error instanceof WorkerArtifactIntegrityError) {
    return {
      code: 'workspace_violation',
      message: rawMessage,
      jobStatus: 'failed',
      retryable: false,
      workerTaskStatus: 'failed',
      workerRetryable: false,
      maxWorkerRetries: 0,
    };
  }

  if (error instanceof NoProgressError) {
    return {
      code: 'no_progress',
      message: rawMessage,
      jobStatus: 'blocked',
      retryable: true,
      workerTaskStatus: 'failed',
      workerRetryable: false,
      maxWorkerRetries: 0,
    };
  }

  return {
    code: 'internal',
    message: rawMessage || 'Runner 执行失败',
    jobStatus: 'failed',
    retryable: false,
    workerTaskStatus: 'failed',
    workerRetryable: false,
    maxWorkerRetries: 0,
  };
}
