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
  ToneBadge,
  type AiPromptStreamStatus,
} from '@swhi/system-ui';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Copy,
  Eye,
  FileText,
  FolderOpen,
  MessageSquareShare,
  RotateCcw,
  Settings,
  ShieldAlert,
  Sparkles,
} from '@swhi/system-ui/icons';
import { splitUserPromptAttachments } from '../shared/ai-labels';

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
  isAdmin?: boolean;
  canOpenApps?: boolean;
  messages: readonly AiPlaygroundMessage[];
  activeAgentMeta?: AiAgentSummary;
  starterPrompts: readonly string[];
  streamStatus: AiPromptStreamStatus;
  liveTurn: LivePlaygroundTurn | null;
  isLiveOnActive: boolean;
  copiedId: string | null;
  committingPlanToken?: string | null;
  onCopy: (id: string, text: string) => void;
  onShareToMessage?: (text: string) => void;
  onOpenModelSettings?: () => void;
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

function UserBubbleBody({
  rawContent,
  onPreviewFile,
}: {
  rawContent: string;
  onPreviewFile?: (ref: FileRef) => void;
}) {
  const { cleanText, attachments } = splitUserPromptAttachments(rawContent);
  return (
    <div className="space-y-2">
      <div className="whitespace-pre-wrap">{cleanText}</div>
      {attachments.length > 0 ? (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          {attachments.map((att) => {
            const ref: FileRef = att.versionId
              ? { v: 1, resourceId: att.resourceId, revision: { mode: 'pinned', versionId: att.versionId } }
              : { v: 1, resourceId: att.resourceId, revision: { mode: 'latest' } };
            const label = `文件 ${att.resourceId.slice(0, 8)} · ${att.versionId ? '锁定版本' : '最新版本'}`;
            return onPreviewFile ? (
              <button
                key={`${att.resourceId}:${att.versionId ?? 'latest'}`}
                type="button"
                data-ui-surface="custom-trigger"
                onClick={() => onPreviewFile(ref)}
                className="inline-flex items-center gap-1 rounded-md border border-current/20 bg-background/15 px-2 py-0.5 text-caption transition-colors hover:bg-background/25"
              >
                <FileText className="size-3 shrink-0" aria-hidden="true" />
                <span className="tabular">{label}</span>
              </button>
            ) : (
              <span
                key={`${att.resourceId}:${att.versionId ?? 'latest'}`}
                className="inline-flex items-center gap-1 rounded-md border border-current/20 bg-background/15 px-2 py-0.5 text-caption"
              >
                <FileText className="size-3 shrink-0" aria-hidden="true" />
                <span className="tabular">{label}</span>
              </span>
            );
          })}
        </div>
      ) : null}
    </div>
  );
}

export function PlaygroundTurnList({
  configured,
  isAdmin = false,
  canOpenApps = false,
  messages,
  activeAgentMeta,
  starterPrompts,
  streamStatus,
  liveTurn,
  isLiveOnActive,
  copiedId,
  committingPlanToken,
  onCopy,
  onShareToMessage,
  onOpenModelSettings,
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
        title={activeAgentMeta ? activeAgentMeta.name : '个人 AI 工作台'}
        description={
          configured
            ? activeAgentMeta?.description ||
              '自动关联活动业务窗口，或直接从文件中心选取工程资料执行查询、校审与方案起草。'
            : '企业 AI 模型服务尚未连接，配置完成后即可开始任务。'
        }
      >
        {deliverables.length > 0 ? (
          <div className="mx-auto mb-2 flex max-w-xl flex-wrap items-center justify-center gap-1.5">
            {deliverables.map((item) => (
              <ToneBadge key={item} tone="neutral">
                <CheckCircle2 className="size-3 text-primary" aria-hidden="true" />
                <span>{item}</span>
              </ToneBadge>
            ))}
          </div>
        ) : null}
        {configured ? (
          <AiSuggestions>
            {starters.map((prompt) => (
              <AiSuggestion key={prompt} suggestion={prompt} onSelect={onSubmitPrompt} />
            ))}
          </AiSuggestions>
        ) : isAdmin && onOpenModelSettings ? (
          <Button size="sm" onClick={onOpenModelSettings}>
            <Settings className="size-4" aria-hidden="true" />
            前往配置模型连接
          </Button>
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
              <AiMessageContent from="user">
                <UserBubbleBody rawContent={m.content} onPreviewFile={onPreviewFile} />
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
                {onShareToMessage && m.content.trim() ? (
                  <AiMessageAction
                    label={canOpenApps ? '分享到即时通讯' : '复制为分享摘要'}
                    onClick={() => onShareToMessage(m.content)}
                  >
                    <MessageSquareShare className="size-3.5" aria-hidden="true" />
                  </AiMessageAction>
                ) : null}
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
            <AiMessageContent from="user">
              <UserBubbleBody rawContent={liveTurn.userPrompt} onPreviewFile={onPreviewFile} />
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
