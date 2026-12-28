import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AI_WORKSPACE_APP_ID,
  type AiAuditEventItem,
  type AiCallerId,
  type AiRole,
  type AiUsageLedgerItem,
  type AiUsageLedgerSummaryByApp,
} from '@swhi/system-contracts';
import { listAiAppPolicies } from '../policies/store.js';

const SENSITIVE_KEY_RE =
  /(secret|token|password|credential|api[_-]?key|authorization|encrypted)/i;

function sanitizeMetadata(meta: Record<string, unknown>): Record<string, unknown> {
  const clean: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(meta)) {
    if (SENSITIVE_KEY_RE.test(k)) continue;
    if (typeof v === 'string') {
      clean[k] = v.replace(/sk-[a-zA-Z0-9_-]{8,}/g, '[REDACTED]').slice(0, 300);
    } else if (typeof v === 'number' || typeof v === 'boolean' || v === null) {
      clean[k] = v;
    } else if (Array.isArray(v)) {
      clean[k] = v.slice(0, 20).map((item) => (typeof item === 'string' ? item.slice(0, 120) : item));
    }
  }
  return clean;
}

export async function recordAiAudit(
  db: QueryableDb,
  entry: {
    actorUserId?: string | null;
    actorLogin?: string | null;
    action: string;
    targetType: string;
    targetId: string;
    outcome: 'success' | 'denied' | 'failed';
    requestId?: string | null;
    metadata?: Record<string, unknown>;
  }
): Promise<void> {
  await db.query(
    `INSERT INTO ai_audit_events (
       id, actor_user_id, actor_login, action, target_type, target_id,
       outcome, request_id, metadata
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::jsonb)`,
    [
      randomUUID(),
      entry.actorUserId ?? null,
      entry.actorLogin ?? null,
      entry.action,
      entry.targetType,
      entry.targetId,
      entry.outcome,
      entry.requestId ?? null,
      JSON.stringify(sanitizeMetadata(entry.metadata ?? {})),
    ]
  );
}

export async function recordAiUsage(
  db: QueryableDb,
  entry: {
    callerAppId: AiCallerId;
    leaseId?: string | null;
    actorUserId?: string | null;
    actorLogin?: string | null;
    correlationId?: string | null;
    model: string;
    role: AiRole;
    modelCalls?: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
    durationMs: number;
    outcome: 'success' | 'error' | 'budget_blocked';
    errorCode?: string | null;
  }
): Promise<void> {
  const defaultCalls = entry.outcome === 'budget_blocked' && entry.totalTokens === 0 ? 0 : 1;
  const resolvedModelCalls =
    entry.modelCalls !== undefined
      ? Math.max(0, Math.floor(entry.modelCalls))
      : defaultCalls;

  await db.query(
    `INSERT INTO ai_usage_ledger (
       id, caller_app_id, lease_id, actor_user_id, actor_login, correlation_id,
       model, role, model_calls, input_tokens, output_tokens, total_tokens,
       duration_ms, outcome, error_code
     ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15)`,
    [
      randomUUID(),
      entry.callerAppId,
      entry.leaseId ?? null,
      entry.actorUserId ?? null,
      entry.actorLogin ?? null,
      entry.correlationId ?? null,
      entry.model,
      entry.role,
      resolvedModelCalls,
      Math.max(0, Math.floor(entry.inputTokens)),
      Math.max(0, Math.floor(entry.outputTokens)),
      Math.max(0, Math.floor(entry.totalTokens)),
      Math.max(0, Math.floor(entry.durationMs)),
      entry.outcome,
      entry.errorCode ?? null,
    ]
  );
}

export async function queryDailyTokensUsed(
  db: QueryableDb,
  callerAppId: AiCallerId
): Promise<number> {
  const { rows } = await db.query<{ used: string | number }>(
    `SELECT COALESCE(SUM(total_tokens), 0)::bigint AS used
     FROM ai_usage_ledger
     WHERE caller_app_id = $1
       AND created_at >= date_trunc('day', now())`,
    [callerAppId]
  );
  return Math.max(0, Number(rows[0]?.used ?? 0) || 0);
}

