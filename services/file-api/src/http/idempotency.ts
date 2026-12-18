import { createHash } from 'node:crypto';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Pool } from 'pg';
import { sendError } from '../auth/session.js';

const IDEMPOTENCY_TTL_SQL = "interval '24 hours'";
const MAX_IDEMPOTENCY_KEY_LEN = 128;

function compareCodeUnit(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map((item) => canonicalize(item));
  if (value !== null && typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort(compareCodeUnit)) {
      const entry = (value as Record<string, unknown>)[key];
      if (entry !== undefined) out[key] = canonicalize(entry);
    }
    return out;
  }
  return value;
}

export function hashIdempotencyPayload(payload: unknown): string {
  const serialized = JSON.stringify(canonicalize(payload));
  return createHash('sha256').update(serialized).digest('hex');
}

export function extractIdempotencyKey(request: FastifyRequest): {
  key: string | null;
  invalid: boolean;
} {
  const raw = request.headers['idempotency-key'];
  if (raw === undefined) return { key: null, invalid: false };
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return { key: null, invalid: true };
  const trimmed = value.trim();
  if (!trimmed) return { key: null, invalid: false };
  if (trimmed.length > MAX_IDEMPOTENCY_KEY_LEN || /[\r\n\0]/.test(trimmed)) {
    return { key: null, invalid: true };
  }
  return { key: trimmed, invalid: false };
}

