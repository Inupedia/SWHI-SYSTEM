import { mkdir, readFile, rename, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Pool, PoolClient } from 'pg';
import {
  RunnerCompletionSchema,
  AcceptanceCriteriaSchema,
  type ArtifactRef,
  type AcceptanceCriteria,
  type RunnerCompletion,
} from '@swhi/app-factory-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import { sha256Hex } from '../auth/crypto.js';
import {
  directorySize,
  hashDirectory,
  hashFile,
  recordArtifact,
  resolveInside,
  copyDirectory,
} from '../artifacts/store.js';
import { appendJobEvent } from './events.js';
import { evaluateCompletion, type CompletionEvaluation } from '../verification/gates.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import { newId } from '../domain/ids.js';
import { hashTemplateDirectory } from '../domain/hashes.js';
import { loadEffectiveRequirementForJob } from '../domain/spec.js';

export class CompletionRejectedError extends Error {}

export const PREVIEW_PORT_LOCK_KEY = 21420302;

interface JobRow {
  id: string;
  creation_id: string;
  owner_user_id: string;
  kind: 'create' | 'refine';
  app_id: string;
  version: string;
  attempt: number;
  stage: 'design' | 'build' | 'ship';
  lease_epoch: number;
  requirement: string;
  feedback: string | null;
  base_version_id: string | null;
  budget: { onBudgetExceeded?: 'pause_for_approval' | 'fail' } | null;
  status: string;
  runner_token_hash: string | null;
  artifact_dir: string;
  created_at: Date;
}

interface CreationRow {
  id: string;
  app_id: string;
  title: string;
  state: string;
  installed_version_id: string | null;
}

function isUndefinedColumnError(error: unknown): boolean {
  return Boolean(error && typeof error === 'object' && (error as { code?: unknown }).code === '42703');
}

async function registerArtifacts(
  pool: Pool,
  config: AppFactoryConfig,
  job: JobRow,
  refs: ArtifactRef[]
): Promise<void> {
  for (const ref of refs) {
    if (ref.mediaType === 'inode/directory') {
      const absolute = resolveInside(config.artifactRoot, ref.relativePath);
      const sha256 = await hashDirectory(absolute).catch(() => null);
      if (!sha256) throw new CompletionRejectedError(`缺少目录产物 ${ref.kind}`);
      if (sha256 !== ref.sha256) {
        throw new CompletionRejectedError(`目录产物摘要不匹配 ${ref.kind}`);
      }
      const size = await directorySize(absolute);
      await pool.query(
        `INSERT INTO factory_artifacts (
           id, job_id, creation_id, kind, sha256, size, relative_path, media_type
         ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
         ON CONFLICT (job_id, kind, sha256) DO NOTHING`,
        [newId(), job.id, job.creation_id, ref.kind, sha256, size, ref.relativePath, ref.mediaType]
      );
    } else {
      await recordArtifact(pool, config, {
        jobId: job.id,
        creationId: job.creation_id,
        ref,
      });
    }
  }
}

