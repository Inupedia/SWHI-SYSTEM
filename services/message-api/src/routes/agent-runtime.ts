import type { AiInternalClient } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiMutationCommitResponse,
  MessageCard,
  MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { MessageApiConfig } from '../config/env.js';
import type { MessageEventBus } from '../events/bus.js';
import {
  buildConversationPatchSummary,
  incrementMemberUnreadCounters,
  insertOutboxStreamEvent,
} from '../events/outbox.js';
import { runMessageAgentCallback } from './agent-callback-executor.js';
import {
  buildMessageAiClient,
  extractAgentTrigger,
  extractMultiAgentGroupTrigger,
  listAvailableMessageAgents,
} from './agent-catalog-resolver.js';
import { runSingleConversationAgentTurn } from './agent-single-turn.js';
import {
  resumeTeamCardAfterPlanCallback,
  type TeamCardReconciler,
} from './agent-team-reconciler.js';
import { runGroupMultiAgentTurn } from './agent-team-runtime.js';
import { mapMessageRow, runInTransaction, type MessageRow } from './message-helpers.js';

export async function persistAgentReply(params: {
  pool: Pool;
  eventBus: MessageEventBus;
  conversationId: string;
  projectId: string | null;
  messageId: string;
  agentUserId: string;
  agentDisplayName: string;
  body: string;
  replyToMessageId: string;
  card?: MessageCard | null;
  agentSlug: string;
  extraMetadata?: Record<string, unknown>;
  status?: 'complete' | 'streaming' | 'failed';
}): Promise<MessageItem> {
  const {
    pool,
    eventBus,
    conversationId,
    projectId,
    messageId,
    agentUserId,
    agentDisplayName,
    body,
    replyToMessageId,
    card,
    agentSlug,
    extraMetadata,
    status = 'complete',
  } = params;
  const previewText = body.replace(/\s+/g, ' ').trim().slice(0, 140) || `[${agentDisplayName}]`;
  const committed = await runInTransaction(pool, async (db) => {
    const ins = await db.query<MessageRow>(
      `INSERT INTO msg_messages
         (id, conversation_id, sender_user_id, sender_display_name, body, mentions, attachments, card, metadata, reply_to_message_id, sender_kind, status)
       VALUES ($1, $2, $3, $4, $5, '[]'::jsonb, '[]'::jsonb, $6::jsonb, $7::jsonb, $8, 'agent', $9) RETURNING *`,
      [
        messageId,
        conversationId,
        agentUserId,
        agentDisplayName,
        body.slice(0, 8000),
        card ? JSON.stringify(card) : null,
        JSON.stringify({ agentSlug, ...extraMetadata }),
        replyToMessageId,
        status,
      ]
    );
    const message = mapMessageRow(ins.rows[0]!);
    await db.query(
      `UPDATE msg_conversations SET last_message_preview = $2, last_message_seq = GREATEST(COALESCE(last_message_seq, 0), $3), last_message_at = now(), updated_at = now() WHERE id = $1`,
      [conversationId, previewText, message.seq]
    );
    await incrementMemberUnreadCounters(db, {
      conversationId,
      senderUserId: agentUserId,
      messageSeq: message.seq,
      mentions: [],
    });
    const summary = buildConversationPatchSummary({ message, previewText, mentions: [] });
    const streamEvent = { type: 'message.created' as const, conversationId, message, summary };
    const outboxSeq = await insertOutboxStreamEvent(db, {
      eventType: 'message.sent',
      conversationId,
      actorId: agentUserId,
      projectId,
      resource: {
        v: 1,
        type: 'message',
        id: message.id,
        provider: 'system.message',
        ...(projectId ? { projectId } : {}),
        label: previewText.slice(0, 80),
      },
      payload: { conversationId, senderKind: 'agent', agentSlug },
      streamEvent,
    });
    return { message, summary, outboxSeq };
  });
  eventBus.publish(
    {
      type: 'message.created',
      conversationId,
      message: committed.message,
      summary: committed.summary,
    },
    committed.outboxSeq
  );
  return committed.message;
}

