import type { Pool, PoolClient } from 'pg';
import type {
  JobEvent,
  JobEventType,
  JobStage,
} from '@swhi/app-factory-contracts';

const SENSITIVE_KEY = /(secret|token|password|credential|api[_-]?key|dshhome|workspacepath|sessionid|stderr|stdout|filepath|fullpath)/i;
const MAX_STRING = 500;

/**
 * Defensive event sanitisation at the trusted boundary. Runner events are
 * already normalised, but the BFF never trusts a worker payload blindly.
 */
export function sanitizeEventPayload(value: unknown, depth = 0): unknown {
  if (depth > 4) return '[truncated]';
  if (typeof value === 'string') {
    return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean' || value === null) {
    return value;
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => sanitizeEventPayload(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_KEY.test(key)) continue;
      out[key] = sanitizeEventPayload(item, depth + 1);
    }
    return out;
  }
  return undefined;
}

export interface AppendEventInput {
  type: JobEventType;
  stage: JobStage | null;
  message: string;
  payload?: Record<string, unknown>;
}

export async function appendJobEvent(
  db: Pool | PoolClient,
  jobId: string,
  input: AppendEventInput
): Promise<JobEvent> {
  const payload = sanitizeEventPayload(input.payload ?? {}) as Record<string, unknown>;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const result = await db.query<{ seq: number; at: Date }>(
      `INSERT INTO factory_job_events (job_id, seq, type, stage, at, message, payload)
       SELECT $1, COALESCE(MAX(seq), 0) + 1, $2, $3, now(), $4, $5::jsonb
       FROM factory_job_events WHERE job_id = $1
       ON CONFLICT (job_id, seq) DO NOTHING
       RETURNING seq, at`,
      [jobId, input.type, input.stage, input.message.slice(0, 280), JSON.stringify(payload)]
    );
    const row = result.rows[0];
    if (row) {
      return {
        schemaVersion: 1,
        jobId,
        seq: row.seq,
        type: input.type,
        stage: input.stage,
        at: row.at.toISOString(),
        message: input.message.slice(0, 280),
        payload,
      };
    }
  }
  throw new Error(`Could not append event to job ${jobId}`);
}

export interface JobEventRow {
  job_id: string;
  seq: number;
  schema_version: number;
  type: string;
  stage: string | null;
  at: Date;
  message: string;
  payload: Record<string, unknown>;
}

export function mapJobEventRow(row: JobEventRow): JobEvent {
  return {
    schemaVersion: 1,
    jobId: row.job_id,
    seq: row.seq,
    type: row.type as JobEvent['type'],
    stage: (row.stage as JobStage | null) ?? null,
    at: row.at.toISOString(),
    message: row.message,
    payload: row.payload ?? {},
  };
}
