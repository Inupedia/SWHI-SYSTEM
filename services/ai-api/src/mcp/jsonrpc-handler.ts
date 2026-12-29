import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  toOpenAiParametersJsonSchema,
  toOpenAiToolName,
  type AiAgentToolStep,
  type AiClientAction,
  type AppAiToolId,
} from '@swhi/system-contracts';
import type { FastifyReply, FastifyRequest } from 'fastify';
import {
  buildSpotlightNavToolDef,
  resolveSpotlightNavToolCall,
  SPOTLIGHT_NAV_TOOL_NAME,
  summarizeRichOutputForModel,
} from '../orchestrator/agent-prompt.js';
import { reconcileToolEvidenceAndOutput } from '../orchestrator/agent-tool-executor.js';
import {
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { getLockedAiSkillSnapshot } from '../skills/version-lock.js';
import {
  authenticateShortCredential,
  reserveMcpToolCallBudget,
} from './store.js';
import { getMcpTurnCollector } from './turn-collector.js';

export async function handleInternalMcpJsonRpc(params: {
  db: QueryableDb;
  toolBroker: AiToolBrokerAdapter;
  request: FastifyRequest;
  reply: FastifyReply;
}) {
  const { db, toolBroker, request, reply } = params;
  const auth = await authenticateShortCredential(db, request.headers.authorization, 'mcp_tools');
  if (!auth.ok) {
    return reply.code(auth.status).send({ error: auth.code, message: auth.message });
  }
  const { run, rootRun } = auth;
  const collector = getMcpTurnCollector(run.run_id, rootRun.run_id);

  const rpc = (request.body ?? {}) as {
    jsonrpc?: string;
    id?: string | number | null;
    method?: string;
    params?: Record<string, unknown>;
  };
  if (rpc.id === undefined) {
    return reply.code(202).send();
  }
  const rpcOk = (result: unknown) =>
    reply
      .code(200)
      .header('Mcp-Session-Id', run.run_id)
      .send({ jsonrpc: '2.0', id: rpc.id, result });
  const rpcErr = (code: number, message: string) =>
    reply.code(200).send({ jsonrpc: '2.0', id: rpc.id, error: { code, message } });

  if (rpc.method === 'initialize') {
    return rpcOk({
      protocolVersion: '2025-03-26',
      capabilities: { tools: {} },
      serverInfo: { name: 'swhi-ai-internal-mcp', version: '0.1.0' },
    });
  }
  if (rpc.method === 'ping') {
    return rpcOk({});
  }

  const actorProof = run.actor_proof ?? rootRun.actor_proof ?? undefined;
  const allowedSet = new Set<AppAiToolId>(run.allowed_tool_ids);
  const lockedSkillEntries = Object.entries(run.skill_versions ?? {});
  const isSharedAudience = run.audience_scope?.mode === 'shared';
  const lockedSkills = (
    await Promise.all(
      lockedSkillEntries.map(([slug, ver]) =>
        getLockedAiSkillSnapshot(db, slug, Number(ver) || 1)
      )
    )
  ).filter(
    (s): s is NonNullable<typeof s> =>
      s !== null &&
      s.enabled &&
      (isSharedAudience
        ? s.scope === 'org' && s.publishStatus === 'published'
        : (s.scope === 'org' && s.publishStatus === 'published') ||
          s.ownerUserId === run.actor_user_id)
  );
  const lockedSkillSlugs = lockedSkills.map((s) => s.slug);
  const hasRefs = lockedSkills.some((s) => s.references.length > 0);
  const availableActions = run.available_actions ?? [];

  if (rpc.method === 'tools/list') {
    const catalog = await toolBroker.fetchCatalog(run.actor_user_id, undefined, { actorProof });
    if (isBrokerAuthOrLockError(catalog.brokerError)) {
      return rpcErr(-32004, `${catalog.brokerError.code}: ${catalog.brokerError.message}`);
    }
    const tools: Array<Record<string, unknown>> = catalog.tools
      .filter(
        (d) =>
          allowedSet.has(d.tool.id) &&
          (d.tool.executionTarget === 'backend' || d.appId !== 'system')
      )
      .map((d) => ({
        name: toOpenAiToolName(d.tool.id),
        description: `[${d.appName}] ${d.tool.title}：${d.tool.description}`,
        inputSchema: toOpenAiParametersJsonSchema(d.tool.inputSchema),
      }));
    const navTool = buildSpotlightNavToolDef(availableActions);
    if (navTool) {
      tools.push({
        name: navTool.name,
        description: navTool.description,
        inputSchema: navTool.parameters,
      });
    }
    if (hasRefs) {
      tools.push({
        name: 'read_skill_reference',
        description: '读取当前任务锁定版本 Skill 附带的参考资料文件',
        inputSchema: {
          type: 'object',
          properties: {
            slug: { type: 'string', enum: lockedSkillSlugs },
            path: { type: 'string' },
          },
          required: ['slug', 'path'],
          additionalProperties: false,
        },
      });
    }
    return rpcOk({ tools });
  }

  if (rpc.method === 'tools/call') {
    const wireName = String(rpc.params?.name ?? '');
    const args = (rpc.params?.arguments ?? {}) as Record<string, unknown>;
    const callId = String(rpc.id ?? randomUUID());

    if (wireName === SPOTLIGHT_NAV_TOOL_NAME) {
      const nav = resolveSpotlightNavToolCall(availableActions, args);
      if (nav.legacyAction && collector) {
        collector.legacyAction = nav.legacyAction;
      }
      return rpcOk({
        content: [{ type: 'text', text: nav.toolPayload }],
        isError: !nav.legacyAction,
      });
    }

    if (wireName === 'read_skill_reference') {
      const slug = String(args.slug ?? '');
      const refPath = String(args.path ?? '').replace(/^\/+/, '');
      const skill = lockedSkills.find((s) => s.slug === slug);
      const ref = skill?.references.find((r) => r.path === refPath);
      if (!skill || !ref) {
        return rpcErr(-32003, `SKILL_REFERENCE_NOT_AUTHORIZED: ${slug}/${refPath}`);
      }
      const reserved = await reserveMcpToolCallBudget(db, rootRun.run_id, {
        isMutationPlan: false,
        maxToolCalls: rootRun.hard_caps.maxToolCalls,
        maxMutationPlans: rootRun.hard_caps.maxMutationPlans,
      });
      if (!reserved.ok) {
        collector?.markBudgetTruncated(
          `已达单任务工具执行次数预算上限（${reserved.counters.toolCalls}/${rootRun.hard_caps.maxToolCalls}），后续工具调用已收敛并保留当前结果。`
        );
        return rpcErr(-32001, `MAX_TOOL_CALLS_EXCEEDED (${rootRun.hard_caps.maxToolCalls})`);
      }

      const sliced = Buffer.from(ref.content, 'utf8')
        .subarray(0, rootRun.hard_caps.maxEvidenceBytes)
        .toString('utf8');
      const step: AiAgentToolStep = {
        callId,
        toolId: 'ai.workspace.read_skill_reference',
        title: `读取资料：${slug}@v${skill.currentVersion}/${refPath}`,
        appId: 'ai.workspace',
        appName: 'AI 中心',
        kind: 'query',
        status: 'completed',
        summary: `已读取锁定版本 v${skill.currentVersion} 参考资料 ${refPath}`,
      };
      collector?.recordToolStart({ ...step, status: 'running' });
      collector?.recordToolResult({ step, consumedBytes: Buffer.byteLength(sliced, 'utf8') });
      return rpcOk({ content: [{ type: 'text', text: sliced }], isError: false });
    }

    const catalog = await toolBroker.fetchCatalog(run.actor_user_id, undefined, { actorProof });
    if (isBrokerAuthOrLockError(catalog.brokerError)) {
      return rpcErr(-32004, `${catalog.brokerError.code}: ${catalog.brokerError.message}`);
    }
    const target = catalog.tools.find(
      (d) => toOpenAiToolName(d.tool.id) === wireName || d.tool.id === wireName
    );
    if (!target || !allowedSet.has(target.tool.id)) {
      return rpcErr(-32003, `TOOL_NOT_AUTHORIZED: ${wireName}`);
    }

    const runningStep: AiAgentToolStep = {
      callId,
      toolId: target.tool.id,
      title: target.tool.title,
      appId: target.appId,
      appName: target.appName,
      kind: target.tool.kind,
      status: 'running',
    };

    if (target.tool.executionTarget === 'client' && target.appId !== 'system') {
      const reservedClient = await reserveMcpToolCallBudget(db, rootRun.run_id, {
        isMutationPlan: false,
        maxToolCalls: rootRun.hard_caps.maxToolCalls,
        maxMutationPlans: rootRun.hard_caps.maxMutationPlans,
      });
      if (!reservedClient.ok) {
        collector?.markBudgetTruncated(
          `已达单任务工具执行次数预算上限（${reservedClient.counters.toolCalls}/${rootRun.hard_caps.maxToolCalls}），后续工具调用已收敛并保留当前结果。`
        );
        return rpcErr(-32001, `MAX_TOOL_CALLS_EXCEEDED (${rootRun.hard_caps.maxToolCalls})`);
      }
      const clientAction: AiClientAction = {
        type: 'client.tool',
        appId: target.appId,
        toolId: target.tool.id,
        args,
        title: target.tool.title,
      };
      const doneStep: AiAgentToolStep = {
        ...runningStep,
        status: 'completed',
        summary: `已向「${target.appName}」前端窗口下发指令`,
      };
      collector?.recordToolStart(runningStep);
      collector?.recordToolResult({ step: doneStep, clientActions: [clientAction] });
      return rpcOk({
        content: [{ type: 'text', text: JSON.stringify({ ok: true, summary: doneStep.summary }) }],
        isError: false,
      });
    }

    const isPlan = target.tool.kind === 'mutation';
    const reserved = await reserveMcpToolCallBudget(db, rootRun.run_id, {
      isMutationPlan: isPlan,
      maxToolCalls: rootRun.hard_caps.maxToolCalls,
      maxMutationPlans: rootRun.hard_caps.maxMutationPlans,
    });
    if (!reserved.ok) {
      if (reserved.reason === 'max_mutation_plans') {
        return rpcErr(-32002, `MAX_MUTATION_PLANS_EXCEEDED (${rootRun.hard_caps.maxMutationPlans})`);
      }
      collector?.markBudgetTruncated(
        `已达单任务工具执行次数预算上限（${reserved.counters.toolCalls}/${rootRun.hard_caps.maxToolCalls}），后续工具调用已收敛并保留当前结果。`
      );
      return rpcErr(-32001, `MAX_TOOL_CALLS_EXCEEDED (${rootRun.hard_caps.maxToolCalls})`);
    }

    collector?.recordToolStart(runningStep);
    const executed = await toolBroker.executeTool({
      actorUserId: run.actor_user_id,
      toolId: target.tool.id,
      phase: isPlan ? 'plan' : 'query',
      input: args,
      activeContext: run.active_context ?? null,
      audienceScope: run.audience_scope,
      actorProof,
    });

    const usedBytes = collector?.evidenceBytesUsed ?? 0;
    const remainingBytes = Math.max(0, rootRun.hard_caps.maxEvidenceBytes - usedBytes);
    const maxDeliverableChars = Math.max(512, Math.floor(remainingBytes / 2));
    const reconciled = reconcileToolEvidenceAndOutput({
      toolId: target.tool.id,
      outcome: executed,
      maxDeliverableChars,
    });

    const isPendingConfirm =
      executed.ok && isPlan && reconciled.uiOutput?.renderer === 'mutation-plan';
    if (isPendingConfirm) {
      await db.query(`UPDATE ai_mcp_runs SET status = 'paused_for_approval' WHERE run_id = $1`, [
        run.run_id,
      ]);
    }

    const finishedStep: AiAgentToolStep = {
      ...runningStep,
      status: !executed.ok
        ? 'error'
        : isPendingConfirm
          ? 'awaiting_confirmation'
          : 'completed',
      summary: reconciled.reconciledSummary,
    };
    collector?.recordToolResult({
      step: finishedStep,
      output: reconciled.uiOutput,
      clientActions: executed.clientActions,
      receipts: reconciled.receipts,
      consumedBytes: reconciled.consumedBytes,
      isPendingConfirmation: isPendingConfirm,
    });

    const hasStructuredEvidence = reconciled.deliveredEvidenceForModel.length > 0;
    const toolMessagePayload: Record<string, unknown> = {
      ok: executed.ok,
      phase: isPlan ? 'plan' : 'query',
      awaitingUserConfirmation: isPendingConfirm,
      summary: reconciled.reconciledSummary,
      ...(reconciled.reconciledData ? { data: reconciled.reconciledData } : {}),
      ...(hasStructuredEvidence ? { evidence: reconciled.deliveredEvidenceForModel } : {}),
      ...(reconciled.uiOutput
        ? {
            outputSummary: summarizeRichOutputForModel(reconciled.uiOutput, {
              hasStructuredEvidence,
              maxMarkdownChars: maxDeliverableChars,
            }),
          }
        : {}),
    };
    return rpcOk({
      content: [{ type: 'text', text: JSON.stringify(toolMessagePayload) }],
      isError: !executed.ok,
    });
  }

  return rpcErr(-32601, `Method not found: ${String(rpc.method)}`);
}