async function loadManifestFromArtifacts(
  pool: Pool,
  config: AppFactoryConfig,
  job: JobRow
): Promise<{ manifest: unknown; sha256: string; path: string } | null> {
  const result = await pool.query<{ relative_path: string; sha256: string }>(
    `SELECT relative_path, sha256 FROM factory_artifacts
     WHERE job_id = $1 AND kind = 'app_manifest' ORDER BY created_at DESC LIMIT 1`,
    [job.id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const absolute = resolveInside(config.artifactRoot, row.relative_path);
  const bytes = await readFile(absolute).catch(() => null);
  if (!bytes) return null;
  const sha256 = await hashFile(absolute);
  if (sha256 !== row.sha256) return null;
  try {
    return { manifest: JSON.parse(bytes.toString('utf8')), sha256, path: absolute };
  } catch {
    return null;
  }
}

async function loadDistFromArtifacts(
  pool: Pool,
  config: AppFactoryConfig,
  job: JobRow
): Promise<{ relativePath: string; sha256: string } | null> {
  const result = await pool.query<{ relative_path: string; sha256: string }>(
    `SELECT relative_path, sha256 FROM factory_artifacts
     WHERE job_id = $1 AND kind = 'dist' ORDER BY created_at DESC LIMIT 1`,
    [job.id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const absolute = resolveInside(config.artifactRoot, row.relative_path);
  const sha256 = await hashDirectory(absolute).catch(() => null);
  return sha256 && sha256 === row.sha256
    ? { relativePath: row.relative_path, sha256 }
    : null;
}

async function loadAcceptanceCriteriaFromArtifacts(
  pool: Pool,
  config: AppFactoryConfig,
  job: JobRow,
  expectedRequirementSha256: string
): Promise<{ criteria: AcceptanceCriteria; sha256: string } | null> {
  const result = await pool.query<{ relative_path: string; sha256: string }>(
    `SELECT relative_path, sha256 FROM factory_artifacts
     WHERE job_id = $1 AND kind = 'acceptance_criteria' ORDER BY created_at DESC LIMIT 1`,
    [job.id]
  );
  const row = result.rows[0];
  if (!row) return null;
  const absolute = resolveInside(config.artifactRoot, row.relative_path);
  const bytes = await readFile(absolute).catch(() => null);
  if (!bytes) return null;
  const sha256 = await hashFile(absolute);
  if (sha256 !== row.sha256) return null;
  let value: unknown;
  try { value = JSON.parse(bytes.toString('utf8')); }
  catch { return null; }
  const parsed = AcceptanceCriteriaSchema.safeParse(value);
  if (
    !parsed.success ||
    parsed.data.jobId !== job.id ||
    parsed.data.requirementSha256 !== expectedRequirementSha256
  ) return null;
  return { criteria: parsed.data, sha256 };
}

function stageGateSummary(evaluation: CompletionEvaluation): {
  design: 'pass' | 'fail';
  build: 'pass' | 'fail';
  ship: 'pass' | 'fail';
} {
  const decision = (gates: { status: string }[]) =>
    gates.length > 0 && gates.every((gate) => gate.status === 'pass') ? 'pass' : 'fail';
  return {
    design: decision(evaluation.gates.design),
    build: decision(evaluation.gates.build),
    ship: decision(evaluation.gates.ship),
  };
}

async function allocatePreviewPortTx(
  client: PoolClient,
  config: AppFactoryConfig
): Promise<number> {
  await client.query('SELECT pg_advisory_xact_lock($1)', [PREVIEW_PORT_LOCK_KEY]);
  const previewPort = await client.query<{ port: number | null }>(
    `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
    [config.previewPortBase, config.previewPortBase + config.previewPortCount]
  );
  const usedPorts = new Set(previewPort.rows.map((row) => row.port));
  let port = config.previewPortBase;
  while (usedPorts.has(port)) port += 1;
  if (port >= config.previewPortBase + config.previewPortCount) {
    throw new CompletionRejectedError('No preview origin available');
  }
  return port;
}

async function insertReadyPreviewTx(
  client: PoolClient,
  params: {
    previewId: string;
    creationId: string;
    versionId: string;
    jobId: string;
    ownerUserId: string;
    appId: string;
    previewOrigin: string;
    port: number;
    distSha256: string;
    expiresAt: Date;
  }
): Promise<void> {
  await client.query('SAVEPOINT insert_preview_stage');
  try {
    await client.query(
      `INSERT INTO factory_previews (
         id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
         artifact_relative_path, artifact_sha256, status, preview_stage, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', 'release', $11)`,
      [
        params.previewId,
        params.creationId,
        params.versionId,
        params.jobId,
        params.ownerUserId,
        params.appId,
        params.previewOrigin,
        params.port,
        `previews/${params.previewId}`,
        params.distSha256,
        params.expiresAt,
      ]
    );
    await client.query('RELEASE SAVEPOINT insert_preview_stage');
  } catch (error) {
    await client.query('ROLLBACK TO SAVEPOINT insert_preview_stage');
    if (!isUndefinedColumnError(error)) throw error;
    await client.query(
      `INSERT INTO factory_previews (
         id, creation_id, version_id, job_id, owner_user_id, app_id, origin, port,
         artifact_relative_path, artifact_sha256, status, expires_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'ready', $11)`,
      [
        params.previewId,
        params.creationId,
        params.versionId,
        params.jobId,
        params.ownerUserId,
        params.appId,
        params.previewOrigin,
        params.port,
        `previews/${params.previewId}`,
        params.distSha256,
        params.expiresAt,
      ]
    );
  }
}

export interface CompletionDeps {
  pool: Pool;
  config: AppFactoryConfig;
}

export async function handleRunnerCompletion(
  deps: CompletionDeps,
  rawBody: { jobId: string; token: string; completion: unknown }
): Promise<{ accepted: boolean; status: string }> {
  const { pool, config } = deps;
  const parsedCompletion = RunnerCompletionSchema.safeParse(rawBody.completion);
  if (!parsedCompletion.success) {
    throw new CompletionRejectedError('Invalid runner completion payload');
  }
  const completion: RunnerCompletion = parsedCompletion.data;
  if (completion.jobId !== rawBody.jobId) {
    throw new CompletionRejectedError('Completion job id mismatch');
  }

  const tokenHash = sha256Hex(rawBody.token);
  const jobResult = await pool.query<JobRow>(
    `SELECT id, creation_id, owner_user_id, kind, app_id, version, attempt, stage, lease_epoch,
            requirement, feedback, base_version_id, budget, status, runner_token_hash, artifact_dir, created_at
     FROM factory_jobs WHERE id = $1`,
    [rawBody.jobId]
  );
  const job = jobResult.rows[0];
  if (!job) throw new CompletionRejectedError('Unknown job');
  if (!job.runner_token_hash || tokenHash !== job.runner_token_hash) {
    throw new CompletionRejectedError('Invalid runner token');
  }
  if (!['running', 'cancelling'].includes(job.status)) {
    throw new CompletionRejectedError(`Job is not executing (${job.status})`);
  }

  // Budget policy: if configured to fail hard on budget exhaustion instead of pausing,
  // treat budget_exhausted as non-retryable failure rather than retryable blocked pause.
  const forceBudgetFail =
    completion.error?.code === 'budget_exhausted' &&
    job.budget?.onBudgetExceeded === 'fail';

  if (job.status === 'running' && completion.status === 'blocked' && completion.error?.retryable && !forceBudgetFail) {
    const automatic = ['provider_unavailable', 'runner_lost'].includes(completion.error.code) && job.lease_epoch < 3;
    const status = automatic ? 'queued' : 'blocked';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const locked = await client.query<{ status: string; runner_token_hash: string | null }>(
        'SELECT status, runner_token_hash FROM factory_jobs WHERE id = $1 FOR UPDATE',
        [job.id]
      );
      const live = locked.rows[0];
      if (!live || live.runner_token_hash !== tokenHash) {
        throw new CompletionRejectedError('Job ownership changed while pausing');
      }
      if (live.status === 'cancelling') {
        await client.query(
          `UPDATE factory_jobs SET status = 'cancelled', error = $3::jsonb, usage = usage || $4::jsonb,
             runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
             finished_at = now(), updated_at = now()
           WHERE id = $1 AND runner_token_hash = $2 AND status = 'cancelling'`,
          [
            job.id,
            tokenHash,
            JSON.stringify({ code: 'cancelled', message: '任务已取消', retryable: false }),
            JSON.stringify(completion.usage),
          ]
        );
        await appendJobEvent(client, job.id, {
          type: 'job.cancelled',
          stage: job.stage,
          message: '任务已取消，Runner 与后代进程已停止',
        });
        await client.query('COMMIT');
        return { accepted: true, status: 'cancelled' };
      }
      if (live.status !== 'running') {
        throw new CompletionRejectedError(`Job is no longer running (${live.status})`);
      }
      await client.query(
        `UPDATE factory_jobs SET status = $3, error = $4::jsonb, usage = usage || $5::jsonb,
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = CASE WHEN $3 = 'queued' THEN NULL ELSE now() END, updated_at = now()
         WHERE id = $1 AND runner_token_hash = $2 AND status = 'running'`,
        [
          job.id,
          tokenHash,
          status,
          automatic ? null : JSON.stringify(completion.error),
          JSON.stringify(completion.usage),
        ]
      );
      await appendJobEvent(client, job.id, {
        type: automatic ? 'job.queued' : 'job.blocked',
        stage: job.stage,
        message: automatic ? '执行暂时中断，任务将从检查点继续' : completion.error.message,
      });
      await client.query('COMMIT');
      return { accepted: true, status };
    } catch (error) {
      await client.query('ROLLBACK').catch(() => {});
      throw error;
    } finally {
      client.release();
    }
  }

  const creationResult = await pool.query<CreationRow>(
    'SELECT id, app_id, title, state, installed_version_id FROM factory_creations WHERE id = $1',
    [job.creation_id]
  );
  const creation = creationResult.rows[0];
  if (!creation) throw new CompletionRejectedError('Unknown creation');

  const artifactRefs = [
    ...completion.artifacts,
    ...completion.stages.flatMap((stage) => stage.artifacts),
  ];
  const uniqueRefs = new Map(artifactRefs.map((ref) => [`${ref.kind}:${ref.sha256}`, ref]));
  await registerArtifacts(pool, config, job, [...uniqueRefs.values()]);

  const specContext = await loadEffectiveRequirementForJob(pool, config, job);
  const manifestRecord = await loadManifestFromArtifacts(pool, config, job);
  const distRecord = await loadDistFromArtifacts(pool, config, job);
  const acceptanceRecord = await loadAcceptanceCriteriaFromArtifacts(
    pool,
    config,
    job,
    specContext.requirementSha256
  );

  const reasonPrefix = !manifestRecord
    ? ['缺少可验证的 app.manifest.json 产物']
    : !distRecord
      ? ['缺少可验证的 dist 产物']
      : !acceptanceRecord
        ? ['缺少可验证的冻结 acceptance_criteria 产物']
        : [];

  const originResult = await pool.query<{ official_origin: string }>(
    'SELECT official_origin FROM factory_origins WHERE app_id = $1',
    [job.app_id]
  );
  const officialOrigin = originResult.rows[0]?.official_origin ?? '';
  const templateSha256 = await hashTemplateDirectory(config.templateRoot);

  const evaluation = evaluateCompletion(completion, {
    jobId: job.id,
    appId: job.app_id,
    version: job.version,
    attempt: job.attempt,
    officialOrigin,
    requirementSha256: specContext.requirementSha256,
    templateSha256,
    manifestFromDisk: manifestRecord?.manifest ?? completion.manifest,
    manifestSha256FromDisk: manifestRecord?.sha256 ?? '',
    distSha256: distRecord?.sha256 ?? '',
    acceptanceCriteria: acceptanceRecord?.criteria ?? null,
    acceptanceCriteriaSha256: acceptanceRecord?.sha256 ?? null,
    artifacts: [...uniqueRefs.values()].map((ref) => ({ kind: ref.kind, sha256: ref.sha256 })),
  });
  const reasons = [...reasonPrefix, ...evaluation.reasons];
  const preliminarilyCancelled = completion.status === 'cancelled' || job.status === 'cancelling';
  const preliminarilyApproved =
    !preliminarilyCancelled && !forceBudgetFail && reasons.length === 0 && evaluation.decision === 'approved';

  const now = new Date();
  const usage = completion.usage;
  const startedAt = new Date(job.created_at).toISOString();
  const durationMs = Math.max(0, now.getTime() - new Date(job.created_at).getTime());
  const usageJson = JSON.stringify({
    modelCalls: usage.modelCalls,
    inputTokens: usage.inputTokens,
    outputTokens: usage.outputTokens,
    ...(usage.totalTokens === undefined ? {} : { totalTokens: usage.totalTokens }),
    subagents: usage.subagents,
    startedAt,
    finishedAt: now.toISOString(),
    durationMs,
  });
  const gates = stageGateSummary(evaluation);

  // Stage release & preview directories BEFORE touching factory_versions or
  // factory_jobs so any I/O failure leaves zero orphaned 'approved' DB records.
  const previewId = newId();
  const releaseDir = path.join(config.artifactRoot, 'releases', job.app_id, job.version);
  const stagedReleaseDir = `${releaseDir}.staging-${previewId}`;
  const previewDir = path.join(config.artifactRoot, 'previews', previewId);
  let stagedFilesReady = false;

  if (preliminarilyApproved && manifestRecord && distRecord) {
    try {
      const distSource = resolveInside(config.artifactRoot, distRecord.relativePath);
      await rm(stagedReleaseDir, { recursive: true, force: true });
      await mkdir(stagedReleaseDir, { recursive: true });
      await copyDirectory(distSource, stagedReleaseDir);

      await rm(previewDir, { recursive: true, force: true });
      await mkdir(previewDir, { recursive: true });
      await copyDirectory(distSource, previewDir);
      stagedFilesReady = true;
    } catch (error) {
      await rm(stagedReleaseDir, { recursive: true, force: true }).catch(() => {});
      await rm(previewDir, { recursive: true, force: true }).catch(() => {});
      throw error;
    }
  }

  let promotedRelease = false;
  let finalStatus = 'failed';
  let shouldRebuildGateway = false;

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // Authoritative terminal-state race control: lock the job row and re-read
    // live status so a concurrent cancel cannot be overwritten by a late success.
    const lockedResult = await client.query<{
      status: string;
      stage: 'design' | 'build' | 'ship';
      runner_token_hash: string | null;
    }>(
      'SELECT status, stage, runner_token_hash FROM factory_jobs WHERE id = $1 FOR UPDATE',
      [job.id]
    );
    const liveJob = lockedResult.rows[0];
    if (!liveJob) throw new CompletionRejectedError('Unknown job');
    if (!liveJob.runner_token_hash || liveJob.runner_token_hash !== tokenHash) {
      throw new CompletionRejectedError('Job ownership changed before completion');
    }
    if (!['running', 'cancelling'].includes(liveJob.status)) {
      throw new CompletionRejectedError(`Job is already settled (${liveJob.status})`);
    }

    const cancelled = completion.status === 'cancelled' || liveJob.status === 'cancelling';
    const approved =
      !cancelled &&
      !forceBudgetFail &&
      reasons.length === 0 &&
      evaluation.decision === 'approved' &&
      Boolean(manifestRecord && distRecord && stagedFilesReady);

    const proposedVersionId = newId();
    const versionStatus = cancelled ? 'failed' : approved ? 'approved' : 'failed';

    const versionResult = await client.query<{ id: string }>(
      `INSERT INTO factory_versions (
         id, creation_id, job_id, app_id, version, status, manifest, official_origin,
         source_sha256, manifest_sha256, artifact_sha256, dist_relative_path, gates, reports,
         created_at, approved_at
       ) VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb, $8, $9, $10, $11, $12, $13::jsonb, $14::jsonb, now(), $15)
       ON CONFLICT (creation_id, version) DO UPDATE SET status = EXCLUDED.status,
         manifest = EXCLUDED.manifest, source_sha256 = EXCLUDED.source_sha256,
         manifest_sha256 = EXCLUDED.manifest_sha256, artifact_sha256 = EXCLUDED.artifact_sha256,
         dist_relative_path = EXCLUDED.dist_relative_path, gates = EXCLUDED.gates,
         reports = EXCLUDED.reports, approved_at = EXCLUDED.approved_at
       WHERE factory_versions.job_id = EXCLUDED.job_id
         AND factory_versions.status IN ('failed', 'candidate')
       RETURNING id`,
      [
        proposedVersionId,
        job.creation_id,
        job.id,
        job.app_id,
        job.version,
        versionStatus,
        JSON.stringify(manifestRecord?.manifest ?? completion.manifest ?? null),
        officialOrigin,
        evaluation.reports.buildReport
          ? (evaluation.reports.buildReport as { sourceSha256?: string }).sourceSha256 ?? null
          : null,
        manifestRecord?.sha256 ?? null,
        distRecord?.sha256 ?? null,
        distRecord?.relativePath ?? null,
        JSON.stringify(gates),
        JSON.stringify(evaluation.reports),
        approved ? now.toISOString() : null,
      ]
    );

    const versionId = versionResult.rows[0]?.id;
    if (!versionId) throw new CompletionRejectedError('Another version already owns this release');

    if (approved && manifestRecord && distRecord) {
      // Revoke any earlier Design-stage prototype preview for this job so its
      // preview port is freed immediately for the accepted candidate preview.
      await client.query(
        `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
         WHERE job_id = $1 AND status = 'ready'`,
        [job.id]
      );

      const port = await allocatePreviewPortTx(client, config);
      const previewOrigin = `${config.originScheme}://${config.publicHost}:${port}`;
      const expiresAt = new Date(Date.now() + config.previewTtlMinutes * 60_000);

      await insertReadyPreviewTx(client, {
        previewId,
        creationId: job.creation_id,
        versionId,
        jobId: job.id,
        ownerUserId: job.owner_user_id,
        appId: job.app_id,
        previewOrigin,
        port,
        distSha256: distRecord.sha256,
        expiresAt,
      });

      const updatedJob = await client.query(
        `UPDATE factory_jobs SET status = 'succeeded', stage = 'ship', candidate_version_id = $2,
           preview_id = $3, usage = $4::jsonb, error = NULL,
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = now(), updated_at = now()
         WHERE id = $1 AND status = 'running' AND runner_token_hash = $5`,
        [job.id, versionId, previewId, usageJson, tokenHash]
      );
      if (!updatedJob.rowCount) {
        throw new CompletionRejectedError('Job state changed concurrently while completing');
      }

      await client.query(
        `UPDATE factory_creations SET latest_version_id = $2, updated_at = now() WHERE id = $1`,
        [job.creation_id, versionId]
      );
      await appendJobEvent(client, job.id, {
        type: 'preview.ready',
        stage: 'ship',
        message: '候选版本已部署到隔离预览，可在系统窗口试用',
        payload: { version: job.version, mode: 'release' },
      });
      await appendJobEvent(client, job.id, {
        type: 'job.succeeded',
        stage: 'ship',
        message: 'Design → Build → Ship 全部验收通过',
        payload: { version: job.version, gates },
      });

      // Promote staged release directory before committing so no committed
      // 'approved' version can exist without its immutable release bundle on disk.
      await rm(releaseDir, { recursive: true, force: true });
      await mkdir(path.dirname(releaseDir), { recursive: true });
      await rename(stagedReleaseDir, releaseDir);
      promotedRelease = true;

      await client.query('COMMIT');
      finalStatus = 'succeeded';
      shouldRebuildGateway = true;
    } else {
      // Failure / cancelled / blocked path: keep every artifact and report for audit; never activate.
      const revoked = await client.query(
        `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
         WHERE job_id = $1 AND status = 'ready'`,
        [job.id]
      );
      if ((revoked.rowCount ?? 0) > 0) shouldRebuildGateway = true;

      const failureCode = cancelled
        ? 'cancelled'
        : completion.error?.code ??
          (evaluation.gates.design.some((gate) => gate.status !== 'pass')
            ? 'design_gate_failed'
            : evaluation.gates.build.some((gate) => gate.status !== 'pass')
              ? 'build_gate_failed'
              : 'test_gate_failed');
      const status = cancelled
        ? 'cancelled'
        : forceBudgetFail
          ? 'failed'
          : completion.status === 'blocked'
            ? 'blocked'
            : 'failed';
      const errorPayload = cancelled
        ? { code: 'cancelled', message: '任务已取消', retryable: false, evidenceRef: versionId }
        : forceBudgetFail && completion.error
          ? { ...completion.error, retryable: false, evidenceRef: versionId }
          : completion.error ?? {
              code: failureCode,
              message: (reasons[0] ?? 'Ship 验收未通过').slice(0, 600),
              retryable: false,
              evidenceRef: versionId,
            };

      const updatedJob = await client.query(
        `UPDATE factory_jobs SET status = $2, usage = $3::jsonb, error = $4::jsonb,
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = now(), updated_at = now()
         WHERE id = $1 AND runner_token_hash = $5 AND status IN ('running', 'cancelling')`,
        [job.id, status, usageJson, JSON.stringify(errorPayload), tokenHash]
      );
      if (!updatedJob.rowCount) {
        throw new CompletionRejectedError('Job state changed concurrently while settling');
      }
      await appendJobEvent(client, job.id, {
        type: cancelled ? 'job.cancelled' : status === 'blocked' ? 'job.blocked' : 'job.failed',
        stage: liveJob.stage,
        message: cancelled
          ? '任务已取消，Runner 与后代进程已停止'
          : status === 'blocked'
            ? '任务受基础设施限制阻塞，证据已保留'
            : forceBudgetFail
              ? '任务达到预算上限，按策略直接结束并保留证据'
              : '验收未通过，未产生可安装版本',
        payload: { reasons: reasons.slice(0, 8).map((reason) => reason.slice(0, 200)) },
      });
      await client.query('COMMIT');
      finalStatus = status;

      // Clean up staged files if a concurrent cancel turned an approved run into cancelled.
      if (stagedFilesReady) {
        await rm(stagedReleaseDir, { recursive: true, force: true }).catch(() => {});
        await rm(previewDir, { recursive: true, force: true }).catch(() => {});
      }
    }
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    if (stagedFilesReady) {
      await rm(stagedReleaseDir, { recursive: true, force: true }).catch(() => {});
      await rm(previewDir, { recursive: true, force: true }).catch(() => {});
      if (promotedRelease) {
        await rm(releaseDir, { recursive: true, force: true }).catch(() => {});
      }
    }
    throw error;
  } finally {
    client.release();
  }

  if (shouldRebuildGateway) {
    await rebuildGatewayRegistry(pool, config);
  }
  return { accepted: true, status: finalStatus };
}
