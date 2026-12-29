import { createHash, randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAgentRunResponseSchema,
  type AiAgentRunResponse,
  type AiAgentToolStep,
  type AiCallerId,
  type AppAiToolId,
} from '@swhi/system-contracts';
import { UpstreamInferenceError } from '../inference/upstream.js';
import {
  mintDualShortCredentials,
  ZERO_MCP_USAGE_COUNTERS,
  type McpHardCaps,
} from '../mcp/store.js';
import { registerMcpTurnCollector } from '../mcp/turn-collector.js';
import { resolveEffectiveRuntimeBudget } from './agent-budget.js';
import {
  buildOrchestratorSystemPrompt,
  filterToolsByAgentPolicy,
} from './agent-prompt.js';
import {
  executeAgentRunnerTurn,
  type AgentRunnerSkillPayload,
} from './agent-runner-client.js';
import {
  runDirectHarnessLoop,
  type DirectHarnessTurnOptions,
} from './direct-harness-loop.js';
import { isBrokerAuthOrLockError } from './tool-broker-client.js';
import { selectRoutedToolsForTurn } from './tool-router.js';

export interface RunSwhiAgentTurnOptions extends DirectHarnessTurnOptions {
  db?: QueryableDb;
  callerAppId?: AiCallerId;
  agentId?: string;
  agentSlug?: string;
  agentName?: string;
  agentVersion?: number;
  sessionKey?: string;
  dshSessionId?: string | null;
  reuseWarmSession?: boolean;
  internalPublicUrl?: string;
  agentRunnerUrl?: string;
  agentRunnerToken?: string;
}

export interface SwhiAgentTurnResult extends AiAgentRunResponse {
  usageAlreadyRecorded?: boolean;
  dshSessionId?: string;
  ttftMs?: number | null;
}

interface WarmCredentialSessionEntry {
  mcpRunId: string;
  mcpToken: string;
  modelToken: string;
  expiresAtMs: number;
  signature: string;
}

const warmSessionCredentials = new Map<string, WarmCredentialSessionEntry>();
const WARM_CREDENTIAL_TTL_SECONDS = 900;
const WARM_CREDENTIAL_MIN_REMAINING_MS = 60_000;

function computeWarmSignature(params: {
  agentSlug: string;
  agentVersion: number;
  systemPrompt: string;
  allowedToolIds: readonly string[];
  skills: readonly AgentRunnerSkillPayload[];
}): string {
  const hash = createHash('sha256');
  hash.update(`${params.agentSlug}@${params.agentVersion}:${params.systemPrompt}:`);
  hash.update([...params.allowedToolIds].sort().join(','));
  for (const s of [...params.skills].sort((a, b) => a.slug.localeCompare(b.slug))) {
    hash.update(`:skill:${s.slug}@${s.version}:${s.instructionsMarkdown}`);
  }
  return hash.digest('hex');
}

function buildDshTurnPrompt(
  messages: DirectHarnessTurnOptions['messages'],
  hasResumedDshSession: boolean
): string {
  const nonSystem = messages.filter((m) => m.role !== 'system');
  const latestUser = [...nonSystem].reverse().find((m) => m.role === 'user')?.content ?? '';
  if (hasResumedDshSession || nonSystem.length <= 1) {
    return latestUser || '请处理当前请求。';
  }
  const prior = nonSystem.slice(0, -1);
  const transcript = prior
    .slice(-16)
    .map((m) => `[${m.role === 'assistant' ? '助手历史回复' : '用户历史输入'}]\n${m.content}`)
    .join('\n\n');
  return `[当前会话前置上下文]\n${transcript}\n\n[本轮用户请求]\n${latestUser}`;
}

function resolveModelNameForRole(
  settings: DirectHarnessTurnOptions['settings'],
  role: DirectHarnessTurnOptions['role']
): string {
  if (role === 'vision' && settings.visualModel) return settings.visualModel;
  if (role === 'reasoning' && settings.reasoningModel) return settings.reasoningModel;
  return settings.model;
}

/**
 * Unified SWHI Agent Turn Runtime (ADR-040 Phase 2).
 * - When `agentRunnerUrl` + `agentRunnerToken` + `db` are configured, dispatches through the
 *   restricted DSH `agent-runner` warm pool (`sdk-preset`), streaming live SSE deltas via
 *   `short-token-proxy.ts` (`swhi_mdl_`) and live rich tool outputs / 5,000-char evidence receipts
 *   via `/api/v1/internal/ai/mcp` (`swhi_mcp_`), with single-point usage accounting.
 * - When `agentRunnerUrl` is unset (offline unit tests with custom `fetchImpl`), executes the
 *   pure-TypeScript deterministic harness loop (`runDirectHarnessLoop`) with zero LangGraph dependency.
 */
