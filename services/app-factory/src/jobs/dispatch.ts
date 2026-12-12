import { generateOpaqueToken, sha256Hex } from '../auth/crypto.js';
import { resolveInside } from '../artifacts/store.js';
import { appendJobEvent } from '../jobs/events.js';
import { JobUsageSchema, type JobBudget, type JobStage, type RunnerJobSpec } from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { RunnerBusyError, RunnerModelNotConfiguredError, type RunnerClient } from '../runner/client.js';
import type { Pool } from 'pg';
import { hashTemplateDirectory } from '../domain/hashes.js';
import { loadEffectiveRequirementForJob } from '../domain/spec.js';
import { ModelKeyDecryptionError, readRunnerModelConnection } from '../models/settings.js';

export interface JobForDispatch {
  id: string;
  creation_id: string;
  owner_user_id: string;
  kind: 'create' | 'refine';
  attempt: number;
  requirement: string;
  feedback: string | null;
  base_version_id: string | null;
  app_id: string;
  version: string;
  stage: JobStage;
  lease_epoch: number;
  usage: unknown;
  budget: JobBudget;
  workspace_path: string;
  dsh_home: string;
  artifact_dir: string;
}

let cachedTemplateHash: { value: string; at: number } | null = null;

export async function currentTemplateHash(config: AppFactoryConfig): Promise<string> {
  if (cachedTemplateHash && Date.now() - cachedTemplateHash.at < 60_000) {
    return cachedTemplateHash.value;
  }
  const value = await hashTemplateDirectory(config.templateRoot);
  cachedTemplateHash = { value, at: Date.now() };
  return value;
}

async function baseSourcePath(
  pool: Pool,
  config: AppFactoryConfig,
  baseVersionId: string | null
): Promise<string | null> {
  if (!baseVersionId) return null;
  const result = await pool.query<{ relative_path: string }>(
    `SELECT a.relative_path
     FROM factory_versions v
     JOIN factory_artifacts a ON a.job_id = v.job_id AND a.kind = 'source_snapshot'
     WHERE v.id = $1
     ORDER BY a.created_at DESC LIMIT 1`,
    [baseVersionId]
  );
  const relative = result.rows[0]?.relative_path;
  return relative ? resolveInside(config.artifactRoot, relative) : null;
}

export async function buildRunnerSpec(
  pool: Pool,
  config: AppFactoryConfig,
  job: JobForDispatch,
  owner: { id: string; login: string; displayName: string },
  officialOrigin: string,
  previewOrigin: string
): Promise<RunnerJobSpec> {
  const templateSha256 = await currentTemplateHash(config);
  const baseSource = await baseSourcePath(pool, config, job.base_version_id);
  const specContext = await loadEffectiveRequirementForJob(pool, config, job);
  return {
    schemaVersion: 1,
    jobId: job.id,
    creationId: job.creation_id,
    appId: job.app_id,
    version: job.version,
    attempt: job.attempt,
    mode: job.kind,
    owner,
    requirement: job.requirement,
    feedback: job.feedback,
    ...(specContext.priorRefinements.length > 0 ? { priorRefinements: specContext.priorRefinements } : {}),
    effectiveRequirement: specContext.effectiveRequirement,
    baseVersionId: job.base_version_id,
    baseSourcePath: baseSource,
    baseAcceptanceCriteriaPath: specContext.baseAcceptanceCriteriaPath,
    workspacePath: job.workspace_path,
    dshHome: job.dsh_home,
    artifactRoot: config.artifactRoot,
    templateRoot: config.templateRoot,
    distributionRoot: config.distributionRoot,
    skillsRoot: config.skillsRoot,
    hiddenTestRoot: config.hiddenTestRoot,
    officialOrigin,
    previewOrigin,
    budget: job.budget,
    resume: job.lease_epoch > 0,
    leaseEpoch: job.lease_epoch + 1,
    allowProviderMigration: Boolean((job.budget as { allowProviderMigration?: boolean } | null)?.allowProviderMigration),
    previousUsage: JobUsageSchema.safeParse(job.usage).data,
    requirementSha256: specContext.requirementSha256,
    templateSha256,
  };
}

export interface DispatchDeps {
  pool: Pool;
  config: AppFactoryConfig;
  runner: RunnerClient;
}

/**
 * Claims one queued job and starts its Runner process. Returns the claimed job
 * id, or null when no work is available. The DB lease is written before the
 * Runner call so a crash can be reconciled without double execution.
 */
