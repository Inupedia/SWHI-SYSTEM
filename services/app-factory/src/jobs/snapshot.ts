import type { Pool } from 'pg';
import {
  JobBudgetSchema,
  JobErrorSchema,
  JobSnapshotSchema,
  JobUsageSchema,
  type JobEvent,
  type JobSnapshot,
  type JobStage,
  type JobStatus,
  type JobPreviewState,
  type JobProgress,
  type VersionSummary,
  type CreationSummary,
  type CreationDetail,
  type VersionStatus,
  type VersionGateSummary,
} from '@swhi/app-factory-contracts';
import { mapJobEventRow, type JobEventRow } from './events.js';

export interface JobRow {
  id: string;
  creation_id: string;
  owner_user_id: string;
  kind: 'create' | 'refine';
  attempt: number;
  stage: JobStage;
  status: JobStatus;
  requirement: string;
  requirement_version: number;
  feedback: string | null;
  base_version_id: string | null;
  app_id: string;
  version: string;
  budget: unknown;
  usage: unknown;
  preview_id: string | null;
  preview_status: string | null;
  preview_stage?: string | null;
  preview_expires_at: Date | null;
  candidate_version: string | null;
  candidate_version_status?: string | null;
  error: unknown;
  created_at: Date;
  updated_at: Date;
  started_at: Date | null;
  finished_at: Date | null;
  lease_owner: string | null;
  lease_epoch: number;
  lease_expires_at: Date | null;
  runner_token_hash: string | null;
  workspace_path: string | null;
  dsh_home: string | null;
  artifact_dir: string | null;
  dsh_session_id: string | null;
  cancel_requested_at: Date | null;
}

export interface VersionRow {
  id: string;
  creation_id: string;
  job_id: string;
  app_id: string;
  version: string;
  status: VersionStatus;
  manifest: unknown;
  official_origin: string;
  preview_origin: string | null;
  source_sha256: string | null;
  manifest_sha256: string | null;
  artifact_sha256: string | null;
  dist_relative_path: string | null;
  gates: unknown;
  reports: Record<string, unknown>;
  created_at: Date;
  approved_at: Date | null;
  installed_at: Date | null;
}

export interface CreationRow {
  id: string;
  owner_user_id: string;
  owner_login: string;
  app_id: string;
  title: string;
  requirement: string;
  state: 'active' | 'uninstalled';
  installed_version_id: string | null;
  latest_job_id: string | null;
  latest_version_id: string | null;
  catalog_revision: number;
  created_at: Date;
  updated_at: Date;
}

const STAGE_ORDER: JobStage[] = ['design', 'build', 'ship'];

function deriveProgress(
  status: JobStatus,
  stage: JobStage,
  completedStages: number,
  lastEvent: { type: string; stage: string | null; message: string } | null
): JobProgress {
  if (status === 'succeeded') {
    return { stage: 'ship', message: '应用已通过全部验收', percent: 100 };
  }
  if (status === 'cancelled') {
    return { stage, message: '任务已取消', percent: 0 };
  }
  if (status === 'failed' || status === 'blocked') {
    return { stage, message: lastEvent?.message ?? '任务未完成', percent: 0 };
  }
  if (status === 'queued') {
    const completed = Math.min(3, Math.max(0, completedStages));
    return {
      stage,
      message: completed > 0 ? '已排队，等待从检查点继续' : '已排队，等待 runner 接单',
      percent: completed > 0 ? Math.min(90, 4 + completed * 31) : 2,
    };
  }
  if (status === 'cancelling') {
    return { stage, message: '正在停止模型与后台进程…', percent: 0 };
  }
  const completed = Math.min(3, Math.max(0, completedStages));
  const percent = Math.min(96, 4 + completed * 31 + (lastEvent?.type === 'agent.activity' ? 6 : 0));
  return {
    stage,
    message: lastEvent?.message ?? '工程智能体正在工作',
    percent,
  };
}

