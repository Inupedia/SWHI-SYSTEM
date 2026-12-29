import { UpstreamInferenceError } from '../inference/upstream.js';

export interface AgentRunnerSkillPayload {
  slug: string;
  version: string;
  description: string;
  instructionsMarkdown: string;
  declaredTools: string[];
  references: Record<string, string>;
}

export interface AgentRunnerChildPayload {
  agentId: string;
  slug: string;
  version: string;
  name: string;
  systemPrompt: string;
  toolPolicy: 'none' | 'allowlist' | 'all_authorized';
  mountedSkills: AgentRunnerSkillPayload[];
  mcpEndpointUrl: string;
  mcpToken: string;
  maxEvidenceChars: number;
}

export interface AgentRunnerTurnPayload {
  runId: string;
  actorUserId: string;
  callerAppId: string;
  sessionKey: string;
  dshSessionId?: string | null;
  reuseWarmSession: boolean;
  runtimeVersion: string;
  policyVersion: string;
  prompt: string;
  images?: Array<{ mimeType: 'image/png' | 'image/jpeg' | 'image/webp' | 'image/gif'; dataBase64: string }>;
  agent: {
    agentId: string;
    slug: string;
    version: string;
    name: string;
    systemPrompt: string;
    toolPolicy: 'none' | 'allowlist' | 'all_authorized';
    mountedSkills: AgentRunnerSkillPayload[];
    maxDelegationDepth: number;
    enableTeamBoard: boolean;
    maxEvidenceChars: number;
  };
  childAgents: AgentRunnerChildPayload[];
  modelConnection: {
    providerId: string;
    baseUrl: string;
    modelToken: string;
    model: string;
    supportsVision: boolean;
    maxTokens: number;
    contextWindow: number;
    credentialExpiresAtMs: number;
  };
  mcpConnection: {
    endpointUrl: string;
    mcpToken: string;
    credentialExpiresAtMs: number;
  };
  timeoutMs: number;
}

export interface AgentRunnerTurnResult {
  runId: string;
  dshSessionId: string;
  finalResponse: string;
  finishReason: string;
  warmHit: boolean;
  resumedFromDisk: boolean;
  elapsedMs: number;
  skillsUsed: string[];
  subagentSessions: string[];
  toolCallCount: number;
  usage: {
    modelCalls: number;
    inputTokens: number;
    outputTokens: number;
    totalTokens: number;
  };
  manifestSha256: string;
}

export async function executeAgentRunnerTurn(params: {
  runnerUrl: string;
  runnerToken: string;
  payload: AgentRunnerTurnPayload;
  fetchImpl?: typeof fetch;
  signal?: AbortSignal;
}): Promise<AgentRunnerTurnResult> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch.bind(globalThis);
  const base = params.runnerUrl.replace(/\/+$/, '');
  const timeoutSignal = AbortSignal.timeout(Math.max(10_000, params.payload.timeoutMs + 10_000));
  const combinedSignal = params.signal
    ? AbortSignal.any([params.signal, timeoutSignal])
    : timeoutSignal;

  let res: Response;
  try {
    res = await fetchFn(`${base}/internal/agent-runner/turns`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-agent-runner-token': params.runnerToken,
      },
      body: JSON.stringify(params.payload),
      signal: combinedSignal,
    });
  } catch (err) {
    if (params.signal?.aborted) {
      throw new UpstreamInferenceError(499, 'CLIENT_ABORTED', '用户已停止当前智能体执行');
    }
    throw new UpstreamInferenceError(
      503,
      'AI_AGENT_RUNNER_UNAVAILABLE',
      err instanceof Error ? `DSH 执行服务不可达：${err.message.slice(0, 140)}` : 'DSH 执行服务不可达'
    );
  }

  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as
      | { error?: { code?: string; message?: string } }
      | null;
    const code = body?.error?.code ?? 'AI_UPSTREAM_UNAVAILABLE';
    const msg = body?.error?.message ?? `DSH 执行返回 HTTP ${res.status}`;
    throw new UpstreamInferenceError(res.status === 499 ? 499 : 502, code, msg);
  }

  return (await res.json()) as AgentRunnerTurnResult;
}

export async function probeAgentRunnerReady(params: {
  runnerUrl: string;
  fetchImpl?: typeof fetch;
}): Promise<boolean> {
  const fetchFn = params.fetchImpl ?? globalThis.fetch.bind(globalThis);
  try {
    const res = await fetchFn(`${params.runnerUrl.replace(/\/+$/, '')}/health/ready`, {
      method: 'GET',
      signal: AbortSignal.timeout(2_500),
    });
    return res.ok;
  } catch {
    return false;
  }
}
