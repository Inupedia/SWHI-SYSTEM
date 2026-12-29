import { randomUUID } from 'node:crypto';
import {
  AiInternalClientError,
  type AiInternalClient,
} from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAgentSummary,
  MessageItem,
} from '@swhi/system-contracts';
import type { Pool } from 'pg';
import type { MessageEventBus } from '../events/bus.js';
import { buildDisabledAgentCard } from './agent-card-builders.js';
import {
  deriveAgentUserId,
  normalizeAgentSlug,
  resolveAgentDisplayName,
  type ExtractedAgentTrigger,
} from './agent-catalog-resolver.js';
import {
  buildConversationAgentExecutionContext,
  hasSharedConversationAudienceChanged,
} from './agent-context-builder.js';
import { persistAgentReply } from './agent-runtime.js';
import { clearActiveAgentStream, registerActiveAgentStream } from './agent-stream-registry.js';
import { runStreamingAgentTurn } from './agent-stream-runner.js';

export async function runSingleConversationAgentTurn(params: {
  pool: Pool;
  eventBus: MessageEventBus;
  aiClient: AiInternalClient | null;
  knownAgents: readonly AiAgentSummary[];
  conversationId: string;
  conversationKind: 'direct' | 'group' | 'project' | 'department';
  conversationTitle: string;
  projectId: string | null;
  isDirectAgentChat: boolean;
  visibleFromSeq: number;
  actorUserId: string;
  actorLogin: string;
  platformBusinessSessionId?: string;
  triggerMessage: MessageItem;
  trigger: ExtractedAgentTrigger;
  explicitActiveContext?: AiActiveWorkspaceContext | null;
}): Promise<void> {
  const {
    pool,
    eventBus,
    aiClient,
    knownAgents,
    conversationId,
    conversationKind,
    conversationTitle,
    projectId,
    isDirectAgentChat,
    visibleFromSeq,
    actorUserId,
    actorLogin,
    triggerMessage,
    trigger,
    explicitActiveContext,
  } = params;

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
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: replyMessageId,
      agentUserId,
      agentDisplayName,
      body: '当前环境尚未连接 AI 中心服务，请在 AI 中心完成模型与策略配置后再发起智能体对话。',
      replyToMessageId: triggerMessage.id,
      card: buildDisabledAgentCard('AI 中心内部网关未连接'),
      agentSlug,
      status: 'failed',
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
    type: 'agent.status',
    conversationId,
    agentId: agentUserId,
    agentDisplayName,
    phase: 'thinking',
    detail: `${agentDisplayName} 正在思考…`,
  });

  let capturedAudienceSnapshot: {
    snapshotMemberIds: string[];
    effectiveMinSeq: number;
  } | null = null;

  try {
    const execCtx = await buildConversationAgentExecutionContext({
      pool,
      conversationId,
      conversationKind,
      conversationTitle,
      projectId,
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
        projectId,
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
        projectId,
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
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: replyMessageId,
      agentUserId,
      agentDisplayName,
      body: completed.body,
      replyToMessageId: triggerMessage.id,
      card: completed.card,
      agentSlug,
      extraMetadata: completed.extraMetadata,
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
          projectId,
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
        pool,
        eventBus,
        conversationId,
        projectId,
        messageId: replyMessageId,
        agentUserId,
        agentDisplayName,
        body: progress.streamedText.trim() || '（已停止生成）',
        replyToMessageId: triggerMessage.id,
        agentSlug,
        extraMetadata: {
          ...(progress.resolvedModel ? { model: progress.resolvedModel } : {}),
          ...(progress.streamedReasoning
            ? { reasoningContent: progress.streamedReasoning.slice(0, 16_000) }
            : {}),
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
      pool,
      eventBus,
      conversationId,
      projectId,
      messageId: replyMessageId,
      agentUserId,
      agentDisplayName,
      body: fallbackBody,
      replyToMessageId: triggerMessage.id,
      card: isPolicyOff || isAgentDisabled || isQuota ? buildDisabledAgentCard(fallbackBody) : null,
      agentSlug,
      status: isPolicyOff || isAgentDisabled || isQuota ? 'complete' : 'failed',
    });
  } finally {
    const hasRemainingStreams = clearActiveAgentStream(conversationId, replyMessageId);
    if (!hasRemainingStreams) {
      eventBus.publishEphemeral({
        type: 'agent.status',
        conversationId,
        agentId: agentUserId,
        agentDisplayName,
        phase: 'idle',
      });
    }
  }
}
