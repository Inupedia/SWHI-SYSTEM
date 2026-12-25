import type { AiInternalClient } from '@swhi/service-kit';
import type { Pool } from 'pg';
import type { JobStage, JobStatus } from '@swhi/app-factory-contracts';
import { settleFactoryJobAiLease } from '../ai/policy-helper.js';
import type { AppFactoryConfig } from '../config/env.js';
import type { RunnerClient } from '../runner/client.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { appendJobEvent } from './events.js';

export interface CancelResult {
  jobId: string;
  status: JobStatus;
  operationState: 'requested' | 'draining' | 'stopped' | 'timeout';
}

export async function cancelJob(
  pool: Pool,
  _config: AppFactoryConfig,
  runner: RunnerClient,
  session: AuthenticatedFactorySession,
  jobId: string,
  aiClient?: AiInternalClient
): Promise<CancelResult> {
  const client = await pool.connect();
  let shouldSignalRunner = false;
  let immediateResult: CancelResult | null = null;

  try {
    await client.query('BEGIN');
    const result = await client.query<{
      id: string;
      owner_user_id: string;
      status: JobStatus;
      stage: JobStage;
      cancel_requested_at: Date | null;
    }>(
      'SELECT id, owner_user_id, status, stage, cancel_requested_at FROM factory_jobs WHERE id = $1 FOR UPDATE',
      [jobId]
    );
    const job = result.rows[0];
    if (!job || job.owner_user_id !== session.user.id) {
      throw Object.assign(new Error('未找到该任务'), { statusCode: 404, code: 'JOB_NOT_FOUND' });
    }

    if (job.status === 'queued') {
      await client.query(
        `UPDATE factory_jobs SET status = 'cancelled',
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'queued'`,
        [jobId]
      );
      await appendJobEvent(client, jobId, {
        type: 'job.cancelled',
        stage: job.stage,
        message: '排队任务已取消',
      });
      await client.query('COMMIT');
      immediateResult = { jobId, status: 'cancelled', operationState: 'stopped' };
    } else if (['succeeded', 'failed', 'blocked', 'cancelled'].includes(job.status)) {
      await client.query('COMMIT');
      immediateResult = {
        jobId,
        status: job.status,
        operationState: 'stopped',
      };
    } else if (job.status === 'running') {
      await client.query(
        `UPDATE factory_jobs SET status = 'cancelling', cancel_requested_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'running'`,
        [jobId]
      );
      await appendJobEvent(client, jobId, {
        type: 'job.cancelling',
        stage: job.stage,
        message: '已请求停止模型与 Runner 后代进程',
      });
      await client.query('COMMIT');
      shouldSignalRunner = true;
    } else {
      // Already in `cancelling`: idempotent retry — do not duplicate events,
      // but re-signal Runner in case the earlier HTTP cancel call was dropped.
      await client.query('COMMIT');
      shouldSignalRunner = true;
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  if (immediateResult) {
    if (immediateResult.status === 'cancelled') {
      await settleFactoryJobAiLease(pool, aiClient, jobId, 'cancelled');
    }
    return immediateResult;
  }

  const signalled = shouldSignalRunner ? await runner.cancel(jobId) : false;
  return {
    jobId,
    status: 'cancelling',
    operationState: signalled ? 'draining' : 'requested',
  };
}
