import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiAudienceScopeSchema,
  AiCallerIdSchema,
  toOpenAiParametersJsonSchema,
  toOpenAiToolName,
  type AppAiToolId,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { evaluateEffectiveAgentPermissions } from '../agents/permissions.js';
import { validateAiAgentForCaller } from '../agents/store.js';
import { requireInternalAiAuth, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  createPlatformAiToolBrokerClient,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import {
  authenticateShortCredential,
  getMcpRunById,
  mintDualShortCredentials,
} from './store.js';

const CreateMcpRunBodySchema = z
  .object({
    actorUserId: z.string().min(1).max(64),
    actorLogin: z.string().max(120).optional(),
    callerAppId: AiCallerIdSchema,
    agentSlug: z.string().min(2).max(64),
    parentRunId: z.string().uuid().nullable().optional(),
    audienceScope: AiAudienceScopeSchema.default({ mode: 'private' }),
    shortCredentialTtlSeconds: z.number().int().min(1).max(1800).default(300),
    deadlineSeconds: z.number().int().min(30).max(86_400).default(3600),
    hardCaps: z
      .object({
        maxDelegationDepth: z.number().int().min(0).max(4).default(2),
        maxParallelSubagents: z.number().int().min(1).max(6).default(3),
        maxToolCalls: z.number().int().min(0).max(32).default(16),
        maxMutationPlans: z.number().int().min(0).max(8).default(4),
        maxEvidenceBytes: z.number().int().min(2048).max(131_072).default(32_768),
      })
      .default({
        maxDelegationDepth: 2,
        maxParallelSubagents: 3,
        maxToolCalls: 16,
        maxMutationPlans: 4,
        maxEvidenceBytes: 32_768,
      }),
  })
  .strict();

export function registerAiInternalMcpRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.brokerToken ?? config.internalToken,
      fetchImpl,
    });

  typedApp.post(
    '/api/v1/internal/ai/mcp/runs',
    {
      schema: { hide: true, body: CreateMcpRunBodySchema },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const body = request.body;
      const audienceMode = body.audienceScope.mode === 'shared' ? 'shared' : 'private';
      const agentRes = await validateAiAgentForCaller(db, body.agentSlug, body.callerAppId, {
        actorUserId: body.actorUserId,
        audienceMode,
      });
      if (!agentRes.ok) {
        return sendAiError(reply, agentRes.status, agentRes.code, agentRes.message, request.id);
      }
      const { agent } = agentRes;

      let rootRunId: string = randomUUID();
      let runId: string = rootRunId;
      let delegationDepth = 0;
      let parentAllowedToolIds: AppAiToolId[] | undefined;

      if (body.parentRunId) {
        const parent = await getMcpRunById(db, body.parentRunId);
        if (!parent) {
          return sendAiError(reply, 404, 'PARENT_RUN_NOT_FOUND', '父智能体任务不存在', request.id);
        }
        rootRunId = parent.root_run_id;
        runId = randomUUID();
        delegationDepth = Number(parent.delegation_depth) + 1;
        if (delegationDepth > parent.hard_caps.maxDelegationDepth) {
          return sendAiError(
            reply,
            403,
            'DELEGATION_DEPTH_EXCEEDED',
            `子智能体委派深度超出硬上限（${parent.hard_caps.maxDelegationDepth}）`,
            request.id
          );
        }
        parentAllowedToolIds = parent.allowed_tool_ids;
      }

      const [catalog, policies, skills] = await Promise.all([
        toolBroker.fetchCatalog(body.actorUserId),
        listAiAppPolicies(db),
        Promise.all(
          (agent.skillSlugs ?? []).map((slug) =>
            getAiSkillBySlug(db, slug, {
              userId: body.actorUserId,
              audienceMode,
            })
          )
        ),
      ]);
      const validSkills = skills.filter((s): s is NonNullable<typeof s> => s !== null && s.enabled);
      const skillVersions = Object.fromEntries(validSkills.map((s) => [s.slug, s.currentVersion]));

      const preview = evaluateEffectiveAgentPermissions({
        request: {
          scope: agent.scope ?? 'org',
          publishStatus: agent.publishStatus ?? 'published',
          allowedAppIds: agent.allowedAppIds,
          toolPolicy: agent.toolPolicy,
          allowedToolIds: agent.allowedToolIds,
          skillSlugs: validSkills.map((s) => s.slug),
          audienceMode,
          parentAllowedToolIds,
        },
        userAuthorizedTools: catalog.tools,
        allDeclaredTools: catalog.tools,
        policies,
        mountedSkills: validSkills,
      });
      if (audienceMode === 'shared' && !preview.groupChatEligible) {
        return sendAiError(
          reply,
          403,
          'AI_AGENT_GROUP_FORBIDDEN',
          preview.groupChatIneligibleReason ?? '该智能体不可在多人共享群聊中使用',
          request.id
        );
      }

      const deadlineAt = new Date(Date.now() + body.deadlineSeconds * 1000);
      await db.query(
        `INSERT INTO ai_mcp_runs (
           run_id, root_run_id, parent_run_id, delegation_depth,
           actor_user_id, actor_login, caller_app_id, agent_slug,
           agent_version, skill_versions, runtime_version, policy_version,
           audience_scope, allowed_tool_ids, hard_caps, status, deadline_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           $9, $10::jsonb, '0.4.0-rc.1', 'adr-040-v1',
           $11::jsonb, $12::jsonb, $13::jsonb, 'active', $14
         )`,
        [
          runId,
          rootRunId,
          body.parentRunId ?? null,
          delegationDepth,
          body.actorUserId,
          body.actorLogin ?? null,
          body.callerAppId,
          agent.slug,
          agent.currentVersion ?? 1,
          JSON.stringify(skillVersions),
          JSON.stringify(body.audienceScope),
          JSON.stringify(preview.authorizationCeilingToolIds),
          JSON.stringify(body.hardCaps),
          deadlineAt,
        ]
      );

      const creds = await mintDualShortCredentials(db, runId, body.shortCredentialTtlSeconds);
      return reply.code(201).send({
        runId,
        rootRunId,
        delegationDepth,
        lockedVersions: {
          agentSlug: agent.slug,
          agentVersion: agent.currentVersion ?? 1,
          skillVersions,
          runtimeVersion: '0.4.0-rc.1',
          policyVersion: 'adr-040-v1',
        },
        allowedToolIds: preview.authorizationCeilingToolIds,
        mcpEndpointUrl: `${config.internalPublicUrl}/api/v1/internal/ai/mcp`,
        credentials: creds,
      });
    }
  );

  typedApp.post(
    '/api/v1/internal/ai/mcp/runs/:runId/renew',
    {
      schema: {
        hide: true,
        params: z.object({ runId: z.string().uuid() }),
        body: z
          .object({
            shortCredentialTtlSeconds: z.number().int().min(1).max(1800).default(300),
          })
          .strict(),
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      const run = await getMcpRunById(db, request.params.runId);
      if (!run) {
        return sendAiError(reply, 404, 'MCP_RUN_NOT_FOUND', '任务运行记录不存在', request.id);
      }
      if (new Date(run.deadline_at).getTime() <= Date.now()) {
        return sendAiError(reply, 410, 'RUN_DEADLINE_EXCEEDED', '长任务总有效期已过，无法续签', request.id);
      }

      const audienceMode = run.audience_scope?.mode === 'shared' ? 'shared' : 'private';
      const agentCheck = await validateAiAgentForCaller(db, run.agent_slug, run.caller_app_id, {
        actorUserId: run.actor_user_id,
        audienceMode,
      });
      if (!agentCheck.ok) {
        return sendAiError(reply, 403, 'REAUTH_AGENT_REVOKED', agentCheck.message, request.id);
      }

      const [catalog, policies] = await Promise.all([
        toolBroker.fetchCatalog(run.actor_user_id),
        listAiAppPolicies(db),
      ]);
      const policy = policies.find((p) => p.appId === run.caller_app_id);
      if (policy && !policy.enabled) {
        return sendAiError(reply, 403, 'REAUTH_APP_DISABLED', '应用 AI 策略已关闭，拒绝续签', request.id);
      }

      const liveGrantedSet = new Set(catalog.tools.map((t) => t.tool.id));
      const revalidatedTools = run.allowed_tool_ids.filter((id) => liveGrantedSet.has(id));
      await db.query(
        `UPDATE ai_mcp_runs SET allowed_tool_ids = $2::jsonb, status = 'active', updated_at = now() WHERE run_id = $1`,
        [run.run_id, JSON.stringify(revalidatedTools)]
      );

      const creds = await mintDualShortCredentials(db, run.run_id, request.body.shortCredentialTtlSeconds);
      return reply.code(200).send({
        runId: run.run_id,
        allowedToolIds: revalidatedTools,
        credentials: creds,
      });
    }
  );

  app.post('/api/v1/internal/ai/mcp', { schema: { hide: true } }, async (request, reply) => {
    const auth = await authenticateShortCredential(db, request.headers.authorization, 'mcp_tools');
    if (!auth.ok) {
      return reply.code(auth.status).send({ error: auth.code, message: auth.message });
    }
    const { run, rootRun } = auth;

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

    const allowedSet = new Set<AppAiToolId>(run.allowed_tool_ids);
    const lockedSkillSlugs = Object.keys(run.skill_versions ?? {});
    const lockedSkills = (
      await Promise.all(lockedSkillSlugs.map((slug) => getAiSkillBySlug(db, slug)))
    ).filter((s): s is NonNullable<typeof s> => s !== null);
    const hasRefs = lockedSkills.some((s) => s.references.length > 0);

    if (rpc.method === 'tools/list') {
      const catalog = await toolBroker.fetchCatalog(run.actor_user_id);
      const tools: Array<Record<string, unknown>> = catalog.tools
        .filter((d) => allowedSet.has(d.tool.id) && d.tool.executionTarget === 'backend')
        .map((d) => ({
          name: toOpenAiToolName(d.tool.id),
          description: `[${d.appName}] ${d.tool.title}：${d.tool.description}`,
          inputSchema: toOpenAiParametersJsonSchema(d.tool.inputSchema),
        }));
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

      if (rootRun.usage_counters.toolCalls >= rootRun.hard_caps.maxToolCalls) {
        return rpcErr(-32001, `MAX_TOOL_CALLS_EXCEEDED (${rootRun.hard_caps.maxToolCalls})`);
      }

      if (wireName === 'read_skill_reference') {
        const slug = String(args.slug ?? '');
        const refPath = String(args.path ?? '').replace(/^\/+/, '');
        const skill = lockedSkills.find((s) => s.slug === slug);
        const ref = skill?.references.find((r) => r.path === refPath);
        if (!skill || !ref) {
          return rpcErr(-32003, `SKILL_REFERENCE_NOT_AUTHORIZED: ${slug}/${refPath}`);
        }
        await db.query(`UPDATE ai_mcp_runs SET usage_counters = $2::jsonb WHERE run_id = $1`, [
          rootRun.run_id,
          JSON.stringify({
            ...rootRun.usage_counters,
            toolCalls: rootRun.usage_counters.toolCalls + 1,
          }),
        ]);
        const sliced = Buffer.from(ref.content, 'utf8')
          .subarray(0, rootRun.hard_caps.maxEvidenceBytes)
          .toString('utf8');
        return rpcOk({ content: [{ type: 'text', text: sliced }], isError: false });
      }

      const catalog = await toolBroker.fetchCatalog(run.actor_user_id);
      const target = catalog.tools.find(
        (d) => toOpenAiToolName(d.tool.id) === wireName || d.tool.id === wireName
      );
      if (!target || !allowedSet.has(target.tool.id)) {
        return rpcErr(-32003, `TOOL_NOT_AUTHORIZED: ${wireName}`);
      }
      const isPlan = target.tool.kind === 'mutation';
      if (isPlan && rootRun.usage_counters.mutationPlans >= rootRun.hard_caps.maxMutationPlans) {
        return rpcErr(-32002, `MAX_MUTATION_PLANS_EXCEEDED (${rootRun.hard_caps.maxMutationPlans})`);
      }

      await db.query(`UPDATE ai_mcp_runs SET usage_counters = $2::jsonb WHERE run_id = $1`, [
        rootRun.run_id,
        JSON.stringify({
          ...rootRun.usage_counters,
          toolCalls: rootRun.usage_counters.toolCalls + 1,
          mutationPlans: rootRun.usage_counters.mutationPlans + (isPlan ? 1 : 0),
        }),
      ]);

      const executed = await toolBroker.executeTool({
        actorUserId: run.actor_user_id,
        toolId: target.tool.id,
        phase: isPlan ? 'plan' : 'query',
        input: args,
        activeContext: null,
        audienceScope: run.audience_scope,
      });
      if (isPlan && executed.ok) {
        await db.query(`UPDATE ai_mcp_runs SET status = 'paused_for_approval' WHERE run_id = $1`, [
          run.run_id,
        ]);
      }

      const rawPayload = JSON.stringify({
        ok: executed.ok,
        summary: executed.summary,
        output: executed.output,
        evidence: executed.evidence,
      });
      const buf = Buffer.from(rawPayload, 'utf8');
      const text =
        buf.byteLength > rootRun.hard_caps.maxEvidenceBytes
          ? buf.subarray(0, rootRun.hard_caps.maxEvidenceBytes).toString('utf8')
          : rawPayload;
      return rpcOk({ content: [{ type: 'text', text }], isError: !executed.ok });
    }

    return rpcErr(-32601, `Method not found: ${String(rpc.method)}`);
  });
}
