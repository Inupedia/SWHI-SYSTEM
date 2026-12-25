import { randomUUID } from 'node:crypto';
import { generateOpaqueToken, sha256Hex, type QueryableDb } from '@swhi/service-kit';
import {
  AI_HARD_CAP_MODEL_CALLS,
  AI_HARD_CAP_TOKENS,
  computeAiTokenSafeThreshold,
  estimateAiObservedCallTokens,
  type AiCallerId,
  type AiCreateLeaseRequest,
  type AiLeaseResponse,
  type AiModelProvider,
  type AiTaskBudgetPolicy,
  type AiTopupLeaseRequest,
  type AiUsageCounters,
} from '@swhi/system-contracts';
import type { AiApiConfig } from '../config/env.js';
import type { DecryptedAiModelSettings } from '../models/settings.js';
import { getAiAppPolicy } from '../policies/store.js';

export interface LeaseConnectionSnapshot {
  connectionId: string;
  provider: AiModelProvider;
  model: string;
  visualModel: string;
  reasoningModel: string | null;
  supportsVision: boolean;
}

export interface StoredAiLease {
  id: string;
  callerAppId: AiCallerId;
  externalRef: string;
  actorUserId: string;
  actorLogin: string | null;
  status: 'active' | 'completed' | 'cancelled' | 'failed' | 'expired';
  budget: AiTaskBudgetPolicy;
  usage: AiUsageCounters;
  connectionSnapshot: LeaseConnectionSnapshot;
  expiresAt: string;
}

interface LeaseRow {
  id: string;
  caller_app_id: AiCallerId;
  external_ref: string;
  actor_user_id: string;
  actor_login: string | null;
  status: StoredAiLease['status'];
  budget: AiTaskBudgetPolicy;
  usage: AiUsageCounters;
  connection_snapshot: LeaseConnectionSnapshot;
  expires_at: Date | string;
}

function rowToStoredLease(row: LeaseRow): StoredAiLease {
  return {
    id: row.id,
    callerAppId: row.caller_app_id,
    externalRef: row.external_ref,
    actorUserId: row.actor_user_id,
    actorLogin: row.actor_login,
    status: row.status,
    budget: {
      maxModelCalls: Math.max(0, Number(row.budget?.maxModelCalls ?? 0) || 0),
      maxTokens: Math.max(0, Number(row.budget?.maxTokens ?? 0) || 0),
      softTokens: Math.max(0, Number(row.budget?.softTokens ?? 0) || 0),
      deadlineMinutes: Math.max(0, Number(row.budget?.deadlineMinutes ?? 0) || 0),
      onBudgetExceeded:
        row.budget?.onBudgetExceeded === 'fail' ? 'fail' : 'pause_for_approval',
    },
    usage: {
      modelCalls: Math.max(0, Number(row.usage?.modelCalls ?? 0) || 0),
      inputTokens: Math.max(0, Number(row.usage?.inputTokens ?? 0) || 0),
      outputTokens: Math.max(0, Number(row.usage?.outputTokens ?? 0) || 0),
      totalTokens: Math.max(0, Number(row.usage?.totalTokens ?? 0) || 0),
    },
    connectionSnapshot: row.connection_snapshot,
    expiresAt:
      row.expires_at instanceof Date
        ? row.expires_at.toISOString()
        : new Date(row.expires_at).toISOString(),
  };
}

function proxyBaseUrl(config: AiApiConfig): string {
  return `${config.internalPublicUrl}/api/v1/internal/ai/proxy/v1`;
}

function buildEffectiveBudget(
  appPolicy: {
    maxModelCallsPerTask: number;
    maxTokensPerTask: number;
    softTokensPerTask: number;
    deadlineMinutes: number;
    onBudgetExceeded: 'pause_for_approval' | 'fail';
  },
  requested?: Partial<AiTaskBudgetPolicy>
): AiTaskBudgetPolicy {
  const pickCap = (policyCap: number, reqCap?: number): number => {
    if (reqCap === undefined) return policyCap;
    if (policyCap <= 0) return reqCap;
    if (reqCap <= 0) return policyCap;
    return Math.min(policyCap, reqCap);
  };
  const maxTokens = pickCap(appPolicy.maxTokensPerTask, requested?.maxTokens);
  const rawSoft = requested?.softTokens ?? appPolicy.softTokensPerTask;
  return {
    maxModelCalls: pickCap(appPolicy.maxModelCallsPerTask, requested?.maxModelCalls),
    maxTokens,
    softTokens: maxTokens > 0 && rawSoft >= maxTokens ? Math.floor(maxTokens * 0.65) : rawSoft,
    deadlineMinutes: pickCap(appPolicy.deadlineMinutes, requested?.deadlineMinutes),
    onBudgetExceeded: requested?.onBudgetExceeded ?? appPolicy.onBudgetExceeded,
  };
}

