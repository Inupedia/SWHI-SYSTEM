import { useEffect, useState } from 'react';
import type {
  AiAgentDraftTrialDiagnostics,
  AiAgentRunResponse,
  AiCallerId,
} from '@swhi/system-contracts';
import {
  AiMarkdownResponse,
  AiReasoning,
  AiReasoningContent,
  AiReasoningTrigger,
  AiToolOutputCard,
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Field,
  FieldLabel,
  ScrollArea,
  Spinner,
  Textarea,
  ToneBadge,
  notify,
} from '@swhi/system-ui';
import { Play, Sparkles } from '@swhi/system-ui/icons';
import { describeAiError, runAgentDraftTrialApi } from '../../api';
import type { EditableAgentStarter } from '../shared/ai-labels';

export interface DraftTrialTarget {
  slug: string;
  name: string;
  description: string;
  category: 'general' | 'engineering' | 'project' | 'document';
  role: 'chat' | 'reasoning' | 'vision' | 'structured';
  scope: 'org' | 'personal';
  publishStatus: 'draft' | 'pending_review' | 'published';
  systemPrompt: string;
  allowedAppIds: AiCallerId[];
  toolPolicy: 'all_authorized' | 'allowlist' | 'none';
  allowedToolIds: AiAgentDraftTrialDiagnostics['authorizationCeilingToolIds'];
  skillSlugs: string[];
  starters: EditableAgentStarter[];
  currentVersion: number;
  isNew: boolean;
}