export async function runSwhiAgentTurn(
  options: RunSwhiAgentTurnOptions
): Promise<SwhiAgentTurnResult> {
  if (
    !options.agentRunnerUrl ||
    !options.agentRunnerToken ||
    !options.db ||
    !options.internalPublicUrl
  ) {
    return runDirectHarnessLoop(options);
  }

  const db = options.db;
  const runId = options.runId ?? randomUUID();
  const callerAppId = options.callerAppId ?? 'ai.workspace';
  const agentSlug = options.agentSlug ?? 'swhi-assistant';
  const agentVersion = options.agentVersion ?? 1;
  const reuseWarm = options.reuseWarmSession ?? Boolean(options.sessionKey);
  const sessionKey = options.sessionKey ?? runId;

  const budget = resolveEffectiveRuntimeBudget({
    maxSteps: options.maxSteps,
    maxModelCalls: options.maxModelCalls,
    maxTokensBudget: options.maxTokensBudget,
    deadlineMinutes: options.deadlineMinutes,
    runtimeBudget: options.runtimeBudget,
  });

  const activeContext = options.activeContext ?? null;
  const audienceScope = options.audienceScope ?? { mode: 'private' as const };
  const availableActions = options.availableActions ?? [];
  const latestUserQuery =
    [...options.messages].reverse().find((m) => m.role === 'user')?.content ?? '';

  // 1. Discover live authorized catalog & route focused tools for this turn
  const catalog = await options.toolBroker.fetchCatalog(options.actorUserId, options.signal, {
    actorProof: options.actorProof,
  });
  if (isBrokerAuthOrLockError(catalog.brokerError)) {
    throw new UpstreamInferenceError(
      catalog.brokerError.statusCode,
      catalog.brokerError.code,
      catalog.brokerError.message
    );
  }
  const agentAllowedTools = filterToolsByAgentPolicy(
    catalog.tools,
    options.toolPolicy,
    options.allowedToolIds
  );
  const routed = selectRoutedToolsForTurn({
    authorizedTools: agentAllowedTools,
    userQuery: latestUserQuery,
    activeContext,
    audienceScope,
  });

  // Expose routed tools (plus any skill-declared tools already within ceiling) on the MCP bridge
  const skillDeclaredSet = new Set<string>();
  for (const sk of options.mountedSkills ?? []) {
    for (const tid of sk.declaredTools) skillDeclaredSet.add(tid);
  }
  const effectiveAllowedToolIds: AppAiToolId[] = Array.from(
    new Set([
      ...routed.selectedTools.map((d) => d.tool.id),
      ...agentAllowedTools
        .filter((d) => skillDeclaredSet.has(d.tool.id))
        .map((d) => d.tool.id),
    ])
  );

  const systemPrompt = buildOrchestratorSystemPrompt({
    baseSystemPrompt: options.baseSystemPrompt,
    actorDisplayName: catalog.actor.displayName,
    actorLogin: options.actorLogin || catalog.actor.login,
    activeContext,
    audienceScope,
    tools: routed.selectedTools,
    availableActions: options.toolPolicy === 'none' ? [] : availableActions,
    mountedSkills: [], // DSH native `@deepseek-ai/dsh-skill-filesystem` injects mounted skill catalog natively!
  });

  const skillPayloads: AgentRunnerSkillPayload[] = (options.mountedSkills ?? []).map((sk) => ({
    slug: sk.slug,
    version: `v${sk.currentVersion}`,
    description: sk.description,
    instructionsMarkdown: sk.instructionsMarkdown,
    declaredTools: [...sk.declaredTools],
    references: Object.fromEntries(sk.references.map((r) => [r.path, r.content])),
  }));
  const skillVersions = Object.fromEntries(
    (options.mountedSkills ?? []).map((sk) => [sk.slug, sk.currentVersion])
  );

  const hardCaps: McpHardCaps = {
    maxDelegationDepth: 2,
    maxParallelSubagents: 3,
    maxToolCalls: budget.maxToolCalls,
    maxMutationPlans: budget.maxMutationPlans,
    maxEvidenceBytes: budget.maxEvidenceBytes,
    maxModelCalls: budget.maxModelCalls,
    maxTotalTokens: budget.maxTotalTokens,
    maxInputTokens: budget.maxInputTokens,
    maxOutputTokens: budget.maxOutputTokens,
  };

  const warmCacheKey = `${options.actorUserId}\0${callerAppId}\0${sessionKey}`;
  const signature = computeWarmSignature({
    agentSlug,
    agentVersion,
    systemPrompt,
    allowedToolIds: effectiveAllowedToolIds,
    skills: skillPayloads,
  });

  let cached = reuseWarm ? warmSessionCredentials.get(warmCacheKey) : undefined;
  if (
    cached &&
    (cached.signature !== signature ||
      cached.expiresAtMs - Date.now() <= WARM_CREDENTIAL_MIN_REMAINING_MS)
  ) {
    warmSessionCredentials.delete(warmCacheKey);
    cached = undefined;
  }

  let mcpRunId: string;
  let mcpToken: string;
  let modelToken: string;
  let credExpiresAtMs: number;
  const deadlineAt = new Date(Date.now() + Math.max(budget.deadlineMs + 60_000, 300_000));

  if (cached) {
    mcpRunId = cached.mcpRunId;
    mcpToken = cached.mcpToken;
    modelToken = cached.modelToken;
    credExpiresAtMs = cached.expiresAtMs;
    await db.query(
      `UPDATE ai_mcp_runs
       SET audience_scope = $2::jsonb,
           allowed_tool_ids = $3::jsonb,
           active_context = $4::jsonb,
           available_actions = $5::jsonb,
           hard_caps = $6::jsonb,
           usage_counters = $7::jsonb,
           status = 'active',
           deadline_at = $8,
           actor_proof = $9::jsonb,
           updated_at = now()
       WHERE run_id = $1`,
      [
        mcpRunId,
        JSON.stringify(audienceScope),
        JSON.stringify(effectiveAllowedToolIds),
        activeContext ? JSON.stringify(activeContext) : null,
        JSON.stringify(options.toolPolicy === 'none' ? [] : availableActions),
        JSON.stringify(hardCaps),
        JSON.stringify(ZERO_MCP_USAGE_COUNTERS),
        deadlineAt,
        options.actorProof ? JSON.stringify(options.actorProof) : null,
      ]
    );
  } else {
    mcpRunId = randomUUID();
    await db.query(
      `INSERT INTO ai_mcp_runs (
         run_id, root_run_id, parent_run_id, delegation_depth,
         actor_user_id, actor_login, caller_app_id, agent_slug,
         agent_version, skill_versions, runtime_version, policy_version,
         audience_scope, allowed_tool_ids, active_context, available_actions,
         hard_caps, usage_counters, actor_proof, status, deadline_at
       ) VALUES (
         $1, $1, NULL, 0,
         $2, $3, $4, $5,
         $6, $7::jsonb, '0.4.0-rc.1', 'adr-040-v1',
         $8::jsonb, $9::jsonb, $10::jsonb, $11::jsonb,
         $12::jsonb, $13::jsonb, $14::jsonb, 'active', $15
       )`,
      [
        mcpRunId,
        options.actorUserId,
        options.actorLogin ?? null,
        callerAppId,
        agentSlug,
        agentVersion,
        JSON.stringify(skillVersions),
        JSON.stringify(audienceScope),
        JSON.stringify(effectiveAllowedToolIds),
        activeContext ? JSON.stringify(activeContext) : null,
        JSON.stringify(options.toolPolicy === 'none' ? [] : availableActions),
        JSON.stringify(hardCaps),
        JSON.stringify(ZERO_MCP_USAGE_COUNTERS),
        options.actorProof ? JSON.stringify(options.actorProof) : null,
        deadlineAt,
      ]
    );
    const creds = await mintDualShortCredentials(db, mcpRunId, WARM_CREDENTIAL_TTL_SECONDS);
    mcpToken = creds.mcpToken;
    modelToken = creds.modelToken;
    credExpiresAtMs = new Date(creds.expiresAt).getTime();
    if (reuseWarm) {
      warmSessionCredentials.set(warmCacheKey, {
        mcpRunId,
        mcpToken,
        modelToken,
        expiresAtMs: credExpiresAtMs,
        signature,
      });
    }
  }

  const targetModel = resolveModelNameForRole(options.settings, options.role);
  const { collector, dispose } = registerMcpTurnCollector(mcpRunId, {
    defaultModel: targetModel,
    onEvent: options.onEvent,
    onUsageUpdate: options.onUsageUpdate,
  });

  try {
    const runnerRes = await executeAgentRunnerTurn({
      runnerUrl: options.agentRunnerUrl,
      runnerToken: options.agentRunnerToken,
      fetchImpl: options.fetchImpl,
      signal: options.signal,
      payload: {
        runId,
        actorUserId: options.actorUserId,
        callerAppId,
        sessionKey,
        dshSessionId: options.dshSessionId ?? null,
        reuseWarmSession: reuseWarm,
        runtimeVersion: '0.4.0-rc.1',
        policyVersion: 'adr-040-v1',
        prompt: buildDshTurnPrompt(options.messages, Boolean(options.dshSessionId)),
        agent: {
          agentId: options.agentId ?? agentSlug,
          slug: agentSlug,
          version: `v${agentVersion}`,
          name: options.agentName ?? agentSlug,
          systemPrompt,
          toolPolicy: options.toolPolicy ?? 'all_authorized',
          mountedSkills: skillPayloads,
          maxDelegationDepth: 0,
          enableTeamBoard: false,
          maxEvidenceChars: Math.max(4096, Math.floor(budget.maxEvidenceBytes / 2)),
        },
        childAgents: [],
        modelConnection: {
          providerId: 'swhi-proxy',
          baseUrl: `${options.internalPublicUrl.replace(/\/+$/, '')}/api/v1/internal/ai/proxy/v1`,
          modelToken,
          model: targetModel,
          supportsVision: options.settings.supportsVision,
          maxTokens: budget.maxOutputTokens,
          contextWindow: 128_000,
          credentialExpiresAtMs: credExpiresAtMs,
        },
        mcpConnection: {
          endpointUrl: `${options.internalPublicUrl.replace(/\/+$/, '')}/api/v1/internal/ai/mcp`,
          mcpToken,
          credentialExpiresAtMs: credExpiresAtMs,
        },
        timeoutMs: budget.deadlineMs,
      },
    });

    await db
      .query(
        `UPDATE ai_mcp_runs
         SET status = $2, updated_at = now()
         WHERE run_id = $1 AND status <> 'paused_for_approval'`,
        [mcpRunId, collector.awaitingConfirmation ? 'paused_for_approval' : 'completed']
      )
      .catch(() => {});

    const skillLoadSteps: AiAgentToolStep[] = runnerRes.skillsUsed.map((skSlug, idx) => ({
      callId: `skill-${idx + 1}`,
      toolId: 'ai.workspace.load_skill',
      title: `加载技能：${skSlug}`,
      appId: 'ai.workspace',
      appName: 'AI 中心',
      kind: 'query',
      status: 'completed',
      summary: `已按需加载技能规程 ${skSlug}`,
    }));

    const mergedSteps = [...skillLoadSteps, ...collector.steps].slice(0, 16);
    const safeOutputs = collector.outputs.slice(0, 12);
    const safeClientActions = collector.clientActions.slice(0, 8);
    const safeEvidence = collector.evidenceReceipts.slice(0, 24);

    let finalText = (runnerRes.finalResponse || collector.streamedText).trim();
    if (
      collector.budgetTruncated &&
      collector.budgetNotice &&
      !finalText.includes(collector.budgetNotice)
    ) {
      const quote = `> ${collector.budgetNotice}`;
      finalText = finalText ? `${finalText}\n\n${quote}` : quote;
    }

    const fallbackSummary =
      mergedSteps[mergedSteps.length - 1]?.summary ||
      (collector.legacyAction
        ? `已匹配操作：${collector.legacyAction.appName} · ${collector.legacyAction.title}`
        : '已完成处理。');

    const finalUsage =
      collector.usage.modelCalls > 0 ? collector.usage : runnerRes.usage;

    const response = AiAgentRunResponseSchema.parse({
      requestId: randomUUID(),
      runId,
      ...(options.taskId ? { taskId: options.taskId } : {}),
      model: collector.model || targetModel,
      content: (finalText || fallbackSummary).slice(0, 24_000),
      ...(collector.reasoningContent
        ? { reasoningContent: collector.reasoningContent.slice(0, 24_000) }
        : {}),
      steps: mergedSteps,
      outputs: safeOutputs,
      ...(safeEvidence.length > 0 ? { evidence: safeEvidence } : {}),
      clientActions: safeClientActions,
      ...(collector.legacyAction ? { legacyAction: collector.legacyAction } : {}),
      ...(collector.budgetTruncated ? { budgetTruncated: true } : {}),
      ...(collector.budgetNotice ? { budgetNotice: collector.budgetNotice.slice(0, 500) } : {}),
      usage: finalUsage,
    });

    options.onEvent?.({ type: 'done', response });
    return {
      ...response,
      usageAlreadyRecorded: collector.usageLedgerRecordedCalls > 0,
      dshSessionId: runnerRes.dshSessionId,
      ttftMs: collector.ttftMs,
    };
  } catch (err) {
    warmSessionCredentials.delete(warmCacheKey);
    await db
      .query(`UPDATE ai_mcp_runs SET status = 'failed', updated_at = now() WHERE run_id = $1`, [
        mcpRunId,
      ])
      .catch(() => {});
    throw err;
  } finally {
    dispose();
  }
}
