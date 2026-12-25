import { BudgetPolicySchema, type BudgetPolicy } from '@swhi/app-factory-contracts';
import { createAiInternalClient, type AiInternalClient } from '@swhi/service-kit';
import type { AiUsageCounters } from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { AppFactoryConfig } from '../config/env.js';

export function createFactoryAiClient(config: AppFactoryConfig): AiInternalClient {
  return createAiInternalClient({
    aiApiInternalUrl: config.aiApiInternalUrl,
    internalToken: config.aiInternalToken,
    callerAppId: 'factory.workspace',
  });
}

export function buildEnvFallbackBudgetPolicy(config: AppFactoryConfig): BudgetPolicy {
  const softTokens =
    config.maxTokens > 0
      ? Math.min(config.softTokens ?? 0, Math.max(0, config.maxTokens - 1))
      : (config.softTokens ?? 0);
  return BudgetPolicySchema.parse({
    maxModelCalls: config.maxModelCalls,
    maxTokens: config.maxTokens,
    softTokens,
    deadlineMinutes: config.deadlineMinutes,
    onBudgetExceeded: 'pause_for_approval',
    updatedAt: null,
  });
}

export async function fetchEffectiveFactoryBudgetPolicy(
  aiClient: AiInternalClient | undefined,
  config: AppFactoryConfig
): Promise<{ policy: BudgetPolicy; source: 'ai-policy' | 'env' }> {
  if (aiClient) {
    try {
      const status = await aiClient.getStatus();
      if (status.policy) {
        return {
          source: 'ai-policy',
          policy: BudgetPolicySchema.parse({
            maxModelCalls: status.policy.maxModelCalls,
            maxTokens: status.policy.maxTokens,
            softTokens: status.policy.softTokens,
            deadlineMinutes: status.policy.deadlineMinutes,
            onBudgetExceeded: status.policy.onBudgetExceeded,
            updatedAt: null,
          }),
        };
      }
    } catch {
      // Fall back cleanly to service-level environment bounds when AI service is temporarily unreachable.
    }
  }
  return {
    source: 'env',
    policy: buildEnvFallbackBudgetPolicy(config),
  };
}

function extractReportedUsage(raw: unknown): AiUsageCounters | undefined {
  if (!raw || typeof raw !== 'object') return undefined;
  const obj = raw as Record<string, unknown>;
  const modelCalls = Math.max(0, Math.floor(Number(obj.modelCalls ?? 0) || 0));
  const inputTokens = Math.max(0, Math.floor(Number(obj.inputTokens ?? 0) || 0));
  const outputTokens = Math.max(0, Math.floor(Number(obj.outputTokens ?? 0) || 0));
  const totalTokens = Math.max(
    inputTokens + outputTokens,
    Math.floor(Number(obj.totalTokens ?? 0) || 0)
  );
  if (modelCalls === 0 && totalTokens === 0) return undefined;
  return {
    modelCalls,
    inputTokens,
    outputTokens,
    totalTokens,
  };
}

export async function settleFactoryJobAiLease(
  pool: Pool,
  aiClient: AiInternalClient | undefined,
  jobId: string,
  terminalStatus: 'completed' | 'cancelled' | 'failed'
): Promise<void> {
  if (!aiClient) return;
  try {
    const res = await pool.query<{ lease_id: string | null; usage: unknown }>(
      `SELECT budget->>'aiLeaseId' AS lease_id, usage FROM factory_jobs WHERE id = $1`,
      [jobId]
    );
    const leaseId = res.rows[0]?.lease_id?.trim();
    if (!leaseId) return;
    const reportedUsage = extractReportedUsage(res.rows[0]?.usage);
    await aiClient.completeLease(leaseId, {
      status: terminalStatus,
      ...(reportedUsage ? { reportedUsage } : {}),
    });
  } catch {
    // Best-effort settlement: active leases also auto-expire in ai-api.
  }
}
