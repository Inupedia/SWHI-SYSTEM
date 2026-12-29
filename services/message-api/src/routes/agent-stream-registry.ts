import type { AiInternalClient } from '@swhi/service-kit';
import { AiAgentsListResponseSchema } from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { insertOutboxStreamEvent } from '../events/outbox.js';
import {
  buildAgentDirectPairKey,
  deriveAgentUserId,
  listAvailableMessageAgents,
  normalizeAgentSlug,
  resolveAgentDisplayName,
  resolveMessageAgentBySlug,
} from './agent-catalog-resolver.js';
import { executeMessageAgentCallback } from './agent-runtime.js';
import type { TeamCardReconciler } from './agent-team-reconciler.js';
import {
  mapConversationRow,
  runInTransaction,
  type ConversationRow,
} from './message-helpers.js';

interface ActiveAgentStreamSlot {
  controller: AbortController;
  stoppedByUser: boolean;
}

const activeConversationStreams = new Map<string, Map<string, ActiveAgentStreamSlot>>();

export function registerActiveAgentStream(
  conversationId: string,
  streamId: string
): {
  controller: AbortController;
  isStoppedByUser: () => boolean;
} {
  let byStream = activeConversationStreams.get(conversationId);
  if (!byStream) {
    byStream = new Map();
    activeConversationStreams.set(conversationId, byStream);
  }
  const slot: ActiveAgentStreamSlot = {
    controller: new AbortController(),
    stoppedByUser: false,
  };
  byStream.set(streamId, slot);
  return {
    controller: slot.controller,
    isStoppedByUser: () => slot.stoppedByUser,
  };
}

export function clearActiveAgentStream(conversationId: string, streamId: string): boolean {
  const byStream = activeConversationStreams.get(conversationId);
  if (!byStream) return false;
  byStream.delete(streamId);
  if (byStream.size === 0) {
    activeConversationStreams.delete(conversationId);
    return false;
  }
  return true;
}

export function stopActiveAgentStream(conversationId: string): boolean {
  const byStream = activeConversationStreams.get(conversationId);
  if (!byStream || byStream.size === 0) {
    activeConversationStreams.delete(conversationId);
    return false;
  }
  let stoppedAny = false;
  for (const slot of byStream.values()) {
    if (!slot.controller.signal.aborted) {
      slot.stoppedByUser = true;
      slot.controller.abort();
      stoppedAny = true;
    }
  }
  activeConversationStreams.delete(conversationId);
  return stoppedAny;
}

