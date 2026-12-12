import { JobIdSchema, type JobStage } from '@swhi/app-factory-contracts';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import { buildBudget, FactoryDomainError } from '../domain/creations.js';
import { appendJobEvent } from './events.js';

export async function resumeJob(pool: Pool, config: AppFactoryConfig, owner: string, rawId: string) {
  const id = JobIdSchema.safeParse(rawId);
  if (!id.success) throw new FactoryDomainError(404, 'JOB_NOT_FOUND', '未找到该任务');
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows: [job] } = await client.query<{ status: string; stage: JobStage; resumable: boolean }>(
      `SELECT j.status, j.stage,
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
      await client.query(
        `UPDATE factory_jobs SET status = 'queued', budget = $2::jsonb, error = NULL,
           lease_epoch = GREATEST(1, LEAST(lease_epoch, 1)),
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = NULL, cancel_requested_at = NULL, updated_at = now()
         WHERE id = $1`,
        [id.data, JSON.stringify(buildBudget(config))]
      );
      await appendJobEvent(client, id.data, { type: 'job.queued', stage: job.stage, message: '已请求从检查点继续任务' });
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
