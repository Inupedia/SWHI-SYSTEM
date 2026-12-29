import { randomUUID } from 'node:crypto';
import {
  AiInternalClientError,
  type AiInternalClient,
} from '@swhi/service-kit';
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
import {
  buildDisabledAgentCard,
  commitPlanViaPlatformBroker,
  mergeCommittedPlanIntoMessage,
  mergeFailedPlanIntoMessage,
  validateAgentCallbackTarget,
} from './agent-card-builders.js';
import {
  buildMessageAiClient,
  deriveAgentUserId,
  extractAgentTrigger,
  listAvailableMessageAgents,
  normalizeAgentSlug,
  resolveAgentDisplayName,
} from './agent-catalog-resolver.js';
import {
  buildConversationAgentExecutionContext,
  hasSharedConversationAudienceChanged,
} from './agent-context-builder.js';
import { clearActiveAgentStream, registerActiveAgentStream } from './agent-stream-registry.js';
import { runStreamingAgentTurn } from './agent-stream-runner.js';
import { mapMessageRow, runInTransaction, type MessageRow } from './message-helpers.js';

const inflightPlanCommits = new Set<string>();

async function persistAgentReply(params: {
  pool: Pool; eventBus: MessageEventBus; conversationId: string; projectId: string | null;
  messageId: string; agentUserId: string; agentDisplayName: string; body: string;
  replyToMessageId: string; card?: MessageCard | null; agentSlug: string;
  extraMetadata?: Record<string, unknown>; status?: 'complete' | 'failed';
}): Promise<MessageItem> {
  const {
    pool, eventBus, conversationId, projectId, messageId, agentUserId,
    agentDisplayName, body, replyToMessageId, card, agentSlug, extraMetadata, status = 'complete',
  } = params;
  const previewText = body.replace(/\s+/g, ' ').trim().slice(0, 140) || `[${agentDisplayName}]`;
  const committed = await runInTransaction(pool, async (db) => {
    const ins = await db.query<MessageRow>(
      `INSERT INTO msg_messages
         (id, conversation_id, sender_user_id, sender_display_name, body, mentions, attachments, card, metadata, reply_to_message_id, sender_kind, status)
       VALUES ($1, $2, $3, $4, $5, '[]'::jsonb, '[]'::jsonb, $6::jsonb, $7::jsonb, $8, 'agent', $9) RETURNING *`,
      [
        messageId, conversationId, agentUserId, agentDisplayName, body.slice(0, 8000),
        card ? JSON.stringify(card) : null, JSON.stringify({ agentSlug, ...extraMetadata }),
        replyToMessageId, status,
      ]
    );
    const message = mapMessageRow(ins.rows[0]!);
    await db.query(
      `UPDATE msg_conversations SET last_message_preview = $2, last_message_seq = GREATEST(COALESCE(last_message_seq, 0), $3), last_message_at = now(), updated_at = now() WHERE id = $1`,
      [conversationId, previewText, message.seq]
    );
    await incrementMemberUnreadCounters(db, { conversationId, senderUserId: agentUserId, messageSeq: message.seq, mentions: [] });
    const summary = buildConversationPatchSummary({ message, previewText, mentions: [] });
    const streamEvent = { type: 'message.created' as const, conversationId, message, summary };
    const outboxSeq = await insertOutboxStreamEvent(db, {
      eventType: 'message.sent', conversationId, actorId: agentUserId, projectId,
      resource: { v: 1, type: 'message', id: message.id, provider: 'system.message', ...(projectId ? { projectId } : {}), label: previewText.slice(0, 80) },
      payload: { conversationId, senderKind: 'agent', agentSlug }, streamEvent,
    });
    return { message, summary, outboxSeq };
  });
  eventBus.publish({ type: 'message.created', conversationId, message: committed.message, summary: committed.summary }, committed.outboxSeq);
  return committed.message;
}

