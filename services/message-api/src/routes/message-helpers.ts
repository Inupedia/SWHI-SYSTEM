import type {
  BusinessResourceRef,
  ConversationSummary,
  FileRef,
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

export function mapMessageRow(row: MessageRow): MessageItem {
  return {
    id: row.id,
    seq: Number(row.seq),
    conversationId: row.conversation_id,
    senderUserId: row.sender_user_id,
    senderDisplayName: row.sender_display_name,
    body: row.body,
    ...(Array.isArray(row.segments) ? { segments: row.segments } : {}),
    mentions: Array.isArray(row.mentions) ? row.mentions : [],
    attachments: Array.isArray(row.attachments) ? row.attachments : [],
    replyToMessageId: row.reply_to_message_id ?? null,
    linkedTaskId: row.linked_task_id,
    clientMessageId: row.client_message_id,
    createdAt: toIso(row.created_at),
  };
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
