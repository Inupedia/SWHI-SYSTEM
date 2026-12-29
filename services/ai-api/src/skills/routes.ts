import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AiExportSkillMarkdownResponseSchema,
  AiImportSkillMarkdownSchema,
  AiRollbackVersionRequestSchema,
  AiSkillDefinitionSchema,
  AiSkillsListResponseSchema,
  AiUpsertSkillSchema,
  AiVersionSnapshotItemSchema,
  ApiErrorEnvelopeSchema,
  AppAiToolDescriptorSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import { recordAiAudit } from '../audit/audit.js';
import { isAiAdmin, requireAiSession, sendAiError } from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  createPlatformAiToolBrokerClient,
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import {
  exportAiSkillToMarkdown,
  importAiSkillFromMarkdown,
  listAiSkillVersions,
  rollbackAiSkillVersion,
} from './lifecycle.js';
import { toSkillSummary } from './markdown.js';
import {
  deleteAiSkill,
  getAiSkillBySlug,
  listAiSkills,
  upsertAiSkill,
} from './store.js';

export function registerAiSkillRoutes(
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

  typedApp.get(
    '/api/v1/ai/tools',
    {
      schema: {
        tags: ['Workspace'],
        summary: 'List platform AI tools authorized for the current user',
        operationId: 'listMyAuthorizedAiTools',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AppAiToolDescriptorSchema) }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const catalog = await toolBroker.fetchCatalog(session.user.id, undefined, {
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
    '/api/v1/ai/skills',
    {
      schema: {
        tags: ['Skills'],
        summary: 'List published organization Skills and personal Skills owned by current user',
        operationId: 'listAiSkills',
        security: [{ sessionCookie: [] }],
        response: {
          200: AiSkillsListResponseSchema,
          401: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const items = await listAiSkills(db, {
        viewerUserId: session.user.id,
        includeDisabled: true,
      });
      const visible = items.filter(
        (s) => s.enabled || (s.scope === 'personal' && s.ownerUserId === session.user.id)
      );
      return reply.code(200).send({ items: visible.map(toSkillSummary) });
    }
  );

  typedApp.get(
    '/api/v1/ai/skills/:slug',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Read full Skill definition including SKILL.md body and references',
        operationId: 'getAiSkillDetail',
        security: [{ sessionCookie: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        response: {
          200: AiSkillDefinitionSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const found = await getAiSkillBySlug(db, request.params.slug, {
        userId: session.user.id,
        isAdmin: isAiAdmin(session),
      });
      if (!found) {
        return sendAiError(reply, 404, 'SKILL_NOT_FOUND', '未找到指定 Skill 或无权访问', request.id);
      }
      return reply.code(200).send(found);
    }
  );

  typedApp.get(
    '/api/v1/ai/skills/:slug/export',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Export Skill as standard Anthropic/DSH SKILL.md and reference files',
        operationId: 'exportAiSkillMarkdown',
        security: [{ sessionCookie: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        response: {
          200: AiExportSkillMarkdownResponseSchema,
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const exported = await exportAiSkillToMarkdown(db, request.params.slug, {
        userId: session.user.id,
        isAdmin: isAiAdmin(session),
      });
      if (!exported) {
        return sendAiError(reply, 404, 'SKILL_NOT_FOUND', '未找到指定 Skill 或无权导出', request.id);
      }
      return reply.code(200).send(exported);
    }
  );

  typedApp.get(
    '/api/v1/ai/skills/:slug/versions',
    {
      schema: {
        tags: ['Skills'],
        summary: 'List immutable version history for a Skill',
        operationId: 'listAiSkillVersions',
        security: [{ sessionCookie: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        response: {
          200: z.object({ items: z.array(AiVersionSnapshotItemSchema) }),
          401: ApiErrorEnvelopeSchema,
          404: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const skill = await getAiSkillBySlug(db, request.params.slug, {
        userId: session.user.id,
        isAdmin: isAiAdmin(session),
      });
      if (!skill) {
        return sendAiError(reply, 404, 'SKILL_NOT_FOUND', '未找到指定 Skill', request.id);
      }
      const items = await listAiSkillVersions(db, skill.slug);
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/ai/my/skills',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Create or update a personal Skill owned by current user',
        operationId: 'upsertMyPersonalSkill',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiUpsertSkillSchema,
        response: {
          200: AiSkillDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await upsertAiSkill(db, config, request.body, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: isAiAdmin(session),
        targetScope: 'personal',
      });
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.skill.personal.upsert',
        targetType: 'skill',
        targetId: saved.slug,
        outcome: 'success',
        requestId: request.id,
        metadata: { version: saved.currentVersion, publishStatus: saved.publishStatus },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'users', userIds: [session.user.id] },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/my/skills/import',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Import a personal Skill from standard SKILL.md',
        operationId: 'importMyPersonalSkillMarkdown',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiImportSkillMarkdownSchema,
        response: {
          200: AiSkillDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await importAiSkillFromMarkdown(db, config, request.body, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: isAiAdmin(session),
        targetScope: 'personal',
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/my/skills/:slug/rollback',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Roll back a personal Skill to a previous immutable version snapshot',
        operationId: 'rollbackMyPersonalSkill',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        body: AiRollbackVersionRequestSchema,
        response: {
          200: AiSkillDefinitionSchema,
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
      const saved = await rollbackAiSkillVersion(
        db,
        config,
        request.params.slug,
        request.body.targetVersion,
        { userId: session.user.id, login: session.user.login, isAdmin: isAiAdmin(session) }
      );
      return reply.code(200).send(saved);
    }
  );

  typedApp.delete(
    '/api/v1/ai/my/skills/:slug',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Delete a personal Skill owned by current user',
        operationId: 'deleteMyPersonalSkill',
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
      const outcome = await deleteAiSkill(db, request.params.slug, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: false,
      });
      if (outcome === 'not_found') {
        return sendAiError(reply, 404, 'SKILL_NOT_FOUND', '未找到指定 Skill', request.id);
      }
      if (outcome === 'builtin') {
        return sendAiError(reply, 400, 'BUILTIN_SKILL_READONLY', '系统内置 Skill 不可删除', request.id);
      }
      if (outcome === 'forbidden') {
        return sendAiError(reply, 403, 'FORBIDDEN', '仅可删除本人创建的个人级 Skill', request.id);
      }
      return reply.code(200).send({ ok: true });
    }
  );
}