type VersionSummaryRow = Pick<
  VersionRow,
  | 'id'
  | 'creation_id'
  | 'version'
  | 'status'
  | 'official_origin'
  | 'source_sha256'
  | 'artifact_sha256'
  | 'gates'
  | 'created_at'
  | 'approved_at'
  | 'installed_at'
>;

const VERSION_SUMMARY_COLUMNS = `id, creation_id, version, status, official_origin,
  source_sha256, artifact_sha256, gates, created_at, approved_at, installed_at`;

function buildJobSnapshot(
  job: JobRow,
  completedStages: number,
  last: { type: string; stage: string | null; message: string } | null
): JobSnapshot {
  let preview: JobPreviewState = {
    available: false,
    previewId: job.preview_id,
    version: null,
    status: null,
    expiresAt: null,
  };
  if (job.preview_id) {
    const previewAvailable =
      job.preview_status === 'ready' &&
      job.preview_expires_at !== null &&
      job.preview_expires_at.getTime() > Date.now();
    const isPrototype =
      job.preview_stage === 'prototype' || job.candidate_version_status === 'candidate';
    preview = {
      available: previewAvailable,
      previewId: job.preview_id,
      version: job.candidate_version,
      status: previewAvailable
        ? isPrototype
          ? 'prototype'
          : 'ready'
        : job.preview_status === 'revoked'
          ? 'revoked'
          : 'expired',
      expiresAt: job.preview_expires_at?.toISOString() ?? null,
    };
  }

  const parsedBudget = JobBudgetSchema.safeParse(job.budget);
  const parsedUsage = JobUsageSchema.safeParse(job.usage);
  const parsedError = JobErrorSchema.safeParse(job.error);

  return JobSnapshotSchema.parse({
    id: job.id,
    creationId: job.creation_id,
    kind: job.kind,
    stage: job.stage,
    status: job.status,
    attempt: job.attempt,
    requirement: job.requirement,
    feedback: job.feedback,
    baseVersionId: job.base_version_id,
    progress: deriveProgress(job.status, job.stage, completedStages, last),
    budget: parsedBudget.success
      ? parsedBudget.data
      : {
          maxModelCalls: 0,
          maxTokens: 0,
          maxSubagents: 3,
          deadlineAt: null,
        },
    usage: parsedUsage.success
      ? parsedUsage.data
      : { modelCalls: 0, inputTokens: 0, outputTokens: 0, totalTokens: 0, subagents: 0, startedAt: null, finishedAt: null, durationMs: null },
    preview,
    candidateVersion: job.candidate_version,
    error: parsedError.success ? parsedError.data : null,
    createdAt: job.created_at.toISOString(),
    updatedAt: job.updated_at.toISOString(),
    startedAt: job.started_at?.toISOString() ?? null,
    finishedAt: job.finished_at?.toISOString() ?? null,
  });
}

export async function loadJobSnapshot(pool: Pool, jobId: string): Promise<JobSnapshot | null> {
  const jobResult = await pool.query<JobRow>(
    `SELECT j.*, p.status AS preview_status, p.expires_at AS preview_expires_at,
            v.version AS candidate_version, v.status AS candidate_version_status
     FROM factory_jobs j
     LEFT JOIN factory_previews p ON p.id = j.preview_id
     LEFT JOIN factory_versions v ON v.id = j.candidate_version_id
     WHERE j.id = $1`,
    [jobId]
  );
  const job = jobResult.rows[0];
  if (!job) return null;

  const [events, completedResult] = await Promise.all([
    pool.query<Pick<JobEventRow, 'type' | 'stage' | 'message'>>(
      `SELECT type, stage, message
       FROM factory_job_events WHERE job_id = $1 ORDER BY seq DESC LIMIT 1`,
      [jobId]
    ),
    pool.query<{ count: string }>(
      `SELECT count(*)::text AS count FROM factory_job_events
       WHERE job_id = $1 AND type = 'stage.completed'`,
      [jobId]
    ),
  ]);
  const last = events.rows[0]
    ? { type: events.rows[0].type, stage: events.rows[0].stage, message: events.rows[0].message }
    : null;
  const completedStages = Number(completedResult.rows[0]?.count ?? '0');

  return buildJobSnapshot(job, completedStages, last);
}