export function extractIfMatchHeader(request: FastifyRequest): string | undefined {
  const raw = request.headers['if-match'];
  if (raw === undefined) return undefined;
  const value = Array.isArray(raw) ? raw.join(',') : raw;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

export function extractEditLockTokenHeader(request: FastifyRequest): string | undefined {
  const raw = request.headers['x-edit-lock-token'];
  if (raw === undefined) return undefined;
  const value = Array.isArray(raw) ? raw[0] : raw;
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : undefined;
}

/**
 * Evaluates an HTTP If-Match precondition against a node's current strong ETag.
 * By default returns true when no If-Match header is provided; pass `{ required: true }`
 * (e.g. for CAD edit-locked files or strict version checks) to reject missing If-Match headers.
 */
export function matchesIfMatch(
  ifMatch: string | undefined,
  currentEtag: string | null,
  options: { required?: boolean } = {}
): boolean {
  const required = options.required ?? false;
  if (!ifMatch) return !required;
  const trimmed = ifMatch.trim();
  if (!trimmed) return !required;
  if (trimmed === '*') return !required || Boolean(currentEtag);
  if (!currentEtag) return false;

  const stripQuotes = (v: string) =>
    v.length >= 2 && v.startsWith('"') && v.endsWith('"') ? v.slice(1, -1) : v;
  const currentUnquoted = stripQuotes(currentEtag);

  const candidates = trimmed.split(',').map((token) => token.trim()).filter(Boolean);
  for (const token of candidates) {
    if (token.startsWith('W/') || token.startsWith('w/')) continue;
    if (token === currentEtag || stripQuotes(token) === currentUnquoted) {
      return true;
    }
  }
  return false;
}

export interface IdempotencyRecordResult {
  statusCode: number;
  body: unknown;
}

interface ExistingKeyRow {
  method: string;
  route: string;
  request_hash: string;
  state: 'pending' | 'completed' | 'failed';
  status_code: number | null;
  response_body: unknown;
}

export async function beginIdempotentOperation(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  options: {
    actorUserId: string;
    route: string;
    requestPayload: unknown;
  }
): Promise<
  | { mode: 'bypass' }
  | { mode: 'replied' }
  | { mode: 'acquired'; key: string; actorUserId: string; requestHash: string }
> {
  const { key, invalid } = extractIdempotencyKey(request);
  if (invalid) {
    sendError(reply, 400, 'VALIDATION_ERROR', 'Invalid Idempotency-Key header', request.id);
    return { mode: 'replied' };
  }
  if (!key) return { mode: 'bypass' };

  const method = request.method.toUpperCase();
  const requestHash = hashIdempotencyPayload({
    method,
    route: options.route,
    payload: options.requestPayload,
  });

  // Remove expired key for this actor+key if present
  await pool.query(
    `DELETE FROM fs_idempotency_keys
     WHERE actor_user_id = $1 AND operation_key = $2 AND expires_at <= now()`,
    [options.actorUserId, key]
  );

  const inserted = await pool.query<{ operation_key: string }>(
    `INSERT INTO fs_idempotency_keys
       (actor_user_id, operation_key, method, route, request_hash, state, expires_at)
     VALUES ($1, $2, $3, $4, $5, 'pending', now() + ${IDEMPOTENCY_TTL_SQL})
     ON CONFLICT (actor_user_id, operation_key) DO NOTHING
     RETURNING operation_key`,
    [options.actorUserId, key, method, options.route, requestHash]
  );
  if (inserted.rowCount) {
    return { mode: 'acquired', key, actorUserId: options.actorUserId, requestHash };
  }

  const {
    rows: [existing],
  } = await pool.query<ExistingKeyRow>(
    `SELECT method, route, request_hash, state, status_code, response_body
     FROM fs_idempotency_keys
     WHERE actor_user_id = $1 AND operation_key = $2`,
    [options.actorUserId, key]
  );

  if (!existing) {
    // Raced with expiry cleanup; retry once by failing retryable conflict
    sendError(
      reply,
      409,
      'CONFLICT',
      'Idempotent operation state is transitioning; please retry',
      request.id,
      undefined,
      { retryable: true }
    );
    return { mode: 'replied' };
  }

  if (
    existing.method !== method ||
    existing.route !== options.route ||
    existing.request_hash !== requestHash
  ) {
    sendError(
      reply,
      409,
      'CONFLICT',
      'Idempotency-Key has already been used with different request parameters',
      request.id,
      undefined,
      { retryable: false }
    );
    return { mode: 'replied' };
  }

  if (existing.state === 'completed' && existing.status_code !== null) {
    reply.header('Idempotency-Replayed', 'true');
    void reply.code(existing.status_code).send(existing.response_body);
    return { mode: 'replied' };
  }

  if (existing.state === 'pending') {
    sendError(
      reply,
      409,
      'CONFLICT',
      'A request with this Idempotency-Key is currently in progress',
      request.id,
      undefined,
      { retryable: true }
    );
    return { mode: 'replied' };
  }

  // state === 'failed': allow safe retry for the exact same request_hash
  const reclaimed = await pool.query<{ operation_key: string }>(
    `UPDATE fs_idempotency_keys
     SET state = 'pending', status_code = NULL, response_body = NULL,
         created_at = now(), expires_at = now() + ${IDEMPOTENCY_TTL_SQL}
     WHERE actor_user_id = $1 AND operation_key = $2 AND state = 'failed' AND request_hash = $3
     RETURNING operation_key`,
    [options.actorUserId, key, requestHash]
  );
  if (reclaimed.rowCount) {
    return { mode: 'acquired', key, actorUserId: options.actorUserId, requestHash };
  }

  sendError(
    reply,
    409,
    'CONFLICT',
    'A request with this Idempotency-Key is currently in progress',
    request.id,
    undefined,
    { retryable: true }
  );
  return { mode: 'replied' };
}

export async function completeIdempotentOperation(
  pool: Pool,
  actorUserId: string,
  key: string,
  statusCode: number,
  responseBody: unknown
): Promise<void> {
  await pool.query(
    `UPDATE fs_idempotency_keys
     SET state = 'completed', status_code = $3, response_body = $4::jsonb
     WHERE actor_user_id = $1 AND operation_key = $2`,
    [actorUserId, key, statusCode, JSON.stringify(responseBody)]
  );
}

export async function failIdempotentOperation(
  pool: Pool,
  actorUserId: string,
  key: string,
  statusCode?: number,
  responseBody?: unknown
): Promise<void> {
  await pool.query(
    `UPDATE fs_idempotency_keys
     SET state = 'failed', status_code = $3, response_body = $4::jsonb
     WHERE actor_user_id = $1 AND operation_key = $2 AND state = 'pending'`,
    [actorUserId, key, statusCode ?? null, responseBody === undefined ? null : JSON.stringify(responseBody)]
  );
}

/**
 * Wraps a JSON-returning mutation handler with Idempotency-Key deduplication & conflict detection.
 */
export async function runIdempotentJson(
  pool: Pool,
  request: FastifyRequest,
  reply: FastifyReply,
  options: {
    actorUserId: string;
    route: string;
    requestPayload: unknown;
  },
  execute: () => Promise<IdempotencyRecordResult | null>
): Promise<void> {
  const guard = await beginIdempotentOperation(pool, request, reply, options);
  if (guard.mode === 'replied') return;

  try {
    const result = await execute();
    if (!result) {
      if (guard.mode === 'acquired') {
        await failIdempotentOperation(pool, guard.actorUserId, guard.key, reply.statusCode).catch(() => {});
      }
      return;
    }
    if (guard.mode === 'acquired') {
      await completeIdempotentOperation(
        pool,
        guard.actorUserId,
        guard.key,
        result.statusCode,
        result.body
      );
    }
    void reply.code(result.statusCode).send(result.body);
  } catch (err) {
    if (guard.mode === 'acquired') {
      await failIdempotentOperation(pool, guard.actorUserId, guard.key).catch(() => {});
    }
    throw err;
  }
}

export async function purgeExpiredIdempotencyKeys(pool: Pool): Promise<number> {
  const res = await pool.query('DELETE FROM fs_idempotency_keys WHERE expires_at <= now()');
  return res.rowCount ?? 0;
}
