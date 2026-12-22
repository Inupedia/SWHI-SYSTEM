import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';
import type { OperationKind, ReleaseOperation } from '@swhi/app-factory-contracts';
import { AppManifestSchema, type AppManifest } from '@swhi/system-contracts';
import type { AppFactoryConfig } from '../config/env.js';
import type { AuthenticatedFactorySession } from '../auth/session.js';
import type { PlatformAuthClient } from '../auth/platform-client.js';

export interface CreationRow {
  id: string;
  owner_user_id: string;
  owner_login: string;
  app_id: string;
  title: string;
  state: 'active' | 'uninstalled';
  installed_version_id: string | null;
  catalog_revision: number;
}

export interface VersionRow {
  id: string;
  creation_id: string;
  app_id: string;
  version: string;
  status: string;
  manifest: unknown;
  official_origin: string;
  artifact_sha256: string | null;
  gates: unknown;
  reports: Record<string, unknown>;
}

export interface ReleaseOperationDeps {
  pool: Pool;
  config: AppFactoryConfig;
  platform: PlatformAuthClient;
  /** Optional test seam for fault-injection testing of pre/post-activation health probes. */
  healthChecker?: (
    version: VersionRow,
    ownerUserId: string
  ) => Promise<{ ok: boolean; detail: string }>;
}

const GATE_STAGES = ['design', 'build', 'ship'] as const;

export function gatesApproved(gates: unknown): boolean {
  if (!gates || typeof gates !== 'object') return false;
  const record = gates as Record<string, unknown>;
  return GATE_STAGES.every((stage) => record[stage] === 'pass');
}

export function parseManifest(version: VersionRow): AppManifest | null {
  const parsed = AppManifestSchema.safeParse(version.manifest);
  return parsed.success ? parsed.data : null;
}

export async function loadCreationForOwner(
  pool: Pool,
  creationId: string,
  ownerUserId: string
): Promise<CreationRow | null> {
  const result = await pool.query<CreationRow>(
    'SELECT id, owner_user_id, owner_login, app_id, title, state, installed_version_id, catalog_revision FROM factory_creations WHERE id = $1',
    [creationId]
  );
  const row = result.rows[0];
  return row && row.owner_user_id === ownerUserId ? row : null;
}

function mapOperation(row: Record<string, unknown>): ReleaseOperation {
  return {
    id: row.id as string,
    creationId: row.creation_id as string,
    jobId: (row.job_id as string | null) ?? null,
    kind: row.kind as ReleaseOperation['kind'],
    status: row.status as ReleaseOperation['status'],
    version: (row.version as string | null) ?? null,
    targetVersionId: (row.version_id as string | null) ?? null,
    expectedRevision: (row.expected_revision as number | null) ?? null,
    catalogRevision: (row.catalog_revision as number | null) ?? null,
    message: (row.message as string) ?? '',
    error: (row.error as ReleaseOperation['error']) ?? null,
    createdAt: (row.created_at as Date).toISOString(),
    updatedAt: (row.updated_at as Date).toISOString(),
  };
}

export async function loadOperation(
  pool: Pool,
  operationId: string,
  ownerUserId: string
): Promise<ReleaseOperation | null> {
  const result = await pool.query('SELECT * FROM factory_operations WHERE id = $1', [operationId]);
  const row = result.rows[0];
  if (!row || row.owner_user_id !== ownerUserId) return null;
  return mapOperation(row);
}

export async function loadLatestOperation(
  pool: Pool,
  creationId: string,
  ownerUserId: string
): Promise<ReleaseOperation | null> {
  const result = await pool.query(
    `SELECT * FROM factory_operations
     WHERE creation_id = $1 AND owner_user_id = $2
     ORDER BY created_at DESC, id DESC LIMIT 1`,
    [creationId, ownerUserId]
  );
  const row = result.rows[0];
  return row ? mapOperation(row) : null;
}

export interface CreateOperationInput {
  creationId: string;
  kind: OperationKind;
  versionId: string | null;
  version: string | null;
  expectedRevision: number;
  idempotencyKey: string;
}

