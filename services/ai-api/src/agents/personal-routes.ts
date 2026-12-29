import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AiAgentDefinitionSchema,
  AiRollbackVersionRequestSchema,
  AiUpsertAgentSchema,
  AiVersionSnapshotItemSchema,
  ApiErrorEnvelopeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { isAiAdmin, requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  listAiAgentVersions,
  rollbackAiAgentVersion,
} from './lifecycle.js';
import {
  deleteAiAgent,
  listAiAgents,
  upsertAiAgent,
} from './store.js';

export function registerAiPersonalAgentRoutes(
  app: FastifyInstance,
  deps: {
    db: QueryableDb;
    config: AiApiConfig;
    platformClient?: BasePlatformAuthClient;
    eventPublisher?: PlatformEventPublisher;
  }
): void {
  const { db, config, platformClient, eventPublisher } = deps;
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  const requireUser = async (
    request: FastifyRequest & { aiSession?: VerifiedBusinessSession },
    reply: FastifyReply
  ) => {
    const session = await requireAiSession(request, reply, db, config, platformClient);
    if (!session) return reply;
    request.aiSession = session;
  };

  typedApp.get(
    '/api/v1/ai/my/agents',
    {
      schema: {
        tags: ['Agents'],
        summary: 'List personal AI agents owned by current user (including full prompt for editing)',
        operationId: 'listMyPersonalAgents',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AiAgentDefinitionSchema) }),
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const all = await listAiAgents(db, {
        viewerUserId: session.user.id,
        includeDisabled: true,
      });
      const mine = all.filter((a) => a.scope === 'personal' && a.ownerUserId === session.user.id);
      return reply.code(200).send({ items: mine });
    }
  );

  typedApp.post(
    '/api/v1/ai/my/agents',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Create or update a personal AI agent (or request organization promotion)',
        operationId: 'upsertMyPersonalAgent',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiUpsertAgentSchema,
        response: {
          200: AiAgentDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await upsertAiAgent(db, request.body, {
        config,
        actor: {
          userId: session.user.id,
          login: session.user.login,
          isAdmin: isAiAdmin(session),
          targetScope: 'personal',
        },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.agents.changed',
        scope: { kind: 'users', userIds: [session.user.id] },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.get(
    '/api/v1/ai/agents/:slug/versions',
    {
      schema: {
        tags: ['Agents'],
        summary: 'List immutable version history for an Agent',
        operationId: 'listAiAgentVersions',
        security: [{ sessionCookie: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        response: {
          200: z.object({ items: z.array(AiVersionSnapshotItemSchema) }),
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const items = await listAiAgentVersions(db, request.params.slug);
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/ai/my/agents/:slug/rollback',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Roll back a personal AI agent to a previous immutable version',
        operationId: 'rollbackMyPersonalAgent',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        body: AiRollbackVersionRequestSchema,
        response: {
          200: AiAgentDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await rollbackAiAgentVersion(
        db,
        config,
        request.params.slug,
        request.body.targetVersion,
        { userId: session.user.id, login: session.user.login, isAdmin: false }
      );
      return reply.code(200).send(saved);
    }
  );

  typedApp.delete(
    '/api/v1/ai/my/agents/:slug',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Delete a personal AI agent owned by current user',
        operationId: 'deleteMyPersonalAgent',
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
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const outcome = await deleteAiAgent(db, request.params.slug, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: false,
      });
      if (outcome === 'not_found') {
        return sendAiError(reply, 404, 'AGENT_NOT_FOUND', '未找到指定智能体', request.id);
      }
      if (outcome === 'builtin') {
        return sendAiError(reply, 400, 'BUILTIN_AGENT_PROTECTED', '系统内置智能体不可删除', request.id);
      }
      if (outcome === 'forbidden') {
        return sendAiError(reply, 403, 'FORBIDDEN', '仅可删除本人创建的个人级智能体', request.id);
      }
      return reply.code(200).send({ ok: true });
    }
  );
}
