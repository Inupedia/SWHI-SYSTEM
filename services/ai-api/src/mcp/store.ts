import {
  generateOpaqueToken,
  sha256Hex,
  type AiActorProofHeaders,
  type QueryableDb,
} from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAudienceScope,
  AiCallerId,
  AppAiToolId,
  SpotlightActionDescriptor,
} from '@swhi/system-contracts';

export interface McpHardCaps {
  maxDelegationDepth: number;
  maxParallelSubagents: number;
  maxToolCalls: number;
  maxMutationPlans: number;
  maxEvidenceBytes: number;
  maxModelCalls?: number;
  maxTotalTokens?: number;
  maxInputTokens?: number;
  maxOutputTokens?: number;
}

export interface McpUsageCounters {
  toolCalls: number;
  mutationPlans: number;
  modelCalls: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
}

export interface McpRunRow {
  run_id: string;
  root_run_id: string;
  parent_run_id: string | null;
  delegation_depth: number;
  actor_user_id: string;
  actor_login: string | null;
  caller_app_id: AiCallerId;
  agent_slug: string;
  agent_version: number;
  skill_versions: Record<string, number>;
  runtime_version: string;
  policy_version: string;
  audience_scope: AiAudienceScope;
  allowed_tool_ids: AppAiToolId[];
  active_context?: AiActiveWorkspaceContext | null;
  available_actions?: SpotlightActionDescriptor[];
  actor_proof?: AiActorProofHeaders | null;
  hard_caps: McpHardCaps;
  usage_counters: McpUsageCounters;
  status: 'active' | 'paused_for_approval' | 'completed' | 'failed';
  deadline_at: Date | string;
}

export interface ShortCredentialRow {
  token_hash: string;
  run_id: string;
  purpose: 'model_proxy' | 'mcp_tools';
  expires_at: Date | string;
  revoked_at: Date | string | null;
}

export const ZERO_MCP_USAGE_COUNTERS: McpUsageCounters = {
  toolCalls: 0,
  mutationPlans: 0,
  modelCalls: 0,
  inputTokens: 0,
  outputTokens: 0,
  totalTokens: 0,
};

export async function mintDualShortCredentials(
  db: QueryableDb,
  runId: string,
  ttlSeconds: number
): Promise<{ mcpToken: string; modelToken: string; expiresAt: string }> {
  const expiresAt = new Date(Date.now() + ttlSeconds * 1000);
  const mcpToken = `swhi_mcp_${generateOpaqueToken(28)}`;
  const modelToken = `swhi_mdl_${generateOpaqueToken(28)}`;
  await db.query(
    `INSERT INTO ai_short_credentials (token_hash, run_id, purpose, expires_at)
     VALUES ($1, $2, 'mcp_tools', $3), ($4, $2, 'model_proxy', $3)`,
    [sha256Hex(mcpToken), runId, expiresAt, sha256Hex(modelToken)]
  );
  return { mcpToken, modelToken, expiresAt: expiresAt.toISOString() };
}

export async function getMcpRunById(db: QueryableDb, runId: string): Promise<McpRunRow | null> {
  const { rows } = await db.query<McpRunRow>(`SELECT * FROM ai_mcp_runs WHERE run_id = $1`, [runId]);
  return rows[0] ?? null;
}

/**
 * Atomically reserves 1 tool call (and optionally 1 mutation plan) against `rootRunId`'s
 * `usage_counters` without read-modify-write races under parallel DSH tool invocations.
 */
export async function reserveMcpToolCallBudget(
  db: QueryableDb,
  rootRunId: string,
  options: {
    isMutationPlan: boolean;
    maxToolCalls: number;
    maxMutationPlans: number;
  }
): Promise<
  | { ok: true; counters: McpUsageCounters }
  | { ok: false; reason: 'max_tool_calls' | 'max_mutation_plans'; counters: McpUsageCounters }