export async function createAiLease(
  db: QueryableDb,
  config: AiApiConfig,
  settings: DecryptedAiModelSettings,
  input: AiCreateLeaseRequest
): Promise<AiLeaseResponse> {
  const policy = await getAiAppPolicy(db, input.callerAppId);
  if (!policy.enabled) {
    throw Object.assign(new Error(`应用 ${input.callerAppId} 尚未开启 AI 准入权限`), {
      statusCode: 403,
      code: 'AI_APP_DISABLED',
    });
  }

  const budget = buildEffectiveBudget(policy, input.requestedBudget);
  const ttlMinutes = budget.deadlineMinutes > 0 ? budget.deadlineMinutes + 15 : 240;
  const expiresAt = new Date(Date.now() + ttlMinutes * 60_000);
  const leaseId = randomUUID();
  const leaseToken = `swhi_lease_${generateOpaqueToken(28)}`;
  const tokenHash = sha256Hex(leaseToken);

  const snapshot: LeaseConnectionSnapshot = {
    connectionId: settings.connectionId,
    provider: settings.provider,
    model: settings.model,
    visualModel: settings.visualModel,
    reasoningModel: settings.reasoningModel,
    supportsVision: settings.supportsVision,
  };
  const initialUsage: AiUsageCounters = {
    modelCalls: 0,
    inputTokens: 0,
    outputTokens: 0,
    totalTokens: 0,
  };

  await db.query(
    `INSERT INTO ai_leases (
       id, token_hash, caller_app_id, external_ref, actor_user_id, actor_login,
       status, budget, usage, connection_snapshot, expires_at
     ) VALUES ($1, $2, $3, $4, $5, $6, 'active', $7::jsonb, $8::jsonb, $9::jsonb, $10)`,
    [
      leaseId,
      tokenHash,
      input.callerAppId,
      input.externalRef,
      input.actorUserId,
      input.actorLogin ?? null,
      JSON.stringify(budget),
      JSON.stringify(initialUsage),
      JSON.stringify(snapshot),
      expiresAt,
    ]
  );

  return {
    leaseId,
    callerAppId: input.callerAppId,
    externalRef: input.externalRef,
    leaseToken,
    proxyBaseUrl: proxyBaseUrl(config),
    connectionId: snapshot.connectionId,
    provider: snapshot.provider,
    model: snapshot.model,
    visualModel: snapshot.visualModel,
    reasoningModel: snapshot.reasoningModel,
    supportsVision: snapshot.supportsVision,
    budget,
    usage: initialUsage,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function topupAiLease(
  db: QueryableDb,
  config: AiApiConfig,
  settings: DecryptedAiModelSettings,
  leaseId: string,
  input: AiTopupLeaseRequest
): Promise<AiLeaseResponse> {
  const { rows } = await db.query<LeaseRow>(
    `SELECT id, caller_app_id, external_ref, actor_user_id, actor_login,
            status, budget, usage, connection_snapshot, expires_at
     FROM ai_leases WHERE id = $1`,
    [leaseId]
  );
  const row = rows[0];
  if (!row) {
    throw Object.assign(new Error('AI 执行租约不存在'), {
      statusCode: 404,
      code: 'AI_LEASE_INVALID',
    });
  }
  const existing = rowToStoredLease(row);
  const nextBudget: AiTaskBudgetPolicy = {
    ...existing.budget,
    maxModelCalls:
      existing.budget.maxModelCalls > 0 && input.additionalModelCalls
        ? Math.min(
            AI_HARD_CAP_MODEL_CALLS,
            Math.max(existing.budget.maxModelCalls, existing.usage.modelCalls) +
              input.additionalModelCalls
          )
        : existing.budget.maxModelCalls,
    maxTokens:
      existing.budget.maxTokens > 0 && input.additionalTokens
        ? Math.min(
            AI_HARD_CAP_TOKENS,
            Math.max(existing.budget.maxTokens, existing.usage.totalTokens) +
              input.additionalTokens
          )
        : existing.budget.maxTokens,
  };

  const extendMin = input.extendMinutes ?? (nextBudget.deadlineMinutes > 0 ? nextBudget.deadlineMinutes + 15 : 180);
  const expiresAt = new Date(Date.now() + extendMin * 60_000);
  const leaseToken = `swhi_lease_${generateOpaqueToken(28)}`;
  const tokenHash = sha256Hex(leaseToken);

  const snapshot: LeaseConnectionSnapshot = {
    connectionId: settings.connectionId,
    provider: settings.provider,
    model: settings.model,
    visualModel: settings.visualModel,
    reasoningModel: settings.reasoningModel,
    supportsVision: settings.supportsVision,
  };

  await db.query(
    `UPDATE ai_leases
     SET token_hash = $2,
         status = 'active',
         budget = $3::jsonb,
         connection_snapshot = $4::jsonb,
         expires_at = $5,
         updated_at = now()
     WHERE id = $1`,
    [leaseId, tokenHash, JSON.stringify(nextBudget), JSON.stringify(snapshot), expiresAt]
  );

  return {
    leaseId: existing.id,
    callerAppId: existing.callerAppId,
    externalRef: existing.externalRef,
    leaseToken,
    proxyBaseUrl: proxyBaseUrl(config),
    connectionId: snapshot.connectionId,
    provider: snapshot.provider,
    model: snapshot.model,
    visualModel: snapshot.visualModel,
    reasoningModel: snapshot.reasoningModel,
    supportsVision: snapshot.supportsVision,
    budget: nextBudget,
    usage: existing.usage,
    expiresAt: expiresAt.toISOString(),
  };
}

export async function completeAiLease(
  db: QueryableDb,
  leaseId: string,
  status: 'completed' | 'cancelled' | 'failed'
): Promise<void> {
  await db.query(
    `UPDATE ai_leases SET status = $2, updated_at = now() WHERE id = $1`,
    [leaseId, status]
  );
}

export async function authenticateAiLeaseToken(
  db: QueryableDb,
  rawToken: string
): Promise<StoredAiLease | null> {
  if (!rawToken || rawToken.length < 24) return null;
  const { rows } = await db.query<LeaseRow>(
    `SELECT id, caller_app_id, external_ref, actor_user_id, actor_login,
            status, budget, usage, connection_snapshot, expires_at
     FROM ai_leases
     WHERE token_hash = $1`,
    [sha256Hex(rawToken)]
  );
  const row = rows[0];
  if (!row) return null;
  return rowToStoredLease(row);
}

export function checkLeaseBudgetAllowed(lease: StoredAiLease): {
  ok: boolean;
  reason?: string;
} {
  if (
    lease.budget.maxModelCalls > 0 &&
    lease.usage.modelCalls >= lease.budget.maxModelCalls
  ) {
    return {
      ok: false,
      reason: `已达到单任务最大模型调用次数上限（${lease.budget.maxModelCalls} 次）`,
    };
  }
  if (lease.budget.maxTokens > 0) {
    const threshold = computeAiTokenSafeThreshold(lease.budget.maxTokens, {
      maxObservedCallTokens: estimateAiObservedCallTokens(lease.usage),
    });
    if (threshold > 0 && lease.usage.totalTokens >= threshold) {
      return {
        ok: false,
        reason: `已达到单任务安全 Token 预算上限（${lease.usage.totalTokens} / ${lease.budget.maxTokens}）`,
      };
    }
  }
  return { ok: true };
}

export async function reserveAiLeaseModelCall(
  db: QueryableDb,
  lease: StoredAiLease
): Promise<{ ok: true } | { ok: false; reason: string }> {
  const precheck = checkLeaseBudgetAllowed(lease);
  if (!precheck.ok) {
    return { ok: false, reason: precheck.reason! };
  }
  const safeTokenThreshold =
    lease.budget.maxTokens > 0
      ? computeAiTokenSafeThreshold(lease.budget.maxTokens, {
          maxObservedCallTokens: estimateAiObservedCallTokens(lease.usage),
        })
      : 0;
  const updated = await db.query<{ id: string }>(
    `UPDATE ai_leases
     SET usage = jsonb_build_object(
           'modelCalls', COALESCE((usage->>'modelCalls')::int, 0) + 1,
           'inputTokens', COALESCE((usage->>'inputTokens')::int, 0),
           'outputTokens', COALESCE((usage->>'outputTokens')::int, 0),
           'totalTokens', COALESCE((usage->>'totalTokens')::int, 0)
         ),
         updated_at = now()
     WHERE id = $1
       AND status = 'active'
       AND expires_at > now()
       AND (($2::int <= 0) OR COALESCE((usage->>'modelCalls')::int, 0) < $2::int)
       AND (($3::bigint <= 0) OR COALESCE((usage->>'totalTokens')::bigint, 0) < $3::bigint)
     RETURNING id`,
    [lease.id, lease.budget.maxModelCalls, safeTokenThreshold]
  );
  if (!updated.rowCount) {
    return {
      ok: false,
      reason: `已达到单任务并发或累计预算上限（maxModelCalls=${lease.budget.maxModelCalls}）`,
    };
  }
  return { ok: true };
}

export async function addAiLeaseTokens(
  db: QueryableDb,
  leaseId: string,
  delta: { inputTokens: number; outputTokens: number; totalTokens: number }
): Promise<void> {
  await db.query(
    `UPDATE ai_leases
     SET usage = jsonb_build_object(
           'modelCalls', COALESCE((usage->>'modelCalls')::int, 0),
           'inputTokens', COALESCE((usage->>'inputTokens')::int, 0) + $2::int,
           'outputTokens', COALESCE((usage->>'outputTokens')::int, 0) + $3::int,
           'totalTokens', COALESCE((usage->>'totalTokens')::int, 0) + $4::int
         ),
         updated_at = now()
     WHERE id = $1`,
    [
      leaseId,
      Math.max(0, Math.floor(delta.inputTokens)),
      Math.max(0, Math.floor(delta.outputTokens)),
      Math.max(0, Math.floor(delta.totalTokens)),
    ]
  );
}
