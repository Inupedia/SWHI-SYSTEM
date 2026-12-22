import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type ConversationPatchSummary,
  type MessageItem,
} from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';
import type { MessageStreamEvent } from './bus.js';

type Queryable = Pick<PoolClient, 'query'> | Pick<Pool, 'query'>;

export function buildConversationPatchSummary(params: {
  message: MessageItem;
  previewText: string;
  mentions: readonly BusinessResourceRef[];
}): ConversationPatchSummary {
  const mentionedUserIds: string[] = [];
  let hasMentionAll = false;
  for (const m of params.mentions) {
    if (m.type !== 'user') continue;
    if (m.id === MENTION_ALL_USER_ID) hasMentionAll = true;
    else mentionedUserIds.push(m.id);
  }
  return {
    lastMessagePreview: params.previewText,
    lastMessageSeq: params.message.seq,
    lastMessageAt: params.message.createdAt,
    updatedAt: params.message.createdAt,
    senderUserId: params.message.senderUserId,
    mentionedUserIds,
    hasMentionAll,
  };
}

/**
 * Writes a durable event into `msg_event_outbox` inside an active transaction (or pool)
 * and returns its monotonic `seq` for SSE `id:` & `Last-Event-ID` replay.
 */
export async function insertOutboxStreamEvent(
  db: Queryable,
  input: {
    eventType: string;
    conversationId: string;
    actorId: string;
    projectId?: string | null;
    resource: Record<string, unknown>;
    payload?: Record<string, unknown>;
    streamEvent: MessageStreamEvent;
  }
): Promise<number | undefined> {
  const res = await db.query<{ seq?: string | number }>(
    `INSERT INTO msg_event_outbox
       (event_type, conversation_id, actor_id, project_id, resource, payload, stream_event)
     VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7::jsonb)
     RETURNING seq`,
    [
      input.eventType,
      input.conversationId,
      input.actorId,
      input.projectId ?? null,
      JSON.stringify(input.resource),
      JSON.stringify(input.payload ?? {}),
      JSON.stringify(input.streamEvent),
    ]
  );
  const rawSeq = res.rows[0]?.seq;
  return rawSeq !== undefined ? Number(rawSeq) : undefined;
}

/**
 * Atomically increments denormalized `unread_count` and `unread_mention_count` on `msg_conversation_members`
 * for all recipients other than `senderUserId`.
 */
export async function incrementMemberUnreadCounters(
  db: Queryable,
  params: {
    conversationId: string;
    senderUserId: string;
    messageSeq: number;
    mentions: readonly BusinessResourceRef[];
  }
): Promise<void> {
  const mentionedUserIds: string[] = [];
  let hasMentionAll = false;
  for (const m of params.mentions) {
    if (m.type !== 'user') continue;
    if (m.id === MENTION_ALL_USER_ID) hasMentionAll = true;
    else if (/^[0-9a-f-]{36}$/i.test(m.id)) mentionedUserIds.push(m.id);
  }

  await db.query(
    `UPDATE msg_conversation_members
     SET last_read_seq = CASE
           WHEN user_id = $2 THEN GREATEST(last_read_seq, $3)
           ELSE last_read_seq
         END,
         unread_count = CASE
           WHEN user_id = $2 THEN 0
           WHEN $3 >= COALESCE(visible_from_seq, 0) THEN unread_count + 1
           ELSE unread_count
         END,
         unread_mention_count = CASE
           WHEN user_id = $2 THEN 0
           WHEN $3 >= COALESCE(visible_from_seq, 0)
                AND ($5::boolean OR user_id = ANY($4::uuid[]))
             THEN unread_mention_count + 1
           ELSE unread_mention_count
         END
     WHERE conversation_id = $1`,
    [
      params.conversationId,
      params.senderUserId,
      params.messageSeq,
      mentionedUserIds,
      hasMentionAll,
    ]
  );
}

/**
 * Advances `last_read_seq` for `(conversationId, userId)` and recomputes any remaining unread counters
 * above the new high-water mark (fast-paths to 0 when reading up to the latest message).
 */
export async function markMemberReadAndSyncCounters(
  db: Queryable,
  params: {
    conversationId: string;
    userId: string;
    targetSeq: number;
  }
): Promise<{ found: boolean; advanced: boolean; lastReadSeq: number }> {
  const res = await db.query<{
    prev_seq?: string | number;
    last_read_seq: string | number;
  }>(
    `WITH prev AS (
       SELECT last_read_seq AS prev_seq
       FROM msg_conversation_members
       WHERE conversation_id = $1 AND user_id = $2
       FOR UPDATE
     )
     UPDATE msg_conversation_members cm
     SET last_read_seq = GREATEST(cm.last_read_seq, $3),
         unread_count = (
           SELECT count(*)::int FROM msg_messages mm
           WHERE mm.conversation_id = $1
             AND mm.recalled_at IS NULL
             AND mm.seq > GREATEST(cm.last_read_seq, $3)
             AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
         ),
         unread_mention_count = (
           SELECT count(DISTINCT mm.id)::int
           FROM msg_message_mentions mmn
           INNER JOIN msg_messages mm ON mm.id = mmn.message_id
           WHERE mmn.conversation_id = $1
             AND mmn.resource_type = 'user'
             AND (mmn.resource_id = $2::text OR (mmn.resource_id = 'all' AND mm.sender_user_id <> $2))
             AND mm.recalled_at IS NULL
             AND mm.seq > GREATEST(cm.last_read_seq, $3)
             AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
         )
     FROM prev
     WHERE cm.conversation_id = $1 AND cm.user_id = $2
     RETURNING prev.prev_seq, cm.last_read_seq`,
    [params.conversationId, params.userId, params.targetSeq]
  );

  const row = res.rows[0];
  if (!row) return { found: false, advanced: false, lastReadSeq: 0 };
  const nextSeq = Number(row.last_read_seq);
  const prevSeq = row.prev_seq !== undefined ? Number(row.prev_seq) : 0;
  return {
    found: true,
    advanced: nextSeq > prevSeq,
    lastReadSeq: nextSeq,
  };
}

/**
 * Re-synchronizes unread counters for members who had not yet read a newly recalled message.
 */
export async function syncUnreadCountersAfterRecall(
  db: Queryable,
  params: {
    conversationId: string;
    recalledSeq: number;
  }
): Promise<void> {
  await db
    .query(
      `UPDATE msg_conversation_members cm
       SET unread_count = (
             SELECT count(*)::int FROM msg_messages mm
             WHERE mm.conversation_id = $1
               AND mm.recalled_at IS NULL
               AND mm.seq > cm.last_read_seq
               AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
           ),
           unread_mention_count = (
             SELECT count(DISTINCT mm.id)::int
             FROM msg_message_mentions mmn
             INNER JOIN msg_messages mm ON mm.id = mmn.message_id
             WHERE mmn.conversation_id = $1
               AND mmn.resource_type = 'user'
               AND (mmn.resource_id = cm.user_id::text OR (mmn.resource_id = 'all' AND mm.sender_user_id <> cm.user_id))
               AND mm.recalled_at IS NULL
               AND mm.seq > cm.last_read_seq
               AND mm.seq >= COALESCE(cm.visible_from_seq, 0)
           )
       WHERE cm.conversation_id = $1 AND cm.last_read_seq < $2`,
      [params.conversationId, params.recalledSeq]
    )
    .catch(() => {});
}