export async function createOperation(
  pool: Pool,
  session: AuthenticatedFactorySession,
  input: CreateOperationInput
): Promise<{ id: string; reused: boolean }> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'SELECT id FROM factory_creations WHERE id = $1 AND owner_user_id = $2 FOR UPDATE',
      [input.creationId, session.user.id]
    );

    const existingRes = await client.query<{
      id: string;
      creation_id: string;
      kind: OperationKind;
    }>(
      'SELECT id, creation_id, kind FROM factory_operations WHERE owner_user_id = $1 AND idempotency_key = $2',
      [session.user.id, input.idempotencyKey]
    );
    const existing = existingRes.rows[0];
    if (existing) {
      if (existing.creation_id !== input.creationId || existing.kind !== input.kind) {
        throw Object.assign(new Error('幂等键对应了不同操作'), {
          statusCode: 409,
          code: 'IDEMPOTENCY_CONFLICT',
        });
      }
      await client.query('COMMIT');
      return { id: existing.id, reused: true };
    }

    const activeRes = await client.query<{ id: string }>(
      `SELECT id FROM factory_operations
       WHERE creation_id = $1 AND status IN ('pending', 'preparing', 'checking', 'activating')
       LIMIT 1`,
      [input.creationId]
    );
    if (activeRes.rows[0]) {
      throw Object.assign(new Error('该应用已有进行中的发布操作，请等待完成后再试'), {
        statusCode: 409,
        code: 'OPERATION_IN_PROGRESS',
      });
    }

    const id = randomUUID();
    await client.query(
      `INSERT INTO factory_operations (
         id, creation_id, owner_user_id, kind, status, version_id, version,
         expected_revision, idempotency_key, message
       ) VALUES ($1, $2, $3, $4, 'pending', $5, $6, $7, $8, '操作已受理')`,
      [
        id,
        input.creationId,
        session.user.id,
        input.kind,
        input.versionId,
        input.version,
        input.expectedRevision,
        input.idempotencyKey,
      ]
    );
    await client.query('COMMIT');
    return { id, reused: false };
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function setOperation(
  pool: Pool,
  operationId: string,
  status: ReleaseOperation['status'],
  message: string,
  extra: { catalogRevision?: number; revision?: number; error?: ReleaseOperation['error'] } = {}
): Promise<void> {
  await pool.query(
    `UPDATE factory_operations SET status = $2, message = $3,
       catalog_revision = COALESCE($4, catalog_revision), error = $5::jsonb, updated_at = now()
     WHERE id = $1`,
    [
      operationId,
      status,
      message.slice(0, 280),
      extra.revision ?? extra.catalogRevision ?? null,
      extra.error ? JSON.stringify(extra.error) : null,
    ]
  );
}

export async function commitLocalPublish(
  pool: Pool,
  params: {
    operationId: string;
    creationId: string;
    versionId: string;
    revision: number;
    message?: string;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const current = await client.query<{ installed_version_id: string | null }>(
      'SELECT installed_version_id FROM factory_creations WHERE id = $1 FOR UPDATE',
      [params.creationId]
    );
    const previousVersionId = current.rows[0]?.installed_version_id ?? null;
    if (previousVersionId && previousVersionId !== params.versionId) {
      await client.query(
        `UPDATE factory_versions SET status = 'superseded' WHERE id = $1 AND status = 'installed'`,
        [previousVersionId]
      );
    }
    await client.query(
      `UPDATE factory_versions SET status = 'installed', installed_at = now() WHERE id = $1`,
      [params.versionId]
    );
    await client.query(
      `UPDATE factory_creations SET installed_version_id = $2, state = 'active',
         catalog_revision = $3, updated_at = now() WHERE id = $1`,
      [params.creationId, params.versionId, params.revision]
    );
    await client.query(
      `UPDATE factory_operations SET status = 'completed', message = $3,
         catalog_revision = $2, error = NULL, updated_at = now() WHERE id = $1`,
      [params.operationId, params.revision, params.message ?? '已安装并出现在 Launchpad']
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function commitLocalUninstall(
  pool: Pool,
  params: {
    operationId: string;
    creationId: string;
    installedVersionId: string | null;
    revision: number;
    message?: string;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM factory_creations WHERE id = $1 FOR UPDATE', [
      params.creationId,
    ]);
    if (params.installedVersionId) {
      await client.query(
        `UPDATE factory_versions SET status = 'approved' WHERE id = $1 AND status = 'installed'`,
        [params.installedVersionId]
      );
    }
    await client.query(
      `UPDATE factory_creations SET installed_version_id = NULL, state = 'uninstalled',
         catalog_revision = $2, updated_at = now() WHERE id = $1`,
      [params.creationId, params.revision]
    );
    await client.query(
      `UPDATE factory_previews SET status = 'revoked', revoked_at = now()
       WHERE creation_id = $1 AND status = 'ready'`,
      [params.creationId]
    );
    await client.query(
      `UPDATE factory_operations SET status = 'completed', message = $3,
         catalog_revision = $2, error = NULL, updated_at = now() WHERE id = $1`,
      [params.operationId, params.revision, params.message ?? '已卸载并撤销授权']
    );
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}

export async function restoreLocalStateAfterPostHealthFailure(
  pool: Pool,
  params: {
    creationId: string;
    failedVersionId: string;
    previousVersion: VersionRow | null;
    compensatedRevision: number;
  }
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT id FROM factory_creations WHERE id = $1 FOR UPDATE', [
      params.creationId,
    ]);
    await client.query(
      `UPDATE factory_versions SET status = 'approved' WHERE id = $1 AND status = 'installed'`,
      [params.failedVersionId]
    );
    if (params.previousVersion) {
      await client.query(`UPDATE factory_versions SET status = 'installed' WHERE id = $1`, [
        params.previousVersion.id,
      ]);
      await client.query(
        `UPDATE factory_creations SET installed_version_id = $2, state = 'active',
           catalog_revision = $3, updated_at = now() WHERE id = $1`,
        [params.creationId, params.previousVersion.id, params.compensatedRevision]
      );
    } else {
      await client.query(
        `UPDATE factory_creations SET installed_version_id = NULL, state = 'active',
           catalog_revision = $2, updated_at = now() WHERE id = $1`,
        [params.creationId, params.compensatedRevision]
      );
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    client.release();
  }
}
