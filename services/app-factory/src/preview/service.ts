import type { Pool, PoolClient } from 'pg';
import {
  PreviewDescriptorSchema,
  type PreviewDescriptor,
  type PreviewResponse,
  type PreviewStage,
} from '@swhi/app-factory-contracts';
import { AppManifestSchema, AppWindowConfigSchema } from '@swhi/system-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { sha256Hex } from '../auth/crypto.js';
import { createGatewayTicket } from '../gateway/tickets.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import { newId } from '../domain/ids.js';
import { copyDirectory, hashDirectory, resolveInside } from '../artifacts/store.js';
import { appendJobEvent } from '../jobs/events.js';
import { PREVIEW_PORT_LOCK_KEY } from '../jobs/completion.js';
import { mkdir, rm } from 'node:fs/promises';
import path from 'node:path';

interface PreviewRow {
  id: string;
  creation_id: string;
  version_id: string;
  job_id: string;
  owner_user_id: string;
  app_id: string;
  origin: string;
  port: number;
  artifact_relative_path: string;
  artifact_sha256: string;
  status: 'ready' | 'expired' | 'revoked';
  preview_stage?: PreviewStage;
  expires_at: Date;
  version: string;
  version_status?: string;
  title: string;
  manifest: unknown;
}

function isUndefinedColumnError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '42703');
}

function effectiveStage(row: { preview_stage?: PreviewStage | null; version_status?: string | null }): PreviewStage {
  if (row.preview_stage === 'prototype') return 'prototype';
  if (row.version_status === 'candidate') return 'prototype';
  return 'release';
}