export async function loadJobEvents(
  pool: Pool,
  jobId: string,
  after: number,
  limit: number
): Promise<{ events: JobEvent[]; nextAfter: number; resyncRequired: boolean }> {
  const minSeq = await pool.query<{ min: string | null }>(
    'SELECT MIN(seq)::text AS min FROM factory_job_events WHERE job_id = $1',
    [jobId]
  );
  const min = minSeq.rows[0]?.min ? Number(minSeq.rows[0].min) : null;
  const resyncRequired = min !== null && after > 0 && after < min - 1;

  const result = await pool.query<JobEventRow>(
    `SELECT job_id, seq, schema_version, type, stage, at, message, payload
     FROM factory_job_events WHERE job_id = $1 AND seq > $2 ORDER BY seq ASC LIMIT $3`,
    [jobId, after, Math.min(200, Math.max(1, limit))]
  );
  const events = result.rows.map(mapJobEventRow);
  return {
    events,
    nextAfter: events.length > 0 ? (events[events.length - 1]?.seq ?? after) : after,
    resyncRequired,
  };
}

export async function getCompanyStagesUsed(pool: Pool, jobId: string): Promise<JobStage[]> {
  const result = await pool.query<{ stage: string }>(
    `SELECT DISTINCT stage FROM factory_job_events WHERE job_id = $1 AND stage IS NOT NULL`,
    [jobId]
  );
  const set = new Set(result.rows.map((row) => row.stage));
  return STAGE_ORDER.filter((stage) => set.has(stage));
}

function mapVersion(row: VersionSummaryRow, installedVersionId: string | null): VersionSummary {
  const gatesRaw = row.gates as
    | { design?: string; build?: string; ship?: string }
    | null;
  const gates: VersionGateSummary | null =
    gatesRaw && gatesRaw.design && gatesRaw.build && gatesRaw.ship
      ? {
          design: gatesRaw.design as VersionGateSummary['design'],
          build: gatesRaw.build as VersionGateSummary['build'],
          ship: gatesRaw.ship as VersionGateSummary['ship'],
        }
      : null;
  return {
    id: row.id,
    version: row.version,
    status: row.status,
    sourceSha256: row.source_sha256,
    artifactSha256: row.artifact_sha256,
    origin: row.official_origin as VersionSummary['origin'],
    gates,
    createdAt: row.created_at.toISOString(),
    approvedAt: row.approved_at?.toISOString() ?? null,
    installedAt: row.installed_at?.toISOString() ?? null,
    rollbackEligible:
      row.id !== installedVersionId &&
      ['approved', 'installed', 'superseded'].includes(row.status) &&
      Boolean(row.artifact_sha256),
  };
}

