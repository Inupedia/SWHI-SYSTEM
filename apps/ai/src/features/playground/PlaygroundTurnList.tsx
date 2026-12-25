import type { AiAgentSummary, AiPlaygroundMessage } from '@swhi/system-contracts';
import {
  AiAssistantAvatar,
  AiConversationEmptyState,
  AiMarkdownResponse,
  AiMessage,
  AiMessageAction,
  AiMessageActions,
  AiMessageContent,
  AiMessageHeader,
  AiReasoning,
  AiReasoningContent,
  AiReasoningTrigger,
  AiShimmer,
  AiSuggestion,
  AiSuggestions,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import { Check, Copy, FlaskConical, RotateCcw } from '@swhi/system-ui/icons';

export interface LivePlaygroundTurn {
  threadId: string;
  userPrompt: string;
  reasoningText: string;
  contentText: string;
  startedAt: number;
  thinkingSeconds?: number;
}

export interface PlaygroundTurnListProps {
  configured: boolean;
  messages: readonly AiPlaygroundMessage[];
  activeAgentMeta?: AiAgentSummary;
  starterPrompts: readonly string[];
  streamStatus: AiPromptStreamStatus;
  liveTurn: LivePlaygroundTurn | null;
  isLiveOnActive: boolean;
  copiedId: string | null;
  onCopy: (id: string, text: string) => void;
  onSubmitPrompt: (prompt: string) => void;
}

export function PlaygroundTurnList({
  configured,
  messages,
  activeAgentMeta,
  starterPrompts,
  streamStatus,
  liveTurn,
  isLiveOnActive,
  copiedId,
  onCopy,
  onSubmitPrompt,
}: PlaygroundTurnListProps) {
  if (messages.length === 0 && !isLiveOnActive) {
    return (
      <AiConversationEmptyState
        icon={<FlaskConical className="size-6" aria-hidden="true" />}
        title={activeAgentMeta ? `${activeAgentMeta.name} · 调试沙盒` : '开始流式模型调试'}
        description={
          configured
            ? activeAgentMeta?.description ||
              '支持实时流式 Markdown、代码块复制与深度推理折叠展示。'
            : '当前尚未配置模型连接，请先由管理员在「模型连接」完成配置。'
        }
      >
        {configured ? (
          <AiSuggestions>
            {starterPrompts.map((prompt) => (
              <AiSuggestion key={prompt} suggestion={prompt} onSelect={onSubmitPrompt} />
            ))}
          </AiSuggestions>
        ) : null}
      </AiConversationEmptyState>
    );
  }

  return (
    <>
      {messages.map((m, idx) => {
        if (m.sender === 'user') {
          return (
            <AiMessage key={m.id} from="user">
              <AiMessageContent from="user" className="whitespace-pre-wrap">
                {m.content}
              </AiMessageContent>
            </AiMessage>
          );
        }
        const prevUser =
          idx > 0 && messages[idx - 1]?.sender === 'user' ? messages[idx - 1] : null;
        return (
          <AiMessage key={m.id} from="assistant">
            <AiAssistantAvatar />
            <AiMessageContent from="assistant">
              <AiMessageHeader
                name={activeAgentMeta?.name ?? '模型输出'}
                badge={m.model ?? 'Assistant'}
              />
              {m.reasoningContent ? (
                <AiReasoning isStreaming={false} defaultOpen={false}>
                  <AiReasoningTrigger label="查看深度思考过程" />
                  <AiReasoningContent>{m.reasoningContent}</AiReasoningContent>
                </AiReasoning>
              ) : null}
              <AiMarkdownResponse content={m.content} />
              <AiMessageActions>
                <AiMessageAction
                  label={copiedId === m.id ? '已复制' : '复制回复'}
                  onClick={() => onCopy(m.id, m.content)}
                >
                  {copiedId === m.id ? (
                    <Check className="size-3.5 text-primary" aria-hidden="true" />
                  ) : (
                    <Copy className="size-3.5" aria-hidden="true" />
                  )}
                </AiMessageAction>
                {prevUser && streamStatus === 'ready' ? (
                  <AiMessageAction
                    label="重新生成"
                    onClick={() => onSubmitPrompt(prevUser.content)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </AiMessageAction>
                ) : null}
                {m.totalTokens > 0 ? (
                  <span className="ml-1.5 text-caption text-muted-foreground tabular">
                    {m.totalTokens.toLocaleString()} Tokens
                  </span>
                ) : null}
              </AiMessageActions>
            </AiMessageContent>
          </AiMessage>
        );
      })}

      {isLiveOnActive && liveTurn ? (
        <>
          <AiMessage from="user">
            <AiMessageContent from="user" className="whitespace-pre-wrap">
              {liveTurn.userPrompt}
            </AiMessageContent>
          </AiMessage>
          <AiMessage from="assistant">
            <AiAssistantAvatar streaming />
            <AiMessageContent from="assistant">
              <AiMessageHeader name={activeAgentMeta?.name ?? '模型输出'}>
                <AiShimmer className="text-caption">流式生成中…</AiShimmer>
              </AiMessageHeader>
              {liveTurn.reasoningText || !liveTurn.contentText ? (
                <AiReasoning
                  isStreaming={!liveTurn.contentText}
                  durationSeconds={liveTurn.thinkingSeconds}
                  defaultOpen={true}
                >
                  <AiReasoningTrigger />
                  <AiReasoningContent>
                    {liveTurn.reasoningText || '正在建立连接并组织推理步骤…'}
                  </AiReasoningContent>
                </AiReasoning>
              ) : null}
              {liveTurn.contentText ? (
                <AiMarkdownResponse content={liveTurn.contentText} isStreaming={true} />
              ) : null}
            </AiMessageContent>
          </AiMessage>
        </>
      ) : null}
    </>
  );
}
