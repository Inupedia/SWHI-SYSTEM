import type { Pool, PoolClient } from 'pg';
import { recordAuditEvent } from '../audit/audit-service.js';
import type {
  FactoryPublishRequest,
  FactoryUnpublishRequest,
} from './factory-schemas.js';

export class FactoryPublishError extends Error {
  readonly statusCode: number;
  readonly code: string;
  readonly currentRevision?: number;

  constructor(statusCode: number, code: string, message: string, currentRevision?: number) {
    super(message);
    this.name = 'FactoryPublishError';
    this.statusCode = statusCode;
    this.code = code;
    this.currentRevision = currentRevision;
  }
}

export interface FactoryPublishResult {
  appId: string;
  revision: number;
  operationId: string;
  idempotent: boolean;
}

export interface FactoryOperationLookupResult {
  found: boolean;
  operation: {
    operationId: string;
    action: 'publish' | 'unpublish';
    appId: string;
    userId: string;
    revision: number;
  } | null;
  app: {
    appId: string;
    enabled: boolean;
    revision: number;
  } | null;
}

/**
 * Authoritative read-only lookup used by App Factory startup & periodic
 * cross-DB reconciliation to determine whether a publish/unpublish operation
 * actually committed in the Platform Catalog database.
 */
export async function lookupFactoryPublishOperation(
  pool: Pool,
  operationId: string,
  appId?: string
): Promise<FactoryOperationLookupResult> {
  const opRes = await pool.query<OperationRow>(
    `SELECT ${OPERATION_COLUMNS} FROM app_factory_publish_operations WHERE operation_id = $1`,
    [operationId]
  );
  const op = opRes.rows[0] ?? null;
  const targetAppId = op?.app_id ?? appId ?? null;
  let app: FactoryOperationLookupResult['app'] = null;
  if (targetAppId) {
    const appRes = await pool.query<{ id: string; enabled: boolean; revision: number }>(
      `SELECT id, enabled, revision FROM apps WHERE id = $1`,
      [targetAppId]
    );
    const appRow = appRes.rows[0];
    if (appRow) {
      app = { appId: appRow.id, enabled: appRow.enabled, revision: appRow.revision };
    }
  }
  return {
    found: Boolean(op),
    operation: op
      ? {
          operationId,
          action: op.action === 'unpublish' ? 'unpublish' : 'publish',
          appId: op.app_id,
          userId: op.user_id,
          revision: op.revision,
        }
      : null,
    app,
  };
}

export interface OperationRow {
  action: string;
  app_id: string;
  user_id: string;
  revision: number;
}

export type OperationReplayDecision =
  | { kind: 'apply' }
  | { kind: 'replay'; revision: number }
  | { kind: 'conflict' };

export type RevisionCasDecision =
  | { ok: true }
  | { ok: false; currentRevision: number };

/** Pure idempotency decision shared by publish/unpublish. */
export function decideOperationReplay(
  existing: OperationRow | null,
  action: 'publish' | 'unpublish',
  appId: string,
  userId: string
): OperationReplayDecision {
  if (!existing) return { kind: 'apply' };
  if (existing.action === action && existing.app_id === appId && existing.user_id === userId) {
    return { kind: 'replay', revision: existing.revision };
  }
  return { kind: 'conflict' };
}

/**
 * Pure revision CAS decision. `existingRevision` is null when the app row does
 * not exist yet; a first publish must present expectedRevision 0.
 */
export function decideRevisionCas(
  existingRevision: number | null,
  expectedRevision: number
): RevisionCasDecision {
  const current = existingRevision ?? 0;
  return current === expectedRevision
    ? { ok: true }
    : { ok: false, currentRevision: current };
}

const OPERATION_COLUMNS = 'action, app_id, user_id, revision';

async function lockOperationScope(
  client: PoolClient,
  appId: string,
  operationId: string
): Promise<void> {
  // Serialize publishes per app, then per operation id. This makes the operation
  // table idempotency check race-free even for a missing first-publish row.
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
    `factory-publish:${appId}`,
  ]);
  await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [
    `factory-operation:${operationId}`,
  ]);
}

async function findOperation(
  client: PoolClient,
  operationId: string
): Promise<OperationRow | null> {
  const res = await client.query<OperationRow>(
    `SELECT ${OPERATION_COLUMNS} FROM app_factory_publish_operations WHERE operation_id = $1`,
    [operationId]
  );
  return res.rows[0] ?? null;
}

async function insertOperation(
  client: PoolClient,
  operationId: string,
  action: 'publish' | 'unpublish',
  appId: string,
  userId: string,
  revision: number
): Promise<void> {
  await client.query(
    `INSERT INTO app_factory_publish_operations (operation_id, action, app_id, user_id, revision)
     VALUES ($1, $2, $3, $4, $5)`,
    [operationId, action, appId, userId, revision]
  );
}

/**
 * Atomically upserts a generated-app manifest + owner grant and records an audit
 * event. Revision CAS and operation-id idempotency are enforced inside one
 * transaction under per-app advisory locks.
 */
