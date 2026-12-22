import {
  MENTION_ALL_USER_ID,
  type BusinessResourceRef,
  type ConversationKind,
  type ConversationNotifyLevel,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { PlatformAuthClient } from '../auth/platform-client.js';

export interface NotificationMemberCandidate {
  userId: string;
  notifyLevel: ConversationNotifyLevel;
  memberKind?: 'user' | 'agent';
}

export interface NotificationBucket {
  reason: 'direct' | 'mention_me' | 'mention_all';
  recipientUserIds: string[];
}

/**
 * Pure recipient resolver respecting per-member `notify_level` ('all' | 'mentions' | 'none').
 * - 'none': full DND, receives 0 notifications
 * - 'mentions': receives only @user or @all mentions
 * - 'all': receives direct messages, @user mentions, and @all mentions
 */
export function resolveMessageNotificationBuckets(params: {
  conversationKind: ConversationKind;
  senderUserId: string;
  mentions: readonly BusinessResourceRef[];
  members: readonly NotificationMemberCandidate[];
}): NotificationBucket[] {
  const { conversationKind, senderUserId, mentions, members } = params;
  const mentionedUserIds = new Set<string>();
  let hasMentionAll = false;

  for (const m of mentions) {
    if (m.type !== 'user') continue;
    if (m.id === MENTION_ALL_USER_ID) hasMentionAll = true;
    else mentionedUserIds.add(m.id);
  }

  const directIds: string[] = [];
  const mentionMeIds: string[] = [];
  const mentionAllIds: string[] = [];

  for (const member of members) {
    if (member.userId === senderUserId) continue;
    if (member.memberKind === 'agent') continue;
    const level = member.notifyLevel ?? 'all';
    if (level === 'none') continue;

    if (mentionedUserIds.has(member.userId)) {
      mentionMeIds.push(member.userId);
      continue;
    }
    if (hasMentionAll) {
      mentionAllIds.push(member.userId);
      continue;
    }
    if (conversationKind === 'direct' && level === 'all') {
      directIds.push(member.userId);
    }
  }

  const buckets: NotificationBucket[] = [];
  if (mentionMeIds.length > 0) {
    buckets.push({ reason: 'mention_me', recipientUserIds: mentionMeIds });
  }
  if (mentionAllIds.length > 0) {
    buckets.push({ reason: 'mention_all', recipientUserIds: mentionAllIds });
  }
  if (directIds.length > 0) {
    buckets.push({ reason: 'direct', recipientUserIds: directIds });
  }
  return buckets;
}

export async function dispatchMessageNotifications(params: {
  pool: Pool;
  platformClient: PlatformAuthClient;
  conversationId: string;
  messageId: string;
  senderUserId: string;
  senderDisplayName: string;
  previewText: string;
  mentions: readonly BusinessResourceRef[];
}): Promise<void> {
  if (!params.platformClient.deliverNotifications) return;

  const res = await params.pool.query<{
    kind: ConversationKind;
    title: string;
    user_id: string;
    notify_level: ConversationNotifyLevel | null;
    member_kind?: 'user' | 'agent' | null;
  }>(
    `SELECT c.kind, c.title, cm.user_id, cm.notify_level, cm.member_kind
     FROM msg_conversations c
     INNER JOIN msg_conversation_members cm ON cm.conversation_id = c.id
     WHERE c.id = $1`,
    [params.conversationId]
  );
  if (res.rows.length === 0) return;

  const convKind = res.rows[0]!.kind;
  const convTitle = res.rows[0]!.title;
  const buckets = resolveMessageNotificationBuckets({
    conversationKind: convKind,
    senderUserId: params.senderUserId,
    mentions: params.mentions,
    members: res.rows.map((r) => ({
      userId: r.user_id,
      notifyLevel: r.notify_level ?? 'all',
      memberKind: r.member_kind ?? 'user',
    })),
  });
  if (buckets.length === 0) return;

  const route = `/conversations/${encodeURIComponent(params.conversationId)}?msg=${encodeURIComponent(params.messageId)}`;
  const bodyText = (params.previewText || '发来一条新消息').slice(0, 260);
  const shortTitle = convTitle.slice(0, 32);

  await Promise.all(
    buckets.map((bucket) => {
      const title =
        bucket.reason === 'direct'
          ? `${params.senderDisplayName} 发来私信`
          : bucket.reason === 'mention_me'
            ? `${params.senderDisplayName} 在「${shortTitle}」提及了你`
            : `${params.senderDisplayName} 在「${shortTitle}」@所有人`;
      return params.platformClient.deliverNotifications!({
        recipientUserIds: bucket.recipientUserIds,
        title: title.slice(0, 80),
        body: bodyText,
        route,
        actionLabel: '定位消息',
      });
    })
  );
}
