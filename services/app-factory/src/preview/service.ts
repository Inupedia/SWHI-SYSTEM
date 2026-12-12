import type { Pool } from 'pg';
import {
  PreviewDescriptorSchema,
  type PreviewDescriptor,
  type PreviewResponse,
} from '@swhi/app-factory-contracts';
import { AppManifestSchema, AppWindowConfigSchema } from '@swhi/system-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import { createGatewayTicket } from '../gateway/tickets.js';
import { rebuildGatewayRegistry } from '../gateway/registry.js';
import { newId } from '../domain/ids.js';
import { copyDirectory } from '../artifacts/store.js';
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
  expires_at: Date;
  version: string;
  title: string;
  manifest: unknown;
}

async function loadPreview(pool: Pool, previewId: string): Promise<PreviewRow | null> {
  const result = await pool.query<PreviewRow>(
    `SELECT p.*, v.version, c.title, v.manifest
     FROM factory_previews p
     JOIN factory_versions v ON v.id = p.version_id
     JOIN factory_creations c ON c.id = p.creation_id
     WHERE p.id = $1`,
    [previewId]
  );
  return result.rows[0] ?? null;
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
          expiresAt: existing.expires_at.toISOString(),
        };
      }
    }
  }

  // Reuse any active unexpired preview for this (creation, version) to avoid exhausting preview ports.
  const reusable = await pool.query<{ id: string; version_id: string; expires_at: Date }>(
    `SELECT id, version_id, expires_at FROM factory_previews
     WHERE creation_id = $1 AND version_id = $2 AND status = 'ready' AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [jobRow.creation_id, targetVersionId]
  );
  const activePreview = reusable.rows[0];
  if (activePreview) {
    return {
      previewId: activePreview.id,
      versionId: activePreview.version_id,
      status: 'ready',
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

  const portResult = await pool.query<{ port: number }>(
    `SELECT port FROM factory_previews WHERE status = 'ready' AND port >= $1 AND port < $2`,
    [config.previewPortBase, config.previewPortBase + config.previewPortCount]
  );
  const used = new Set(portResult.rows.map((row) => row.port));
  let port = config.previewPortBase;
  while (used.has(port) && port < config.previewPortBase + config.previewPortCount) port += 1;
  if (port >= config.previewPortBase + config.previewPortCount) {
    throw Object.assign(new Error('没有可用的预览 Origin'), { statusCode: 503, code: 'PREVIEW_CAPACITY' });
  }

  const previewId = newId();
  const origin = `${config.originScheme}://${config.publicHost}:${port}`;
  const sourceDir = path.join(config.artifactRoot, 'releases', target.app_id, target.version);
  const previewDir = path.join(config.artifactRoot, 'previews', previewId);
  await rm(previewDir, { recursive: true, force: true });
  await mkdir(previewDir, { recursive: true });
  await copyDirectory(sourceDir, previewDir);

  const expiresAt = new Date(Date.now() + config.previewTtlMinutes * 60_000);
  await pool.query(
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
  await pool.query('UPDATE factory_jobs SET preview_id = $2, updated_at = now() WHERE id = $1', [
    jobRow.id,
    previewId,
  ]);
  await rebuildGatewayRegistry(pool, config);
  return {
    previewId,
    versionId: target.id,
    status: 'ready',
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
  const manifest = AppManifestSchema.safeParse(preview.manifest);
  if (!manifest.success) {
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
  const window = AppWindowConfigSchema.safeParse(manifest.data.window);
  const previewAppId = `factory.preview.${preview.id.replace(/-/g, '').slice(0, 16)}`;
  return PreviewDescriptorSchema.parse({
    previewId: preview.id,
    creationId: preview.creation_id,
    versionId: preview.version_id,
    appId: previewAppId,
    title: preview.title,
    version: preview.version,
    status: 'ready',
    origin: preview.origin,
    entry: `${preview.origin}/#__gw=${ticket.token}`,
    capabilities: manifest.data.capabilities.filter(
      (capability: string) => capability === 'theme:read' || capability === 'window:title'
    ),
    window: window.success ? window.data : AppWindowConfigSchema.parse({}),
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
