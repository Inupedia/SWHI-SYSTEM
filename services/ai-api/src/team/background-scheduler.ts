import type { QueryableDb } from '@swhi/service-kit';
import type { AiApiConfig } from '../config/env.js';
import { readDecryptedAiModelSettings } from '../models/settings.js';
import type { AiToolBrokerAdapter } from '../orchestrator/tool-broker-client.js';
import { getAiAppPolicy } from '../policies/store.js';
import { validateAndResolveTeamMembers } from './roster-lock.js';
import {
  getTeamRunWithTasks,
  listRecoverableRunningTeamRunIds,
  updateTeamRunState,
} from './store.js';
import { driveTeamRunWaves } from './wave-driver.js';

export interface TeamBackgroundSchedulerOptions {
  db: QueryableDb;
  config: AiApiConfig;
  toolBroker: AiToolBrokerAdapter;
  fetchImpl?: typeof fetch;
  sweepIntervalMs?: number;
  onError?: (err: unknown, teamRunId: string) => void;
}

/**
 * Lease-backed background DAG wave driver & crash-recovery scheduler inside `ai-api`.
 * - Immediately drives async `team/run` and `team/:id/resume` requests off the caller HTTP timeout path.
 * - Sweeps orphaned `status = 'running'` team runs whose `lease_expires_at` expired after a service restart,
 *   restoring their locked Agent/Skill snapshots and server-stored `actor_proof`.
 */
export class TeamBackgroundScheduler {
  private readonly inflight = new Map<string, Promise<void>>();
  private sweepTimer: NodeJS.Timeout | null = null;
  private stopped = false;

  constructor(private readonly options: TeamBackgroundSchedulerOptions) {}

  start(): void {
    if (this.sweepTimer) return;
    this.stopped = false;
    void this.recoverOrphanedTeamRuns();
    const intervalMs = Math.max(1_000, this.options.sweepIntervalMs ?? 15_000);
    this.sweepTimer = setInterval(() => {
      void this.recoverOrphanedTeamRuns();
    }, intervalMs);
    this.sweepTimer.unref();
  }

  async stop(): Promise<void> {
    this.stopped = true;
    if (this.sweepTimer) {
      clearInterval(this.sweepTimer);
      this.sweepTimer = null;
    }
    if (this.inflight.size > 0) {
      await Promise.allSettled([...this.inflight.values()]);
    }
  }

  trigger(teamRunId: string): void {
    if (this.stopped || this.inflight.has(teamRunId)) return;
    const job = this.executePersistedRun(teamRunId)
      .catch((err) => {
        this.options.onError?.(err, teamRunId);
      })
      .finally(() => {
        this.inflight.delete(teamRunId);
      });
    this.inflight.set(teamRunId, job);
  }

  async waitForIdle(): Promise<void> {
    if (this.inflight.size > 0) {
      await Promise.allSettled([...this.inflight.values()]);
    }
  }

  async recoverOrphanedTeamRuns(): Promise<number> {
    if (this.stopped) return 0;
    const ids = await listRecoverableRunningTeamRunIds(this.options.db).catch(() => []);
    let triggered = 0;
    for (const id of ids) {
      if (!this.inflight.has(id)) {
        triggered += 1;
        this.trigger(id);
      }
    }
    return triggered;
  }

  private async executePersistedRun(teamRunId: string): Promise<void> {
    const { db, config, toolBroker, fetchImpl } = this.options;
    const loaded = await getTeamRunWithTasks(db, teamRunId);
    if (!loaded || loaded.run.status !== 'running') return;

    const { run } = loaded;
    if (new Date(run.deadline_at).getTime() <= Date.now()) {
      await updateTeamRunState(db, run.id, {
        status: 'failed',
        errorMessage: '协作任务已超过截止有效期',
      });
      return;
    }

    const [policy, settings] = await Promise.all([
      getAiAppPolicy(db, run.caller_app_id),
      readDecryptedAiModelSettings(db, config).catch(() => null),
    ]);
    if (!policy.enabled || !settings) {
      await updateTeamRunState(db, run.id, {
        status: 'failed',
        errorMessage: !policy.enabled
          ? '应用 AI 策略已停用，后台协同任务已终止'
          : '模型连接未就绪，后台协同任务已终止',
      });
      return;
    }

    const audienceMode = run.audience_scope?.mode === 'shared' ? 'shared' : 'private';
    const resolved = await validateAndResolveTeamMembers({
      db,
      toolBroker,
      callerAppId: run.caller_app_id,
      initiatorUserId: run.actor_user_id,
      initiatorActorProof: run.actor_proof ?? undefined,
      audienceMode,
      coordinatorSlug: run.coordinator_agent_slug,
      participantSlugs: run.participant_agent_slugs,
      lockedRoster: run.locked_roster ?? null,
    });
    if (!resolved.ok) {
      await updateTeamRunState(db, run.id, {
        status: 'failed',
        errorMessage: resolved.message.slice(0, 360),
      });
      return;
    }

    const baseMessages =
      Array.isArray(run.base_messages) && run.base_messages.length > 0
        ? run.base_messages
        : [{ role: 'user' as const, content: run.goal }];

    await driveTeamRunWaves({
      db,
      config,
      settings,
      policy,
      toolBroker,
      fetchImpl,
      actorProof: run.actor_proof ?? undefined,
      run,
      roster: resolved.roster,
      coordinator: resolved.coordinator,
      baseMessages,
      activeContext: run.active_context ?? null,
    });
  }
}
