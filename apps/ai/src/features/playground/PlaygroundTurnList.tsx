import type {
  AiAgentSummary,
  AiAgentToolStep,
  AiClientAction,
  AiPlaygroundMessage,
  AiToolRichOutput,
  FileRef,
} from '@swhi/system-contracts';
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
  AiToolOutputCard,
  Button,
  Spinner,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FolderOpen,
  RotateCcw,
  ShieldAlert,
  Sparkles,
} from '@swhi/system-ui/icons';

export interface LivePlaygroundTurn {
  threadId: string;
  userPrompt: string;
  reasoningText: string;
  contentText: string;
  steps: AiAgentToolStep[];
  outputs: AiToolRichOutput[];
  clientActions: AiClientAction[];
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
  committingPlanToken?: string | null;
  onCopy: (id: string, text: string) => void;
  onSubmitPrompt: (prompt: string) => void;
  onPreviewFile?: (ref: FileRef) => void;
  onRevealFile?: (ref: FileRef) => void;
  onOpenDirectory?: (locationId: string, folderId?: string | null) => void;
  onOpenApp?: (appId: string, route?: string) => void;
  onRunClientAction?: (action: AiClientAction) => void;
  onConfirmPlan?: (messageId: string, planToken: string) => void;
}

function StepChips({ steps }: { steps: readonly AiAgentToolStep[] }) {
  if (steps.length === 0) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {steps.map((step) => (
        <span
          key={step.callId}
          className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-muted/45 px-2.5 py-0.5 text-caption text-muted-foreground"
        >
          {step.status === 'running' ? (
            <Spinner className="size-3 text-primary" aria-hidden="true" />
          ) : step.status === 'error' ? (
            <AlertCircle className="size-3 text-destructive" aria-hidden="true" />
          ) : step.status === 'awaiting_confirmation' ? (
            <ShieldAlert className="size-3 text-primary" aria-hidden="true" />
          ) : (
            <Check className="size-3 text-primary" aria-hidden="true" />
          )}
          <span>
            {step.appName} · {step.title}
          </span>
        </span>
      ))}
    </div>
  );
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
  committingPlanToken,
  onCopy,
  onSubmitPrompt,
  onPreviewFile,
  onRevealFile,
  onOpenDirectory,
  onOpenApp,
  onRunClientAction,
  onConfirmPlan,
}: PlaygroundTurnListProps) {
  if (messages.length === 0 && !isLiveOnActive) {
    const deliverables = activeAgentMeta?.deliverables ?? [];
    const starters =
      activeAgentMeta && activeAgentMeta.starters && activeAgentMeta.starters.length > 0
        ? activeAgentMeta.starters.map((s) => s.prompt)
        : starterPrompts;

    return (
      <AiConversationEmptyState
        icon={<Sparkles className="size-6" aria-hidden="true" />}
        title={activeAgentMeta ? `${activeAgentMeta.name} · 个人工作台` : '个人 AI 工作台'}
        description={
          configured
            ? activeAgentMeta?.description ||
              '结合当前窗口上下文、文件空间与生产管理系统数据执行连续查询、校审与方案编排。'
            : '当前尚未启用模型服务，请联系管理员在「平台治理 · 模型连接」完成配置。'
        }
      >
        {deliverables.length > 0 ? (
          <div className="mx-auto mb-3 flex max-w-xl flex-wrap items-center justify-center gap-1.5">
            {deliverables.map((item) => (
              <span
                key={item}
                className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-card px-2.5 py-1 text-caption text-foreground"
              >
                <CheckCircle2 className="size-3 text-primary" aria-hidden="true" />
                <span>{item}</span>
              </span>
            ))}
          </div>
        ) : null}
        {configured ? (
          <AiSuggestions>
            {starters.map((prompt) => (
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
        const committedSet = new Set(m.committedPlanTokens ?? []);

        return (
          <AiMessage key={m.id} from="assistant">
            <AiAssistantAvatar />
            <AiMessageContent from="assistant">
              <AiMessageHeader name={activeAgentMeta?.name ?? 'SWHI 智能助手'} />
              <StepChips steps={m.steps ?? []} />
              {m.reasoningContent ? (
                <AiReasoning isStreaming={false} defaultOpen={false}>
                  <AiReasoningTrigger label="查看思考与规划过程" />
                  <AiReasoningContent>{m.reasoningContent}</AiReasoningContent>
                </AiReasoning>
              ) : null}
              <AiMarkdownResponse content={m.content} />

              {m.budgetTruncated ? (
                <div className="rounded-lg border border-warning/30 bg-warning/10 px-3 py-2 text-caption text-foreground">
                  已达单次任务预算上限，以上基于已完成工具结果直接汇总，未发起额外模型请求。
                </div>
              ) : null}

              {m.clientActions && m.clientActions.length > 0 && onRunClientAction ? (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  {m.clientActions.map((act, actIdx) => (
                    <Button
                      key={`${act.type}-${actIdx}`}
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => onRunClientAction(act)}
                    >
                      {act.type === 'files.preview' ? (
                        <Eye className="mr-1 size-3.5" aria-hidden="true" />
                      ) : (
                        <FolderOpen className="mr-1 size-3.5" aria-hidden="true" />
                      )}
                      {act.title ||
                        (act.type === 'files.preview'
                          ? '打开文件预览'
                          : act.type === 'files.reveal' || act.type === 'files.open_directory'
                            ? '前往所在目录'
                            : '打开目标页面')}
                    </Button>
                  ))}
                </div>
              ) : null}

              {m.outputs && m.outputs.length > 0 ? (
                <div className="space-y-2.5 pt-1">
                  {m.outputs.map((output, outIdx) => (
                    <AiToolOutputCard
                      key={`${output.renderer}-${outIdx}`}
                      output={output}
                      onPreviewFile={onPreviewFile}
                      onRevealFile={onRevealFile}
                      onOpenDirectory={onOpenDirectory}
                      onOpenApp={onOpenApp}
                      onConfirmPlan={
                        onConfirmPlan ? (token) => onConfirmPlan(m.id, token) : undefined
                      }
                      committingPlanToken={committingPlanToken}
                      committedPlanTokens={committedSet}
                      planStates={m.planStates}
                    />
                  ))}
                </div>
              ) : null}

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
                    label="重新执行"
                    onClick={() => onSubmitPrompt(prevUser.content)}
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                  </AiMessageAction>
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
              <AiMessageHeader name={activeAgentMeta?.name ?? 'SWHI 智能助手'}>
                <AiShimmer className="text-caption">正在执行任务…</AiShimmer>
              </AiMessageHeader>
              <StepChips steps={liveTurn.steps} />
              {liveTurn.reasoningText || (!liveTurn.contentText && liveTurn.steps.length === 0) ? (
                <AiReasoning
                  isStreaming={!liveTurn.contentText}
                  durationSeconds={liveTurn.thinkingSeconds}
                  defaultOpen={true}
                >
                  <AiReasoningTrigger />
                  <AiReasoningContent>
                    {liveTurn.reasoningText || '正在结合工作区上下文规划执行步骤…'}
                  </AiReasoningContent>
                </AiReasoning>
              ) : null}
              {liveTurn.contentText ? (
                <AiMarkdownResponse content={liveTurn.contentText} isStreaming={true} />
              ) : null}
              {liveTurn.outputs.length > 0 ? (
                <div className="space-y-2.5 pt-1">
                  {liveTurn.outputs.map((output, outIdx) => (
                    <AiToolOutputCard
                      key={`live-${output.renderer}-${outIdx}`}
                      output={output}
                      onPreviewFile={onPreviewFile}
                      onRevealFile={onRevealFile}
                      onOpenDirectory={onOpenDirectory}
                      onOpenApp={onOpenApp}
                    />
                  ))}
                </div>
              ) : null}
            </AiMessageContent>
          </AiMessage>
        </>
      ) : null}
    </>
  );
}
