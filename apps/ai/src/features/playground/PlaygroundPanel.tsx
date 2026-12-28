import type {
  AiAgentSummary,
  SdkActiveBusinessContext,
} from '@swhi/system-contracts';
import type { WorkspaceClient } from '@swhi/system-sdk';
import {
  AiActiveContextPill,
  AiConversation,
  AiPromptInput,
  AiPromptInputFooter,
  AiPromptInputSubmit,
  AiPromptInputTextarea,
  AppPage,
  Button,
  ContentSurface,
  IconButton,
  PageHeader,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  ToneBadge,
} from '@swhi/system-ui';
import { Plus, Trash2 } from '@swhi/system-ui/icons';
import { PlaygroundTurnList } from './PlaygroundTurnList';
import { usePlaygroundController } from './usePlaygroundController';

export interface PlaygroundPanelProps {
  configured: boolean;
  agents: readonly AiAgentSummary[];
  isAdmin?: boolean;
  workspaceClient?: WorkspaceClient | null;
  sdkCapabilities?: readonly string[];
  activeBusinessContext?: SdkActiveBusinessContext | null;
  initialAgentSlug?: string | null;
  draftPrompt?: string;
  onDraftConsumed?: () => void;
  handoffTaskId?: string | null;
  onHandoffTaskConsumed?: () => void;
}

const DEFAULT_STARTERS: Record<string, readonly string[]> = {
  'swhi-assistant': [
    '汇总我当前的待办工作项与近期修改的项目文件',
    '帮我查找当前目录下最新的技术报告并概括核心结论',
    '起草一份跨专业设计协同例会纪要与行动项清单',
  ],
  'hydro-review-specialist': [
    '读取当前选中的技术报告正文，逐条核查章节完整性与依据引用',
    '检查当前文件的版本锁定状态、提资保留关系与上下游引用影响',
    '梳理水利水电初设阶段跨专业提资边界条件核查清单',
  ],
  'project-pmo-copilot': [
    '查看当前项目的阶段里程碑偏差、滞后专业接口与打回记录',
    '统计当前项目有效任务的真实完成率与待推进事项',
    '针对逾期或阻塞的节点起草项目群催办跟进卡片',
  ],
};