export async function listAiUsageOverview(db: QueryableDb): Promise<{
  byApp: AiUsageLedgerSummaryByApp[];
  recent: AiUsageLedgerItem[];
}> {
  const policies = await listAiAppPolicies(db);
  const { rows: aggRows } = await db.query<{
    caller_app_id: string;
    call_count: string | number;
    task_count: string | number;
    input_tokens: string | number;
    output_tokens: string | number;
    total_tokens: string | number;
  }>(
    `SELECT caller_app_id,
            COALESCE(SUM(COALESCE(model_calls, 1)), 0)::int AS call_count,
            COUNT(*)::int AS task_count,
            COALESCE(SUM(input_tokens), 0)::bigint AS input_tokens,
            COALESCE(SUM(output_tokens), 0)::bigint AS output_tokens,
            COALESCE(SUM(total_tokens), 0)::bigint AS total_tokens
     FROM ai_usage_ledger
     GROUP BY caller_app_id`
  );
  const { rows: leaseRows } = await db.query<{ caller_app_id: string; active_leases: string | number }>(
    `SELECT caller_app_id, COUNT(*)::int AS active_leases
     FROM ai_leases
     WHERE status = 'active' AND expires_at > now()
     GROUP BY caller_app_id`
  );

  const aggByApp = new Map(aggRows.map((r) => [r.caller_app_id, r]));
  const leasesByApp = new Map(leaseRows.map((r) => [r.caller_app_id, Number(r.active_leases) || 0]));

  const policyEntries: Array<{ appId: AiCallerId; label: string; enabled: boolean }> = [
    ...policies.map((p) => ({ appId: p.appId, label: p.label, enabled: p.enabled })),
  ];
  if (!policyEntries.some((p) => p.appId === AI_WORKSPACE_APP_ID)) {
    policyEntries.unshift({
      appId: AI_WORKSPACE_APP_ID,
      label: 'AI 中心个人工作台',
      enabled: true,
    });
  }

  const byApp: AiUsageLedgerSummaryByApp[] = policyEntries.map((p) => {
    const agg = aggByApp.get(p.appId);
    return {
      callerAppId: p.appId,
      label: p.label,
      enabled: p.enabled,
      callCount: Number(agg?.call_count ?? 0) || 0,
      taskCount: Number(agg?.task_count ?? 0) || 0,
      inputTokens: Number(agg?.input_tokens ?? 0) || 0,
      outputTokens: Number(agg?.output_tokens ?? 0) || 0,
      totalTokens: Number(agg?.total_tokens ?? 0) || 0,
      activeLeases: leasesByApp.get(p.appId) ?? 0,
    };
  });

  const { rows: recentRows } = await db.query<{
    id: string;
    caller_app_id: AiCallerId;
    actor_user_id: string | null;
    actor_login: string | null;
    correlation_id: string | null;
    model: string;
    role: AiRole;
    model_calls?: number;
    input_tokens: number;
    output_tokens: number;
    total_tokens: number;
    duration_ms: number;
    outcome: 'success' | 'error' | 'budget_blocked';
    error_code: string | null;
    created_at: Date | string;
  }>(
    `SELECT id, caller_app_id, actor_user_id, actor_login, correlation_id,
            model, role, model_calls, input_tokens, output_tokens, total_tokens,
            duration_ms, outcome, error_code, created_at
     FROM ai_usage_ledger
     ORDER BY created_at DESC
     LIMIT 60`
  );

  const recent: AiUsageLedgerItem[] = recentRows.map((r) => ({
    id: r.id,
    callerAppId: r.caller_app_id,
    actorUserId: r.actor_user_id,
    actorLogin: r.actor_login,
    correlationId: r.correlation_id,
    model: r.model,
    role: r.role,
    modelCalls: Number(r.model_calls ?? 1) || 0,
    inputTokens: Number(r.input_tokens) || 0,
    outputTokens: Number(r.output_tokens) || 0,
    totalTokens: Number(r.total_tokens) || 0,
    durationMs: Number(r.duration_ms) || 0,
    outcome: r.outcome,
    errorCode: r.error_code,
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
  }));

  return { byApp, recent };
}

export async function listAiAuditEvents(
  db: QueryableDb,
  limit = 60
): Promise<AiAuditEventItem[]> {
  const { rows } = await db.query<{
    id: string;
    actor_user_id: string | null;
    actor_login: string | null;
    action: string;
    target_type: string;
    target_id: string;
    outcome: 'success' | 'denied' | 'failed';
    metadata: Record<string, unknown> | null;
    created_at: Date | string;
  }>(
    `SELECT id, actor_user_id, actor_login, action, target_type, target_id,
            outcome, metadata, created_at
     FROM ai_audit_events
     ORDER BY created_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(200, limit))]
  );

  return rows.map((r) => ({
    id: r.id,
    actorUserId: r.actor_user_id,
    actorLogin: r.actor_login,
    action: r.action,
    targetType: r.target_type,
    targetId: r.target_id,
    outcome: r.outcome,
    metadata: r.metadata ?? {},
    createdAt: r.created_at instanceof Date ? r.created_at.toISOString() : new Date(r.created_at).toISOString(),
  }));
}
