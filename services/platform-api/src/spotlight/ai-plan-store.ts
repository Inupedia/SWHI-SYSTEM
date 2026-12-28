import { randomUUID } from 'node:crypto';
import {
  hmacSha256Base64Url,
  timingSafeEqualString,
  verifyAiMutationPlanToken,
} from '@swhi/service-kit';
import type {
  AiMutationPlanStatusResponse,
  AiPlanExecutionStatus,
  AiToolRichOutput,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_PLAN_TTL_MS = 15 * 60 * 1000;
export const DEFAULT_EXECUTION_LEASE_MS = 60 * 1000;

export interface StoredPlanExecutionReceipt {
  ok: boolean;
  status: AiPlanExecutionStatus;
  summary: string;
  output?: AiToolRichOutput;
  completedAt: string;
}

interface PlanDbRow {
  id: string;
  actor_user_id: string;
  app_id: string;
  tool_id: string;
  title: string;
  commit_payload: Record<string, unknown>;
  status: AiPlanExecutionStatus;
  last_summary: string | null;
  attempt_count: number;
  expires_at: Date | string;
  lease_expires_at?: Date | string | null;
  execution_receipt?: StoredPlanExecutionReceipt | null;
  updated_at?: Date | string;
}

export function issueShortPlanRefToken(secret: string, planId: string): string {
  const sig = hmacSha256Base64Url(secret, `swhi-ai-plan-ref:v1:${planId}`);
  return `ref1.${planId}.${sig}`;
}

export function verifyShortPlanRefToken(
  secret: string,
  token: string
): { ok: true; planId: string } | { ok: false } {
  const parts = token.trim().split('.');
  if (parts.length !== 3 || parts[0] !== 'ref1' || !parts[1] || !parts[2]) {
    return { ok: false };
  }
  const [, planId, providedSig] = parts;
  if (!UUID_RE.test(planId)) return { ok: false };
  const expectedSig = hmacSha256Base64Url(secret, `swhi-ai-plan-ref:v1:${planId}`);
  if (!timingSafeEqualString(providedSig, expectedSig)) {
    return { ok: false };
  }
  return { ok: true, planId };
}

function toIsoString(val: Date | string | null | undefined, fallbackMs = Date.now()): string {
  if (!val) return new Date(fallbackMs).toISOString();
  if (val instanceof Date) return val.toISOString();
  const parsed = new Date(val);
  return Number.isFinite(parsed.getTime()) ? parsed.toISOString() : new Date(fallbackMs).toISOString();
}

async function expireStaleExecutionLeaseIfNeeded(
  pool: Pool,
  planId: string,
  row: PlanDbRow,
  nowMs: number
): Promise<PlanDbRow> {
  if (row.status !== 'executing' || !row.lease_expires_at) {
    return row;
  }
  const leaseExpMs = new Date(row.lease_expires_at).getTime();
  if (!Number.isFinite(leaseExpMs) || nowMs < leaseExpMs) {
    return row;
  }
  const nowIso = new Date(nowMs).toISOString();
  const fallbackSummary =
    row.last_summary || '执行租约已超过有效期，结果进入待核实状态；重试前可先核实执行回执';
  const updated = await pool.query<PlanDbRow>(
    `UPDATE ai_tool_mutation_plans
     SET status = 'unverified',
         lease_expires_at = NULL,
         last_summary = $3,
         updated_at = $2::timestamptz
     WHERE id = $1::uuid
       AND status = 'executing'
       AND lease_expires_at IS NOT NULL
       AND lease_expires_at <= $2::timestamptz
     RETURNING id, actor_user_id::text AS actor_user_id, app_id, tool_id, title,
               commit_payload, status, last_summary, attempt_count, expires_at,
               lease_expires_at, execution_receipt, updated_at`,
    [planId, nowIso, fallbackSummary]
  );
  return updated.rows[0] ?? {
    ...row,
    status: 'unverified',
    lease_expires_at: null,
    last_summary: fallbackSummary,
    updated_at: nowIso,
  };
}

/**
 * Persists an immutable mutation plan snapshot into PostgreSQL.
 * Fails closed (throws) when the database is unavailable — never falls back to process memory.
 */
export async function persistMutationPlanSnapshot(params: {
  pool: Pool;
  secret: string;
  actorUserId: string;
  appId: string;
  toolId: string;
  title: string;
  commitPayload: Record<string, unknown>;
  runId?: string | null;
  ttlMs?: number;
}): Promise<{ planId: string; planToken: string; expiresAt: string }> {
  const planId = randomUUID();
  const nowMs = Date.now();
  const expiresAtMs = nowMs + (params.ttlMs ?? DEFAULT_PLAN_TTL_MS);
  const expiresAt = new Date(expiresAtMs).toISOString();
  const enrichedPayload: Record<string, unknown> = {
    ...params.commitPayload,
    _planId: planId,
  };
  const safeTitle = params.title.slice(0, 120);
  const safeRunId = params.runId && UUID_RE.test(params.runId) ? params.runId : null;

  await params.pool.query(
    `INSERT INTO ai_tool_mutation_plans (
       id, actor_user_id, app_id, tool_id, title, commit_payload,
       status, attempt_count, expires_at, run_id
     ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 'pending_confirmation', 0, $7::timestamptz, $8::uuid)`,
    [
      planId,
      params.actorUserId,
      params.appId,
      params.toolId,
      safeTitle,
      JSON.stringify(enrichedPayload),
      expiresAt,
      safeRunId,
    ]
  );

  return {
    planId,
    planToken: issueShortPlanRefToken(params.secret, planId),
    expiresAt,
  };
}

export async function claimMutationPlanForExecution(params: {
  pool: Pool;
  secret: string;
  planToken: string;
  actorUserId: string;
  nowMs?: number;
  leaseDurationMs?: number;
}): Promise<
  | {
      ok: true;
      planId: string;
      appId: string;
      toolId: string;
      title: string;
      commitPayload: Record<string, unknown>;
      usedDb: true;
      leaseExpiresAt: string;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const {
    pool,
    secret,
    planToken,
    actorUserId,
    nowMs = Date.now(),
    leaseDurationMs = DEFAULT_EXECUTION_LEASE_MS,
  } = params;

  let planId: string;
  const shortRef = verifyShortPlanRefToken(secret, planToken);
  if (shortRef.ok) {
    planId = shortRef.planId;
  } else {
    const verified = verifyAiMutationPlanToken(secret, planToken, actorUserId, nowMs);
    if (!verified.ok) {
      return {
        ok: false,
        status: verified.code === 'PLAN_ACTOR_MISMATCH' ? 403 : 400,
        code: verified.code,
        message: verified.message,
      };
    }
    const { jti, exp, appId, toolId, title, commitPayload } = verified.payload;
    if (!UUID_RE.test(jti)) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PLAN_TOKEN',
        message: '确认凭据标识格式无效',
      };
    }
    planId = jti;
    try {
      await pool.query(
        `INSERT INTO ai_tool_mutation_plans (
           id, actor_user_id, app_id, tool_id, title, commit_payload,
           status, attempt_count, expires_at
         ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 'pending_confirmation', 0, $7::timestamptz)
         ON CONFLICT (id) DO NOTHING`,
        [
          jti,
          actorUserId,
          appId,
          toolId,
          title.slice(0, 120),
          JSON.stringify({ ...commitPayload, _planId: jti }),
          new Date(exp).toISOString(),
        ]
      );
    } catch {
      return {
        ok: false,
        status: 503,
        code: 'PLAN_STORE_UNAVAILABLE',
        message: '变更方案持久化存储暂时不可用，已拒绝领取执行权',
      };
    }
  }

  let row: PlanDbRow | undefined;
  try {
    const dbRes = await pool.query<PlanDbRow>(
      `SELECT id, actor_user_id::text AS actor_user_id, app_id, tool_id, title,
              commit_payload, status, last_summary, attempt_count, expires_at,
              lease_expires_at, execution_receipt, updated_at
       FROM ai_tool_mutation_plans
       WHERE id = $1::uuid`,
      [planId]
    );
    row = dbRes.rows[0];
    if (row) {
      row = await expireStaleExecutionLeaseIfNeeded(pool, planId, row, nowMs);
    }
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'PLAN_STORE_UNAVAILABLE',
      message: '变更方案持久化存储暂时不可用，已停止领取写操作执行权',
    };
  }

  if (!row) {
    return {
      ok: false,
      status: 400,
      code: 'INVALID_PLAN_TOKEN',
      message: '未找到对应的变更方案记录或方案已失效，请重新生成预览',
    };
  }
  if (row.actor_user_id !== actorUserId) {
    return {
      ok: false,
      status: 403,
      code: 'PLAN_ACTOR_MISMATCH',
      message: '仅限发起该方案的本人账号确认执行',
    };
  }
  if (row.status === 'executing') {
    return {
      ok: false,
      status: 409,
      code: 'PLAN_COMMIT_IN_PROGRESS',
      message: '该变更方案正在执行中，请勿重复点击',
    };
  }
  if (row.status === 'succeeded') {
    return {
      ok: false,
      status: 409,
      code: 'PLAN_ALREADY_COMMITTED',
      message: '该变更方案已确认执行完毕，请勿重复提交',
    };
  }

  const expMs = new Date(row.expires_at).getTime();
  if (Number.isFinite(expMs) && nowMs > expMs) {
    return {
      ok: false,
      status: 400,
      code: 'PLAN_TOKEN_EXPIRED',
      message: '该变更预览已超过 15 分钟有效期，请重新发起',
    };
  }

  const nowIso = new Date(nowMs).toISOString();
  const leaseExpiresAt = new Date(nowMs + Math.max(5_000, leaseDurationMs)).toISOString();
  try {
    const claimed = await pool.query<{ id: string }>(
      `UPDATE ai_tool_mutation_plans
       SET status = 'executing',
           attempt_count = attempt_count + 1,
           lease_expires_at = $2::timestamptz,
           updated_at = $3::timestamptz
       WHERE id = $1::uuid
         AND status IN ('pending_confirmation', 'failed', 'unverified', 'partially_succeeded')
       RETURNING id`,
      [planId, leaseExpiresAt, nowIso]
    );
    if (claimed.rows.length === 0) {
      return {
        ok: false,
        status: 409,
        code: 'PLAN_COMMIT_IN_PROGRESS',
        message: '该变更方案正在执行或已完成，请勿重复提交',
      };
    }
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'PLAN_STORE_UNAVAILABLE',
      message: '变更方案状态更新失败，已停止执行以防止重复落盘',
    };
  }

  const commitPayload: Record<string, unknown> = {
    ...row.commit_payload,
    _planId: planId,
  };

  return {
    ok: true,
    planId,
    appId: row.app_id,
    toolId: row.tool_id,
    title: row.title,
    commitPayload,
    usedDb: true,
    leaseExpiresAt,
  };
}