export async function loadCreationDetail(
  pool: Pool,
  creationId: string
): Promise<Omit<CreationDetail, 'latestOperation' | 'refinementHistory'> | null> {
  const creationResult = await pool.query<CreationRow>(
    'SELECT * FROM factory_creations WHERE id = $1',
    [creationId]
  );
  const creation = creationResult.rows[0];
  if (!creation) return null;

  const versionsResult = await pool.query<VersionSummaryRow>(
    `SELECT ${VERSION_SUMMARY_COLUMNS} FROM factory_versions WHERE creation_id = $1 ORDER BY created_at DESC LIMIT 100`,
    [creationId]
  );
  const versions = versionsResult.rows.map((row) =>
    mapVersion(
      row,
      row.id === creation.installed_version_id ? row.id : creation.installed_version_id
    )
  );

  const latestJobId =
    creation.latest_job_id ??
    (
      await pool.query<{ id: string }>(
        `SELECT id FROM factory_jobs WHERE creation_id = $1 ORDER BY created_at DESC LIMIT 1`,
        [creationId]
      )
    ).rows[0]?.id ??
    null;

  const activeJobResult = await pool.query<{ id: string }>(
    `SELECT id FROM factory_jobs
     WHERE creation_id = $1 AND status IN ('queued', 'running', 'cancelling')
     ORDER BY created_at DESC LIMIT 1`,
    [creationId]
  );
  const activeJob = activeJobResult.rows[0]?.id
    ? await loadJobSnapshot(pool, activeJobResult.rows[0].id)
    : null;
  const latestJob = latestJobId ? await loadJobSnapshot(pool, latestJobId) : null;

  const installedVersion = versions.find(
    (version) => version.id === creation.installed_version_id
  );

  return {
    id: creation.id,
    appId: creation.app_id,
    title: creation.title,
    state: creation.state,
    createdAt: creation.created_at.toISOString(),
    updatedAt: creation.updated_at.toISOString(),
    installedVersion: installedVersion?.version ?? null,
    latestVersion: versions[0] ?? null,
    versionCount: versions.length,
    activeJob,
    catalogRevision: creation.catalog_revision,
    requirement: creation.requirement,
    latestJob,
    versions,
  };
}

export async function loadRefinementHistory(
  pool: Pool,
  creationId: string,
  ownerUserId: string
): Promise<CreationDetail['refinementHistory']> {
  const { rows } = await pool.query<Pick<JobRow, 'id' | 'feedback' | 'status' | 'base_version_id' | 'created_at'>>(
    `SELECT id, feedback, status, base_version_id, created_at FROM factory_jobs
     WHERE creation_id = $1 AND owner_user_id = $2 AND kind = 'refine'
     ORDER BY created_at DESC, id DESC LIMIT 20`,
    [creationId, ownerUserId]
  );
  return rows.map((row) => ({
    id: row.id,
    feedback: row.feedback,
    status: row.status,
    baseVersionId: row.base_version_id,
    createdAt: row.created_at.toISOString(),
  }));
}

export function encodeCursor(createdAt: Date, id: string): string {
  return Buffer.from(`${createdAt.toISOString()}|${id}`, 'utf8').toString('base64url');
}

export function decodeCursor(cursor: string): { createdAt: string; id: string } | null {
  try {
    const raw = Buffer.from(cursor, 'base64url').toString('utf8');
    const separator = raw.lastIndexOf('|');
    if (separator <= 0) return null;
    const createdAt = raw.slice(0, separator);
    const id = raw.slice(separator + 1);
    if (Number.isNaN(Date.parse(createdAt)) || id.length < 8) return null;
    return { createdAt, id };
  } catch {
    return null;
  }
}

