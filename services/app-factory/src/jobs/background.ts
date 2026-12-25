import type { AiInternalClient } from '@swhi/service-kit';
import type { Pool } from 'pg';
import type { JobStage } from '@swhi/app-factory-contracts';
import { settleFactoryJobAiLease } from '../ai/policy-helper.js';
import type { AppFactoryConfig } from '../config/env.js';
import type { RunnerClient } from '../runner/client.js';
import { claimAndStartJob } from './dispatch.js';
import { appendJobEvent } from './events.js';
import { expireStalePreviews } from '../gateway/registry.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { reconcilePendingOperations } from '../release/operations.js';

export interface BackgroundDeps {
  pool: Pool;
  config: AppFactoryConfig;
  runner: RunnerClient;
  platform?: PlatformAuthClient;
  aiClient?: AiInternalClient;
}

export interface BackgroundWork {
  stop(): Promise<void>;
}

async function dispatchTick(deps: BackgroundDeps): Promise<void> {
  const { pool, config, runner, aiClient } = deps;
  if (!config.enabled) return;
  const running = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM factory_jobs WHERE status IN ('running')`,
  );
  let slots = config.maxConcurrentJobs - Number(running.rows[0]?.count ?? '0');
  while (slots > 0) {
    const started = await claimAndStartJob({ pool, config, runner, aiClient });
    if (!started) break;
    slots -= 1;
  }
}

async function reconcileTick(deps: BackgroundDeps): Promise<void> {
  const { pool, config, runner, platform } = deps;

  if (platform) {
    await reconcilePendingOperations({ pool, config, platform }, 45).catch((error) => {
      console.error(
        '[app-factory] release operation reconciliation failed',
        error instanceof Error ? error.message : error
      );
    });
  }

  await expireStalePreviews(pool, config).catch((error) => {
    console.error('[app-factory] preview expiry failed', error instanceof Error ? error.message : error);
  });

  const queuedExpired = await pool.query<{ id: string; stage: JobStage }>(
    `UPDATE factory_jobs SET status = 'blocked', finished_at = now(), updated_at = now(), error = $1::jsonb
     WHERE status = 'queued' AND (budget->>'deadlineAt')::timestamptz < now()
     RETURNING id, stage`,
    [JSON.stringify({ code: 'deadline_exceeded', message: '任务在排队期间超过截止时间', retryable: true })]
  );
  for (const row of queuedExpired.rows) {
    await appendJobEvent(pool, row.id, {
      type: 'job.blocked',
      stage: row.stage,
      message: '任务在排队期间超过截止时间',
    });
  }

  const stale = await pool.query<{ id: string; status: string; stage: JobStage; lease_epoch: number }>(
    `SELECT id, status, stage, lease_epoch FROM factory_jobs
     WHERE status IN ('running', 'cancelling')
       AND (lease_expires_at IS NULL OR lease_expires_at < now())`
  );
  for (const job of stale.rows) {
    // Recover only when the authenticated Runner confirms there is no executor.
    if (await runner.status(job.id) !== 'idle') continue;
    const cancelled = job.status === 'cancelling';
    const resume = !cancelled && job.lease_epoch < 3;
    const status = cancelled ? 'cancelled' : resume ? 'queued' : 'blocked';
    const error = status === 'blocked' ? {
      code: 'runner_lost', message: '执行服务多次中断，已保留进度，可手动继续任务', retryable: true,
    } : null;
    let transitioned = false;
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query(
        `UPDATE factory_jobs SET status = $4, error = $5::jsonb,
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = CASE WHEN $4 = 'queued' THEN NULL ELSE now() END, updated_at = now()
         WHERE id = $1 AND status = $2 AND lease_epoch = $3
           AND (lease_expires_at IS NULL OR lease_expires_at < now())`,
        [job.id, job.status, job.lease_epoch, status, JSON.stringify(error)]
      );
      if (result.rowCount) {
        transitioned = true;
        await appendJobEvent(client, job.id, {
          type: cancelled ? 'job.cancelled' : resume ? 'job.queued' : 'job.blocked',
          stage: job.stage,
          message: cancelled ? 'Runner 已确认停止，任务取消完成'
            : resume ? '执行服务已恢复，任务将从检查点继续' : '执行服务多次中断，等待手动继续',
        });
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
    if (transitioned) {
      await settleFactoryJobAiLease(
        pool,
        deps.aiClient,
        job.id,
        cancelled ? 'cancelled' : 'failed'
      );
    }
  }
}

export function startBackgroundWork(deps: BackgroundDeps): BackgroundWork {
  let stopped = false;
  let dispatchTimer: NodeJS.Timeout | null = null;
  let reconcileTimer: NodeJS.Timeout | null = null;

  const safeDispatch = async () => {
    if (stopped) return;
    try {
      await dispatchTick(deps);
    } catch (error) {
      console.error('[app-factory] dispatch tick failed', error instanceof Error ? error.message : error);
    }
  };
  const safeReconcile = async () => {
    if (stopped) return;
    try {
      await reconcileTick(deps);
    } catch (error) {
      console.error('[app-factory] reconcile tick failed', error instanceof Error ? error.message : error);
    }
  };

  dispatchTimer = setInterval(() => void safeDispatch(), 2_000);
  reconcileTimer = setInterval(() => void safeReconcile(), 15_000);
  dispatchTimer.unref?.();
  reconcileTimer.unref?.();
  void safeDispatch();
  void safeReconcile();

  return {
    async stop() {
      stopped = true;
      if (dispatchTimer) clearInterval(dispatchTimer);
      if (reconcileTimer) clearInterval(reconcileTimer);
    },
  };
}
