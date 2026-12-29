import { useState } from 'react';
import type {
  AiAgentDefinition,
  AiAgentToolPolicy,
  AiCallerId,
  AiGovernanceScope,
  AiPublishStatus,
  AiRole,
  AiSkillSummary,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  Button,
  Field,
  FieldDescription,
  FieldLabel,
  ScrollArea,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
  Spinner,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpCircle,
  Play,
  Save,
  Sparkles,
  Trash2,
} from '@swhi/system-ui/icons';
import { AgentDraftTrialDialog } from './AgentDraftTrialDialog';
import {
  GOVERNANCE_SCOPE_LABELS,
  PUBLISH_STATUS_META,
  type EditableAgentStarter,
} from '../shared/ai-labels';
import {
  PromotionReviewBanner,
  ReadOnlyCloneBanner,
  VersionHistorySection,
} from '../shared/GovernanceSections';
import { AgentBasicFieldsSection } from './AgentBasicFieldsSection';
import { AgentDeliverablesAndStarters } from './AgentDeliverablesAndStarters';
import {
  CallerAppsMultiSelect,
  CatalogToolsMultiSelect,
  ChildAgentsMultiSelect,
  SkillsMultiSelect,
} from './AgentMultiSelectors';
import { AgentPermissionPreviewCard } from './AgentPermissionPreviewCard';

export interface AgentDraftForm {
  slug: string;
  name: string;
  description: string;
  category: AiAgentDefinition['category'];
  role: AiRole;
  scope: AiGovernanceScope;
  ownerLogin: string | null;
  publishStatus: AiPublishStatus;
  toolPolicy: AiAgentToolPolicy;
  allowedToolIds: AppAiToolId[];
  allowedAppIds: AiCallerId[];
  skillSlugs: string[];
  allowedChildAgentSlugs: string[];
  maxDelegationDepth: number;
  deliverables: string[];
  starters: EditableAgentStarter[];
  systemPrompt: string;
  currentVersion: number;
  enabled: boolean;
  builtIn: boolean;
  isNew: boolean;
}

export function toAgentDraftForm(agent: AiAgentDefinition): AgentDraftForm {
  return {
    slug: agent.slug,
    name: agent.name,
    description: agent.description,
    category: agent.category,
    role: agent.role,
    scope: agent.scope ?? 'org',
    ownerLogin: agent.ownerLogin ?? null,
    publishStatus: agent.publishStatus ?? 'published',
    toolPolicy: agent.toolPolicy,
    allowedToolIds: [...agent.allowedToolIds],
    allowedAppIds: [...agent.allowedAppIds],
    skillSlugs: [...(agent.skillSlugs ?? [])],
    allowedChildAgentSlugs: [...(agent.allowedChildAgentSlugs ?? [])],
    maxDelegationDepth: agent.maxDelegationDepth ?? 0,
    deliverables: [...agent.deliverables],
    starters: agent.starters.map((s) => ({ ...s })),
    systemPrompt: agent.systemPrompt,
    currentVersion: agent.currentVersion ?? 1,
    enabled: agent.enabled,
    builtIn: agent.builtIn,
    isNew: false,
  };
}

export function createEmptyAgentDraft(
  defaultToolIds: readonly AppAiToolId[],
  scope: AiGovernanceScope = 'org'
): AgentDraftForm {
  return {
    slug: '',
    name: '',
    description: '',
    category: 'engineering',
    role: 'chat',
    scope,
    ownerLogin: null,
    publishStatus: scope === 'org' ? 'published' : 'draft',
    toolPolicy: 'allowlist',
    allowedToolIds: [...defaultToolIds.slice(0, 2)],
    allowedAppIds: ['ai.workspace', 'system.message'],
    skillSlugs: [],
    allowedChildAgentSlugs: [],
    maxDelegationDepth: 0,
    deliverables: [],
    starters: [],
    systemPrompt: '',
    currentVersion: 1,
    enabled: true,
    builtIn: false,
    isNew: true,
  };
}

export interface AgentEditorSheetProps {
  open: boolean;
  draft: AgentDraftForm | null;
  catalogTools: readonly AppAiToolDescriptor[];
  availableSkills?: readonly AiSkillSummary[];
  availableChildAgents?: ReadonlyArray<{
    slug: string;
    name: string;
    description: string;
    scope?: 'org' | 'personal';
    publishStatus?: 'draft' | 'pending_review' | 'published';
  }>;
  versions?: readonly AiVersionSnapshotItem[];
  isAdminMode?: boolean;
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (next: AgentDraftForm) => void;
  onSave: (overrideStatus?: AiPublishStatus) => void;
  onCloneAsCustom?: () => void;
  onRollbackVersion?: (version: number) => void;
  onDecidePromotion?: (decision: 'approve' | 'reject') => void;
  onTryInWorkbench?: (slug: string) => void;
  onDelete: () => void;
}