export async function updateExistingAgentCardMessage(params: {
  pool: Pool;
  eventBus: MessageEventBus;
  conversationId: string;
  projectId: string | null;
  messageId: string;
  actorId: string;
  body: string;
  card: MessageCard;
  metadata: Record<string, unknown>;
  status?: 'complete' | 'streaming' | 'failed';
}): Promise<MessageItem | null> {
  const {
    pool,
    eventBus,
    conversationId,
    projectId,
    messageId,
    actorId,
    body,
    card,
    metadata,
    status = 'complete',
  } = params;
  const previewText = body.replace(/\s+/g, ' ').trim().slice(0, 140) || `[${card.title}]`;
  const updated = await runInTransaction(pool, async (db) => {
    const upd = await db.query<MessageRow>(
      `UPDATE msg_messages
       SET body = $3,
           card = $4::jsonb,
           metadata = $5::jsonb,
           status = $6
       WHERE id = $1 AND conversation_id = $2
       RETURNING *`,
      [
        messageId,
        conversationId,
        body.slice(0, 8000),
        JSON.stringify(card),
        JSON.stringify(metadata),
        status,
      ]
    );
    const row = upd.rows[0];
    if (!row) return null;
    const message = mapMessageRow(row);
    const summary = buildConversationPatchSummary({ message, previewText, mentions: [] });
    const outboxSeq = await insertOutboxStreamEvent(db, {
      eventType: 'message.edited',
      conversationId,
      actorId,
      projectId,
      resource: {
        v: 1,
        type: 'message',
        id: message.id,
        provider: 'system.message',
        ...(projectId ? { projectId } : {}),
        label: previewText.slice(0, 80),
      },
      payload: { conversationId, messageId, collabBoardUpdated: true },
      streamEvent: { type: 'message.updated', conversationId, message, summary },
    });
    return { message, summary, outboxSeq };
  });
  if (!updated) return null;
  eventBus.publish(
    {
      type: 'message.updated',
      conversationId,
      message: updated.message,
      summary: updated.summary,
    },
    updated.outboxSeq
  );
  return updated.message;
}

