import type {
  BasePlatformAuthClient,
  PlatformEventPublisher,
  QueryableDb,
  VerifiedBusinessSession,
} from '@swhi/service-kit';
import {
  AiAgentDefinitionSchema,
  AiEffectivePermissionPreviewRequestSchema,
  AiEffectivePermissionPreviewResponseSchema,
  AiImportSkillMarkdownSchema,
  AiPromotionDecisionRequestSchema,
  AiRollbackVersionRequestSchema,
  AiSkillDefinitionSchema,
  AiUpsertSkillSchema,
  ApiErrorEnvelopeSchema,
} from '@swhi/system-contracts';
import type { FastifyInstance, FastifyReply, FastifyRequest } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import {
  decideAiAgentPromotion,
  rollbackAiAgentVersion,
} from '../agents/lifecycle.js';
import { evaluateEffectiveAgentPermissions } from '../agents/permissions.js';
import { recordAiAudit } from '../audit/audit.js';
import {
  isAiAdmin,
  requireAiAdminSession,
  requireAiSession,
  sendAiError,
} from '../auth/session.js';
import type { AiApiConfig } from '../config/env.js';
import {
  createPlatformAiToolBrokerClient,
  isBrokerAuthOrLockError,
  type AiToolBrokerAdapter,
} from '../orchestrator/tool-broker-client.js';
import { listAiAppPolicies } from '../policies/store.js';
import {
  decideAiSkillPromotion,
  importAiSkillFromMarkdown,
  rollbackAiSkillVersion,
} from './lifecycle.js';
import {
  deleteAiSkill,
  getAiSkillBySlug,
  listAiSkills,
  upsertAiSkill,
} from './store.js';

