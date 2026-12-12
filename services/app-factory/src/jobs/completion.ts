import { mkdir, readFile, rm } from 'node:fs/promises';
import path from 'node:path';
import type { Pool } from 'pg';
import { RunnerCompletionSchema,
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
import { hashTemplateDirectory, sha256Text } from '../domain/hashes.js';

export class CompletionRejectedError extends Error {}

interface JobRow {
  id: string;
  creation_id: string;
  owner_user_id: string;
  app_id: string;
  version: string;
  attempt: number;
  stage: 'design' | 'build' | 'ship';
  lease_epoch: number;
  requirement: string;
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
  job: JobRow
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
    parsed.data.requirementSha256 !== sha256Text(job.requirement)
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

  const jobResult = await pool.query<JobRow>(
    'SELECT id, creation_id, owner_user_id, app_id, version, attempt, stage, lease_epoch, requirement, status, runner_token_hash, artifact_dir, created_at FROM factory_jobs WHERE id = $1',
    [rawBody.jobId]
  );
  const job = jobResult.rows[0];
  if (!job) throw new CompletionRejectedError('Unknown job');
  if (!job.runner_token_hash || sha256Hex(rawBody.token) !== job.runner_token_hash) {
    throw new CompletionRejectedError('Invalid runner token');
  }
  if (!['running', 'cancelling'].includes(job.status)) {
    throw new CompletionRejectedError(`Job is not executing (${job.status})`);
  }

  if (job.status === 'running' && completion.status === 'blocked' && completion.error?.retryable) {
    const automatic = ['provider_unavailable', 'runner_lost'].includes(completion.error.code) && job.lease_epoch < 3;
    const status = automatic ? 'queued' : 'blocked';
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const updated = await client.query(
        `UPDATE factory_jobs SET status = $3, error = $4::jsonb, usage = usage || $5::jsonb,
           runner_token_hash = NULL, lease_owner = NULL, lease_expires_at = NULL,
           finished_at = CASE WHEN $3 = 'queued' THEN NULL ELSE now() END, updated_at = now()
         WHERE id = $1 AND runner_token_hash = $2 AND status = 'running'`,
        [job.id, job.runner_token_hash, status, automatic ? null : JSON.stringify(completion.error),
          JSON.stringify(completion.usage)]
      );
      if (!updated.rowCount) throw new CompletionRejectedError('Job ownership changed while pausing');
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

  const manifestRecord = await loadManifestFromArtifacts(pool, config, job);
  const distRecord = await loadDistFromArtifacts(pool, config, job);
  const acceptanceRecord = await loadAcceptanceCriteriaFromArtifacts(pool, config, job);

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
    requirementSha256: sha256Text(job.requirement),
    templateSha256,
    manifestFromDisk: manifestRecord?.manifest ?? completion.manifest,
    manifestSha256FromDisk: manifestRecord?.sha256 ?? '',
    distSha256: distRecord?.sha256 ?? '',
    acceptanceCriteria: acceptanceRecord?.criteria ?? null,
    acceptanceCriteriaSha256: acceptanceRecord?.sha256 ?? null,
    artifacts: [...uniqueRefs.values()].map((ref) => ({ kind: ref.kind, sha256: ref.sha256 })),
  });
  const reasons = [...reasonPrefix, ...evaluation.reasons];
  const cancelled = completion.status === 'cancelled' || job.status === 'cancelling';
  const approved = !cancelled && reasons.length === 0 && evaluation.decision === 'approved';

  const now = new Date();
  const usage = completion.usage;
  const startedAt = new Date(job.created_at).toISOString();
  const durationMs = Math.max(0, now.getTime() - new Date(job.created_at).getTime());

  const proposedVersionId = newId();
  const versionStatus = cancelled ? 'failed' : approved ? 'approved' : 'failed';
  const gates = stageGateSummary(evaluation);

  const versionResult = await pool.query<{ id: string }>(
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
     WHERE factory_versions.job_id = EXCLUDED.job_id AND factory_versions.status = 'failed'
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
    const releaseDir = path.join(config.artifactRoot, 'releases', job.app_id, job.version);
    await rm(releaseDir, { recursive: true, force: true });
    await mkdir(releaseDir, { recursive: true });
    await copyDirectory(
      resolveInside(config.artifactRoot, distRecord.relativePath),
      releaseDir
    );

    const previewId = newId();
    const previewPort = await pool.query<{ port: number | null }>(
      `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
      [config.previewPortBase, config.previewPortBase + config.previewPortCount]
    );
    const usedPorts = new Set(previewPort.rows.map((row) => row.port));
    let port = config.previewPortBase;
    while (usedPorts.has(port)) port += 1;
    if (port >= config.previewPortBase + config.previewPortCount) {
      throw new CompletionRejectedError('No preview origin available');
    }
    const previewOrigin = `${config.originScheme}://${config.publicHost}:${port}`;
    const previewDir = path.join(config.artifactRoot, 'previews', previewId);
    await rm(previewDir, { recursive: true, force: true });
    await mkdir(previewDir, { recursive: true });
    await copyDirectory(resolveInside(config.artifactRoot, distRecord.relativePath), previewDir);

    const expiresAt = new Date(Date.now() + config.previewTtlMinutes * 60_000);
    await pool.query(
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
        previewOrigin,
        port,
        `previews/${previewId}`,
        distRecord.sha256,
        expiresAt,
      ]
    );

    await pool.query(
      `UPDATE factory_jobs SET status = 'succeeded', stage = 'ship', candidate_version_id = $2,
         preview_id = $3, usage = $4::jsonb, error = NULL, finished_at = now(), updated_at = now()
       WHERE id = $1`,
      [
        job.id,
        versionId,
        previewId,
        JSON.stringify({
          modelCalls: usage.modelCalls,
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          ...(usage.totalTokens === undefined ? {} : { totalTokens: usage.totalTokens }),
          subagents: usage.subagents,
          startedAt,
          finishedAt: now.toISOString(),
          durationMs,
        }),
      ]
    );
    await pool.query(
      `UPDATE factory_creations SET latest_version_id = $2, updated_at = now() WHERE id = $1`,
      [job.creation_id, versionId]
    );
    await appendJobEvent(pool, job.id, {
      type: 'preview.ready',
      stage: 'ship',
      message: '候选版本已部署到隔离预览，可在系统窗口试用',
      payload: { version: job.version },
    });
    await appendJobEvent(pool, job.id, {
      type: 'job.succeeded',
      stage: 'ship',
      message: 'Design → Build → Ship 全部验收通过',
      payload: { version: job.version, gates },
    });
    await rebuildGatewayRegistry(pool, config);
    return { accepted: true, status: 'succeeded' };
  }

  // Failure path: keep every artifact and report for audit; never activate.
  const failureCode = cancelled
    ? 'cancelled'
    : completion.error?.code ??
      (evaluation.gates.design.some((gate) => gate.status !== 'pass')
        ? 'design_gate_failed'
        : evaluation.gates.build.some((gate) => gate.status !== 'pass')
          ? 'build_gate_failed'
          : 'test_gate_failed');
  const status = cancelled ? 'cancelled' : completion.status === 'blocked' ? 'blocked' : 'failed';
  await pool.query(
    `UPDATE factory_jobs SET status = $2, usage = $3::jsonb, error = $4::jsonb,
       finished_at = now(), updated_at = now() WHERE id = $1`,
    [
      job.id,
      status,
      JSON.stringify({
        modelCalls: usage.modelCalls,
        inputTokens: usage.inputTokens,
        outputTokens: usage.outputTokens,
        ...(usage.totalTokens === undefined ? {} : { totalTokens: usage.totalTokens }),
        subagents: usage.subagents,
        startedAt,
        finishedAt: now.toISOString(),
        durationMs,
      }),
      JSON.stringify(
        completion.error ?? {
          code: failureCode,
          message: (cancelled ? '任务已取消' : reasons[0] ?? 'Ship 验收未通过').slice(0, 600),
          retryable: false,
          evidenceRef: versionId,
        }
      ),
    ]
  );
  await appendJobEvent(pool, job.id, {
    type: cancelled ? 'job.cancelled' : status === 'blocked' ? 'job.blocked' : 'job.failed',
    stage: job.stage,
    message: cancelled
      ? '任务已取消，Runner 与后代进程已停止'
      : status === 'blocked'
        ? '任务受基础设施限制阻塞，证据已保留'
        : '验收未通过，未产生可安装版本',
    payload: { reasons: reasons.slice(0, 8).map((reason) => reason.slice(0, 200)) },
  });
  return { accepted: true, status };
}
