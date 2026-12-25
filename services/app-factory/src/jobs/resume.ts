import {
  computeTokenSafeThreshold,
  estimateObservedCallTokens,
  HARD_CAP_MODEL_CALLS,
  HARD_CAP_TOKENS,
  JobIdSchema,
  type ApprovedAdditionalBudget,
  type BudgetPolicy,
  type JobBudget,
  type JobStage,
  type ResumeJobRequest,
} from '@swhi/app-factory-contracts';
import type { AiInternalClient } from '@swhi/service-kit';
import type { Pool } from 'pg';
import { fetchEffectiveFactoryBudgetPolicy } from '../ai/policy-helper.js';
import type { AppFactoryConfig } from '../config/env.js';
import { buildBudget, FactoryDomainError } from '../domain/creations.js';
import { appendJobEvent } from './events.js';

export type { ApprovedAdditionalBudget };
export type ResumeJobOptions = ResumeJobRequest;

interface ResumableJobRow {
  status: string;
  stage: JobStage;
  resumable: boolean;
  error_code: string | null;
  budget: (Partial<JobBudget> & { allowProviderMigration?: boolean }) | null;
  usage: { modelCalls?: number; totalTokens?: number } | null;
}

/**
 * Computes the unified token safety stop threshold shared with Runner's ResourceBudget.
 */
export function tokenSafeThreshold(
  maxTokens: number,
  usage?: { modelCalls?: number; totalTokens?: number } | null
): number {
  if (maxTokens <= 0) return 0;
  return computeTokenSafeThreshold(maxTokens, {
    maxObservedCallTokens: estimateObservedCallTokens(usage),
    activeSubagents: 0,
  });
}

export function resolveResumedBudget(
  config: AppFactoryConfig,
  usage: { modelCalls?: number; totalTokens?: number } | null,
  errorCode: string | null,
  existingBudget?: (Partial<JobBudget> & { allowProviderMigration?: boolean }) | null,
  options?: ResumeJobOptions,
  policy?: BudgetPolicy | null
): { budget: JobBudget & { allowProviderMigration?: boolean }; toppedUp: boolean } {
  const defaultBudget = buildBudget(config, policy);
  const existingCalls = Math.max(0, Number(existingBudget?.maxModelCalls ?? 0) || 0);
  const existingTokens = Math.max(0, Number(existingBudget?.maxTokens ?? 0) || 0);
  const existingSubagents = Math.max(0, Number(existingBudget?.maxSubagents ?? 0) || 0);

  // Preserve any previously approved budget top-ups across transient resumes
  // (runner_lost, provider_unavailable, deadline_exceeded, no_progress).
  // If config disables a cap (0), keep 0 (unlimited); otherwise take the higher limit.
  const next: JobBudget & { allowProviderMigration?: boolean } = {
    ...defaultBudget,
    maxModelCalls:
      defaultBudget.maxModelCalls === 0
        ? 0
        : Math.max(defaultBudget.maxModelCalls, existingCalls),
    maxTokens:
      defaultBudget.maxTokens === 0
        ? 0
        : Math.max(defaultBudget.maxTokens, existingTokens),
    maxSubagents: Math.max(defaultBudget.maxSubagents, existingSubagents),
    ...(options?.allowProviderMigration || existingBudget?.allowProviderMigration
      ? { allowProviderMigration: true }
      : {}),
  };

  const usedCalls = Math.max(0, Number(usage?.modelCalls ?? 0) || 0);
  const usedTokens = Math.max(0, Number(usage?.totalTokens ?? 0) || 0);
  const addCalls = Math.max(0, Math.floor(Number(options?.approvedAdditionalBudget?.modelCalls ?? 0) || 0));
  const addTokens = Math.max(0, Math.floor(Number(options?.approvedAdditionalBudget?.tokens ?? 0) || 0));
  let toppedUp = false;

  // Apply explicit approved additional budget first (capped by hard ceilings).
  if (next.maxModelCalls > 0 && addCalls > 0) {
    const bumpedCalls = next.maxModelCalls + addCalls;
    if (bumpedCalls > HARD_CAP_MODEL_CALLS) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '请求的追加模型调用配额超过系统硬上限，需要管理员调整配置'
      );
    }
    next.maxModelCalls = bumpedCalls;
    toppedUp = true;
  }

  if (next.maxTokens > 0 && addTokens > 0) {
    const bumpedTokens = next.maxTokens + addTokens;
    if (bumpedTokens > HARD_CAP_TOKENS) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '请求的追加 Token 配额超过系统硬上限，需要管理员调整配置'
      );
    }
    next.maxTokens = bumpedTokens;
    toppedUp = true;
  }

  // Verify remaining headroom against both hard limits AND the unified safety margin
  // so Service and Runner enforce the exact same threshold.
  const callsExhausted = next.maxModelCalls > 0 && usedCalls >= next.maxModelCalls;
  if (callsExhausted) {
    throw new FactoryDomainError(
      409,
      'BUDGET_ADDITIONAL_REQUIRED',
      errorCode === 'budget_exhausted'
        ? '当前任务模型调用次数已达配额上限，请明确授权追加预算（approvedAdditionalBudget.modelCalls）后再继续'
        : '当前任务累计模型调用次数已达配额上限，请先提高配额后再继续任务'
    );
  }

  const safeTokenLimit = tokenSafeThreshold(next.maxTokens, usage);
  const tokensExhausted = next.maxTokens > 0 && usedTokens >= safeTokenLimit;
  if (tokensExhausted) {
    throw new FactoryDomainError(
      409,
      'BUDGET_ADDITIONAL_REQUIRED',
      errorCode === 'budget_exhausted'
        ? '当前任务 Token 余量已触发安全停止阈值，请明确授权足够的追加预算（approvedAdditionalBudget.tokens）后再继续'
        : '当前任务累计 Token 用量已达到安全阈值上限，请先提高配额后再继续任务'
    );
  }

  return { budget: next, toppedUp };
}