export function AgentDraftTrialDialog({
  open,
  draft,
  onOpenChange,
}: {
  open: boolean;
  draft: DraftTrialTarget;
  onOpenChange: (open: boolean) => void;
}) {
  const [prompt, setPrompt] = useState(
    draft.starters[0]?.prompt || '请结合当前角色职责与挂载技能，说明你的核查步骤并执行工具试运行。'
  );
  const [running, setRunning] = useState(false);
  const [trialResult, setTrialResult] = useState<{
    run: AiAgentRunResponse;
    diagnostics: AiAgentDraftTrialDiagnostics;
  } | null>(null);

  useEffect(() => {
    setTrialResult(null);
    setPrompt(
      draft.starters[0]?.prompt ||
        '请结合当前角色职责与挂载技能，说明你的核查步骤并执行工具试运行。'
    );
  }, [draft.slug, draft.isNew]);

  const handleRunTrial = async () => {
    const trimmedPrompt = prompt.trim();
    if (!trimmedPrompt) {
      notify.error('请输入试运行测试指令');
      return;
    }
    if (!draft.name.trim() || !draft.systemPrompt.trim()) {
      notify.error('请先在编辑器中填写显示名称与角色指令（System Prompt）');
      return;
    }
    setRunning(true);
    try {
      const cleanSlug = /^[a-z][a-z0-9-]{1,63}$/.test(draft.slug.trim())
        ? draft.slug.trim()
        : undefined;
      const res = await runAgentDraftTrialApi({
        prompt: trimmedPrompt,
        draft: {
          ...(cleanSlug ? { slug: cleanSlug } : {}),
          name: draft.name.trim(),
          description: draft.description.trim(),
          category: draft.category,
          role: draft.role,
          scope: draft.scope,
          publishStatus: draft.publishStatus,
          systemPrompt: draft.systemPrompt,
          allowedAppIds: draft.allowedAppIds.includes('ai.workspace')
            ? draft.allowedAppIds
            : ['ai.workspace', ...draft.allowedAppIds],
          toolPolicy: draft.toolPolicy,
          allowedToolIds: draft.allowedToolIds,
          skillSlugs: draft.skillSlugs,
        },
      });
      setTrialResult(res);
    } catch (err) {
      notify.error(describeAiError(err));
    } finally {
      setRunning(false);
    }
  };

  const diag = trialResult?.diagnostics;
  const run = trialResult?.run;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="ai-agent-draft-trial-dialog" className="sm:max-w-2xl">
        <DialogHeader>
          <div className="flex flex-wrap items-center gap-2">
            <DialogTitle>试运行未保存草稿 · {draft.name || '未命名智能体'}</DialogTitle>
            <ToneBadge tone="warning">不产生正式版本快照</ToneBadge>
          </div>
          <DialogDescription>
            严格按正式授权上限执行当前表单草稿（以内容哈希标记），无需反复保存刷高版本号即可核验技能与工具链路。
          </DialogDescription>
        </DialogHeader>

        <ScrollArea className="max-h-[66vh] pr-3">
          <div className="space-y-4 py-1">
            {draft.starters.length > 0 ? (
              <div className="flex flex-wrap items-center gap-1.5">
                {draft.starters.map((st, idx) =>
                  st.prompt.trim() ? (
                    <Button
                      key={`${st.title}-${idx}`}
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => setPrompt(st.prompt)}
                    >
                      <Sparkles className="size-3 text-primary" aria-hidden="true" />
                      {st.title || `示例 ${idx + 1}`}
                    </Button>
                  ) : null
                )}
              </div>
            ) : null}

            <Field>
              <FieldLabel>试运行测试指令</FieldLabel>
              <Textarea
                rows={3}
                data-testid="ai-draft-trial-prompt"
                value={prompt}
                placeholder="输入真实业务校审或查询问题进行草稿验证…"
                onChange={(e) => setPrompt(e.target.value)}
              />
            </Field>

            {diag && run ? (
              <div className="space-y-3 rounded-lg border border-border/80 bg-muted/30 p-3.5">
                <div
                  data-testid="ai-draft-trial-diagnostics"
                  className="flex flex-wrap items-center gap-1.5"
                >
                  <ToneBadge tone={diag.isUnsavedDraft ? 'warning' : 'brand'}>
                    版本：{diag.versionTag}
                  </ToneBadge>
                  <ToneBadge tone="info">模型：{diag.model}</ToneBadge>
                  <ToneBadge tone="neutral">
                    授权工具上限：{diag.authorizationCeilingToolIds.length} 项
                  </ToneBadge>
                  <ToneBadge tone="neutral">
                    已调用工具：{diag.calledToolIds.length} 次
                  </ToneBadge>
                </div>

                <dl className="grid gap-1.5 text-caption text-muted-foreground">
                  <div className="flex flex-wrap gap-1.5">
                    <dt className="font-medium text-foreground">挂载 Skills：</dt>
                    <dd>
                      {diag.mountedSkills.length > 0
                        ? diag.mountedSkills
                            .map(
                              (s) =>
                                `${s.name} (${s.slug}@v${s.version}${diag.activatedSkillSlugs.includes(s.slug) ? ' · 本轮已按需加载' : ''})`
                            )
                            .join('、')
                        : '无'}
                    </dd>
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    <dt className="font-medium text-foreground">本轮调用工具：</dt>
                    <dd>
                      {diag.calledToolIds.length > 0 ? diag.calledToolIds.join('、') : '未调用业务工具'}
                    </dd>
                  </div>
                  {diag.blockedSkillTools.length > 0 ? (
                    <div className="flex flex-wrap gap-1.5 text-destructive">
                      <dt className="font-medium">被授权上限拦截的越界 Skill 工具：</dt>
                      <dd>
                        {diag.blockedSkillTools
                          .map((b) => `${b.toolId}（${b.reason}）`)
                          .join('；')}
                      </dd>
                    </div>
                  ) : null}
                </dl>

                {run.reasoningContent ? (
                  <AiReasoning isStreaming={false} defaultOpen={false}>
                    <AiReasoningTrigger label="查看试运行推理过程" />
                    <AiReasoningContent>{run.reasoningContent}</AiReasoningContent>
                  </AiReasoning>
                ) : null}

                <div className="rounded-md border border-border/70 bg-card p-3">
                  <AiMarkdownResponse content={run.content} />
                </div>

                {run.outputs.length > 0 ? (
                  <div className="space-y-2">
                    {run.outputs.map((out, idx) => (
                      <AiToolOutputCard key={`${out.renderer}-${idx}`} output={out} />
                    ))}
                  </div>
                ) : null}
              </div>
            ) : null}
          </div>
        </ScrollArea>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={running}
            onClick={() => onOpenChange(false)}
          >
            关闭
          </Button>
          <Button
            type="button"
            data-testid="ai-draft-trial-execute-btn"
            disabled={running}
            onClick={() => void handleRunTrial()}
          >
            {running ? (
              <Spinner className="size-4" aria-hidden="true" />
            ) : (
              <Play className="size-4" aria-hidden="true" />
            )}
            执行草稿试运行
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