export function AgentEditorSheet({
  open,
  draft,
  catalogTools,
  availableSkills = [],
  availableChildAgents = [],
  versions = [],
  isAdminMode = true,
  saving,
  onOpenChange,
  onChange,
  onSave,
  onCloneAsCustom,
  onRollbackVersion,
  onDecidePromotion,
  onTryInWorkbench,
  onDelete,
}: AgentEditorSheetProps) {
  const [trialOpen, setTrialOpen] = useState(false);
  const statusMeta = draft ? PUBLISH_STATUS_META[draft.publishStatus] : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="ai-agent-editor-sheet"
        className="w-full gap-0 p-0 sm:max-w-xl"
      >
        {draft ? (
          <>
            <SheetHeader className="border-b border-border/80 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>
                  {draft.isNew
                    ? draft.scope === 'personal'
                      ? '新建个人专业智能体'
                      : '新建专业智能体'
                    : `编排智能体 · ${draft.name}`}
                </SheetTitle>
                <ToneBadge tone={draft.scope === 'org' ? 'brand' : 'warning'}>
                  {GOVERNANCE_SCOPE_LABELS[draft.scope]}
                </ToneBadge>
                {draft.builtIn ? <ToneBadge tone="info">系统内置</ToneBadge> : null}
                {statusMeta ? (
                  <ToneBadge tone={statusMeta.tone}>{statusMeta.label}</ToneBadge>
                ) : null}
                {!draft.isNew ? (
                  <ToneBadge tone="neutral">v{draft.currentVersion}</ToneBadge>
                ) : null}
              </div>
              <SheetDescription>
                配置开放入口、授权上限、按需加载 Skills 与协作规则，并实时核验最终生效权限。
              </SheetDescription>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="space-y-5 px-5 py-4 pr-6">
                {draft.builtIn ? (
                  <ReadOnlyCloneBanner
                    message="仓库内置智能体定义文件为只读（仅可切换启用状态）。如需定制指令或挂载新 Skill，请复制为自定义智能体。"
                    cloneTestId="ai-clone-agent-btn"
                    onClone={onCloneAsCustom}
                  />
                ) : null}

                {isAdminMode &&
                !draft.isNew &&
                draft.publishStatus === 'pending_review' &&
                onDecidePromotion ? (
                  <PromotionReviewBanner
                    ownerLogin={draft.ownerLogin}
                    targetLabel="智能体"
                    approveTestId="ai-approve-agent-promotion-btn"
                    saving={saving}
                    onDecide={onDecidePromotion}
                  />
                ) : null}

                <AgentBasicFieldsSection
                  draft={draft}
                  readOnlyContent={false}
                  onChange={onChange}
                />

                <Separator />

                <Field>
                  <FieldLabel>挂载专业技能（按需加载 SKILL.md）</FieldLabel>
                  <FieldDescription>
                    对话首轮仅注入精简技能摘要，命中场景时按需加载完整规程与参考资料。
                  </FieldDescription>
                  <SkillsMultiSelect
                    skills={availableSkills}
                    disallowPersonal={draft.scope === 'org'}
                    value={draft.skillSlugs}
                    onChange={(skillSlugs) => onChange({ ...draft, skillSlugs })}
                  />
                </Field>

                <Field>
                  <FieldLabel>允许调用的应用入口</FieldLabel>
                  <FieldDescription>仅已勾选入口可列出或调度该智能体。</FieldDescription>
                  <CallerAppsMultiSelect
                    value={draft.allowedAppIds}
                    onChange={(allowedAppIds) => onChange({ ...draft, allowedAppIds })}
                  />
                </Field>

                <Field>
                  <FieldLabel>工具授权上限策略</FieldLabel>
                  <Select
                    value={draft.toolPolicy}
                    onValueChange={(v) =>
                      onChange({ ...draft, toolPolicy: v as AiAgentToolPolicy })
                    }
                  >
                    <SelectTrigger aria-label="工具隔离策略">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="allowlist">指定工具白名单上限（推荐）</SelectItem>
                      <SelectItem value="all_authorized">继承发起人全部已授权工具</SelectItem>
                      <SelectItem value="none">禁用全部工具（仅纯文本问答）</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                {draft.toolPolicy === 'allowlist' ? (
                  <Field>
                    <FieldLabel>允许调用的专业工具集</FieldLabel>
                    <FieldDescription>
                      作为该智能体及所挂载 Skill 的最高工具边界，执行时仍与发起人业务权限求交集。
                    </FieldDescription>
                    <CatalogToolsMultiSelect
                      catalogTools={catalogTools}
                      value={draft.allowedToolIds}
                      onChange={(allowedToolIds) => onChange({ ...draft, allowedToolIds })}
                    />
                  </Field>
                ) : null}

                <AgentPermissionPreviewCard
                  scope={draft.scope}
                  publishStatus={draft.publishStatus}
                  allowedAppIds={draft.allowedAppIds}
                  toolPolicy={draft.toolPolicy}
                  allowedToolIds={draft.allowedToolIds}
                  skillSlugs={draft.skillSlugs}
                  catalogTools={catalogTools}
                />

                <Separator />

                <Field>
                  <FieldLabel>最大子任务委派深度</FieldLabel>
                  <Select
                    value={String(draft.maxDelegationDepth)}
                    onValueChange={(v) =>
                      onChange({ ...draft, maxDelegationDepth: Number(v) || 0 })
                    }
                  >
                    <SelectTrigger aria-label="最大子任务委派深度">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectItem value="0">0（独立执行，不派生子智能体）</SelectItem>
                      <SelectItem value="1">1 层（协调者派发一级专业子任务）</SelectItem>
                      <SelectItem value="2">2 层（允许二级专业复核委派）</SelectItem>
                    </SelectContent>
                  </Select>
                </Field>

                {draft.maxDelegationDepth > 0 ? (
                  <Field>
                    <FieldLabel>允许委派的子智能体范围</FieldLabel>
                    <ChildAgentsMultiSelect
                      agents={availableChildAgents}
                      excludeSlug={draft.slug}
                      disallowPersonal={draft.scope === 'org'}
                      value={draft.allowedChildAgentSlugs}
                      onChange={(allowedChildAgentSlugs) =>
                        onChange({ ...draft, allowedChildAgentSlugs })
                      }
                    />
                  </Field>
                ) : null}

                <Separator />

                <AgentDeliverablesAndStarters
                  deliverables={draft.deliverables}
                  starters={draft.starters}
                  onChangeDeliverables={(deliverables) => onChange({ ...draft, deliverables })}
                  onChangeStarters={(starters) => onChange({ ...draft, starters })}
                />

                <Separator />

                <Field>
                  <FieldLabel>角色指令与验收标准（System Prompt）</FieldLabel>
                  <Textarea
                    rows={7}
                    value={draft.systemPrompt}
                    placeholder="定义该智能体的角色边界、工具调用顺序、引用依据核查规则与输出格式…"
                    onChange={(e) => onChange({ ...draft, systemPrompt: e.target.value })}
                  />
                </Field>

                {!draft.isNew && versions.length > 0 ? (
                  <>
                    <Separator />
                    <VersionHistorySection
                      versions={versions}
                      currentVersion={draft.currentVersion}
                      canRollback={!draft.builtIn && Boolean(onRollbackVersion)}
                      saving={saving}
                      onRollback={onRollbackVersion}
                    />
                  </>
                ) : null}
              </div>
            </ScrollArea>

            <SheetFooter className="shrink-0 flex-row flex-wrap items-center justify-between gap-2 border-t border-border/80 px-5 py-3.5 sm:justify-between">
              <div className="flex flex-wrap items-center gap-1.5">
                {!draft.isNew && !draft.builtIn ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={onDelete}
                  >
                    <Trash2 className="size-4 text-destructive" aria-hidden="true" />
                    删除
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  data-testid="ai-trial-draft-btn"
                  disabled={saving}
                  onClick={() => setTrialOpen(true)}
                >
                  <Play className="size-3.5" aria-hidden="true" />
                  试运行草稿
                </Button>
                {!draft.isNew && onTryInWorkbench ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() => {
                      onOpenChange(false);
                      onTryInWorkbench(draft.slug);
                    }}
                  >
                    <Sparkles className="size-4" aria-hidden="true" />
                    工作台运行已保存版
                  </Button>
                ) : null}
              </div>
              <div className="flex items-center gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={saving}
                  onClick={() => onOpenChange(false)}
                >
                  取消
                </Button>
                {!draft.builtIn &&
                draft.scope === 'personal' &&
                draft.publishStatus !== 'pending_review' ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => onSave('pending_review')}
                  >
                    <ArrowUpCircle className="size-4" aria-hidden="true" />
                    申请升级组织级
                  </Button>
                ) : null}
                <Button
                  type="button"
                  size="sm"
                  data-testid="ai-save-agent-btn"
                  disabled={saving}
                  onClick={() => onSave()}
                >
                  {saving ? (
                    <Spinner className="size-4" aria-hidden="true" />
                  ) : (
                    <Save className="size-4" aria-hidden="true" />
                  )}
                  保存编排
                </Button>
              </div>
            </SheetFooter>

            <AgentDraftTrialDialog
              open={trialOpen}
              draft={draft}
              onOpenChange={setTrialOpen}
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