export async function applyFactoryPublish(
  pool: Pool,
  input: FactoryPublishRequest,
  requestId: string
): Promise<FactoryPublishResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockOperationScope(client, input.appId, input.operationId);

    const existingOperation = await findOperation(client, input.operationId);
    const replay = decideOperationReplay(
      existingOperation,
      'publish',
      input.appId,
      input.userId
    );
    if (replay.kind === 'conflict') {
      throw new FactoryPublishError(
        409,
        'OPERATION_CONFLICT',
        'operationId was already used for a different publish operation'
      );
    }
    if (replay.kind === 'replay') {
      await client.query('COMMIT');
      return {
        appId: input.appId,
        revision: replay.revision,
        operationId: input.operationId,
        idempotent: true,
      };
    }

    const user = await client.query<{ id: string }>(
      `SELECT id FROM users WHERE id = $1 AND status = 'active'`,
      [input.userId]
    );
    if (!user.rows[0]) {
      throw new FactoryPublishError(400, 'INVALID_USER', 'Target user does not exist or is disabled');
    }

    const appRow = await client.query<{ revision: number }>(
      `SELECT revision FROM apps WHERE id = $1 FOR UPDATE`,
      [input.appId]
    );
    const existingRevision = appRow.rows[0]?.revision ?? null;
    const cas = decideRevisionCas(existingRevision, input.expectedRevision);
    if (!cas.ok) {
      throw new FactoryPublishError(
        409,
        'REVISION_CONFLICT',
        existingRevision === null
          ? 'App does not exist yet; first publish requires expectedRevision 0'
          : 'Catalog revision does not match expectedRevision',
        cas.currentRevision
      );
    }

    const updated = appRow.rows[0]
      ? await client.query<{ revision: number }>(
          `UPDATE apps
           SET manifest = $2::jsonb, enabled = $3, revision = revision + 1, updated_at = now()
           WHERE id = $1
           RETURNING revision`,
          [input.appId, JSON.stringify(input.manifest), input.enabled]
        )
      : await client.query<{ revision: number }>(
          `INSERT INTO apps (id, manifest, enabled, revision)
           VALUES ($1, $2::jsonb, $3, 1)
           RETURNING revision`,
          [input.appId, JSON.stringify(input.manifest), input.enabled]
        );
    const revision = updated.rows[0]!.revision;

    await client.query(
      `INSERT INTO app_grants (user_id, app_id, allowed_capabilities, granted_by)
       VALUES ($1, $2, $3, NULL)
       ON CONFLICT (user_id, app_id) DO UPDATE
       SET allowed_capabilities = EXCLUDED.allowed_capabilities,
           granted_by = EXCLUDED.granted_by,
           updated_at = now()`,
      [input.userId, input.appId, input.manifest.capabilities]
    );

    await insertOperation(
      client,
      input.operationId,
      'publish',
      input.appId,
      input.userId,
      revision
    );

    await recordAuditEvent(client, {
      actorId: null,
      action: 'catalog.factory.publish',
      targetType: 'app',
      targetId: input.appId,
      outcome: 'success',
      requestId,
      metadata: {
        operationId: input.operationId,
        revision,
        userId: input.userId,
      },
    });

    await client.query('COMMIT');
    return { appId: input.appId, revision, operationId: input.operationId, idempotent: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/**
 * Atomically disables a generated app and revokes the owner grant. Revision CAS
 * and operation-id idempotency mirror the publish path.
 */
export async function applyFactoryUnpublish(
  pool: Pool,
  input: FactoryUnpublishRequest,
  requestId: string
): Promise<FactoryPublishResult> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await lockOperationScope(client, input.appId, input.operationId);

    const existingOperation = await findOperation(client, input.operationId);
    const replay = decideOperationReplay(
      existingOperation,
      'unpublish',
      input.appId,
      input.userId
    );
    if (replay.kind === 'conflict') {
      throw new FactoryPublishError(
        409,
        'OPERATION_CONFLICT',
        'operationId was already used for a different publish operation'
      );
    }
    if (replay.kind === 'replay') {
      await client.query('COMMIT');
      return {
        appId: input.appId,
        revision: replay.revision,
        operationId: input.operationId,
        idempotent: true,
      };
    }

    const appRow = await client.query<{ revision: number }>(
      `SELECT revision FROM apps WHERE id = $1 FOR UPDATE`,
      [input.appId]
    );
    const row = appRow.rows[0];
    if (!row) {
      throw new FactoryPublishError(404, 'APP_NOT_FOUND', 'Generated app is not registered');
    }
    const cas = decideRevisionCas(row.revision, input.expectedRevision);
    if (!cas.ok) {
      throw new FactoryPublishError(
        409,
        'REVISION_CONFLICT',
        'Catalog revision does not match expectedRevision',
        cas.currentRevision
      );
    }

    const updated = await client.query<{ revision: number }>(
      `UPDATE apps
       SET enabled = false, revision = revision + 1, updated_at = now()
       WHERE id = $1
       RETURNING revision`,
      [input.appId]
    );
    const revision = updated.rows[0]!.revision;

    await client.query(`DELETE FROM app_grants WHERE user_id = $1 AND app_id = $2`, [
      input.userId,
      input.appId,
    ]);

    await insertOperation(
      client,
      input.operationId,
      'unpublish',
      input.appId,
      input.userId,
      revision
    );

    await recordAuditEvent(client, {
      actorId: null,
      action: 'catalog.factory.unpublish',
      targetType: 'app',
      targetId: input.appId,
      outcome: 'success',
      requestId,
      metadata: {
        operationId: input.operationId,
        revision,
        userId: input.userId,
      },
    });

    await client.query('COMMIT');
    return { appId: input.appId, revision, operationId: input.operationId, idempotent: false };
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}