export function registerAiGovernanceRoutes(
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

  typedApp.post(
    '/api/v1/ai/agents/preview-permissions',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Preview effective authorization ceiling, Skill-activated tools, blocked tools, and group-chat eligibility',
        operationId: 'previewAiAgentEffectivePermissions',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiEffectivePermissionPreviewRequestSchema,
        response: {
          200: AiEffectivePermissionPreviewResponseSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
          423: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireUser,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const actorProof = session.platformBusinessSessionId
        ? { platformBusinessSessionId: session.platformBusinessSessionId }
        : undefined;

      const admin = isAiAdmin(session);
      const [userCatalog, fullCatalog, policies, mountedSkills] = await Promise.all([
        toolBroker.fetchCatalog(session.user.id, undefined, { actorProof }),
        admin
          ? toolBroker
              .fetchCatalog(session.user.id, undefined, {
                includeAllDeclared: true,
                actorProof,
              })
              .catch(() => null)
          : Promise.resolve(null),
        listAiAppPolicies(db),
        Promise.all(
          request.body.skillSlugs.map((slug) =>
            getAiSkillBySlug(db, slug, {
              userId: session.user.id,
              isAdmin: admin,
            })
          )
        ),
      ]);

      if (isBrokerAuthOrLockError(userCatalog.brokerError)) {
        return sendAiError(
          reply,
          userCatalog.brokerError.statusCode,
          userCatalog.brokerError.code,
          userCatalog.brokerError.message,
          request.id
        );
      }

      const preview = evaluateEffectiveAgentPermissions({
        request: request.body,
        userAuthorizedTools: userCatalog.tools,
        allDeclaredTools: fullCatalog?.tools ?? userCatalog.tools,
        policies,
        mountedSkills: mountedSkills.filter((s): s is NonNullable<typeof s> => s !== null),
      });
      return reply.code(200).send(preview);
    }
  );

  typedApp.get(
    '/api/v1/ai/admin/skills',
    {
      schema: {
        tags: ['Skills'],
        summary: 'List all organization Skills and pending-review personal Skills (Admin)',
        operationId: 'listAdminAiSkills',
        security: [{ sessionCookie: [] }],
        response: {
          200: z.object({ items: z.array(AiSkillDefinitionSchema) }),
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const items = await listAiSkills(db, {
        viewerUserId: session.user.id,
        isAdminView: true,
        includeDisabled: true,
      });
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/skills',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Create or update an organization Skill (Admin)',
        operationId: 'upsertAdminAiSkill',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiUpsertSkillSchema,
        response: {
          200: AiSkillDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await upsertAiSkill(db, config, request.body, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: true,
        targetScope: 'org',
      });
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: 'ai.skill.upsert',
        targetType: 'skill',
        targetId: saved.slug,
        outcome: 'success',
        requestId: request.id,
        metadata: { version: saved.currentVersion, enabled: saved.enabled },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/skills/import',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Import an organization Skill from standard SKILL.md (Admin)',
        operationId: 'importAdminAiSkillMarkdown',
        security: [{ sessionCookie: [], csrfToken: [] }],
        body: AiImportSkillMarkdownSchema,
        response: {
          200: AiSkillDefinitionSchema,
          400: ApiErrorEnvelopeSchema,
          401: ApiErrorEnvelopeSchema,
          403: ApiErrorEnvelopeSchema,
        },
      },
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await importAiSkillFromMarkdown(db, config, request.body, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: true,
        targetScope: 'org',
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/skills/:slug/rollback',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Roll back an organization Skill to a previous immutable version (Admin)',
        operationId: 'rollbackAdminAiSkill',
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
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await rollbackAiSkillVersion(
        db,
        config,
        request.params.slug,
        request.body.targetVersion,
        { userId: session.user.id, login: session.user.login, isAdmin: true }
      );
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/skills/:slug/promotion',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Approve or reject promoting a personal Skill to organization-published (Admin)',
        operationId: 'decideAdminAiSkillPromotion',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        body: AiPromotionDecisionRequestSchema,
        response: {
          200: AiSkillDefinitionSchema,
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
      const saved = await decideAiSkillPromotion(
        db,
        config,
        request.params.slug,
        request.body.decision,
        { userId: session.user.id, login: session.user.login, isAdmin: true }
      );
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: `ai.skill.promotion.${request.body.decision}`,
        targetType: 'skill',
        targetId: saved.slug,
        outcome: 'success',
        requestId: request.id,
        metadata: { note: request.body.note ?? '' },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.delete(
    '/api/v1/ai/admin/skills/:slug',
    {
      schema: {
        tags: ['Skills'],
        summary: 'Delete a custom Skill (Admin)',
        operationId: 'deleteAdminAiSkill',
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
      const outcome = await deleteAiSkill(db, request.params.slug, {
        userId: session.user.id,
        login: session.user.login,
        isAdmin: true,
      });
      if (outcome === 'not_found') {
        return sendAiError(reply, 404, 'SKILL_NOT_FOUND', '未找到指定 Skill', request.id);
      }
      if (outcome === 'builtin') {
        return sendAiError(
          reply,
          400,
          'BUILTIN_SKILL_READONLY',
          '系统内置 Skill 不可物理删除，可设为停用',
          request.id
        );
      }
      eventPublisher?.publishFireAndForget({
        topic: 'ai.skills.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send({ ok: true });
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/agents/:slug/rollback',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Roll back a custom AI agent to a previous immutable version (Admin)',
        operationId: 'rollbackAdminAiAgent',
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
      preValidation: requireAdmin,
    },
    async (request, reply) => {
      const session = (request as FastifyRequest & { aiSession: VerifiedBusinessSession }).aiSession;
      const saved = await rollbackAiAgentVersion(
        db,
        config,
        request.params.slug,
        request.body.targetVersion,
        { userId: session.user.id, login: session.user.login, isAdmin: true }
      );
      eventPublisher?.publishFireAndForget({
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );

  typedApp.post(
    '/api/v1/ai/admin/agents/:slug/promotion',
    {
      schema: {
        tags: ['Agents'],
        summary: 'Approve or reject promoting a personal Agent to organization-published (Admin)',
        operationId: 'decideAdminAiAgentPromotion',
        security: [{ sessionCookie: [], csrfToken: [] }],
        params: z.object({ slug: z.string().min(2).max(64) }),
        body: AiPromotionDecisionRequestSchema,
        response: {
          200: AiAgentDefinitionSchema,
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
      const saved = await decideAiAgentPromotion(
        db,
        config,
        request.params.slug,
        request.body.decision,
        { userId: session.user.id, login: session.user.login, isAdmin: true }
      );
      await recordAiAudit(db, {
        actorUserId: session.user.id,
        actorLogin: session.user.login,
        action: `ai.agent.promotion.${request.body.decision}`,
        targetType: 'agent',
        targetId: saved.slug,
        outcome: 'success',
        requestId: request.id,
        metadata: { note: request.body.note ?? '' },
      });
      eventPublisher?.publishFireAndForget({
        topic: 'ai.agents.changed',
        scope: { kind: 'broadcast' },
      });
      return reply.code(200).send(saved);
    }
  );
}
