import type { Pool, PoolClient } from 'pg';

export interface AuditEventInput {
  actorId?: string | null;
  action: string;
  targetType: string;
  targetId?: string | null;
  outcome: 'success' | 'failure' | 'denied';
  requestId: string;
  metadata?: Record<string, string | number | boolean | null>;
}

const SENSITIVE_KEY_PATTERN = /password|secret|token|cookie|csrf|authorization/i;

function sanitizeMetadata(
  meta?: Record<string, string | number | boolean | null>
): Record<string, string | number | boolean | null> {
  if (!meta) return {};
  const clean: Record<string, string | number | boolean | null> = {};
  for (const [key, val] of Object.entries(meta)) {
    if (SENSITIVE_KEY_PATTERN.test(key)) continue;
    clean[key] = typeof val === 'string' ? val.slice(0, 160) : val;
  }
  return clean;
}

export async function recordAuditEvent(
  db: Pool | PoolClient,
  event: AuditEventInput
): Promise<void> {
  await db.query(
    `INSERT INTO audit_events (actor_id, action, target_type, target_id, outcome, request_id, metadata)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      event.actorId ?? null,
      event.action,
      event.targetType,
      event.targetId ?? null,
      event.outcome,
      event.requestId,
      JSON.stringify(sanitizeMetadata(event.metadata)),
    ]
  );
}
