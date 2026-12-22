import {
  UpsertConversationDraftInputSchema,
  type FileRef,
  type MessageSegment,
  type ServerConversationDraft,
} from '@swhi/system-contracts';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import type { Pool } from 'pg';
import { z } from 'zod';
import type { PlatformAuthClient } from '../auth/platform-client.js';
import { requireMessageSession, sendError } from '../auth/session.js';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import { toIso } from './message-helpers.js';

interface DraftRow {
  conversation_id: string;
  segments: MessageSegment[] | null;
  attachments: FileRef[] | null;
  reply_to_message_id: string | null;
  updated_at: Date | string;
}

function mapDraftRow(row: DraftRow): ServerConversationDraft {
  return {
    conversationId: row.conversation_id,
    segments: Array.isArray(row.segments) ? row.segments : [],
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    replyToMessageId: row.reply_to_message_id ?? null,
    updatedAt: toIso(row.updated_at),
  };
}

function isDraftEmpty(input: {
  segments: readonly MessageSegment[];
  attachments: readonly FileRef[];
  replyToMessageId?: string | null;
}): boolean {
  if (input.attachments.length > 0 || input.replyToMessageId) return false;
  return !input.segments.some(
    (s) => s.kind !== 'text' || s.text.trim().length > 0
  );
}

export function registerDraftRoutes(
  app: FastifyInstance,
  pool: Pool,
  config: MessageApiConfig,
  platformClient: PlatformAuthClient,
  eventBus: MessageEventBus
): void {
  const typedApp = app.withTypeProvider<ZodTypeProvider>();

  // 1. Load all server-persisted drafts for the authenticated user across authorized conversations
  typedApp.get('/api/v1/drafts', async (request, reply) => {
    const session = await requireMessageSession(request, reply, pool, config, false, platformClient);
    if (!session) return;

    const res = await pool.query<DraftRow>(
      `SELECT d.conversation_id, d.segments, d.attachments, d.reply_to_message_id, d.updated_at
       FROM msg_conversation_drafts d
       INNER JOIN msg_conversation_members cm
         ON cm.conversation_id = d.conversation_id AND cm.user_id = d.user_id
       WHERE d.user_id = $1
       ORDER BY d.updated_at DESC
       LIMIT 100`,
      [session.userId]
    );

    return reply.code(200).send({
      items: res.rows.map(mapDraftRow),
    });
  });

  // 2. Save or clear the current user's draft for a conversation (cross-device live sync)
  typedApp.put(
    '/api/v1/conversations/:id/draft',
    {
      schema: {
        params: z.object({ id: z.string().uuid() }),
        body: UpsertConversationDraftInputSchema,
      },
    },
    async (request, reply) => {
      const session = await requireMessageSession(request, reply, pool, config, true, platformClient);
      if (!session) return;

      const memberCheck = await pool.query<{ visible_from_seq?: string | number | null }>(
        `SELECT visible_from_seq
         FROM msg_conversation_members
         WHERE conversation_id = $1 AND user_id = $2`,
        [request.params.id, session.userId]
      );
      if (memberCheck.rows.length === 0) {
        return sendError(reply, 403, 'FORBIDDEN', 'Not a member of this conversation', request.id);
      }

      const { segments, attachments } = request.body;
      let replyToMessageId = request.body.replyToMessageId ?? null;

      if (isDraftEmpty({ segments, attachments, replyToMessageId })) {
        await pool.query(
          `DELETE FROM msg_conversation_drafts WHERE conversation_id = $1 AND user_id = $2`,
          [request.params.id, session.userId]
        );
        eventBus.publishEphemeral({
          type: 'draft.updated',
          conversationId: request.params.id,
          userId: session.userId,
          draft: null,
        });
        return reply.code(200).send({ item: null });
      }

      if (replyToMessageId) {
        const visibleFromSeq = Number(memberCheck.rows[0]?.visible_from_seq ?? 0);
        const parentCheck = await pool.query<{ seq: string | number }>(
          `SELECT seq FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
          [replyToMessageId, request.params.id]
        );
        if (!parentCheck.rows[0] || Number(parentCheck.rows[0].seq) < visibleFromSeq) {
          replyToMessageId = null;
        }
      }

      const upsert = await pool.query<DraftRow>(
        `INSERT INTO msg_conversation_drafts
           (conversation_id, user_id, segments, attachments, reply_to_message_id, updated_at)
         VALUES ($1, $2, $3::jsonb, $4::jsonb, $5, now())
         ON CONFLICT (conversation_id, user_id)
         DO UPDATE SET
           segments = EXCLUDED.segments,
           attachments = EXCLUDED.attachments,
           reply_to_message_id = EXCLUDED.reply_to_message_id,
           updated_at = now()
         RETURNING conversation_id, segments, attachments, reply_to_message_id, updated_at`,
        [
          request.params.id,
          session.userId,
          JSON.stringify(segments),
          JSON.stringify(attachments),
          replyToMessageId,
        ]
      );

      const mapped = mapDraftRow(upsert.rows[0]!);
      eventBus.publishEphemeral({
        type: 'draft.updated',
        conversationId: request.params.id,
        userId: session.userId,
        draft: mapped,
      });

      return reply.code(200).send({ item: mapped });
    }
  );
}