export async function resumeJob(
  pool: Pool,
  config: AppFactoryConfig,
  owner: string,
  rawId: string,
  options?: ResumeJobOptions,
  aiClient?: AiInternalClient
) {
  const id = JobIdSchema.safeParse(rawId);
  if (!id.success) throw new FactoryDomainError(404, 'JOB_NOT_FOUND', '未找到该任务');
  const { policy } = await fetchEffectiveFactoryBudgetPolicy(aiClient, config);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [job] } = await client.query<ResumableJobRow>(
      `SELECT j.status, j.stage, j.budget, j.usage, j.error->>'code' AS error_code,
              (COALESCE(j.error->>'retryable', 'false') = 'true'
               OR j.error->>'code' IN ('budget_exhausted', 'deadline_exceeded', 'runner_lost', 'model_migration_required')) AS resumable
       FROM factory_jobs j JOIN factory_creations c ON c.latest_job_id = j.id
       WHERE j.id = $1 AND j.owner_user_id = $2 AND c.state = 'active'
       FOR UPDATE OF c, j`,
      [id.data, owner]
    );
    if (!job) throw new FactoryDomainError(404, 'JOB_NOT_FOUND', '未找到可继续的最新任务');
    if (job.status !== 'queued' && job.status !== 'running') {
      if (job.status !== 'blocked' || !job.resumable) {
        throw new FactoryDomainError(409, 'JOB_NOT_RESUMABLE', '该任务当前无法继续');
      }
      const { budget, toppedUp } = resolveResumedBudget(
        config,
        job.usage,
        job.error_code,
        job.budget,
        options,
        policy
      );
      await client.query(
        `UPDATE factory_jobs SET status = 'queued', budget = $2::jsonb, error = NULL,
           lease_epoch = GREATEST(1, lease_epoch),
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = NULL, cancel_requested_at = NULL, updated_at = now()
         WHERE id = $1`,
        [id.data, JSON.stringify(budget)]
      );
      const message = toppedUp
        ? '已按授权追加可用预算并请求从检查点继续任务'
        : options?.allowProviderMigration
          ? '已授权跨模型迁移并请求从检查点继续任务'
          : '已请求从检查点继续任务';
      await appendJobEvent(client, id.data, {
        type: 'job.queued',
        stage: job.stage,
        message,
      });
    }
    await client.query('COMMIT');
    return { jobId: id.data };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
