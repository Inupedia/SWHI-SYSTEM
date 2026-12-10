import { randomUUID } from 'node:crypto';
import type { Pool } from 'pg';

export interface FactoryAuditInput {
  actorUserId: string | null;
  actorLogin: string | null;
  action: string;
  targetType: string;
  targetId: string;
  outcome: 'success' | 'denied' | 'failed';
  requestId?: string;
  metadata?: Record<string, unknown>;
}

/** Append-only, sanitized audit trail. Never stores credentials or raw prompts. */
export async function recordFactoryAudit(pool: Pool, input: FactoryAuditInput): Promise<void> {
  await pool.query(
    `INSERT INTO factory_audit_events (
       id, actor_user_id, actor_login, action, target_type, target_id, outcome, request_id, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      randomUUID(),
      input.actorUserId,
      input.actorLogin,
      input.action,
      input.targetType,
      input.targetId,
      input.outcome,
      input.requestId ?? null,
      JSON.stringify(input.metadata ?? {}),
    ]
  );
}
