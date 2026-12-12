import { createHash } from 'node:crypto';
import { rm } from 'node:fs/promises';
import path from 'node:path';
import type { Pool, PoolClient } from 'pg';
import {
  GeneratedAppIdSchema,
  JobBudgetSchema,
  type BudgetPolicy,
  type CreateCreationRequest,
  type CreateCreationResponse,
  type CreateRefinementRequest,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { readBudgetSettings } from '../budget/settings.js';
import { appendJobEvent } from '../jobs/events.js';
import { resolveInside } from '../artifacts/store.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import {
  allocateOfficialOrigin,
  generatedAppId,
  jobArtifactDir,
  jobDshHomePath,
  jobWorkspacePath,
  newId,
  titleFromRequirement,
  versionForJob,
} from './ids.js';

export class FactoryDomainError extends Error {
  constructor(
    readonly statusCode: number,
    readonly code: string,
    message: string
  ) {
    super(message);
  }
}

export function buildBudget(config: AppFactoryConfig, policy?: BudgetPolicy | null) {
  const maxModelCalls = policy ? policy.maxModelCalls : config.maxModelCalls;
  const maxTokens = policy ? policy.maxTokens : config.maxTokens;
  const softTokens = policy ? policy.softTokens : config.softTokens ?? 0;
  const deadlineMinutes = policy ? policy.deadlineMinutes : config.deadlineMinutes;
  const onBudgetExceeded = policy?.onBudgetExceeded ?? 'pause_for_approval';
  return JobBudgetSchema.parse({
    maxModelCalls,
    maxTokens,
    maxSubagents: config.maxActiveSubagents,
    deadlineAt: deadlineMinutes > 0 ? new Date(Date.now() + deadlineMinutes * 60_000).toISOString() : null,
    ...(softTokens > 0 ? { softTokens } : {}),
    onBudgetExceeded,
  });
}

async function findIdempotentJob(
  client: PoolClient,
  ownerUserId: string,
  idempotencyKey: string
): Promise<{ creationId: string; jobId: string; requirement: string; feedback: string | null } | null> {
  const result = await client.query<{
    creation_id: string;
    id: string;
    requirement: string;
    feedback: string | null;
  }>(
    `SELECT creation_id, id, requirement, feedback FROM factory_jobs
     WHERE owner_user_id = $1 AND idempotency_key = $2`,
    [ownerUserId, idempotencyKey]
  );
  const row = result.rows[0];
  return row
    ? { creationId: row.creation_id, jobId: row.id, requirement: row.requirement, feedback: row.feedback }
    : null;
}