> {
  const planDelta = options.isMutationPlan ? 1 : 0;
  const { rows } = await db.query<{ usage_counters: McpUsageCounters }>(
    `UPDATE ai_mcp_runs
     SET usage_counters = jsonb_build_object(
           'toolCalls', COALESCE((usage_counters->>'toolCalls')::int, 0) + 1,
           'mutationPlans', COALESCE((usage_counters->>'mutationPlans')::int, 0) + $2::int,
           'modelCalls', COALESCE((usage_counters->>'modelCalls')::int, 0),
           'inputTokens', COALESCE((usage_counters->>'inputTokens')::int, 0),
           'outputTokens', COALESCE((usage_counters->>'outputTokens')::int, 0),
           'totalTokens', COALESCE((usage_counters->>'totalTokens')::int, 0)
         ),
         updated_at = now()
     WHERE run_id = $1
       AND COALESCE((usage_counters->>'toolCalls')::int, 0) < $3::int
       AND ($2::int = 0 OR COALESCE((usage_counters->>'mutationPlans')::int, 0) < $4::int)
     RETURNING usage_counters`,
    [rootRunId, planDelta, options.maxToolCalls, options.maxMutationPlans]
  );

  if (rows[0]?.usage_counters) {
    return { ok: true, counters: rows[0].usage_counters };
  }

  const latest = await getMcpRunById(db, rootRunId);
  const counters = latest?.usage_counters ?? ZERO_MCP_USAGE_COUNTERS;
  if (
    options.isMutationPlan &&
    (Number(counters.mutationPlans) || 0) >= options.maxMutationPlans &&
    (Number(counters.toolCalls) || 0) < options.maxToolCalls
  ) {
    return { ok: false, reason: 'max_mutation_plans', counters };
  }
  return { ok: false, reason: 'max_tool_calls', counters };
}

export async function addMcpRunModelUsage(
  db: QueryableDb,
  rootRunId: string,
  delta: { inputTokens: number; outputTokens: number; totalTokens: number }
): Promise<McpUsageCounters> {
  const safeInput = Math.max(0, Math.floor(delta.inputTokens));
  const safeOutput = Math.max(0, Math.floor(delta.outputTokens));
  const safeTotal = Math.max(0, Math.floor(delta.totalTokens));
  const { rows } = await db.query<{ usage_counters: McpUsageCounters }>(
    `UPDATE ai_mcp_runs
     SET usage_counters = jsonb_build_object(
           'toolCalls', COALESCE((usage_counters->>'toolCalls')::int, 0),
           'mutationPlans', COALESCE((usage_counters->>'mutationPlans')::int, 0),
           'modelCalls', COALESCE((usage_counters->>'modelCalls')::int, 0) + 1,
           'inputTokens', COALESCE((usage_counters->>'inputTokens')::int, 0) + $2::int,
           'outputTokens', COALESCE((usage_counters->>'outputTokens')::int, 0) + $3::int,
           'totalTokens', COALESCE((usage_counters->>'totalTokens')::int, 0) + $4::int
         ),
         updated_at = now()
     WHERE run_id = $1
     RETURNING usage_counters`,
    [rootRunId, safeInput, safeOutput, safeTotal]
  );
  return rows[0]?.usage_counters ?? ZERO_MCP_USAGE_COUNTERS;
}

export async function authenticateShortCredential(
  db: QueryableDb,
  authHeader: string | undefined,
  expectedPurpose: 'model_proxy' | 'mcp_tools'
): Promise<
  | { ok: true; run: McpRunRow; rootRun: McpRunRow }
  | { ok: false; status: number; code: string; message: string }
> {
  if (!authHeader?.startsWith('Bearer ')) {
    return { ok: false, status: 401, code: 'MISSING_BEARER_TOKEN', message: '缺少短期访问凭据' };
  }
  const rawToken = authHeader.slice('Bearer '.length).trim();
  const credRes = await db.query<ShortCredentialRow>(
    `SELECT * FROM ai_short_credentials WHERE token_hash = $1`,
    [sha256Hex(rawToken)]
  );
  const cred = credRes.rows[0];
  if (!cred || cred.revoked_at) {
    return { ok: false, status: 401, code: 'INVALID_LEASE_TOKEN', message: '短期凭据无效或已吊销' };
  }
  if (cred.purpose !== expectedPurpose) {
    return {
      ok: false,
      status: 403,
      code: 'TOKEN_PURPOSE_MISMATCH',
      message: `短期凭据用途不匹配（期望 ${expectedPurpose}，实际 ${cred.purpose}）`,
    };
  }
  if (new Date(cred.expires_at).getTime() <= Date.now()) {
    return {
      ok: false,
      status: 401,
      code: 'LEASE_TOKEN_EXPIRED',
      message: '短期凭据已过期，请重新验权续签',
    };
  }

  const run = await getMcpRunById(db, cred.run_id);
  if (!run || new Date(run.deadline_at).getTime() <= Date.now()) {
    return {
      ok: false,
      status: 429,
      code: 'RUN_DEADLINE_EXCEEDED',
      message: '任务已超过总执行截止时间',
    };
  }
  const rootRun =
    run.root_run_id === run.run_id ? run : ((await getMcpRunById(db, run.root_run_id)) ?? run);
  return { ok: true, run, rootRun };
}