export async function finalizeMutationPlanExecution(params: {
  pool: Pool;
  planId: string;
  status: AiPlanExecutionStatus;
  summary: string;
  ok?: boolean;
  output?: AiToolRichOutput;
}): Promise<void> {
  if (!UUID_RE.test(params.planId)) return;
  const trimmedSummary = params.summary.slice(0, 600);
  const receipt: StoredPlanExecutionReceipt = {
    ok: params.ok ?? params.status === 'succeeded',
    status: params.status,
    summary: trimmedSummary,
    ...(params.output ? { output: params.output } : {}),
    completedAt: new Date().toISOString(),
  };
  await params.pool
    .query(
      `UPDATE ai_tool_mutation_plans
       SET status = $2,
           last_summary = $3,
           lease_expires_at = NULL,
           execution_receipt = $4::jsonb,
           updated_at = now()
       WHERE id = $1::uuid`,
      [params.planId, params.status, trimmedSummary, JSON.stringify(receipt)]
    )
    .catch(() => {});
}

export async function getMutationPlanStatus(params: {
  pool: Pool;
  planId: string;
  actorUserId: string;
  nowMs?: number;
}): Promise<
  | { ok: true; plan: AiMutationPlanStatusResponse }
  | { ok: false; status: number; code: string; message: string }