export async function createCreation(
  pool: Pool,
  config: AppFactoryConfig,
  session: AuthenticatedFactorySession,
  input: CreateCreationRequest
): Promise<CreateCreationResponse> {
  if (!config.enabled) {
    throw new FactoryDomainError(503, 'FACTORY_DISABLED', 'App Factory 当前未启用');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const replay = await findIdempotentJob(client, session.user.id, input.idempotencyKey);
    if (replay) {
      if (replay.requirement !== input.requirement) {
        throw new FactoryDomainError(409, 'IDEMPOTENCY_CONFLICT', '同一幂等键对应了不同需求');
      }
      await client.query('COMMIT');
      return { creationId: replay.creationId, jobId: replay.jobId };
    }

    const recent = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM factory_jobs
       WHERE owner_user_id = $1 AND created_at > now() - interval '24 hours'`,
      [session.user.id]
    );
    if (Number(recent.rows[0]?.count ?? '0') >= config.requirementsPerDay) {
      throw new FactoryDomainError(429, 'FACTORY_DAILY_LIMIT', '今日创建次数已达上限，请稍后再试');
    }

    const creationId = newId();
    const jobId = newId();
    const appId = GeneratedAppIdSchema.parse(generatedAppId());
    const title = titleFromRequirement(input.requirement);
    const origin = await allocateOfficialOrigin(client, config, appId);
    const version = versionForJob(0);
    const { policy: budgetPolicy } = await readBudgetSettings(client, config);
    const jobBudget = buildBudget(config, budgetPolicy);

    await client.query(
      `INSERT INTO factory_creations (
         id, owner_user_id, owner_login, app_id, title, requirement, state, latest_job_id
       ) VALUES ($1, $2, $3, $4, $5, $6, 'active', $7)`,
      [creationId, session.user.id, session.user.login, appId, title, input.requirement, jobId]
    );

    await client.query(
      `INSERT INTO factory_jobs (
         id, creation_id, owner_user_id, kind, attempt, stage, status,
         requirement, requirement_version, app_id, version, budget,
         idempotency_key, workspace_path, dsh_home, artifact_dir
       ) VALUES ($1, $2, $3, 'create', 1, 'design', 'queued',
         $4, 1, $5, $6, $7::jsonb, $8, $9, $10, $11)`,
      [
        jobId,
        creationId,
        session.user.id,
        input.requirement,
        appId,
        version,
        JSON.stringify(jobBudget),
        input.idempotencyKey,
        jobWorkspacePath(config, jobId),
        jobDshHomePath(config, jobId),
        jobArtifactDir(config, jobId),
      ]
    );

    await appendJobEvent(client, jobId, {
      type: 'job.queued',
      stage: 'design',
      message: '任务已进入 App Factory 队列',
      payload: { origin: origin.origin, version },
    });

    await client.query('COMMIT');
    return { creationId, jobId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function createRefinement(
  pool: Pool,
  config: AppFactoryConfig,
  session: AuthenticatedFactorySession,
  creationId: string,
  input: CreateRefinementRequest
): Promise<{ jobId: string }> {
  if (!config.enabled) {
    throw new FactoryDomainError(503, 'FACTORY_DISABLED', 'App Factory 当前未启用');
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const creation = await client.query<{
      id: string;
      owner_user_id: string;
      app_id: string;
      requirement: string;
      state: 'active' | 'uninstalled';
    }>('SELECT id, owner_user_id, app_id, requirement, state FROM factory_creations WHERE id = $1 FOR UPDATE', [
      creationId,
    ]);
    const row = creation.rows[0];
    if (!row || row.owner_user_id !== session.user.id) {
      throw new FactoryDomainError(404, 'CREATION_NOT_FOUND', '未找到该应用');
    }

    const replay = await findIdempotentJob(client, session.user.id, input.idempotencyKey);
    if (replay) {
      if (replay.creationId !== creationId || replay.feedback !== input.feedback) {
        throw new FactoryDomainError(409, 'IDEMPOTENCY_CONFLICT', '同一幂等键对应了不同请求');
      }
      await client.query('COMMIT');
      return { jobId: replay.jobId };
    }

    const active = await client.query<{ id: string }>(
      `SELECT id FROM factory_jobs
       WHERE creation_id = $1 AND status IN ('queued', 'running', 'cancelling')
       LIMIT 1`,
      [creationId]
    );
    if (active.rows[0]) {
      throw new FactoryDomainError(409, 'ACTIVE_JOB_EXISTS', '当前应用已有进行中的任务，请等待完成后再提交修改');
    }

    const recent = await client.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM factory_jobs
       WHERE owner_user_id = $1 AND created_at > now() - interval '24 hours'`,
      [session.user.id]
    );
    if (Number(recent.rows[0]?.count ?? '0') >= config.requirementsPerDay) {
      throw new FactoryDomainError(429, 'FACTORY_DAILY_LIMIT', '今日任务创建次数已达上限，请稍后再试');
    }

    const baseVersion = await client.query<{
      id: string;
      version: string;
      status: string;
      artifact_sha256: string | null;
    }>(
      `SELECT id, version, status, artifact_sha256 FROM factory_versions WHERE id = $1 AND creation_id = $2`,
      [input.baseVersionId, creationId]
    );
    const base = baseVersion.rows[0];
    if (!base || !base.artifact_sha256) {
      throw new FactoryDomainError(400, 'INVALID_BASE_VERSION', '请选择一个已通过验收的版本作为修改基础');
    }
    if (!['approved', 'installed', 'superseded'].includes(base.status)) {
      throw new FactoryDomainError(400, 'INVALID_BASE_VERSION', '该版本尚未通过验收');
    }

    const jobCount = await client.query<{ count: string }>(
      'SELECT count(*)::text AS count FROM factory_jobs WHERE creation_id = $1',
      [creationId]
    );
    const jobIndex = Number(jobCount.rows[0]?.count ?? '0');
    const jobId = newId();
    const version = versionForJob(jobIndex);
    const { policy: budgetPolicy } = await readBudgetSettings(client, config);
    const jobBudget = buildBudget(config, budgetPolicy);

    await client.query(
      `INSERT INTO factory_jobs (
         id, creation_id, owner_user_id, kind, attempt, stage, status,
         requirement, requirement_version, feedback, base_version_id, app_id, version, budget,
         idempotency_key, workspace_path, dsh_home, artifact_dir
       ) VALUES ($1, $2, $3, 'refine', 1, 'design', 'queued',
         $4, $5, $6, $7, $8, $9, $10::jsonb, $11, $12, $13, $14)`,
      [
        jobId,
        creationId,
        session.user.id,
        row.requirement,
        jobIndex + 1,
        input.feedback,
        input.baseVersionId,
        row.app_id,
        version,
        JSON.stringify(jobBudget),
        input.idempotencyKey,
        jobWorkspacePath(config, jobId),
        jobDshHomePath(config, jobId),
        jobArtifactDir(config, jobId),
      ]
    );

    await client.query(
      'UPDATE factory_creations SET latest_job_id = $2, state = \'active\', updated_at = now() WHERE id = $1',
      [creationId, jobId]
    );

    await appendJobEvent(client, jobId, {
      type: 'job.queued',
      stage: 'design',
      message: '已基于所选版本创建修改任务',
      payload: { baseVersion: base.version },
    });

    await client.query('COMMIT');
    return { jobId };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function renameCreation(
  pool: Pool,
  session: AuthenticatedFactorySession,
  creationId: string,
  title: string
): Promise<{ id: string; title: string; updatedAt: string }> {
  const result = await pool.query<{ id: string; title: string; updated_at: Date }>(
    `UPDATE factory_creations
     SET title = $2, updated_at = now()
     WHERE id = $1 AND owner_user_id = $3
     RETURNING id, title, updated_at`,
    [creationId, title.trim(), session.user.id]
  );
  const row = result.rows[0];
  if (!row) {
    throw new FactoryDomainError(404, 'CREATION_NOT_FOUND', '未找到该应用');
  }
  return { id: row.id, title: row.title, updatedAt: row.updated_at.toISOString() };
}

export async function deleteCreation(
  pool: Pool,
  config: AppFactoryConfig,
  session: AuthenticatedFactorySession,
  creationId: string
): Promise<{ deleted: true; appId: string }> {
  const client = await pool.connect();
  let appId = '';
  let previewIds: string[] = [];
  let jobDirs: Array<{ workspace: string | null; dshHome: string | null; artifactDir: string | null }> = [];
  try {
    await client.query('BEGIN');
    const creation = await client.query<{
      id: string;
      owner_user_id: string;
      app_id: string;
      state: 'active' | 'uninstalled';
      installed_version_id: string | null;
    }>(
      `SELECT id, owner_user_id, app_id, state, installed_version_id
       FROM factory_creations WHERE id = $1 FOR UPDATE`,
      [creationId]
    );
    const row = creation.rows[0];
    if (!row || row.owner_user_id !== session.user.id) {
      throw new FactoryDomainError(404, 'CREATION_NOT_FOUND', '未找到该应用');
    }
    if (row.state === 'active' && row.installed_version_id) {
      throw new FactoryDomainError(409, 'CREATION_INSTALLED', '请先卸载已安装的应用，再删除记录');
    }
    const active = await client.query<{ id: string }>(
      `SELECT id FROM factory_jobs
       WHERE creation_id = $1 AND status IN ('queued', 'running', 'cancelling')
       LIMIT 1`,
      [creationId]
    );
    if (active.rows[0]) {
      throw new FactoryDomainError(409, 'ACTIVE_JOB_EXISTS', '该应用仍有执行中的任务，请先取消后再删除');
    }

    appId = row.app_id;
    const previews = await client.query<{ id: string }>(
      'SELECT id FROM factory_previews WHERE creation_id = $1',
      [creationId]
    );
    previewIds = previews.rows.map((p) => p.id);

    const jobs = await client.query<{
      workspace_path: string | null;
      dsh_home: string | null;
      artifact_dir: string | null;
    }>('SELECT workspace_path, dsh_home, artifact_dir FROM factory_jobs WHERE creation_id = $1', [creationId]);
    jobDirs = jobs.rows.map((j) => ({
      workspace: j.workspace_path,
      dshHome: j.dsh_home,
      artifactDir: j.artifact_dir,
    }));

    await client.query('DELETE FROM factory_gateway_tickets WHERE app_id = $1', [appId]);
    await client.query('DELETE FROM factory_origins WHERE app_id = $1', [appId]);
    await client.query('DELETE FROM factory_creations WHERE id = $1', [creationId]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  // Best-effort filesystem cleanup inside configured data roots.
  const removeSafely = async (root: string, target: string | null) => {
    if (!target) return;
    try {
      const resolved = path.resolve(target);
      const safe = resolveInside(root, path.relative(root, resolved));
      if (safe !== path.resolve(root)) {
        await rm(safe, { recursive: true, force: true });
      }
    } catch {
      // Ignore cleanup errors for paths already removed or outside roots.
    }
  };

  await Promise.all([
    ...previewIds.map((pid) => removeSafely(config.artifactRoot, path.join(config.artifactRoot, 'previews', pid))),
    removeSafely(config.artifactRoot, path.join(config.artifactRoot, 'releases', appId)),
    ...jobDirs.flatMap((dir) => [
      removeSafely(config.workspaceRoot, dir.workspace),
      removeSafely(config.dshHomeRoot, dir.dshHome),
      removeSafely(config.artifactRoot, dir.artifactDir),
    ]),
  ]);

  await rebuildGatewayRegistry(pool, config).catch(() => {});
  return { deleted: true, appId };
}

export function requestHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
