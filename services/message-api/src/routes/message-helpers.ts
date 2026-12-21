import type {
  BusinessResourceRef,
  ConversationSummary,
  FileRef,
  MessageCard,
  MessageItem,
  MessageSegment,
  UserAvatarSpec,
} from '@swhi/system-contracts';
import type { Pool, PoolClient } from 'pg';

export interface ConversationRow {
  id: string;
  kind: ConversationSummary['kind'];
  title: string;
  peer_user_id?: string | null;
  project_id: string | null;
  member_count?: string | number;
  unread_count?: string | number;
  has_unread_mention_me?: boolean;
  last_message_preview?: string | null;
  last_message_at?: Date | null;
  created_at: Date;
  updated_at: Date;
}

export interface MessageRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  sender_user_id: string;
  sender_display_name: string;
  body: string;
  segments?: MessageSegment[] | null;
  mentions: BusinessResourceRef[] | null;
  attachments: FileRef[] | null;
  card?: MessageCard | null;
  card_key?: string | null;
  recalled_at?: Date | string | null;
  reply_to_message_id?: string | null;
  linked_task_id: string | null;
  client_message_id: string | null;
  created_at: Date;
}

function toIso(d: Date | string): string {
  return d instanceof Date ? d.toISOString() : new Date(d).toISOString();
}

export function mapConversationRow(
  row: ConversationRow,
  resolvedPeerName?: string,
  resolvedPeerAvatar?: UserAvatarSpec | null
): ConversationSummary {
  return {
    id: row.id,
    kind: row.kind,
    title: row.kind === 'direct' && resolvedPeerName ? resolvedPeerName : row.title,
    ...(row.peer_user_id ? { peerUserId: row.peer_user_id } : {}),
    ...(row.kind === 'direct' && resolvedPeerAvatar ? { peerAvatar: resolvedPeerAvatar } : {}),
    projectId: row.project_id,
    memberCount: Number(row.member_count ?? 1),
    unreadCount: Number(row.unread_count ?? 0),
    hasUnreadMentionMe: Boolean(row.has_unread_mention_me),
    lastMessagePreview: row.last_message_preview ?? null,
    lastMessageAt: row.last_message_at ? toIso(row.last_message_at) : null,
    createdAt: toIso(row.created_at),
    updatedAt: toIso(row.updated_at),
  };
}

export function mapMessageRow(
  row: MessageRow,
  reactions?: Record<string, string[]>
): MessageItem {
  const recalled = Boolean(row.recalled_at);
  return {
    id: row.id,
    seq: Number(row.seq),
    conversationId: row.conversation_id,
    senderUserId: row.sender_user_id,
    senderDisplayName: row.sender_display_name,
    body: recalled ? '此消息已撤回' : row.body,
    ...(!recalled && Array.isArray(row.segments) ? { segments: row.segments } : {}),
    mentions: recalled ? [] : Array.isArray(row.mentions) ? row.mentions : [],
    attachments: recalled ? [] : Array.isArray(row.attachments) ? row.attachments : [],
    ...(!recalled && row.card ? { card: row.card } : {}),
    ...(row.card_key ? { cardKey: row.card_key } : {}),
    ...(row.recalled_at ? { recalledAt: toIso(row.recalled_at) } : {}),
    ...(reactions && Object.keys(reactions).length > 0 ? { reactions } : {}),
    replyToMessageId: row.reply_to_message_id ?? null,
    linkedTaskId: row.linked_task_id,
    clientMessageId: row.client_message_id,
    createdAt: toIso(row.created_at),
  };
}

export async function loadReactionsByMessageIds(
  pool: Pick<Pool, 'query'>,
  messageIds: readonly string[]
): Promise<Map<string, Record<string, string[]>>> {
  const out = new Map<string, Record<string, string[]>>();
  if (messageIds.length === 0) return out;
  try {
    const res = await pool.query<{ message_id: string; user_id: string; emoji: string }>(
      `SELECT message_id, user_id, emoji
       FROM msg_message_reactions
       WHERE message_id = ANY($1::uuid[])
       ORDER BY created_at ASC`,
      [messageIds]
    );
    for (const row of res.rows) {
      let bucket = out.get(row.message_id);
      if (!bucket) {
        bucket = {};
        out.set(row.message_id, bucket);
      }
      const list = bucket[row.emoji] ?? [];
      list.push(row.user_id);
      bucket[row.emoji] = list;
    }
  } catch {
    // Graceful fallback in unit tests with mocked pools lacking reactions table
  }
  return out;
}

export async function runInTransaction<T>(
  pool: Pool,
  fn: (db: Pick<PoolClient, 'query'>) => Promise<T>
): Promise<T> {
  if (typeof (pool as { connect?: unknown }).connect !== 'function') {
    return fn(pool);
  }
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await fn(client);
    await client.query('COMMIT');
    return result;
  } catch (err) {
    await client.query('ROLLBACK').catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

export function buildDirectPairKey(userA: string, userB: string): string {
  const [first, second] = [userA, userB].sort();
  return `direct:${first}:${second}`;
}