> {
  const { pool, planId, actorUserId, nowMs = Date.now() } = params;
  if (!UUID_RE.test(planId)) {
    return { ok: false, status: 400, code: 'INVALID_PLAN_ID', message: '无效的变更方案 ID' };
  }
  let row: PlanDbRow | undefined;
  try {
    const dbRes = await pool.query<PlanDbRow>(
      `SELECT id, actor_user_id::text AS actor_user_id, app_id, tool_id, title,
              commit_payload, status, last_summary, attempt_count, expires_at,
              lease_expires_at, execution_receipt, updated_at
       FROM ai_tool_mutation_plans
       WHERE id = $1::uuid`,
      [planId]
    );
    row = dbRes.rows[0];
    if (row) {
      row = await expireStaleExecutionLeaseIfNeeded(pool, planId, row, nowMs);
    }
  } catch {
    return {
      ok: false,
      status: 503,
      code: 'PLAN_STORE_UNAVAILABLE',
      message: '变更方案存储服务暂时不可用',
    };
  }

  if (!row) {
    return { ok: false, status: 404, code: 'PLAN_NOT_FOUND', message: '未找到该变更方案记录' };
  }
  if (row.actor_user_id !== actorUserId) {
    return { ok: false, status: 403, code: 'PLAN_ACTOR_MISMATCH', message: '无权查看他人的变更方案状态' };
  }

  const receipt = row.execution_receipt;
  return {
    ok: true,
    plan: {
      planId: row.id,
      appId: row.app_id,
      toolId: row.tool_id,
      title: row.title,
      status: row.status,
      attemptCount: Number(row.attempt_count ?? 0),
      lastSummary: row.last_summary ?? null,
      expiresAt: toIsoString(row.expires_at, nowMs),
      leaseExpiresAt: row.lease_expires_at ? toIsoString(row.lease_expires_at, nowMs) : null,
      updatedAt: toIsoString(row.updated_at, nowMs),
      ...(receipt
        ? {
            receipt: {
              ok: Boolean(receipt.ok),
              status: receipt.status,
              summary: receipt.summary,
              ...(receipt.output ? { output: receipt.output } : {}),
              completedAt: receipt.completedAt,
            },
          }
        : {}),
    },
  };
}
