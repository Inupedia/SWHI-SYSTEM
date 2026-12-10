import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';
import type { RunnerClient } from '../runner/client.js';
import { claimAndStartJob } from './dispatch.js';
import { appendJobEvent } from './events.js';
import { expireStalePreviews } from '../gateway/registry.js';

export interface BackgroundDeps {
  pool: Pool;
  config: AppFactoryConfig;
  runner: RunnerClient;
}

export interface BackgroundWork {
  stop(): Promise<void>;
}

async function dispatchTick(deps: BackgroundDeps): Promise<void> {
  const { pool, config, runner } = deps;
  if (!config.enabled) return;
  const running = await pool.query<{ count: string }>(
    `SELECT count(*)::text AS count FROM factory_jobs WHERE status IN ('running')`,
  );
  let slots = config.maxConcurrentJobs - Number(running.rows[0]?.count ?? '0');
  while (slots > 0) {
    const started = await claimAndStartJob({ pool, config, runner });
    if (!started) break;
    slots -= 1;
  }
}

async function reconcileTick(deps: BackgroundDeps): Promise<void> {
  const { pool, config, runner } = deps;

  await expireStalePreviews(pool, config).catch((error) => {
    console.error('[app-factory] preview expiry failed', error instanceof Error ? error.message : error);
  });

  const queuedExpired = await pool.query<{ id: string; budget: { deadlineAt?: string } }>(
    `SELECT id, budget FROM factory_jobs
     WHERE status = 'queued' AND (budget->>'deadlineAt')::timestamptz < now()`
  );
  for (const row of queuedExpired.rows) {
    await pool.query(
      `UPDATE factory_jobs SET status = 'blocked', finished_at = now(), updated_at = now(),
         error = $2::jsonb WHERE id = $1 AND status = 'queued'`,
      [
        row.id,
        JSON.stringify({
          code: 'deadline_exceeded',
          message: '任务在排队期间超过截止时间',
          retryable: false,
        }),
      ]
    );
    await appendJobEvent(pool, row.id, {
      type: 'job.blocked',
      stage: 'design',
      message: '任务在排队期间超过截止时间，未开始执行',
    });
  }

  const stale = await pool.query<{
    id: string;
    status: string;
    stage: string;
    cancel_requested_at: Date | null;
  }>(
    `SELECT id, status, stage, cancel_requested_at FROM factory_jobs
     WHERE status IN ('running', 'cancelling')
       AND (lease_expires_at IS NULL OR lease_expires_at < now())`
  );
  for (const row of stale.rows) {
    const runnerState = await runner.status(row.id);
    if (runnerState === 'running') continue;
    if (row.status === 'cancelling' && runnerState === 'idle') {
      await pool.query(
        `UPDATE factory_jobs SET status = 'cancelled', finished_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'cancelling'`,
        [row.id]
      );
      await appendJobEvent(pool, row.id, {
        type: 'job.cancelled',
        stage: row.stage as 'design',
        message: 'Runner 已确认停止，任务取消完成',
      });
      continue;
    }
    await pool.query(
      `UPDATE factory_jobs SET status = 'blocked', finished_at = now(), updated_at = now(),
         error = $2::jsonb WHERE id = $1 AND status IN ('running', 'cancelling')`,
      [
        row.id,
        JSON.stringify({
          code: 'runner_lost',
          message: 'Runner 连接丢失且无法确认任务状态；证据已保留，可由管理员重试',
          retryable: true,
        }),
      ]
    );
    await appendJobEvent(pool, row.id, {
      type: 'job.blocked',
      stage: row.stage as 'design',
      message: 'Runner 租约失效且无法确认状态，任务已阻塞',
    });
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