export function registerAgentConversationRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus?: MessageEventBus,
  aiClient?: AiInternalClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.get(
    '/api/v1/agents',
    {
      schema: {
        response: {
          200: AiAgentsListResponseSchema,
        },
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(
        request,
        reply,
        pool,
        config,
        false,
        platformClient
      );
      if (!session) return;
      const items = await listAvailableMessageAgents({ config, aiClient });
      return reply.code(200).send({ items });
    }
  );

  typedApp.post(
    '/api/v1/agents/:slug/conversation',
    {
      schema: {
        params: z.object({
          slug: z.string().trim().min(2).max(64).regex(/^[a-z][a-z0-9-]{1,63}$/),
        }),
        body: z
          .object({
            title: z.string().trim().min(1).max(80).optional(),
          })
          .optional(),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(
        request,
        reply,
        pool,
        config,
        true,
        platformClient
      );
      if (!session) return;

      const slug = normalizeAgentSlug(request.params.slug);
      const agentUserId = deriveAgentUserId(slug);
      const liveAgent = await resolveMessageAgentBySlug(slug, { config, aiClient });
      const title =
        request.body?.title?.trim() || liveAgent?.name || resolveAgentDisplayName(slug);
      const pairKey = buildAgentDirectPairKey(session.userId, slug);

      const { conv, created, memberSeq } = await runInTransaction(pool, async (db) => {
        const existing = await db.query<ConversationRow>(
          `SELECT * FROM msg_conversations WHERE direct_pair_key = $1`,
          [pairKey]
        );
        if (existing.rows[0]) {
          let cur = existing.rows[0];
          if (!request.body?.title?.trim() && liveAgent?.name && cur.title !== liveAgent.name) {
            const upd = await db.query<ConversationRow>(
              `UPDATE msg_conversations SET title = $2 WHERE id = $1 RETURNING *`,
              [cur.id, liveAgent.name]
            );
            cur = upd.rows[0] ?? cur;
          }
          return { conv: cur, created: false, memberSeq: 0 };
        }
        const { rows } = await db.query<ConversationRow>(
          `INSERT INTO msg_conversations (kind, title, project_id, created_by_user_id, direct_pair_key)
           VALUES ('direct', $1, NULL, $2, $3)
           ON CONFLICT (direct_pair_key) WHERE direct_pair_key IS NOT NULL
           DO UPDATE SET updated_at = msg_conversations.updated_at
           RETURNING *`,
          [title, session.userId, pairKey]
        );
        const inserted = rows[0]!;
        await db.query(
          `INSERT INTO msg_conversation_members (conversation_id, user_id, role, member_kind, visible_from_seq)
           VALUES ($1, $2, 'owner', 'user', 0), ($1, $3, 'member', 'agent', 0)
           ON CONFLICT (conversation_id, user_id) DO NOTHING`,
          [inserted.id, session.userId, agentUserId]
        );
        const seq = await insertOutboxStreamEvent(db, {
          eventType: 'member.added',
          conversationId: inserted.id,
          actorId: session.userId,
          projectId: null,
          resource: { v: 1, type: 'conversation', id: inserted.id, provider: 'system.message' },
          payload: { userId: session.userId, agentSlug: slug },
          streamEvent: {
            type: 'member.added',
            conversationId: inserted.id,
            userId: session.userId,
          },
        });
        return { conv: inserted, created: true, memberSeq: seq };
      });

      if (created && eventBus) {
        eventBus.publish(
          { type: 'member.added', conversationId: conv.id, userId: session.userId },
          memberSeq
        );
      }

      return reply.code(created ? 201 : 200).send({
        item: mapConversationRow({
          ...conv,
          peer_user_id: agentUserId,
          member_count: 2,
          unread_count: 0,
        }),
      });
    }
  );
}

export function registerAgentStopRoute(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/conversations/:id/agent/stop',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(
        request,
        reply,
        pool,
        config,
        true,
        platformClient
      );
      if (!session) return;

      const memberCheck = await pool.query(
        `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(
          reply,
          403,
          'FORBIDDEN',
          'Not a member of this conversation',
          request.id
        );
      }

      const stopped = stopActiveAgentStream(request.params.id);
      return reply.code(200).send({ ok: true, stopped });
    }
  );
}

export function registerAgentCallbackRoute(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus,
  options?: {
    fetchImpl?: typeof fetch;
    aiClient?: AiInternalClient;
    reconciler?: TeamCardReconciler;
  }
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  typedApp.post(
    '/api/v1/conversations/:id/messages/:messageId/agent-callback',
    {
      schema: {
        params: z.object({
          id: z.string().uuid(),
          messageId: z.string().uuid(),
        }),
        body: z.object({
          planToken: z.string().trim().min(16).max(16_384),
        }),
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(
        request,
        reply,
        pool,
        config,
        true,
        platformClient
      );
      if (!session) return;

      const outcome = await executeMessageAgentCallback({
        pool,
        config,
        eventBus,
        aiClient: options?.aiClient,
        reconciler: options?.reconciler,
        conversationId: request.params.id,
        messageId: request.params.messageId,
        actorUserId: session.userId,
        platformBusinessSessionId: session.platformBusinessSessionId,
        planToken: request.body.planToken,
        fetchImpl: options?.fetchImpl,
      });
      if (!outcome.ok) {
        return sendError(
          reply,
          outcome.statusCode,
          outcome.code,
          outcome.message,
          request.id
        );
      }
      return reply.code(200).send({
        item: outcome.item,
        commit: outcome.commit,
      });
    }
  );
}
