import {
  AiActiveContextPill,
  AiConversation,
  AiPromptInput,
  AiPromptInputFooter,
  AiPromptInputSubmit,
  AiPromptInputTextarea,
  Button,
  ControlSizeProvider,
  IconButton,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Spinner,
} from '@swhi/system-ui';
import { Bot, Eye, FileText, Paperclip, X } from '@swhi/system-ui/icons';
import { PlaygroundTurnList } from './PlaygroundTurnList';
import type { PlaygroundController } from './usePlaygroundController';

export interface PlaygroundPanelProps {
  configured: boolean;
  isAdmin?: boolean;
  controller: PlaygroundController;
  onOpenModelSettings?: () => void;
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
  isAdmin = false,
  controller: ctrl,
  onOpenModelSettings,
}: PlaygroundPanelProps) {
  const starterPrompts =
    DEFAULT_STARTERS[ctrl.selectedAgent] ?? DEFAULT_STARTERS['swhi-assistant']!;
  const canSend =
    (Boolean(ctrl.input.trim()) || ctrl.attachedFiles.length > 0) && configured;

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <AiConversation threadKey={ctrl.activeThreadId} className="min-h-0 flex-1">
        <div className="mx-auto flex min-h-full w-full max-w-3xl flex-col gap-5 px-4 py-5 @2xl/ai-stage:px-6">
          <PlaygroundTurnList
            configured={configured}
            isAdmin={isAdmin}
            canOpenApps={ctrl.canOpenApps}
            messages={ctrl.messages}
            activeAgentMeta={ctrl.activeAgentMeta}
            starterPrompts={starterPrompts}
            streamStatus={ctrl.streamStatus}
            liveTurn={ctrl.liveTurn}
            isLiveOnActive={ctrl.isLiveOnActive}
            copiedId={ctrl.copiedId}
            committingPlanToken={ctrl.committingPlanToken}
            onCopy={ctrl.handleCopy}
            onShareToMessage={(txt) => void ctrl.handleShareToMessage(txt)}
            onOpenModelSettings={onOpenModelSettings}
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

      <div className="shrink-0 border-t border-border/75 bg-background/95 px-4 py-3 @2xl/ai-stage:px-6">
        <div className="mx-auto max-w-3xl space-y-2">
          {ctrl.activeBusinessContext ? (
            <AiActiveContextPill
              context={ctrl.activeBusinessContext}
              attached={ctrl.isContextAttached}
              onDismiss={ctrl.detachContext}
              onReattach={ctrl.reattachContext}
              onOpenSource={ctrl.canOpenApps ? ctrl.handleOpenContextSource : undefined}
            />
          ) : null}

          {ctrl.attachedFiles.length > 0 ? (
            <div
              data-testid="ai-attached-files-strip"
              className="flex flex-wrap items-center gap-1.5"
            >
              {ctrl.attachedFiles.map((item) => (
                <span
                  key={item.key}
                  className="inline-flex items-center gap-1 rounded-md border border-border/85 bg-card pl-2 pr-1 py-0.5 text-caption text-foreground shadow-soft"
                >
                  <FileText className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
                  <span className="tabular font-medium">{item.label}</span>
                  {ctrl.canPreviewFiles ? (
                    <IconButton
                      type="button"
                      size="xs"
                      variant="ghost"
                      aria-label={`预览 ${item.label}`}
                      tooltip="快速预览文件"
                      onClick={() => ctrl.handlePreviewFile(item.ref)}
                    >
                      <Eye className="size-3" aria-hidden="true" />
                    </IconButton>
                  ) : null}
                  <IconButton
                    type="button"
                    size="xs"
                    variant="ghost"
                    aria-label={`移除 ${item.label}`}
                    tooltip="移除附件"
                    onClick={() => ctrl.handleRemoveAttachedFile(item.key)}
                  >
                    <X className="size-3" aria-hidden="true" />
                  </IconButton>
                </span>
              ))}
            </div>
          ) : null}

          <AiPromptInput onSubmit={() => void ctrl.submitPrompt()}>
            <AiPromptInputTextarea
              data-testid="ai-playground-input"
              value={ctrl.input}
              onValueChange={ctrl.setInput}
              onSubmit={() => void ctrl.submitPrompt()}
              disabled={ctrl.streamStatus !== 'ready'}
              placeholder="输入查询、文档校审或协同任务…（Enter 发送，Shift + Enter 换行）"
            />
            <AiPromptInputFooter className="flex-wrap gap-y-1.5">
              <ControlSizeProvider value="xs">
                <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                  <Select
                    value={ctrl.selectedAgent}
                    onValueChange={ctrl.handleSelectAgent}
                    disabled={ctrl.streamStatus !== 'ready'}
                  >
                    <SelectTrigger
                      data-testid="ai-workbench-agent-select"
                      aria-label="选择协同智能体"
                      className="w-auto max-w-52 gap-1.5 border-border/80 bg-muted/40"
                    >
                      <Bot className="size-3.5 shrink-0 text-primary" aria-hidden="true" />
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

                  {ctrl.canPickFiles ? (
                    <Button
                      type="button"
                      variant="ghost"
                      data-testid="ai-pick-files-btn"
                      disabled={ctrl.streamStatus !== 'ready' || ctrl.pickingFiles}
                      tooltip="从文件资源中心选择工程文档或成果作为分析依据"
                      onClick={() => void ctrl.handlePickFiles()}
                    >
                      {ctrl.pickingFiles ? (
                        <Spinner className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Paperclip className="size-3.5" aria-hidden="true" />
                      )}
                      <span>选文件</span>
                    </Button>
                  ) : null}

                  <span className="hidden px-1 text-caption text-muted-foreground @xl/ai-stage:inline">
                    私密工作台 · 仅本人可见
                  </span>
                </div>
              </ControlSizeProvider>

              <AiPromptInputSubmit
                status={ctrl.streamStatus}
                canSubmit={canSend}
                onStop={ctrl.handleStop}
              />
            </AiPromptInputFooter>
          </AiPromptInput>
        </div>
      </div>
    </div>
  );
}
