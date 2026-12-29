import type { AiInternalClient } from '@swhi/service-kit';
import type {
  AiActiveWorkspaceContext,
  AiAudienceScope,
  AiChatMessage,
  MessageCard,
} from '@swhi/system-contracts';
import type { MessageEventBus } from '../events/bus.js';
import { buildAgentTurnPresentation } from './agent-card-builders.js';

export interface RunStreamingAgentTurnParams {
  aiClient: AiInternalClient;
  eventBus: MessageEventBus;
  conversationId: string;
  replyMessageId: string;
  approxSeq: number;
  agentSlug: string;
  agentUserId: string;
  agentDisplayName: string;
  actorUserId: string;
  actorLogin: string;
  platformBusinessSessionId?: string;
  triggerMessageId: string;
  chatMessages: AiChatMessage[];
  activeContext?: AiActiveWorkspaceContext | null;
  audienceScope?: AiAudienceScope;
  isDirectAgentChat: boolean;
  signal: AbortSignal;
  onProgress: (state: {
    streamedText: string;
    streamedReasoning: string;
    thinkingSeconds?: number;
    resolvedModel?: string;
  }) => void;
}

export interface RunStreamingAgentTurnResult {
  body: string;
  card: MessageCard | null;
  extraMetadata: Record<string, unknown>;
}

export async function runStreamingAgentTurn(
  params: RunStreamingAgentTurnParams
): Promise<RunStreamingAgentTurnResult> {
  const {
    aiClient,
    eventBus,
    conversationId,
    replyMessageId,
    approxSeq,
    agentSlug,
    agentUserId,
    agentDisplayName,
    actorUserId,
    actorLogin,
    triggerMessageId,
    chatMessages,
    activeContext,
    audienceScope,
    isDirectAgentChat,
    signal,
    onProgress,
  } = params;

  let streamedText = '';
  let streamedReasoning = '';
  const thinkingStartedAt = Date.now();
  let thinkingSeconds: number | undefined;
  let emittedResponding = false;
  let resolvedModel: string | undefined;

  const syncProgress = () => {
    onProgress({ streamedText, streamedReasoning, thinkingSeconds, resolvedModel });
  };

  const handleReasoningDelta = (delta: string) => {
    if (!delta) return;
    streamedReasoning += delta;
    syncProgress();
    if (!isDirectAgentChat) return;
    eventBus.publishEphemeral({
      type: 'message.delta',
      conversationId,
      messageId: replyMessageId,
      seq: approxSeq,
      deltaText: '',
      reasoningDelta: delta,
      senderUserId: agentUserId,
      senderDisplayName: agentDisplayName,
      agentSlug,
      status: 'streaming',
    });
  };

  const handleTextDelta = (delta: string) => {
    if (!delta) return;
    if (!emittedResponding) {
      emittedResponding = true;
      if (streamedReasoning) {
        thinkingSeconds = Math.max(1, Math.ceil((Date.now() - thinkingStartedAt) / 1000));
      }
      eventBus.publishEphemeral({
        type: 'agent.status',
        conversationId,
        agentId: agentUserId,
        agentDisplayName,
        phase: 'responding',
        detail: `${agentDisplayName} 正在组织回复…`,
      });
    }
    streamedText += delta;
    syncProgress();
    if (!isDirectAgentChat) return;
    eventBus.publishEphemeral({
      type: 'message.delta',
      conversationId,
      messageId: replyMessageId,
      seq: approxSeq,
      deltaText: delta,
      senderUserId: agentUserId,
      senderDisplayName: agentDisplayName,
      agentSlug,
      status: 'streaming',
    });
  };

  const correlationId = `msg:${conversationId}:${triggerMessageId}`;
  const hasStreamAgent = typeof (aiClient as Partial<AiInternalClient>).streamAgent === 'function';

  if (hasStreamAgent) {
    const response = await aiClient.streamAgent(
      {
        role: 'chat',
        agentSlug,
        messages: chatMessages,
        ...(activeContext ? { activeContext } : {}),
        ...(audienceScope ? { audienceScope } : {}),
        actorUserId,
        actorLogin,
        maxSteps: 6,
        correlationId,
      },
      {
        signal,
        ...(params.platformBusinessSessionId
          ? { actorProof: { platformBusinessSessionId: params.platformBusinessSessionId } }
          : {}),
        onEvent: (ev) => {
          if (ev.type === 'reasoning.delta') {
            handleReasoningDelta(ev.delta);
          } else if (ev.type === 'text.delta') {
            handleTextDelta(ev.delta);
          } else if (ev.type === 'tool.start') {
            eventBus.publishEphemeral({
              type: 'agent.status',
              conversationId,
              agentId: agentUserId,
              agentDisplayName,
              phase: 'calling_tool',
              detail: `正在调用 ${ev.step.appName} · ${ev.step.title}…`,
            });
          } else if (ev.type === 'tool.result') {
            eventBus.publishEphemeral({
              type: 'agent.status',
              conversationId,
              agentId: agentUserId,
              agentDisplayName,
              phase: 'calling_tool',
              detail: `已完成 ${ev.step.title}`,
            });
          } else if (ev.type === 'done') {
            resolvedModel = ev.response.model;
            syncProgress();
          }
        },
      }
    );

    const finalReasoning = (response.reasoningContent || streamedReasoning).slice(0, 16_000);
    if (finalReasoning && thinkingSeconds === undefined) {
      thinkingSeconds = Math.max(1, Math.ceil((Date.now() - thinkingStartedAt) / 1000));
    }
    const presentation = buildAgentTurnPresentation({
      response,
      directAgentChat: isDirectAgentChat,
      actorUserId,
      finalReasoning: finalReasoning || undefined,
      thinkingSeconds,
    });
    return {
      body: response.content.trim() || '已完成分析，请查看下方卡片结果。',
      card: presentation.card,
      extraMetadata: presentation.extraMetadata,
    };
  }

  const response = await aiClient.stream(
    {
      role: 'chat',
      agentSlug,
      messages: chatMessages,
      actorUserId,
      actorLogin,
      correlationId,
    },
    {
      signal,
      onEvent: (ev) => {
        if (ev.type === 'reasoning.delta' && ev.delta) {
          handleReasoningDelta(ev.delta);
        } else if (ev.type === 'text.delta' && ev.delta) {
          handleTextDelta(ev.delta);
        } else if (ev.type === 'tool_call') {
          eventBus.publishEphemeral({
            type: 'agent.status',
            conversationId,
            agentId: agentUserId,
            agentDisplayName,
            phase: 'calling_tool',
            detail: `正在调用 ${ev.toolCall.name}…`,
          });
        } else if (ev.type === 'done') {
          resolvedModel = ev.response.model;
          syncProgress();
        }
      },
    }
  );

  const finalReasoning = (response.reasoningContent || streamedReasoning).slice(0, 16_000);
  if (finalReasoning && thinkingSeconds === undefined) {
    thinkingSeconds = Math.max(1, Math.ceil((Date.now() - thinkingStartedAt) / 1000));
  }
  return {
    body: response.content.trim() || '已完成分析，请查看结果。',
    card: null,
    extraMetadata: {
      ...(response.model ? { model: response.model } : {}),
      ...(finalReasoning ? { reasoningContent: finalReasoning } : {}),
      ...(thinkingSeconds !== undefined ? { thinkingSeconds } : {}),
      ...(response.usage?.totalTokens ? { totalTokens: response.usage.totalTokens } : {}),
    },
  };
}
