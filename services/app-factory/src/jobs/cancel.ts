import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { RunnerClient } from '../runner/client.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { appendJobEvent } from './events.js';

export interface CancelResult {
  jobId: string;
  status: string;
  operationState: 'requested' | 'draining' | 'stopped' | 'timeout';
}

export async function cancelJob(
  pool: Pool,
  config: AppFactoryConfig,
  runner: RunnerClient,
  session: AuthenticatedFactorySession,
  jobId: string
): Promise<CancelResult> {
  const result = await pool.query<{
    id: string;
    owner_user_id: string;
    status: string;
    stage: string;
    cancel_requested_at: Date | null;
  }>(
    'SELECT id, owner_user_id, status, stage, cancel_requested_at FROM factory_jobs WHERE id = $1',
    [jobId]
  );
  const job = result.rows[0];
  if (!job || job.owner_user_id !== session.user.id) {
    throw Object.assign(new Error('未找到该任务'), { statusCode: 404, code: 'JOB_NOT_FOUND' });
  }

  if (job.status === 'queued') {
    await pool.query(
      `UPDATE factory_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
       WHERE id = $1 AND status = 'queued'`,
      [jobId]
    );
    await appendJobEvent(pool, jobId, {
      type: 'job.cancelled',
      stage: job.stage as 'design',
      message: '排队任务已取消',
    });
    return { jobId, status: 'cancelled', operationState: 'stopped' };
  }

  if (['succeeded', 'failed', 'blocked', 'cancelled'].includes(job.status)) {
    return {
      jobId,
      status: job.status,
      operationState: job.status === 'cancelled' ? 'stopped' : 'stopped',
    };
  }

  if (job.status === 'running') {
    await pool.query(
      `UPDATE factory_jobs SET status = 'cancelling', cancel_requested_at = now(), updated_at = now()
       WHERE id = $1 AND status = 'running'`,
      [jobId]
    );
    await appendJobEvent(pool, jobId, {
      type: 'job.cancelling',
      stage: job.stage as 'design',
      message: '已请求停止模型与 Runner 后代进程',
    });
  }

  const signalled = await runner.cancel(jobId);
  return {
    jobId,
    status: 'cancelling',
    operationState: signalled ? 'draining' : 'requested',
  };
}
