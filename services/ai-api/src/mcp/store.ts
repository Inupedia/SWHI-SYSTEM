import {
  generateOpaqueToken,
  sha256Hex,
  type QueryableDb,
} from '@swhi/service-kit';
import type {
  AiAudienceScope,
  AiCallerId,
  AppAiToolId,
} from '@swhi/system-contracts';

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
  hard_caps: {
    maxDelegationDepth: number;
    maxParallelSubagents: number;
    maxToolCalls: number;
    maxMutationPlans: number;
    maxEvidenceBytes: number;
  };
  usage_counters: {
    toolCalls: number;
    mutationPlans: number;
    modelCalls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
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
