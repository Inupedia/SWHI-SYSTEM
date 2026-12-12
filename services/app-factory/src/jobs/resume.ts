import { JobIdSchema, type JobBudget, type JobStage } from '@swhi/app-factory-contracts';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import { buildBudget, FactoryDomainError } from '../domain/creations.js';
import { appendJobEvent } from './events.js';

const HARD_CAP_MODEL_CALLS = 10_000;
const HARD_CAP_TOKENS = 500_000_000;

interface ResumableJobRow {
  status: string;
  stage: JobStage;
  resumable: boolean;
  error_code: string | null;
  usage: { modelCalls?: number; totalTokens?: number } | null;
}

export function resolveResumedBudget(
  config: AppFactoryConfig,
  usage: { modelCalls?: number; totalTokens?: number } | null,
  errorCode: string | null
): { budget: JobBudget; toppedUp: boolean } {
  const next = buildBudget(config);
  const usedCalls = Math.max(0, Number(usage?.modelCalls ?? 0) || 0);
  const usedTokens = Math.max(0, Number(usage?.totalTokens ?? 0) || 0);
  let toppedUp = false;

  if (next.maxModelCalls > 0 && next.maxModelCalls <= usedCalls) {
    if (errorCode !== 'budget_exhausted' || config.maxModelCalls <= 0) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '当前任务累计模型调用次数已达配额上限，请先提高配额后再继续任务'
      );
    }
    const bumpedCalls = usedCalls + config.maxModelCalls;
    if (bumpedCalls > HARD_CAP_MODEL_CALLS) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '当前任务已达到模型调用硬上限，需要管理员调整配置后再继续'
      );
    }
    next.maxModelCalls = bumpedCalls;
    toppedUp = true;
  }

  if (next.maxTokens > 0 && next.maxTokens <= usedTokens) {
    if (errorCode !== 'budget_exhausted' || config.maxTokens <= 0) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '当前任务累计 Token 用量已达配额上限，请先提高配额后再继续任务'
      );
    }
    const bumpedTokens = usedTokens + config.maxTokens;
    if (bumpedTokens > HARD_CAP_TOKENS) {
      throw new FactoryDomainError(
        409,
        'BUDGET_ADDITIONAL_REQUIRED',
        '当前任务已达到 Token 硬上限，需要管理员调整配置后再继续'
      );
    }
    next.maxTokens = bumpedTokens;
    toppedUp = true;
  }

  return { budget: next, toppedUp };
}

export async function resumeJob(pool: Pool, config: AppFactoryConfig, owner: string, rawId: string) {
  const id = JobIdSchema.safeParse(rawId);
  if (!id.success) throw new FactoryDomainError(404, 'JOB_NOT_FOUND', '未找到该任务');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [job] } = await client.query<ResumableJobRow>(
      `SELECT j.status, j.stage, j.usage, j.error->>'code' AS error_code,
              (COALESCE(j.error->>'retryable', 'false') = 'true'
               OR j.error->>'code' IN ('budget_exhausted', 'deadline_exceeded', 'runner_lost')) AS resumable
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
      const { budget, toppedUp } = resolveResumedBudget(config, job.usage, job.error_code);
      await client.query(
        `UPDATE factory_jobs SET status = 'queued', budget = $2::jsonb, error = NULL,
           lease_epoch = GREATEST(1, LEAST(lease_epoch, 1)),
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = NULL, cancel_requested_at = NULL, updated_at = now()
         WHERE id = $1`,
        [id.data, JSON.stringify(budget)]
      );
      await appendJobEvent(client, id.data, {
        type: 'job.queued',
        stage: job.stage,
        message: toppedUp ? '已追加可用预算并请求从检查点继续任务' : '已请求从检查点继续任务',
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
