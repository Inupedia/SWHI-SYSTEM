import { randomUUID } from 'node:crypto';
import type { QueryableDb } from '@swhi/service-kit';
import {
  AiActiveWorkspaceContextSchema,
  AiAudienceScopeSchema,
  AiCallerIdSchema,
  SpotlightActionDescriptorSchema,
  type AppAiToolId,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { evaluateEffectiveAgentPermissions } from '../agents/permissions.js';
import { validateAiAgentForCaller } from '../agents/store.js';
import {
  extractIncomingAiActorProof,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  createPlatformAiToolBrokerClient,
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { getAiSkillBySlug } from '../skills/store.js';
import { handleInternalMcpJsonRpc } from './jsonrpc-handler.js';
import { getMcpRunById, mintDualShortCredentials } from './store.js';

const CreateMcpRunBodySchema = z
  .object({
    actorUserId: z.string().min(1).max(64),
    actorLogin: z.string().max(120).optional(),
    callerAppId: AiCallerIdSchema,
    agentSlug: z.string().min(2).max(64),
    parentRunId: z.string().uuid().nullable().optional(),
    audienceScope: AiAudienceScopeSchema.default({ mode: 'private' }),
    activeContext: AiActiveWorkspaceContextSchema.nullable().optional(),
    availableActions: z.array(SpotlightActionDescriptorSchema).max(60).optional(),
    shortCredentialTtlSeconds: z.number().int().min(1).max(1800).default(900),
    deadlineSeconds: z.number().int().min(30).max(86_400).default(3600),
    hardCaps: z
      .object({
        maxDelegationDepth: z.number().int().min(0).max(4).default(2),
        maxParallelSubagents: z.number().int().min(1).max(6).default(3),
        maxToolCalls: z.number().int().min(0).max(32).default(16),
        maxMutationPlans: z.number().int().min(0).max(8).default(4),
        maxEvidenceBytes: z.number().int().min(2048).max(524_288).default(65_536),
        maxModelCalls: z.number().int().min(0).max(100).optional(),
        maxTotalTokens: z.number().int().min(0).optional(),
        maxInputTokens: z.number().int().min(0).optional(),
        maxOutputTokens: z.number().int().min(0).optional(),
      })
      .default({
        maxDelegationDepth: 2,
        maxParallelSubagents: 3,
        maxToolCalls: 16,
        maxMutationPlans: 4,
        maxEvidenceBytes: 65_536,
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

      const incomingProof = extractIncomingAiActorProof(request);
      let rootRunId: string = randomUUID();
      let runId: string = rootRunId;
      let delegationDepth = 0;
      let parentAllowedToolIds: AppAiToolId[] | undefined;
      let inheritedProof = incomingProof;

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
        inheritedProof = incomingProof ?? parent.actor_proof ?? undefined;
      }

      const [catalog, policies, skills] = await Promise.all([
        toolBroker.fetchCatalog(body.actorUserId, undefined, { actorProof: inheritedProof }),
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
      if (isBrokerAuthOrLockError(catalog.brokerError)) {
        return sendAiError(
          reply,
          catalog.brokerError.statusCode,
          catalog.brokerError.code,
          catalog.brokerError.message,
          request.id
        );
      }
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
           audience_scope, allowed_tool_ids, active_context, available_actions,
           hard_caps, actor_proof, status, deadline_at
         ) VALUES (
           $1, $2, $3, $4, $5, $6, $7, $8,
           $9, $10::jsonb, '0.4.0-rc.1', 'adr-040-v1',
           $11::jsonb, $12::jsonb, $13::jsonb, $14::jsonb,
           $15::jsonb, $16::jsonb, 'active', $17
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
          body.activeContext ? JSON.stringify(body.activeContext) : null,
          JSON.stringify(body.availableActions ?? []),
          JSON.stringify(body.hardCaps),
          inheritedProof ? JSON.stringify(inheritedProof) : null,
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
            shortCredentialTtlSeconds: z.number().int().min(1).max(1800).default(900),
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

      const incomingProof = extractIncomingAiActorProof(request);
      const effectiveProof = incomingProof ?? run.actor_proof ?? undefined;
      const [catalog, policies] = await Promise.all([
        toolBroker.fetchCatalog(run.actor_user_id, undefined, { actorProof: effectiveProof }),
        listAiAppPolicies(db),
      ]);
      if (isBrokerAuthOrLockError(catalog.brokerError)) {
        return sendAiError(
          reply,
          catalog.brokerError.statusCode,
          catalog.brokerError.code,
          catalog.brokerError.message,
          request.id
        );
      }
      const policy = policies.find((p) => p.appId === run.caller_app_id);
      if (policy && !policy.enabled) {
        return sendAiError(reply, 403, 'REAUTH_APP_DISABLED', '应用 AI 策略已关闭，拒绝续签', request.id);
      }

      const liveGrantedSet = new Set(catalog.tools.map((t) => t.tool.id));
      const revalidatedTools = run.allowed_tool_ids.filter((id) => liveGrantedSet.has(id));
      await db.query(
        `UPDATE ai_mcp_runs
         SET allowed_tool_ids = $2::jsonb,
             actor_proof = COALESCE($3::jsonb, actor_proof),
             status = 'active',
             updated_at = now()
         WHERE run_id = $1`,
        [
          run.run_id,
          JSON.stringify(revalidatedTools),
          incomingProof ? JSON.stringify(incomingProof) : null,
        ]
      );

      const creds = await mintDualShortCredentials(db, run.run_id, request.body.shortCredentialTtlSeconds);
      return reply.code(200).send({
        runId: run.run_id,
        allowedToolIds: revalidatedTools,
        credentials: creds,
      });
    }
  );

  app.get('/api/v1/internal/ai/mcp', { schema: { hide: true } }, async (_req, reply) =>
    reply.code(405).header('Allow', 'POST, DELETE').send()
  );
  app.delete('/api/v1/internal/ai/mcp', { schema: { hide: true } }, async (_req, reply) =>
    reply.code(204).send()
  );
  app.post('/api/v1/internal/ai/mcp', { schema: { hide: true } }, async (request, reply) =>
    handleInternalMcpJsonRpc({ db, toolBroker, request, reply })
  );
}