export async function maybeTriggerConversationAgent(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
  aiClient?: AiInternalClient;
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
    triggerMessage.body.trimStart().toLowerCase().startsWith('/ai');
  if (!hasAgentMentionCandidate) return;

  const aiClient = buildMessageAiClient(config, params.aiClient);
  const knownAgents = await listAvailableMessageAgents({ config, aiClient: aiClient ?? undefined });
  const trigger = extractAgentTrigger(triggerMessage.body, conv.direct_pair_key, {
    mentions: triggerMessage.mentions,
    segments: triggerMessage.segments,
    knownAgents,
  });
  if (!trigger) return;

  const agentSlug = trigger.agentSlug;
  const agentUserId = deriveAgentUserId(agentSlug);
  const matchedAgent = knownAgents.find((a) => normalizeAgentSlug(a.slug) === agentSlug);
  const agentDisplayName =
    matchedAgent?.name ||
    trigger.agentLabel ||
    resolveAgentDisplayName(agentSlug, knownAgents);
  const replyMessageId = randomUUID();

  if (!aiClient) {
    await persistAgentReply({
      pool, eventBus, conversationId, projectId: conv.project_id, messageId: replyMessageId,
      agentUserId, agentDisplayName,
      body: '当前环境尚未连接 AI 中心服务，请在 AI 中心完成模型与策略配置后再发起智能体对话。',
      replyToMessageId: triggerMessage.id, card: buildDisabledAgentCard('AI 中心内部网关未连接'),
      agentSlug, status: 'failed',
    });
    return;
  }

  const streamHandle = registerActiveAgentStream(conversationId, replyMessageId);
  const streamController = streamHandle.controller;
  const thinkingStartedAt = Date.now();
  let progress: {
    streamedText: string;
    streamedReasoning: string;
    thinkingSeconds?: number;
    resolvedModel?: string;
  } = { streamedText: '', streamedReasoning: '' };

  eventBus.publishEphemeral({
    type: 'agent.status', conversationId, agentId: agentUserId, agentDisplayName,
    phase: 'thinking', detail: `${agentDisplayName} 正在思考…`,
  });

  let capturedAudienceSnapshot: {
    snapshotMemberIds: string[];
    effectiveMinSeq: number;
  } | null = null;

  try {
    const execCtx = await buildConversationAgentExecutionContext({
      pool,
      conversationId,
      conversationKind: conv.kind ?? 'group',
      conversationTitle: conv.title ?? '',
      projectId: conv.project_id,
      isDirectAgentChat,
      visibleFromSeq,
      triggerMessage,
      extractedPrompt: trigger.prompt,
      explicitActiveContext,
    });
    capturedAudienceSnapshot = {
      snapshotMemberIds: execCtx.snapshotMemberIds,
      effectiveMinSeq: execCtx.effectiveMinSeq,
    };

    if (execCtx.audienceInvalidatedBeforeStart) {
      await persistAgentReply({
        pool,
        eventBus,
        conversationId,
        projectId: conv.project_id,
        messageId: replyMessageId,
        agentUserId,
        agentDisplayName,
        body: '会话成员在提问后发生变更，触发消息已不在全体成员共享可见窗口内，请重新提问。',
        replyToMessageId: triggerMessage.id,
        agentSlug,
        extraMetadata: { audienceChangedAborted: true },
      });
      return;
    }

    const completed = await runStreamingAgentTurn({
      aiClient,
      eventBus,
      conversationId,
      replyMessageId,
      approxSeq: triggerMessage.seq + 1,
      agentSlug,
      agentUserId,
      agentDisplayName,
      actorUserId,
      actorLogin,
      platformBusinessSessionId: params.platformBusinessSessionId,
      triggerMessageId: triggerMessage.id,
      chatMessages: execCtx.chatMessages,
      activeContext: execCtx.activeContext,
      audienceScope: execCtx.audienceScope,
      isDirectAgentChat,
      signal: streamController.signal,
      onProgress: (next) => {
        progress = next;
      },
    });

    if (
      !isDirectAgentChat &&
      (await hasSharedConversationAudienceChanged({
        pool,
        conversationId,
        snapshotMemberIds: execCtx.snapshotMemberIds,
        effectiveMinSeq: execCtx.effectiveMinSeq,
      }))
    ) {
      await persistAgentReply({
        pool,
        eventBus,
        conversationId,
        projectId: conv.project_id,
        messageId: replyMessageId,
        agentUserId,
        agentDisplayName,
        body: '会话成员在智能体生成期间发生变更，为保障新入群成员的历史消息与项目文件可见范围边界，本轮回复未发送，请重新提问。',
        replyToMessageId: triggerMessage.id,
        agentSlug,
        extraMetadata: { audienceChangedAborted: true },
      });
      return;
    }

    await persistAgentReply({
      pool, eventBus, conversationId, projectId: conv.project_id, messageId: replyMessageId,
      agentUserId, agentDisplayName, body: completed.body, replyToMessageId: triggerMessage.id,
      card: completed.card, agentSlug, extraMetadata: completed.extraMetadata,
    });
  } catch (error) {
    if (streamController.signal.aborted) {
      if (
        !isDirectAgentChat &&
        capturedAudienceSnapshot &&
        (await hasSharedConversationAudienceChanged({
          pool,
          conversationId,
          snapshotMemberIds: capturedAudienceSnapshot.snapshotMemberIds,
          effectiveMinSeq: capturedAudienceSnapshot.effectiveMinSeq,
        }).catch(() => true))
      ) {
        await persistAgentReply({
          pool,
          eventBus,
          conversationId,
          projectId: conv.project_id,
          messageId: replyMessageId,
          agentUserId,
          agentDisplayName,
          body: '会话成员在智能体生成期间发生变更，已中止发送部分生成内容，请重新提问。',
          replyToMessageId: triggerMessage.id,
          agentSlug,
          extraMetadata: {
            audienceChangedAborted: true,
            ...(streamHandle.isStoppedByUser() ? { stoppedByUser: true } : {}),
          },
        });
        return;
      }
      const thinkingSec =
        progress.streamedReasoning && progress.thinkingSeconds === undefined
          ? Math.max(1, Math.ceil((Date.now() - thinkingStartedAt) / 1000))
          : progress.thinkingSeconds;
      await persistAgentReply({
        pool, eventBus, conversationId, projectId: conv.project_id, messageId: replyMessageId,
        agentUserId, agentDisplayName, body: progress.streamedText.trim() || '（已停止生成）',
        replyToMessageId: triggerMessage.id, agentSlug,
        extraMetadata: {
          ...(progress.resolvedModel ? { model: progress.resolvedModel } : {}),
          ...(progress.streamedReasoning ? { reasoningContent: progress.streamedReasoning.slice(0, 16_000) } : {}),
          ...(thinkingSec !== undefined ? { thinkingSeconds: thinkingSec } : {}),
          ...(streamHandle.isStoppedByUser() ? { stoppedByUser: true } : {}),
        },
      });
      return;
    }

    const isPolicyOff =
      error instanceof AiInternalClientError &&
      (error.code === 'AI_APP_DISABLED' || error.code === 'AI_NOT_CONFIGURED');
    const isAgentDisabled =
      error instanceof AiInternalClientError &&
      (error.code === 'AI_AGENT_DISABLED' ||
        error.code === 'AI_AGENT_FORBIDDEN' ||
        error.code === 'AI_AGENT_NOT_FOUND');
    const isQuota = error instanceof AiInternalClientError && error.code === 'AI_BUDGET_EXHAUSTED';
    const fallbackBody = isPolicyOff
      ? '即时通讯（system.message）当前尚未在 AI 中心开启调用授权，或尚未配置模型密钥。管理员可在 AI 中心「应用授权与配额」中一键开启。'
      : isAgentDisabled
        ? `智能体「${agentDisplayName}」当前已在 AI 中心停用或未开启即时通讯权限，请联系管理员启用后再试。`
        : isQuota
          ? '即时通讯今日 AI 配额已达上限，请前往 AI 中心查看或调整应用配额。'
          : `智能体暂时无法响应：${error instanceof Error ? error.message : '服务不可用'}`;

    await persistAgentReply({
      pool, eventBus, conversationId, projectId: conv.project_id, messageId: replyMessageId,
      agentUserId, agentDisplayName, body: fallbackBody, replyToMessageId: triggerMessage.id,
      card: isPolicyOff || isAgentDisabled || isQuota ? buildDisabledAgentCard(fallbackBody) : null,
      agentSlug, status: isPolicyOff || isAgentDisabled || isQuota ? 'complete' : 'failed',
    });
  } finally {
    const hasRemainingStreams = clearActiveAgentStream(conversationId, replyMessageId);
    if (!hasRemainingStreams) {
      eventBus.publishEphemeral({
        type: 'agent.status', conversationId, agentId: agentUserId, agentDisplayName, phase: 'idle',
      });
    }
  }
}