export function PlaygroundPanel({
  configured,
  agents,
  isAdmin = false,
  workspaceClient = null,
  sdkCapabilities = [],
  activeBusinessContext = null,
  initialAgentSlug,
  draftPrompt,
  onDraftConsumed,
  handoffTaskId,
  onHandoffTaskConsumed,
}: PlaygroundPanelProps) {
  const ctrl = usePlaygroundController({
    configured,
    agents,
    workspaceClient,
    sdkCapabilities,
    activeBusinessContext,
    initialAgentSlug,
    draftPrompt,
    onDraftConsumed,
    handoffTaskId,
    onHandoffTaskConsumed,
  });

  const starterPrompts =
    DEFAULT_STARTERS[ctrl.selectedAgent] ?? DEFAULT_STARTERS['swhi-assistant']!;

  return (
    <AppPage layout="viewport" width="full">
      <PageHeader
        size="compact"
        title="个人工作台"
        description="结合当前业务窗口上下文与专业工具链完成查询、校审与方案起草，支持多轮追问，仅本人可见。"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Select value={ctrl.selectedAgent} onValueChange={ctrl.handleSelectAgent}>
              <SelectTrigger className="w-52" aria-label="选择协同智能体">
                <SelectValue placeholder="选择智能体" />
              </SelectTrigger>
              <SelectContent>
                {ctrl.workbenchAgents.map((a) => (
                  <SelectItem key={a.slug} value={a.slug}>
                    {a.name}
                  </SelectItem>
                ))}
                {isAdmin ? (
                  <SelectItem value="__none__">通用助手（无预设角色）</SelectItem>
                ) : null}
              </SelectContent>
            </Select>

            <Button onClick={ctrl.handleCreateThread}>
              <Plus className="size-4" aria-hidden="true" />
              新建任务草稿
            </Button>
          </div>
        }
      />

      <ContentSurface
        variant="split"
        className="grid min-h-0 flex-1 grid-cols-1 lg:grid-cols-[252px_1fr]"
      >
        <ScrollArea className="border-b border-border/75 lg:border-r lg:border-b-0">
          <div className="space-y-1 p-2.5">
            {ctrl.activeThreadId === null ? (
              <div className="rounded-lg border border-primary/30 bg-primary/[0.06] px-2.5 py-2 text-left">
                <div className="truncate text-control font-medium text-foreground">
                  新任务草稿 · {ctrl.activeAgentMeta?.name ?? '通用助手'}
                </div>
                <div className="text-caption text-muted-foreground">发送首条指令后自动建档</div>
              </div>
            ) : null}
            {ctrl.threads.length === 0 ? (
              <p className="p-3 text-caption text-muted-foreground">暂无历史工作台记录</p>
            ) : (
              ctrl.threads.map((t) => (
                <div
                  key={t.id}
                  className={`flex items-center justify-between gap-1 rounded-lg px-2.5 py-2 transition-colors ${
                    t.id === ctrl.activeThreadId
                      ? 'bg-accent text-accent-foreground'
                      : 'hover:bg-muted/60'
                  }`}
                >
                  <button
                    type="button"
                    data-ui-surface="custom-trigger"
                    className="min-w-0 flex-1 text-left"
                    onClick={() => ctrl.handleSelectThread(t.id)}
                  >
                    <div className="truncate text-control font-medium">{t.title}</div>
                    <div className="tabular text-caption text-muted-foreground">
                      {t.messageCount} 条记录
                    </div>
                  </button>
                  <IconButton
                    size="xs"
                    variant="ghost"
                    aria-label={`删除任务 ${t.title}`}
                    tooltip="删除任务记录"
                    onClick={() => void ctrl.handleDeleteThread(t.id)}
                  >
                    <Trash2 className="size-3.5" aria-hidden="true" />
                  </IconButton>
                </div>
              ))
            )}
          </div>
        </ScrollArea>

        <div className="flex min-h-0 flex-col bg-background">
          <AiConversation threadKey={ctrl.activeThreadId} className="min-h-0 flex-1">
            <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-4 py-5 sm:px-6">
              <PlaygroundTurnList
                configured={configured}
                messages={ctrl.messages}
                activeAgentMeta={ctrl.activeAgentMeta}
                starterPrompts={starterPrompts}
                streamStatus={ctrl.streamStatus}
                liveTurn={ctrl.liveTurn}
                isLiveOnActive={ctrl.isLiveOnActive}
                copiedId={ctrl.copiedId}
                committingPlanToken={ctrl.committingPlanToken}
                onCopy={ctrl.handleCopy}
                onSubmitPrompt={(val) => void ctrl.submitPrompt(val)}
                onPreviewFile={ctrl.handlePreviewFile}
                onRevealFile={ctrl.handleRevealFile}
                onOpenDirectory={ctrl.handleOpenDirectory}
                onOpenApp={ctrl.handleOpenApp}
                onRunClientAction={ctrl.handleRunClientAction}
                onConfirmPlan={(mid, token) => void ctrl.handleConfirmPlan(mid, token)}
              />
            </div>
          </AiConversation>

          <div className="border-t border-border/75 bg-background/95 px-4 py-3 sm:px-6">
            <div className="mx-auto max-w-3xl space-y-2">
              {ctrl.visibleBusinessContext ? (
                <AiActiveContextPill
                  context={ctrl.visibleBusinessContext}
                  onDismiss={ctrl.dismissContext}
                />
              ) : null}
              <AiPromptInput onSubmit={() => void ctrl.submitPrompt()}>
                <AiPromptInputTextarea
                  data-testid="ai-playground-input"
                  value={ctrl.input}
                  onValueChange={ctrl.setInput}
                  onSubmit={() => void ctrl.submitPrompt()}
                  disabled={ctrl.streamStatus !== 'ready'}
                  placeholder="描述你要完成的查询、文档校审或项目协同任务…（Enter 发送，Shift + Enter 换行）"
                />
                <AiPromptInputFooter>
                  <div className="flex items-center gap-2 px-1 text-caption text-muted-foreground">
                    <ToneBadge tone="neutral">
                      {ctrl.activeAgentMeta?.name ?? 'SWHI 智能助手'}
                    </ToneBadge>
                    <span className="hidden sm:inline">私密工作台 · 仅本人可见</span>
                  </div>
                  <AiPromptInputSubmit
                    status={ctrl.streamStatus}
                    canSubmit={Boolean(ctrl.input.trim()) && configured}
                    onStop={ctrl.handleStop}
                  />
                </AiPromptInputFooter>
              </AiPromptInput>
            </div>
          </div>
        </div>
      </ContentSurface>
    </AppPage>
  );
}
