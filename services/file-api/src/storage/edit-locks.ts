import type { FileEditLockSummary } from '@swhi/system-contracts';
import type { PoolClient } from 'pg';
import type { FileActor, FileQueries } from '../auth/scope.js';
import { matchesIfMatch } from '../http/idempotency.js';
import { StorageError } from './adapter.js';

export interface EditLockRow {
  node_id: string;
  lock_token: string;
  holder_user_id: string;
  holder_login: string;
  holder_display_name: string;
  client_app: string;
  client_host: string | null;
  base_version_id: string | null;
  base_etag: string | null;
  reason: string;
  acquired_at: Date;
  renewed_at: Date;
  expires_at: Date;
}

export const DEFAULT_EDIT_LOCK_TTL_SECONDS = 1800; // 30 minutes
export const MIN_EDIT_LOCK_TTL_SECONDS = 60;
export const MAX_EDIT_LOCK_TTL_SECONDS = 86_400; // 24 hours

export function clampEditLockTtl(seconds?: number): number {
  const val = seconds ?? DEFAULT_EDIT_LOCK_TTL_SECONDS;
  return Math.max(MIN_EDIT_LOCK_TTL_SECONDS, Math.min(MAX_EDIT_LOCK_TTL_SECONDS, Math.floor(val)));
}

export function mapEditLockSummary(row: EditLockRow, actorUserId: string): FileEditLockSummary {
  return {
    holderUserId: row.holder_user_id,
    holderLogin: row.holder_login,
    holderDisplayName: row.holder_display_name || row.holder_login,
    clientApp: row.client_app,
    clientHost: row.client_host,
    baseVersionId: row.base_version_id,
    reason: row.reason,
    acquiredAt: row.acquired_at instanceof Date ? row.acquired_at.toISOString() : String(row.acquired_at),
    renewedAt: row.renewed_at instanceof Date ? row.renewed_at.toISOString() : String(row.renewed_at),
    expiresAt: row.expires_at instanceof Date ? row.expires_at.toISOString() : String(row.expires_at),
    ownedByMe: row.holder_user_id === actorUserId,
  };
}

/**
 * Pure policy evaluation for whether an active edit lock permits a mutation.
 */
export function evaluateEditLockMutationPolicy(params: {
  lock: {
    holderUserId: string;
    holderLogin: string;
    lockToken: string;
    clientApp: string;
    expiresAt: Date;
  } | null;
  actorUserId: string;
  providedLockToken?: string;
  providedIfMatch?: string;
  currentEtag: string | null;
  requireIfMatchWhenLocked?: boolean;
  now?: Date;
}): { allowed: true } | { allowed: false; code: 'EDIT_LOCKED' | 'EDIT_LOCK_TOKEN_REQUIRED' | 'CONFLICT'; message: string } {
  const now = params.now ?? new Date();
  if (!params.lock || params.lock.expiresAt.getTime() <= now.getTime()) {
    return { allowed: true };
  }

  if (params.lock.holderUserId !== params.actorUserId) {
    return {
      allowed: false,
      code: 'EDIT_LOCKED',
      message: `File is currently checked out for editing by ${params.lock.holderLogin} (${params.lock.clientApp}) until ${params.lock.expiresAt.toISOString()}`,
    };
  }

  if (!params.providedLockToken || params.providedLockToken !== params.lock.lockToken) {
    return {
      allowed: false,
      code: 'EDIT_LOCK_TOKEN_REQUIRED',
      message: 'File is checked out; matching X-Edit-Lock-Token header is required to mutate it',
    };
  }

  if (
    (params.requireIfMatchWhenLocked ?? true) &&
    !matchesIfMatch(params.providedIfMatch, params.currentEtag, { required: true })
  ) {
    return {
      allowed: false,
      code: 'CONFLICT',
      message: 'Checked-out file mutation requires a matching If-Match ETag header',
    };
  }

  return { allowed: true };
}

export async function getActiveEditLock(
  db: FileQueries,
  nodeId: string
): Promise<EditLockRow | null> {
  const {
    rows: [row],
  } = await db.query<EditLockRow>(
    `SELECT * FROM fs_edit_locks
     WHERE node_id = $1 AND expires_at > now()`,
    [nodeId]
  );
  return row ?? null;
}

/**
 * Enforces exclusive CAD/WPS edit-lock ownership and strict If-Match ETag precondition
 * inside any mutating file transaction (`upload?replaceId`, `resumable`, `PATCH`, `DELETE`, `relocate`, `restore version`).
 */
export async function assertEditLockAllowsMutation(
  db: PoolClient,
  input: {
    nodeId: string;
    actor: FileActor;
    lockToken?: string;
    ifMatch?: string;
    currentEtag: string | null;
    requireIfMatchWhenLocked?: boolean;
  }
): Promise<EditLockRow | null> {
  const {
    rows: [row],
  } = await db.query<EditLockRow>(
    `SELECT * FROM fs_edit_locks WHERE node_id = $1 FOR UPDATE`,
    [input.nodeId]
  );
  if (!row) return null;

  if (row.expires_at.getTime() <= Date.now()) {
    await db.query('DELETE FROM fs_edit_locks WHERE node_id = $1', [input.nodeId]);
    return null;
  }

  const verdict = evaluateEditLockMutationPolicy({
    lock: {
      holderUserId: row.holder_user_id,
      holderLogin: row.holder_login,
      lockToken: row.lock_token,
      clientApp: row.client_app,
      expiresAt: row.expires_at,
    },
    actorUserId: input.actor.id,
    providedLockToken: input.lockToken,
    providedIfMatch: input.ifMatch,
    currentEtag: input.currentEtag,
    requireIfMatchWhenLocked: input.requireIfMatchWhenLocked,
  });

  if (!verdict.allowed) {
    throw new StorageError(verdict.code, verdict.message, 409);
  }
  return row;
}