export async function executeMessageAgentCallback(params: {
  pool: Pool;
  config: MessageApiConfig;
  eventBus: MessageEventBus;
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
  const { pool, config, eventBus, conversationId, messageId, actorUserId, planToken, fetchImpl } = params;

  const memberCheck = await pool.query(
    `SELECT 1 FROM msg_conversation_members WHERE conversation_id = $1 AND user_id = $2`,
    [conversationId, actorUserId]
  );
  if (memberCheck.rows.length === 0) {
    return { ok: false, statusCode: 403, code: 'FORBIDDEN', message: '无权访问该会话' };
  }

  const msgRes = await pool.query<MessageRow>(
    `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2`,
    [messageId, conversationId]
  );
  const existingRow = msgRes.rows[0];
  if (!existingRow || existingRow.recalled_at) {
    return { ok: false, statusCode: 404, code: 'MESSAGE_NOT_FOUND', message: '目标智能体消息不存在' };
  }
  const existingMsg = mapMessageRow(existingRow);
  const targetErr = validateAgentCallbackTarget({
    card: existingMsg.card, metadata: existingMsg.metadata, actorUserId, planToken,
  });
  if (targetErr) return targetErr;

  const lockKey = `${messageId}:${planToken}`;
  if (inflightPlanCommits.has(lockKey)) {
    return { ok: false, statusCode: 409, code: 'PLAN_COMMIT_IN_PROGRESS', message: '该变更方案正在执行中，请稍候' };
  }

  inflightPlanCommits.add(lockKey);
  try {
    const convRes = await pool.query<{ project_id: string | null }>(
      `SELECT project_id FROM msg_conversations WHERE id = $1`,
      [conversationId]
    );
    const projectId = convRes.rows[0]?.project_id ?? null;

    const persistMergedCallbackState = async (
      buildMerged: (freshMsg: MessageItem) => {
        card: MessageCard | null;
        metadata: Record<string, unknown>;
      },
      fallbackLabel: string,
      payloadFlag: Record<string, boolean>
    ): Promise<MessageItem> => {
      const updated = await runInTransaction(pool, async (db) => {
        const freshRes = await db.query<MessageRow>(
          `SELECT * FROM msg_messages WHERE id = $1 AND conversation_id = $2 FOR UPDATE`,
          [messageId, conversationId]
        );
        const merged = buildMerged(mapMessageRow(freshRes.rows[0] ?? existingRow));
        const upd = await db.query<MessageRow>(
          `UPDATE msg_messages SET card = $3::jsonb, metadata = $4::jsonb
           WHERE id = $1 AND conversation_id = $2 RETURNING *`,
          [messageId, conversationId, merged.card ? JSON.stringify(merged.card) : null, JSON.stringify(merged.metadata)]
        );
        const message = mapMessageRow(upd.rows[0]!);
        const previewText = message.body.replace(/\s+/g, ' ').trim().slice(0, 140) || fallbackLabel;
        const summary = buildConversationPatchSummary({ message, previewText, mentions: [] });
        const outboxSeq = await insertOutboxStreamEvent(db, {
          eventType: 'message.edited',
          conversationId,
          actorId: actorUserId,
          projectId,
          resource: {
            v: 1, type: 'message', id: message.id, provider: 'system.message',
            ...(projectId ? { projectId } : {}), label: previewText.slice(0, 80),
          },
          payload: { conversationId, messageId, ...payloadFlag },
          streamEvent: { type: 'message.updated', conversationId, message, summary },
        });
        return { message, summary, outboxSeq };
      });
      eventBus.publish(
        { type: 'message.updated', conversationId, message: updated.message, summary: updated.summary },
        updated.outboxSeq
      );
      return updated.message;
    };

    const brokerRes = await commitPlanViaPlatformBroker({
      config,
      actorUserId,
      planToken,
      platformBusinessSessionId: params.platformBusinessSessionId,
      fetchImpl,
    });
    if (!brokerRes.ok) {
      if (brokerRes.code !== 'PLAN_ALREADY_COMMITTED' && brokerRes.code !== 'PLAN_COMMIT_IN_PROGRESS') {
        const failStatus = brokerRes.statusCode >= 500 ? 'unverified' : 'failed';
        await persistMergedCallbackState(
          (freshMsg) =>
            mergeFailedPlanIntoMessage({
              currentCard: freshMsg.card,
              currentMetadata: freshMsg.metadata ?? {},
              planToken,
              status: failStatus,
              summary: brokerRes.message,
            }),
          '[智能体执行失败]',
          { agentCallbackFailed: true }
        ).catch(() => {});
      }
      return brokerRes;
    }

    const updatedItem = await persistMergedCallbackState(
      (freshMsg) =>
        mergeCommittedPlanIntoMessage({
          currentCard: freshMsg.card,
          currentMetadata: freshMsg.metadata ?? {},
          planToken,
          commitResult: brokerRes.data,
        }),
      '[智能体已执行]',
      { agentCallbackCommitted: true }
    );
    return { ok: true, item: updatedItem, commit: brokerRes.data };
  } finally {
    inflightPlanCommits.delete(lockKey);
  }
}
