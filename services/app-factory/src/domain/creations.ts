import { createHash } from 'node:crypto';
import type { Pool, PoolClient } from 'pg';
import {
  GeneratedAppIdSchema,
  JobBudgetSchema,
  type CreateCreationRequest,
  type CreateCreationResponse,
  type CreateRefinementRequest,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { appendJobEvent } from '../jobs/events.js';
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

export function buildBudget(config: AppFactoryConfig) {
  return JobBudgetSchema.parse({
    maxModelCalls: config.maxModelCalls,
    maxTokens: config.maxTokens,
    maxSubagents: config.maxActiveSubagents,
    deadlineAt: config.deadlineMinutes > 0 ? new Date(Date.now() + config.deadlineMinutes * 60_000).toISOString() : null,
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
        JSON.stringify(buildBudget(config)),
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
        JSON.stringify(buildBudget(config)),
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

export function requestHash(value: unknown): string {
  return createHash('sha256').update(JSON.stringify(value)).digest('hex');
}