async function allocatePreviewPortTx(
  client: PoolClient,
  config: AppFactoryConfig
): Promise<number> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [PREVIEW_PORT_LOCK_KEY]);
  const portResult = await client.query<{ port: number }>(
    `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
    [config.previewPortBase, config.previewPortBase + config.previewPortCount]
  );
  const used = new Set(portResult.rows.map((row) => row.port));
  let port = config.previewPortBase;
  while (used.has(port) && port < config.previewPortBase + config.previewPortCount) port += 1;
  if (port >= config.previewPortBase + config.previewPortCount) {
    throw Object.assign(new Error('没有可用的预览 Origin'), { statusCode: 503, code: 'PREVIEW_CAPACITY' });
  }
  return port;
}

async function loadPreview(pool: Pool, previewId: string): Promise<PreviewRow | null> {
  try {
    const result = await pool.query<PreviewRow>(
      `SELECT p.*, v.version, v.status AS version_status, c.title, v.manifest
       FROM factory_previews p
       JOIN factory_versions v ON v.id = p.version_id
       JOIN factory_creations c ON c.id = p.creation_id
       WHERE p.id = $1`,
      [previewId]
    );
    return result.rows[0] ?? null;
  } catch (error) {
    if (!isUndefinedColumnError(error)) throw error;
    const result = await pool.query<PreviewRow>(
      `SELECT p.id, p.creation_id, p.version_id, p.job_id, p.owner_user_id, p.app_id,
              p.origin, p.port, p.artifact_relative_path, p.artifact_sha256, p.status,
              p.expires_at, v.version, v.status AS version_status, c.title, v.manifest
       FROM factory_previews p
       JOIN factory_versions v ON v.id = p.version_id
       JOIN factory_creations c ON c.id = p.creation_id
       WHERE p.id = $1`,
      [previewId]
    );
    return result.rows[0] ?? null;
  }
}

export async function registerPrototypePreview(
  pool: Pool,
  config: AppFactoryConfig,
  input: {
    jobId: string;
    jobToken: string;
    relativePath: string;
    sha256: string;
    title?: string;
  }
): Promise<PreviewResponse> {
  const tokenHash = sha256Hex(input.jobToken);
  const jobRes = await pool.query<{
    id: string;
    creation_id: string;
    owner_user_id: string;
    app_id: string;
    version: string;
    status: string;
    runner_token_hash: string | null;
  }>(
    `SELECT id, creation_id, owner_user_id, app_id, version, status, runner_token_hash
     FROM factory_jobs WHERE id = $1`,
    [input.jobId]
  );
  const job = jobRes.rows[0];
  if (!job || !job.runner_token_hash || job.runner_token_hash !== tokenHash) {
    throw Object.assign(new Error('Invalid job token'), { statusCode: 401, code: 'UNAUTHORIZED_JOB' });
  }
  if (job.status !== 'running') {
    throw Object.assign(new Error('Job is not running'), { statusCode: 409, code: 'JOB_NOT_RUNNING' });
  }

  // Strictly confine prototype bundle path to this job's own artifact directory.
  const normalizedRel = input.relativePath.replace(/\\/g, '/').replace(/^\/+/, '');
  const expectedPrefix = `jobs/${job.id}/`;
  if (!normalizedRel.startsWith(expectedPrefix)) {
    throw Object.assign(new Error('Prototype path escapes job artifact directory'), {
      statusCode: 400,
      code: 'VALIDATION_ERROR',
    });
  }
  const sourceDir = resolveInside(config.artifactRoot, normalizedRel);
  const actualSha256 = await hashDirectory(sourceDir).catch(() => null);
  if (!actualSha256 || actualSha256 !== input.sha256) {
    throw Object.assign(new Error('Prototype bundle digest mismatch'), {
      statusCode: 409,
      code: 'DIGEST_MISMATCH',
    });
  }

  const originRes = await pool.query<{ official_origin: string }>(
    'SELECT official_origin FROM factory_origins WHERE app_id = $1',
    [job.app_id]
  );
  const officialOrigin = originRes.rows[0]?.official_origin ?? '';

  const previewId = newId();
  const previewDir = path.join(config.artifactRoot, 'previews', previewId);
  await rm(previewDir, { recursive: true, force: true });
  await mkdir(previewDir, { recursive: true });
  await copyDirectory(sourceDir, previewDir);

  const expiresAt = new Date(Date.now() + config.previewTtlMinutes * 60_000);
  let versionId = '';

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const locked = await client.query<{ status: string; runner_token_hash: string | null }>(
      'SELECT status, runner_token_hash FROM factory_jobs WHERE id = $1 FOR UPDATE',
      [job.id]
    );
    const live = locked.rows[0];
    if (!live || live.runner_token_hash !== tokenHash || live.status !== 'running') {
      throw Object.assign(new Error('Job is no longer running'), { statusCode: 409, code: 'JOB_NOT_RUNNING' });
    }

    const versionRes = await client.query<{ id: string }>(
      `INSERT INTO factory_versions (
         id, creation_id, job_id, app_id, version, status, manifest, official_origin,
         artifact_sha256, dist_relative_path, gates, reports, created_at
       ) VALUES ($1, $2, $3, $4, $5, 'candidate', $6::jsonb, $7, $8, $9, $10::jsonb, '{}'::jsonb, now())
       ON CONFLICT (creation_id, version) DO UPDATE SET
         artifact_sha256 = EXCLUDED.artifact_sha256,
         dist_relative_path = EXCLUDED.dist_relative_path,
         manifest = COALESCE(factory_versions.manifest, EXCLUDED.manifest)
       WHERE factory_versions.job_id = EXCLUDED.job_id AND factory_versions.status = 'candidate'
       RETURNING id`,
      [
        newId(),
        job.creation_id,
        job.id,
        job.app_id,
        job.version,
        JSON.stringify({ name: input.title ?? null, prototype: true }),
        officialOrigin,
        actualSha256,
        normalizedRel,
        JSON.stringify({ design: 'pass', build: 'not_run', ship: 'not_run' }),
      ]
    );
    versionId = versionRes.rows[0]?.id ?? '';
    if (!versionId) {
      throw Object.assign(new Error('Candidate version conflict'), { statusCode: 409, code: 'VERSION_CONFLICT' });
    }

    await client.query(
      `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
       WHERE job_id = $1 AND status = 'ready'`,
      [job.id]
    );

    const port = await allocatePreviewPortTx(client, config);
    const origin = `${config.originScheme}://${config.publicHost}:${port}`;

    await client.query('SAVEPOINT insert_proto_preview');
    try {
      await client.query(
        `INSERT INTO factory_previews (
           id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
           artifact_relative_path, artifact_sha256, status, preview_stage, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', 'prototype', $11)`,
        [
          previewId,
          job.creation_id,
          versionId,
          job.id,
          job.owner_user_id,
          job.app_id,
          origin,
          port,
          `previews/${previewId}`,
          actualSha256,
          expiresAt,
        ]
      );
      await client.query('RELEASE SAVEPOINT insert_proto_preview');
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT insert_proto_preview');
      if (!isUndefinedColumnError(error)) throw error;
      await client.query(
        `INSERT INTO factory_previews (
           id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
           artifact_relative_path, artifact_sha256, status, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', $11)`,
        [
          previewId,
          job.creation_id,
          versionId,
          job.id,
          job.owner_user_id,
          job.app_id,
          origin,
          port,
          `previews/${previewId}`,
          actualSha256,
          expiresAt,
        ]
      );
    }

    await client.query(
      `UPDATE factory_jobs SET preview_id = $2, candidate_version_id = $3, updated_at = now()
       WHERE id = $1`,
      [job.id, previewId, versionId]
    );
    await appendJobEvent(client, job.id, {
      type: 'preview.ready',
      stage: 'design',
      message: '设计原型已就绪，可提前在隔离窗口中预览交互（正式开发与验收仍在后台进行）',
      payload: { version: job.version, mode: 'prototype' },
    });
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    await rm(previewDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  await rebuildGatewayRegistry(pool, config);
  return {
    previewId,
    versionId,
    status: 'ready',
    stage: 'prototype',
    expiresAt: expiresAt.toISOString(),
  };
}

export async function requestPreviewForJob(
  pool: Pool,
  config: AppFactoryConfig,
  session: AuthenticatedFactorySession,
  jobId: string,
  versionId?: string
): Promise<PreviewResponse> {
  const job = await pool.query<{
    id: string;
    creation_id: string;
    owner_user_id: string;
    preview_id: string | null;
    candidate_version_id: string | null;
    status: string;
  }>(
    'SELECT id, creation_id, owner_user_id, preview_id, candidate_version_id, status FROM factory_jobs WHERE id = $1',
    [jobId]
  );
  const jobRow = job.rows[0];
  if (!jobRow || jobRow.owner_user_id !== session.user.id) {
    throw Object.assign(new Error('未找到该任务'), { statusCode: 404, code: 'JOB_NOT_FOUND' });
  }

  const targetVersionId = versionId ?? jobRow.candidate_version_id;
  if (!targetVersionId) {
    throw Object.assign(new Error('该任务尚无可试用的候选版本'), { statusCode: 409, code: 'NO_CANDIDATE' });
  }

  if (jobRow.preview_id) {
    const existing = await loadPreview(pool, jobRow.preview_id);
    if (existing) {
      if (existing.expires_at.getTime() <= Date.now() && existing.status === 'ready') {
        await pool.query(`UPDATE factory_previews SET status = 'expired' WHERE id = $1`, [existing.id]);
      } else if (existing.status === 'ready' && existing.version_id === targetVersionId) {
        return {
          previewId: existing.id,
          versionId: existing.version_id,
          status: 'ready',
          stage: effectiveStage(existing),
          expiresAt: existing.expires_at.toISOString(),
        };
      }
    }
  }

  // Reuse any active unexpired preview for this (creation, version) to avoid exhausting preview ports.
  const reusable = await pool.query<{ id: string; version_id: string; expires_at: Date; version_status: string }>(
    `SELECT p.id, p.version_id, p.expires_at, v.status AS version_status
     FROM factory_previews p
     JOIN factory_versions v ON v.id = p.version_id
     WHERE p.creation_id = $1 AND p.version_id = $2 AND p.status = 'ready' AND p.expires_at > now()
     ORDER BY p.created_at DESC LIMIT 1`,
    [jobRow.creation_id, targetVersionId]
  );
  const activePreview = reusable.rows[0];
  if (activePreview) {
    return {
      previewId: activePreview.id,
      versionId: activePreview.version_id,
      status: 'ready',
      stage: activePreview.version_status === 'candidate' ? 'prototype' : 'release',
      expiresAt: activePreview.expires_at.toISOString(),
    };
  }

  const version = await pool.query<{
    id: string;
    creation_id: string;
    job_id: string;
    app_id: string;
    version: string;
    status: string;
    official_origin: string;
    preview_origin: string | null;
    artifact_sha256: string | null;
    dist_relative_path: string | null;
    manifest: unknown;
  }>(
    `SELECT id, creation_id, job_id, app_id, version, status, official_origin,
            preview_origin, artifact_sha256, dist_relative_path, manifest
     FROM factory_versions WHERE id = $1`,
    [targetVersionId]
  );
  const target = version.rows[0];
  if (!target || target.creation_id !== jobRow.creation_id || !target.artifact_sha256) {
    throw Object.assign(new Error('候选版本缺少可预览制品'), { statusCode: 409, code: 'NO_CANDIDATE' });
  }

  const isPrototype = target.status === 'candidate';
  const stage: PreviewStage = isPrototype ? 'prototype' : 'release';
  const previewId = newId();
  const sourceDir = isPrototype && target.dist_relative_path
    ? resolveInside(config.artifactRoot, target.dist_relative_path)
    : path.join(config.artifactRoot, 'releases', target.app_id, target.version);
  const previewDir = path.join(config.artifactRoot, 'previews', previewId);
  await rm(previewDir, { recursive: true, force: true });
  await mkdir(previewDir, { recursive: true });
  await copyDirectory(sourceDir, previewDir);

  const expiresAt = new Date(Date.now() + config.previewTtlMinutes * 60_000);
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const port = await allocatePreviewPortTx(client, config);
    const origin = `${config.originScheme}://${config.publicHost}:${port}`;
    await client.query('SAVEPOINT insert_req_preview');
    try {
      await client.query(
        `INSERT INTO factory_previews (
           id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
           artifact_relative_path, artifact_sha256, status, preview_stage, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', $11, $12)`,
        [
          previewId,
          jobRow.creation_id,
          target.id,
          jobRow.id,
          session.user.id,
          target.app_id,
          origin,
          port,
          `previews/${previewId}`,
          target.artifact_sha256,
          stage,
          expiresAt,
        ]
      );
      await client.query('RELEASE SAVEPOINT insert_req_preview');
    } catch (error) {
      await client.query('ROLLBACK TO SAVEPOINT insert_req_preview');
      if (!isUndefinedColumnError(error)) throw error;
      await client.query(
        `INSERT INTO factory_previews (
           id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
           artifact_relative_path, artifact_sha256, status, expires_at
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', $11)`,
        [
          previewId,
          jobRow.creation_id,
          target.id,
          jobRow.id,
          session.user.id,
          target.app_id,
          origin,
          port,
          `previews/${previewId}`,
          target.artifact_sha256,
          expiresAt,
        ]
      );
    }
    await client.query('UPDATE factory_jobs SET preview_id = $2, updated_at = now() WHERE id = $1', [
      jobRow.id,
      previewId,
    ]);
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    await rm(previewDir, { recursive: true, force: true }).catch(() => {});
    throw error;
  } finally {
    client.release();
  }

  await rebuildGatewayRegistry(pool, config);
  return {
    previewId,
    versionId: target.id,
    status: 'ready',
    stage,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function buildPreviewDescriptor(
  pool: Pool,
  config: AppFactoryConfig,
  previewId: string,
  userId: string
): Promise<PreviewDescriptor> {
  const preview = await loadPreview(pool, previewId);
  if (!preview || preview.owner_user_id !== userId) {
    throw Object.assign(new Error('未找到该预览'), { statusCode: 404, code: 'PREVIEW_NOT_FOUND' });
  }
  if (preview.status !== 'ready') {
    throw Object.assign(new Error('预览已过期或被撤销'), { statusCode: 410, code: 'PREVIEW_GONE' });
  }
  if (preview.expires_at.getTime() <= Date.now()) {
    await pool.query(`UPDATE factory_previews SET status = 'expired' WHERE id = $1`, [preview.id]);
    throw Object.assign(new Error('预览已过期'), { statusCode: 410, code: 'PREVIEW_EXPIRED' });
  }

  const stage = effectiveStage(preview);
  const parsedManifest = AppManifestSchema.safeParse(preview.manifest);
  if (!parsedManifest.success && stage !== 'prototype') {
    throw Object.assign(new Error('候选 Manifest 不可用'), { statusCode: 500, code: 'PREVIEW_INVALID' });
  }

  const ticket = await createGatewayTicket(pool, config, {
    mode: 'preview',
    appId: preview.app_id,
    origin: preview.origin,
    version: preview.version,
    userId,
    ttlMs: Math.min(15 * 60_000, Math.max(60_000, preview.expires_at.getTime() - Date.now())),
  });

  const windowConfig = parsedManifest.success
    ? AppWindowConfigSchema.safeParse(parsedManifest.data.window)
    : null;
  const capabilities = parsedManifest.success
    ? parsedManifest.data.capabilities.filter(
        (capability: string) => capability === 'theme:read' || capability === 'window:title'
      )
    : ['theme:read', 'window:title'];
  const previewTitle =
    stage === 'prototype'
      ? `原型 · ${preview.title}`.slice(0, 80)
      : preview.title.slice(0, 80);

  const previewAppId = `factory.preview.${preview.id.replace(/-/g, '').slice(0, 16)}`;
  return PreviewDescriptorSchema.parse({
    previewId: preview.id,
    creationId: preview.creation_id,
    versionId: preview.version_id,
    appId: previewAppId,
    title: previewTitle,
    version: preview.version,
    status: 'ready',
    stage,
    origin: preview.origin,
    entry: `${preview.origin}/#__gw=${ticket.token}`,
    capabilities,
    window: windowConfig?.success ? windowConfig.data : AppWindowConfigSchema.parse({}),
    trustMode: 'trusted_internal',
    artifactSha256: preview.artifact_sha256,
    expiresAt: preview.expires_at.toISOString(),
  });
}

export async function createAppAccessTicket(
  pool: Pool,
  config: AppFactoryConfig,
  appId: string,
  user: { id: string; login: string }
): Promise<{ ticket: string; entry: string }> {
  const result = await pool.query<{
    app_id: string;
    official_origin: string;
    version: string;
  }>(
    `SELECT c.app_id, v.official_origin, v.version
     FROM factory_creations c
     JOIN factory_versions v ON v.id = c.installed_version_id
     WHERE c.app_id = $1 AND c.owner_user_id = $2 AND c.state = 'active'
       AND v.status = 'installed'`,
    [appId, user.id]
  );
  const row = result.rows[0];
  if (!row) {
    throw Object.assign(new Error('应用未安装或无权访问'), { statusCode: 404, code: 'APP_NOT_INSTALLED' });
  }
  const ticket = await createGatewayTicket(pool, config, {
    mode: 'release',
    appId: row.app_id,
    origin: row.official_origin,
    version: row.version,
    userId: user.id,
    ttlMs: 10 * 60_000,
  });
  return {
    ticket: ticket.token,
    entry: `${row.official_origin}/#__gw=${ticket.token}`,
  };
}
