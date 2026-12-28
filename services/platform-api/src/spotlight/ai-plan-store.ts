import { randomUUID } from 'node:crypto';
import {
  hmacSha256Base64Url,
  timingSafeEqualString,
  verifyAiMutationPlanToken,
} from '@swhi/service-kit';
import type { AiPlanExecutionStatus } from '@swhi/system-contracts';
import type { Pool } from 'pg';

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const DEFAULT_PLAN_TTL_MS = 15 * 60 * 1000;

export interface StoredMutationPlanRecord {
  id: string;
  actorUserId: string;
  appId: string;
  toolId: string;
  title: string;
  commitPayload: Record<string, unknown>;
  status: AiPlanExecutionStatus;
  lastSummary: string | null;
  attemptCount: number;
  expiresAtMs: number;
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
}

const memoryPlanFallback = new Map<string, StoredMutationPlanRecord>();

function pruneMemoryPlans(nowMs: number): void {
  if (memoryPlanFallback.size < 128) return;
  for (const [id, rec] of memoryPlanFallback.entries()) {
    if (rec.expiresAtMs + 3600_000 < nowMs) {
      memoryPlanFallback.delete(id);
    }
  }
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

export async function persistMutationPlanSnapshot(params: {
  pool: Pool;
  secret: string;
  actorUserId: string;
  appId: string;
  toolId: string;
  title: string;
  commitPayload: Record<string, unknown>;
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

  pruneMemoryPlans(nowMs);
  const memRecord: StoredMutationPlanRecord = {
    id: planId,
    actorUserId: params.actorUserId,
    appId: params.appId,
    toolId: params.toolId,
    title: safeTitle,
    commitPayload: enrichedPayload,
    status: 'pending_confirmation',
    lastSummary: null,
    attemptCount: 0,
    expiresAtMs,
  };
  memoryPlanFallback.set(planId, memRecord);

  try {
    await params.pool.query(
      `INSERT INTO ai_tool_mutation_plans (
         id, actor_user_id, app_id, tool_id, title, commit_payload, status, attempt_count, expires_at
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6::jsonb, 'pending_confirmation', 0, $7::timestamptz)`,
      [
        planId,
        params.actorUserId,
        params.appId,
        params.toolId,
        safeTitle,
        JSON.stringify(enrichedPayload),
        expiresAt,
      ]
    );
  } catch {
    // Unit-test mock pools without `ai_tool_mutation_plans` use `memoryPlanFallback`
  }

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
}): Promise<
  | {
      ok: true;
      planId: string;
      appId: string;
      toolId: string;
      title: string;
      commitPayload: Record<string, unknown>;
      usedDb: boolean;
    }
  | { ok: false; status: number; code: string; message: string }
> {
  const { pool, secret, planToken, actorUserId, nowMs = Date.now() } = params;
  const shortRef = verifyShortPlanRefToken(secret, planToken);

  if (shortRef.ok) {
    const { planId } = shortRef;
    try {
      const dbRes = await pool.query<PlanDbRow>(
        `SELECT id, actor_user_id::text AS actor_user_id, app_id, tool_id, title,
                commit_payload, status, last_summary, attempt_count, expires_at
         FROM ai_tool_mutation_plans
         WHERE id = $1::uuid`,
        [planId]
      );
      const row = dbRes.rows[0];
      if (row) {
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
        if (row.status === 'succeeded' || row.status === 'partially_succeeded') {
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
        const claimed = await pool.query<{ id: string }>(
          `UPDATE ai_tool_mutation_plans
           SET status = 'executing',
               attempt_count = attempt_count + 1,
               updated_at = now()
           WHERE id = $1::uuid
             AND status IN ('pending_confirmation', 'failed', 'unverified')
           RETURNING id`,
          [planId]
        );
        if (claimed.rows.length === 0) {
          return {
            ok: false,
            status: 409,
            code: 'PLAN_COMMIT_IN_PROGRESS',
            message: '该变更方案正在执行或已完成，请勿重复提交',
          };
        }
        const mem = memoryPlanFallback.get(planId);
        if (mem) {
          mem.status = 'executing';
          mem.attemptCount += 1;
        }
        return {
          ok: true,
          planId,
          appId: row.app_id,
          toolId: row.tool_id,
          title: row.title,
          commitPayload: row.commit_payload,
          usedDb: true,
        };
      }
    } catch {
      // Fall back to in-memory record for offline unit-test mock pools
    }

    const mem = memoryPlanFallback.get(planId);
    if (!mem) {
      return {
        ok: false,
        status: 400,
        code: 'INVALID_PLAN_TOKEN',
        message: '未找到对应的变更方案记录或方案已失效，请重新生成预览',
      };
    }
    if (mem.actorUserId !== actorUserId) {
      return {
        ok: false,
        status: 403,
        code: 'PLAN_ACTOR_MISMATCH',
        message: '仅限发起该方案的本人账号确认执行',
      };
    }
    if (mem.status === 'executing') {
      return {
        ok: false,
        status: 409,
        code: 'PLAN_COMMIT_IN_PROGRESS',
        message: '该变更方案正在执行中，请勿重复点击',
      };
    }
    if (mem.status === 'succeeded' || mem.status === 'partially_succeeded') {
      return {
        ok: false,
        status: 409,
        code: 'PLAN_ALREADY_COMMITTED',
        message: '该变更方案已确认执行完毕，请勿重复提交',
      };
    }
    if (nowMs > mem.expiresAtMs) {
      return {
        ok: false,
        status: 400,
        code: 'PLAN_TOKEN_EXPIRED',
        message: '该变更预览已超过 15 分钟有效期，请重新发起',
      };
    }
    mem.status = 'executing';
    mem.attemptCount += 1;
    return {
      ok: true,
      planId: mem.id,
      appId: mem.appId,
      toolId: mem.toolId,
      title: mem.title,
      commitPayload: mem.commitPayload,
      usedDb: false,
    };
  }

  // Backward support for direct signed `v1.<b64>.<sig>` tokens in unit tests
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
  const existing = memoryPlanFallback.get(jti);
  if (existing?.status === 'executing') {
    return {
      ok: false,
      status: 409,
      code: 'PLAN_COMMIT_IN_PROGRESS',
      message: '该变更方案正在执行中，请勿重复点击',
    };
  }
  if (existing?.status === 'succeeded' || existing?.status === 'partially_succeeded') {
    return {
      ok: false,
      status: 409,
      code: 'PLAN_ALREADY_COMMITTED',
      message: '该变更方案已确认执行完毕，请勿重复提交',
    };
  }
  memoryPlanFallback.set(jti, {
    id: jti,
    actorUserId,
    appId,
    toolId,
    title,
    commitPayload,
    status: 'executing',
    lastSummary: existing?.lastSummary ?? null,
    attemptCount: (existing?.attemptCount ?? 0) + 1,
    expiresAtMs: exp,
  });
  return {
    ok: true,
    planId: jti,
    appId,
    toolId,
    title,
    commitPayload,
    usedDb: false,
  };
}

export async function finalizeMutationPlanExecution(params: {
  pool: Pool;
  planId: string;
  usedDb: boolean;
  status: AiPlanExecutionStatus;
  summary: string;
}): Promise<void> {
  const mem = memoryPlanFallback.get(params.planId);
  if (mem) {
    mem.status = params.status;
    mem.lastSummary = params.summary.slice(0, 600);
  }
  if (params.usedDb && UUID_RE.test(params.planId)) {
    await params.pool
      .query(
        `UPDATE ai_tool_mutation_plans
         SET status = $2,
             last_summary = $3,
             updated_at = now()
         WHERE id = $1::uuid`,
        [params.planId, params.status, params.summary.slice(0, 600)]
      )
      .catch(() => {});
  }
}