export async function listCreationSummaries(
  pool: Pool,
  ownerUserId: string,
  cursor: { createdAt: string; id: string } | null,
  limit: number
): Promise<{ creations: CreationSummary[]; nextCursor: string | null }> {
  const query = cursor
    ? pool.query<CreationRow>(
        `SELECT * FROM factory_creations
         WHERE owner_user_id = $1 AND (created_at, id) < ($2::timestamptz, $3::uuid)
         ORDER BY created_at DESC, id DESC LIMIT $4`,
        [ownerUserId, cursor.createdAt, cursor.id, limit]
      )
    : pool.query<CreationRow>(
        `SELECT * FROM factory_creations WHERE owner_user_id = $1
         ORDER BY created_at DESC, id DESC LIMIT $2`,
        [ownerUserId, limit]
      );

  const rows = (await query).rows;
  if (rows.length === 0) {
    return { creations: [], nextCursor: null };
  }

  const creationIds = rows.map((row) => row.id);
  const [versionsRes, activeJobsRes] = await Promise.all([
    pool.query<VersionSummaryRow>(
      `SELECT ${VERSION_SUMMARY_COLUMNS}
       FROM factory_versions
       WHERE creation_id = ANY($1::uuid[])
       ORDER BY creation_id, created_at DESC`,
      [creationIds]
    ),
    pool.query<JobRow>(
      `SELECT DISTINCT ON (j.creation_id)
              j.*, p.status AS preview_status, p.expires_at AS preview_expires_at,
              v.version AS candidate_version, v.status AS candidate_version_status
       FROM factory_jobs j
       LEFT JOIN factory_previews p ON p.id = j.preview_id
       LEFT JOIN factory_versions v ON v.id = j.candidate_version_id
       WHERE j.creation_id = ANY($1::uuid[]) AND j.status IN ('queued', 'running', 'cancelling')
       ORDER BY j.creation_id, j.created_at DESC`,
      [creationIds]
    ),
  ]);

  const versionsByCreation = new Map<string, VersionSummaryRow[]>();
  for (const row of versionsRes.rows) {
    const list = versionsByCreation.get(row.creation_id);
    if (list) list.push(row);
    else versionsByCreation.set(row.creation_id, [row]);
  }

  const activeJobIds = activeJobsRes.rows.map((job) => job.id);
  const lastEventByJob = new Map<string, { type: string; stage: string | null; message: string }>();
  const completedStagesByJob = new Map<string, number>();

  if (activeJobIds.length > 0) {
    const [lastEventsRes, completedCountsRes] = await Promise.all([
      pool.query<{ job_id: string; type: string; stage: string | null; message: string }>(
        `SELECT DISTINCT ON (job_id) job_id, type, stage, message
         FROM factory_job_events
         WHERE job_id = ANY($1::uuid[])
         ORDER BY job_id, seq DESC`,
        [activeJobIds]
      ),
      pool.query<{ job_id: string; count: string }>(
        `SELECT job_id, count(*)::text AS count
         FROM factory_job_events
         WHERE job_id = ANY($1::uuid[]) AND type = 'stage.completed'
         GROUP BY job_id`,
        [activeJobIds]
      ),
    ]);
    for (const ev of lastEventsRes.rows) {
      lastEventByJob.set(ev.job_id, { type: ev.type, stage: ev.stage, message: ev.message });
    }
    for (const row of completedCountsRes.rows) {
      completedStagesByJob.set(row.job_id, Number(row.count) || 0);
    }
  }

  const activeJobByCreation = new Map<string, JobSnapshot>();
  for (const job of activeJobsRes.rows) {
    activeJobByCreation.set(
      job.creation_id,
      buildJobSnapshot(job, completedStagesByJob.get(job.id) ?? 0, lastEventByJob.get(job.id) ?? null)
    );
  }

  const creations: CreationSummary[] = rows.map((creation) => {
    const rawVersions = versionsByCreation.get(creation.id) ?? [];
    const latestRaw = rawVersions[0];
    const installedRaw = creation.installed_version_id
      ? rawVersions.find((v) => v.id === creation.installed_version_id)
      : undefined;
    return {
      id: creation.id,
      appId: creation.app_id,
      title: creation.title,
      state: creation.state,
      createdAt: creation.created_at.toISOString(),
      updatedAt: creation.updated_at.toISOString(),
      installedVersion: installedRaw?.version ?? null,
      latestVersion: latestRaw ? mapVersion(latestRaw, creation.installed_version_id) : null,
      versionCount: rawVersions.length,
      activeJob: activeJobByCreation.get(creation.id) ?? null,
      catalogRevision: creation.catalog_revision,
    };
  });
  const last = creations[creations.length - 1];
  return {
    creations,
    nextCursor:
      rows.length === limit && last ? encodeCursor(new Date(last.createdAt), last.id) : null,
  };
}