export async function claimAndStartJob(deps: DispatchDeps): Promise<string | null> {
  const { pool, config, runner } = deps;
  const client = await pool.connect();
  let job: JobForDispatch | null = null;
  let origin: { official: string; preview: string } | null = null;
  let owner: { id: string; login: string; displayName: string } | null = null;
  let token = '';
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(21420301)');
    const running = await client.query<{ count: number }>(
      "SELECT count(*)::int AS count FROM factory_jobs WHERE status IN ('running', 'cancelling')"
    );
    if ((running.rows[0]?.count ?? 0) >= config.maxConcurrentJobs) {
      await client.query('ROLLBACK');
      return null;
    }
    const selected = await client.query<JobForDispatch & { owner_login: string }>(
      `SELECT j.*, c.owner_login
       FROM factory_jobs j
       JOIN factory_creations c ON c.id = j.creation_id
       WHERE j.status = 'queued'
         AND (j.lease_epoch = 0 OR j.updated_at < now() - interval '5 seconds')
       ORDER BY j.created_at ASC
       FOR UPDATE OF j SKIP LOCKED
       LIMIT 1`
    );
    const row = selected.rows[0];
    if (!row) {
      await client.query('ROLLBACK');
      return null;
    }
    const originResult = await client.query<{ official_origin: string }>(
      'SELECT official_origin FROM factory_origins WHERE app_id = $1',
      [row.app_id]
    );
    if (!originResult.rows[0]) {
      await appendJobEvent(client, row.id, {
        type: 'job.failed',
        stage: 'design',
        message: '缺少预分配的正式 Origin，任务无法开始',
      });
      await client.query(
        `UPDATE factory_jobs SET status = 'blocked', error = $2::jsonb,
         finished_at = now(), updated_at = now() WHERE id = $1`,
        [
          row.id,
          JSON.stringify({
            code: 'workspace_violation',
            message: '缺少预分配的正式 Origin',
            retryable: false,
          }),
        ]
      );
      await client.query('COMMIT');
      return null;
    }
    const previewPort = await allocatePreviewPort(client, config);
    token = generateOpaqueToken(32);
    await client.query(
      `UPDATE factory_jobs SET status = 'running',
         lease_owner = $2, lease_epoch = lease_epoch + 1,
         lease_expires_at = now() + interval '90 seconds',
         runner_token_hash = $3, started_at = COALESCE(started_at, now()),
         usage = jsonb_set(usage, '{startedAt}', to_jsonb(COALESCE(started_at, now()))),
         updated_at = now()
       WHERE id = $1`,
      [row.id, `service-${process.pid}`, sha256Hex(token)]
    );
    await appendJobEvent(client, row.id, {
      type: row.lease_epoch > 0 ? 'job.reconnected' : 'job.started',
      stage: row.stage,
      message: row.lease_epoch > 0 ? '工程任务正在恢复检查点' : '工程智能体已开始设计阶段',
      payload: { version: row.version },
    });
    await client.query('COMMIT');
    job = row;
    origin = {
      official: originResult.rows[0].official_origin,
      preview: `${config.originScheme}://${config.publicHost}:${previewPort}`,
    };
    owner = { id: row.owner_user_id, login: row.owner_login, displayName: row.owner_login };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  if (!job || !origin || !owner) return null;

  try {
    const spec = await buildRunnerSpec(pool, config, job, owner, origin.official, origin.preview);
    const modelConnection = await readRunnerModelConnection(
      pool, config.modelSettingsSecret ?? config.internalToken
    );
    await runner.start(spec, token, config.callbackBaseUrl, modelConnection);
    return job.id;
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Runner unavailable';
    const needsModel =
      error instanceof RunnerModelNotConfiguredError || error instanceof ModelKeyDecryptionError;
    const isBusy = error instanceof RunnerBusyError;
    // A lost start response may leave a live Runner. Keep its lease until
    // authenticated reconciliation can confirm idleness.
    if (!needsModel && !isBusy && (await runner.status(job.id)) !== 'idle') return null;
    const updated = await pool.query(
      `UPDATE factory_jobs SET status = $3, lease_owner = NULL, runner_token_hash = NULL,
         lease_epoch = CASE WHEN $3 = 'queued' THEN GREATEST(0, lease_epoch - 1) ELSE lease_epoch END,
         error = $4::jsonb, finished_at = CASE WHEN $3 = 'blocked' THEN now() ELSE NULL END,
         lease_expires_at = NULL, updated_at = now()
       WHERE id = $1 AND status = 'running' AND runner_token_hash = $2`,
      [
        job.id,
        sha256Hex(token),
        needsModel ? 'blocked' : 'queued',
        needsModel ? JSON.stringify({ code: 'provider_auth_failed', message, retryable: true }) : null,
      ]
    );
    if (!updated.rowCount) return null;
    if (needsModel) {
      await appendJobEvent(pool, job.id, { type: 'job.blocked', stage: job.stage, message });
      return null;
    }
    if (isBusy) return null;
    const last = await pool.query<{ at: Date }>(
      `SELECT at FROM factory_job_events WHERE job_id = $1 ORDER BY seq DESC LIMIT 1`,
      [job.id]
    );
    const lastAt = last.rows[0]?.at?.getTime() ?? 0;
    if (Date.now() - lastAt > 60_000) {
      await appendJobEvent(pool, job.id, {
        type: 'phase.activity',
        stage: 'design',
        message: 'Runner 暂不可用，任务保持排队并将在恢复后继续',
      });
    }
    console.error('[app-factory] runner start failed', message);
    return null;
  }
}

async function allocatePreviewPort(
  client: import('pg').PoolClient,
  config: AppFactoryConfig
): Promise<number> {
  const used = await client.query<{ port: number }>(
    `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
    [config.previewPortBase, config.previewPortBase + config.previewPortCount]
  );
  const usedPorts = new Set(used.rows.map((row) => row.port));
  for (let port = config.previewPortBase; port < config.previewPortBase + config.previewPortCount; port += 1) {
    if (!usedPorts.has(port)) return port;
  }
  throw new Error('No preview origin is available');
}
