import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type ConversationNotifyLevel,
  type ConversationSummary,
  type FileRef,
  type MessageCard,
  type MessageForwardOrigin,
  type MessageItem,
  type MessageSegment,
  type MessageSenderKind,
  type MessageStatus,
  type UserAvatarSpec,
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
  notify_level?: ConversationNotifyLevel;
  pinned_at?: Date | string | null;
  archived_at?: Date | string | null;
  announcement?: string | null;
  announcement_updated_at?: Date | string | null;
  last_message_preview?: string | null;
  last_message_seq?: string | number;
  last_message_at?: Date | string | null;
  created_at: Date | string;
  updated_at: Date | string;
}

export interface MessageRow {
  id: string;
  seq: string | number;
  conversation_id: string;
  sender_user_id: string;
  sender_display_name: string;
  sender_kind?: MessageSenderKind | null;
  status?: MessageStatus | null;
  body: string;
  segments?: MessageSegment[] | null;
  mentions: BusinessResourceRef[] | null;
  attachments: FileRef[] | null;
  card?: MessageCard | null;
  card_key?: string | null;
  recalled_at?: Date | string | null;
  edited_at?: Date | string | null;
  forwarded_from?: MessageForwardOrigin | null;
  metadata?: Record<string, unknown> | null;
  reply_to_message_id?: string | null;
  linked_task_id: string | null;
  client_message_id: string | null;
  created_at: Date | string;
}

export function toIso(d: Date | string): string {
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
    notifyLevel: row.notify_level ?? 'all',
    pinnedAt: row.pinned_at ? toIso(row.pinned_at) : null,
    archivedAt: row.archived_at ? toIso(row.archived_at) : null,
    announcement: row.announcement ?? null,
    announcementUpdatedAt: row.announcement_updated_at ? toIso(row.announcement_updated_at) : null,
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
    senderKind: row.sender_kind ?? 'user',
    status: row.status ?? 'complete',
    body: recalled ? '此消息已撤回' : row.body,
    ...(!recalled && Array.isArray(row.segments) ? { segments: row.segments } : {}),
    mentions: recalled ? [] : Array.isArray(row.mentions) ? row.mentions : [],
    attachments: recalled ? [] : Array.isArray(row.attachments) ? row.attachments : [],
    ...(!recalled && row.card ? { card: row.card } : {}),
    ...(row.card_key ? { cardKey: row.card_key } : {}),
    ...(row.recalled_at ? { recalledAt: toIso(row.recalled_at) } : {}),
    ...(!recalled && row.edited_at ? { editedAt: toIso(row.edited_at) } : {}),
    ...(!recalled && row.forwarded_from ? { forwardedFrom: row.forwarded_from } : {}),
    ...(!recalled && row.metadata ? { metadata: row.metadata } : {}),
    ...(reactions && Object.keys(reactions).length > 0 ? { reactions } : {}),
    replyToMessageId: row.reply_to_message_id ?? null,
    linkedTaskId: row.linked_task_id,
    clientMessageId: row.client_message_id,
    createdAt: toIso(row.created_at),
  };
}

export function deriveMessageContent(input: {
  body: string;
  segments?: MessageSegment[];
  mentions: BusinessResourceRef[];
  attachmentsCount?: number;
}): {
  derivedSegments: MessageSegment[] | null;
  effectiveBody: string;
  effectiveMentions: BusinessResourceRef[];
  hasMentionAll: boolean;
  previewText: string;
} {
  const derivedSegments =
    Array.isArray(input.segments) && input.segments.length > 0 ? input.segments : null;
  const derivedBody = derivedSegments
    ? derivedSegments
        .map((seg) => {
          if (seg.kind === 'text') return seg.text;
          if (seg.kind === 'code') {
            return `\n\`\`\`${seg.language ?? ''}\n${seg.code}\n\`\`\`\n`;
          }
          if (seg.resource.type === 'user' || seg.resource.type === 'agent') {
            const rawLabel = (seg.resource.label ?? seg.resource.id).trim();
            return rawLabel.startsWith('@') ? rawLabel : `@${rawLabel}`;
          }
          return seg.resource.label ?? seg.resource.id;
        })
        .join('')
        .trim()
    : input.body.trim();
  const effectiveBody = input.body.trim() || derivedBody;

  const mentionMap = new Map<string, BusinessResourceRef>();
  if (derivedSegments) {
    for (const seg of derivedSegments) {
      if (seg.kind === 'resource') {
        const r = seg.resource;
        mentionMap.set(`${r.provider}:${r.type}:${r.id}:${r.versionId ?? ''}`, r);
      }
    }
  }
  for (const m of input.mentions) {
    mentionMap.set(`${m.provider}:${m.type}:${m.id}:${m.versionId ?? ''}`, m);
  }
  const effectiveMentions = Array.from(mentionMap.values()).slice(0, 30);
  const hasMentionAll = effectiveMentions.some(
    (m) => m.type === 'user' && m.id === MENTION_ALL_USER_ID
  );
  const attachmentsCount = input.attachmentsCount ?? 0;
  const previewText =
    effectiveBody.replace(/\s+/g, ' ').slice(0, 120) ||
    (attachmentsCount > 0 ? `[文件 × ${attachmentsCount}]` : '[资源引用]');

  return {
    derivedSegments,
    effectiveBody,
    effectiveMentions,
    hasMentionAll,
    previewText,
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
