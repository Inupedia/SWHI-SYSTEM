import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AI_MODEL_PROVIDERS,
  AI_WORKSPACE_APP_ID,
  AiAgentDefinitionSchema,
  AiAgentObservabilitySummarySchema,
  AiAgentsListResponseSchema,
  AiAuditEventItemSchema,
  AiAvailabilitySchema,
  AiCallerIdSchema,
  AiTaskContextSchema,
  AiTaskRunItemSchema,
  AiToolObservabilitySummarySchema,
  AiUpsertAgentSchema,
  AiUsageLedgerItemSchema,
  AiUsageLedgerSummaryByAppSchema,
  ApiErrorEnvelopeSchema,
  AppAiToolDescriptorSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  listAiAuditEvents,
  listAiUsageOverview,
  recordAiAudit,
} from '../audit/audit.js';
import { queryAiTaskObservability } from '../audit/task-runs.js';
import {
  enforceBoundCallerAppId,
  requireAiAdminSession,
  requireAiSession,
  requireInternalAiAuth,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import { readAiModelSettingsSummary } from '../models/settings.js';
import { getAiTaskContextForOwner } from '../orchestrator/task-context-store.js';
import {
  createPlatformAiToolBrokerClient,
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import { registerAiPlaygroundRoutes } from './playground-routes.js';
import {
  deleteAiAgent,
  listAiAgents,
  toAgentSummary,
  upsertAiAgent,
} from './store.js';

export function registerAiWorkspaceRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    eventPublisher?: PlatformEventPublisher;
    toolBroker?: AiToolBrokerAdapter;
    fetchImpl?: typeof fetch;
  }
): void {
  const { db, config, platformClient, eventPublisher, fetchImpl } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();
  const toolBroker =
    deps.toolBroker ??
    createPlatformAiToolBrokerClient({
      platformApiInternalUrl: config.platformApiInternalUrl,
      internalToken: config.brokerToken ?? config.internalToken,
      fetchImpl,
    });

  const requireUser = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  const requireAdmin = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiAdminSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.get(
    '/api/v1/ai/availability',
    {
      schema: {
        tags: ['Workspace'],
        summary: 'Read AI platform readiness and enabled application summary',
        operationId: 'getAiAvailability',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiAvailabilitySchema.extend({
            enabledAppIds: z.array(z.string()),
          }),
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (_request, reply) => {
      const [summary, policies] = await Promise.all([
        readAiModelSettingsSummary(db, config),
        listAiAppPolicies(db),
      ]);
      const supportsVision = summary
        ? summary.visualConnection
          ? AI_MODEL_PROVIDERS[summary.visualConnection.provider].supportsVision
          : AI_MODEL_PROVIDERS[summary.provider].supportsVision
        : false;
      const workbenchPolicy = policies.find((p) => p.appId === AI_WORKSPACE_APP_ID);
      return reply.code(200).send({
        configured: Boolean(summary?.hasApiKey),
        appEnabled: workbenchPolicy?.enabled ?? true,
        supportsVision,
        supportsReasoning: Boolean(summary),
        provider: summary?.provider ?? null,
        providerLabel: summary ? AI_MODEL_PROVIDERS[summary.provider].label : null,
        defaultModel: summary?.model ?? null,
        enabledAppIds: policies.filter((p) => p.enabled).map((p) => p.appId),
      });
    }
  );

  typedApp.get(
    '/api/v1/internal/ai/agents',
    {
      schema: {
        hide: true,
        querystring: z.object({
          callerAppId: AiCallerIdSchema.optional(),
          actorUserId: z.string().max(64).optional(),
          audienceMode: z.enum(['private', 'shared']).optional(),
        }),
        response: {
          200: AiAgentsListResponseSchema,
        },
      },
      preValidation: async (request, reply) => {
        if (!requireInternalAiAuth(request, reply, config)) return reply;
      },
    },
    async (request, reply) => {
      let callerAppId = request.query.callerAppId;
      if (callerAppId) {
        const bound = enforceBoundCallerAppId(request, reply, callerAppId);
        if (!bound) return;
        callerAppId = bound;
      } else if (request.authenticatedAiCaller && request.authenticatedAiCaller !== '*') {
        callerAppId = request.authenticatedAiCaller;
      }
      const audienceMode =
        request.query.audienceMode ??
        (callerAppId === 'system.message' && !request.query.actorUserId ? 'shared' : 'private');
      const agents = await listAiAgents(db, {
        includeDisabled: false,
        viewerUserId: request.query.actorUserId ?? null,
        audienceMode,
      });
      const filtered = callerAppId
        ? agents.filter(
            (a) => a.allowedAppIds.length === 0 || a.allowedAppIds.includes(callerAppId)
          )
        : agents;
      return reply.code(200).send({ items: filtered.map(toAgentSummary) });
    }
  );

  typedApp.get(
    '/api/v1/ai/agents',
    {
      schema: {
        tags: ['Agents'],
        summary: 'List enabled enterprise AI agents in the catalog',
        operationId: 'listAiAgents',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiAgentsListResponseSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const agents = await listAiAgents(db, {
        includeDisabled: false,
        viewerUserId: session.user.id,
      });
      return reply.code(200).send({ items: agents.map(toAgentSummary) });
    }
  );

  typedApp.get(
    '/api/v1/ai/admin/tools',
    {
      schema: {
        tags: ['Agents'],
        summary: 'List all platform-registered cross-app AI tool descriptors for agent policy authoring (Admin)',
        operationId: 'listAdminAiTools',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AppAiToolDescriptorSchema) }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const catalog = await toolBroker.fetchCatalog(session.user.id, undefined, {
        includeAllDeclared: true,
        actorProof: session.platformBusinessSessionId
          ? { platformBusinessSessionId: session.platformBusinessSessionId }
          : undefined,
      });
      if (isBrokerAuthOrLockError(catalog.brokerError)) {
        return sendAiError(
          reply,
          catalog.brokerError.statusCode,
          catalog.brokerError.code,
          catalog.brokerError.message,
          request.id
        );
      }
      return reply.code(200).send({ items: catalog.tools });
    }
  );

  typedApp.get(
    '/api/v1/ai/admin/agents',
    {
      schema: {
        tags: ['Agents'],
        summary: 'List all AI agent definitions including system prompts (Admin)',
        operationId: 'listAdminAiAgents',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AiAgentDefinitionSchema) }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const items = await listAiAgents(db, {
        includeDisabled: true,
        viewerUserId: session.user.id,
        isAdminView: true,
      });
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/agents',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Create or update an AI agent definition (Admin)',
        operationId: 'upsertAdminAiAgent',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiUpsertAgentSchema,
        response: {
          200: AiAgentDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await upsertAiAgent(db, request.body, {
        config,
        actor: {
          userId: session.user.id,
          login: session.user.login,
          isAdmin: true,
          targetScope: 'org',
        },
      });
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.agent.upsert',
        targetType: 'agent',
        targetId: saved.slug,
        outcome: 'success',
        requestId: request.id,
        metadata: { name: saved.name, role: saved.role, enabled: saved.enabled },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.delete(
    '/api/v1/ai/admin/agents/:slug',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Delete a custom AI agent definition (Admin)',
        operationId: 'deleteAdminAiAgent',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        response: {
          200: z.object({ ok: z.literal(true) }),
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const outcome = await deleteAiAgent(db, request.params.slug);
      if (outcome === 'not_found') {
        return sendAiError(reply, 404, 'AGENT_NOT_FOUND', '未找到指定智能体', request.id);
      }
      if (outcome === 'builtin') {
        return sendAiError(
          reply,
          400,
          'BUILTIN_AGENT_PROTECTED',
          '系统内置智能体不可物理删除，可设为停用',
          request.id
        );
      }
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.agent.delete',
        targetType: 'agent',
        targetId: request.params.slug,
        outcome: 'success',
        requestId: request.id,
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.get(
    '/api/v1/ai/task-contexts/:taskId',
    {
      schema: {
        tags: ['Workspace'],
        summary: 'Hydrate an owner-bound cross-surface AI TaskContext for Workbench continuation',
        operationId: 'getAiTaskContext',
        security: [{ sessionCookie: [] }],
        params: z.object({ taskId: z.string().uuid() }),
        response: {
          200: AiTaskContextSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
          410: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const loaded = await getAiTaskContextForOwner(db, request.params.taskId, session.user.id);
      if (!loaded.ok) {
        return sendAiError(reply, loaded.status, loaded.code, loaded.message, request.id);
      }
      return reply.code(200).send(loaded.context);
    }
  );

  registerAiPlaygroundRoutes(app, { ...deps, toolBroker });

  typedApp.get(
    '/api/v1/ai/admin/usage',
    {
      schema: {
        tags: ['Observability'],
        summary: 'Read aggregated AI token usage by application, recent ledger records, and task/agent/tool observability',
        operationId: 'getAiAdminUsageOverview',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({
            byApp: z.array(AiUsageLedgerSummaryByAppSchema),
            recent: z.array(AiUsageLedgerItemSchema),
            taskRuns: z.array(AiTaskRunItemSchema).optional(),
            byAgent: z.array(AiAgentObservabilitySummarySchema).optional(),
            byTool: z.array(AiToolObservabilitySummarySchema).optional(),
          }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (_request, reply) => {
      const [overview, taskObs] = await Promise.all([
        listAiUsageOverview(db),
        queryAiTaskObservability(db).catch(() => ({
          taskRuns: [],
          byAgent: [],
          byTool: [],
        })),
      ]);
      return reply.code(200).send({
        ...overview,
        ...taskObs,
      });
    }
  );

  typedApp.get(
    '/api/v1/ai/admin/audit',
    {
      schema: {
        tags: ['Observability'],
        summary: 'Read sanitized AI platform audit events',
        operationId: 'listAiAdminAuditEvents',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({
            items: z.array(AiAuditEventItemSchema),
          }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (_request, reply) => {
      const items = await listAiAuditEvents(db, 80);
      return reply.code(200).send({ items });
    }
  );
}