export async function maybeTriggerConversationAgent(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
  aiClient?: AiInternalClient;
  reconciler?: TeamCardReconciler;
  conversationId: string;
  actorUserId: string;
  actorLogin: string;
  platformBusinessSessionId?: string;
  triggerMessage: MessageItem;
  activeContext?: AiActiveWorkspaceContext | null;
}): Promise<void> {
  const {
    pool,
    config,
    eventBus,
    conversationId,
    actorUserId,
    actorLogin,
    triggerMessage,
    activeContext: explicitActiveContext,
  } = params;
  if (triggerMessage.senderKind && triggerMessage.senderKind !== 'user') return;

  const convRes = await pool.query<{
    direct_pair_key: string | null;
    project_id: string | null;
    kind?: 'direct' | 'group' | 'project' | 'department';
    title?: string;
  }>(
    `SELECT direct_pair_key, project_id, kind, title FROM msg_conversations WHERE id = $1`,
    [conversationId]
  );
  const conv = convRes.rows[0];
  if (!conv) return;

  const memberRes = await pool.query<{ visible_from_seq: number | string | null }>(
    `SELECT visible_from_seq FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, actorUserId]
  );
  if (!memberRes.rows[0]) return;
  const visibleFromSeq = Math.max(0, Number(memberRes.rows[0].visible_from_seq ?? 0) || 0);

  const isDirectAgentChat = Boolean(conv.direct_pair_key?.startsWith('agent:'));
  const hasAgentMentionCandidate =
    isDirectAgentChat ||
    triggerMessage.mentions.some((m) => m.type === 'agent') ||
    Boolean(
      triggerMessage.segments?.some(
        (s) => s.kind === 'resource' && s.resource.type === 'agent'
      )
    ) ||
    triggerMessage.body.includes('@') ||
    triggerMessage.body.trimStart().toLowerCase().startsWith('/ai') ||
    triggerMessage.body.trimStart().toLowerCase().startsWith('/team');
  if (!hasAgentMentionCandidate) return;

  const aiClient = buildMessageAiClient(config, params.aiClient);
  const knownAgents = await listAvailableMessageAgents({ config, aiClient: aiClient ?? undefined });

  if (!isDirectAgentChat) {
    const teamTrigger = extractMultiAgentGroupTrigger(triggerMessage.body, {
      mentions: triggerMessage.mentions,
      segments: triggerMessage.segments,
      knownAgents,
    });
    if (teamTrigger) {
      await runGroupMultiAgentTurn({
        pool,
        config,
        eventBus,
        aiClient,
        reconciler: params.reconciler,
        knownAgents,
        conversationId,
        conversationKind: conv.kind ?? 'group',
        conversationTitle: conv.title ?? '',
        projectId: conv.project_id,
        visibleFromSeq,
        actorUserId,
        actorLogin,
        platformBusinessSessionId: params.platformBusinessSessionId,
        triggerMessage,
        teamTrigger,
        explicitActiveContext,
      });
      return;
    }
  }

  const trigger = extractAgentTrigger(triggerMessage.body, conv.direct_pair_key, {
    mentions: triggerMessage.mentions,
    segments: triggerMessage.segments,
    knownAgents,
  });
  if (!trigger) return;

  await runSingleConversationAgentTurn({
    pool,
    eventBus,
    aiClient,
    knownAgents,
    conversationId,
    conversationKind: conv.kind ?? 'group',
    conversationTitle: conv.title ?? '',
    projectId: conv.project_id,
    isDirectAgentChat,
    visibleFromSeq,
    actorUserId,
    actorLogin,
    platformBusinessSessionId: params.platformBusinessSessionId,
    triggerMessage,
    trigger,
    explicitActiveContext,
  });
}

export async function executeMessageAgentCallback(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
  aiClient?: AiInternalClient;
  reconciler?: TeamCardReconciler;
  conversationId: string;
  messageId: string;
  actorUserId: string;
  platformBusinessSessionId?: string;
  planToken: string;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; item: MessageItem; commit: AiMutationCommitResponse }
  | { ok: false; statusCode: number; code: string; message: string }
> {
  const { pool, eventBus, conversationId, messageId, actorUserId } = params;
  const callbackOutcome = await runMessageAgentCallback({
    ...params,
    persistMergedState: async ({
      projectId,
      existingRow,
      buildMerged,
      fallbackLabel,
      payloadFlag,
    }) => {
      const updated = await runInTransaction(pool, async (db) => {
        const freshRes = await db.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2 FOR UPDATE`,
          [messageId, conversationId]
        );
        const merged = buildMerged(mapMessageRow(freshRes.rows[0] ?? existingRow));
        const upd = await db.query<MessageRow>(
          `UPDATE msg_messages SET card = $3::jsonb, metadata = $4::jsonb
           WHERE id = $1 AND conversation_id = $2 RETURNING *`,
          [
            messageId,
            conversationId,
            merged.card ? JSON.stringify(merged.card) : null,
            JSON.stringify(merged.metadata),
          ]
        );
        const message = mapMessageRow(upd.rows[0]!);
        const previewText =
          message.body.replace(/\s+/g, ' ').trim().slice(0, 140) || fallbackLabel;
        const summary = buildConversationPatchSummary({ message, previewText, mentions: [] });
        const outboxSeq = await insertOutboxStreamEvent(db, {
          eventType: 'message.edited',
          conversationId,
          actorId: actorUserId,
          projectId,
          resource: {
            v: 1,
            type: 'message',
            id: message.id,
            provider: 'system.message',
            ...(projectId ? { projectId } : {}),
            label: previewText.slice(0, 80),
          },
          payload: { conversationId, messageId, ...payloadFlag },
          streamEvent: { type: 'message.updated', conversationId, message, summary },
        });
        return { message, summary, outboxSeq };
      });
      eventBus.publish(
        {
          type: 'message.updated',
          conversationId,
          message: updated.message,
          summary: updated.summary,
        },
        updated.outboxSeq
      );
      return updated.message;
    },
  });

  return resumeTeamCardAfterPlanCallback({
    pool,
    config: params.config,
    eventBus,
    aiClient: params.aiClient,
    reconciler: params.reconciler,
    conversationId,
    messageId,
    actorUserId,
    platformBusinessSessionId: params.platformBusinessSessionId,
    planToken: params.planToken,
    callbackOutcome,
  });
}
