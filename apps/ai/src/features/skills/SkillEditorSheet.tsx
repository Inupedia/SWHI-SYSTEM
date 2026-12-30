import type {
  AiGovernanceScope,
  AiPublishStatus,
  AiSkillDefinition,
  AiSkillReferenceFile,
  AiVersionSnapshotItem,
  AppAiToolDescriptor,
  AppAiToolId,
} from '@swhi/system-contracts';
import {
  Button,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Field,
  FieldDescription,
  FieldLabel,
  Input,
  ScrollArea,
  Separator,
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  Spinner,
  Switch,
  Textarea,
  ToneBadge,
} from '@swhi/system-ui';
import {
  ArrowUpCircle,
  Download,
  Save,
  Trash2,
} from '@swhi/system-ui/icons';
import { CatalogToolsMultiSelect } from '../agents/AgentMultiSelectors';
import { EditorSheetFooter } from '../shared/EditorSheetFooter';
import { DANGER_MENU_ITEM } from '../shared/stage-layout';
import {
  GOVERNANCE_SCOPE_LABELS,
  PUBLISH_STATUS_META,
} from '../shared/ai-labels';
import {
  PromotionReviewBanner,
  ReadOnlyCloneBanner,
  SkillReferencesEditor,
  VersionHistorySection,
} from '../shared/GovernanceSections';

export interface SkillDraftForm {
  slug: string;
  name: string;
  description: string;
  scope: AiGovernanceScope;
  ownerLogin: string | null;
  publishStatus: AiPublishStatus;
  declaredTools: AppAiToolId[];
  instructionsMarkdown: string;
  references: AiSkillReferenceFile[];
  currentVersion: number;
  enabled: boolean;
  builtIn: boolean;
  isNew: boolean;
  readOnly: boolean;
}

export function toSkillDraftForm(
  skill: AiSkillDefinition,
  options: { readOnly: boolean }
): SkillDraftForm {
  return {
    slug: skill.slug,
    name: skill.name,
    description: skill.description,
    scope: skill.scope,
    ownerLogin: skill.ownerLogin,
    publishStatus: skill.publishStatus,
    declaredTools: [...skill.declaredTools],
    instructionsMarkdown: skill.instructionsMarkdown,
    references: skill.references.map((r) => ({ ...r })),
    currentVersion: skill.currentVersion,
    enabled: skill.enabled,
    builtIn: skill.builtIn,
    isNew: false,
    readOnly: options.readOnly,
  };
}

export function createEmptySkillDraft(scope: AiGovernanceScope): SkillDraftForm {
  return {
    slug: '',
    name: '',
    description: '',
    scope,
    ownerLogin: null,
    publishStatus: scope === 'org' ? 'published' : 'draft',
    declaredTools: [],
    instructionsMarkdown:
      '# 专业执行规程\n\n1. 先核对上下文对象与适用范围。\n2. 输出带明确依据条目的复核结论。',
    references: [],
    currentVersion: 1,
    enabled: true,
    builtIn: false,
    isNew: true,
    readOnly: false,
  };
}

export interface SkillEditorSheetProps {
  open: boolean;
  draft: SkillDraftForm | null;
  isAdminMode: boolean;
  catalogTools: readonly AppAiToolDescriptor[];
  versions: readonly AiVersionSnapshotItem[];
  saving: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (next: SkillDraftForm) => void;
  onSave: (overrideStatus?: AiPublishStatus) => void;
  onCloneAsCustom: () => void;
  onExportMarkdown: () => void;
  onRollbackVersion: (version: number) => void;
  onDecidePromotion?: (decision: 'approve' | 'reject') => void;
  onDelete: () => void;
}

export function SkillEditorSheet({
  open,
  draft,
  isAdminMode,
  catalogTools,
  versions,
  saving,
  onOpenChange,
  onChange,
  onSave,
  onCloneAsCustom,
  onExportMarkdown,
  onRollbackVersion,
  onDecidePromotion,
  onDelete,
}: SkillEditorSheetProps) {
  const statusMeta = draft ? PUBLISH_STATUS_META[draft.publishStatus] : null;

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="right"
        data-testid="ai-skill-editor-sheet"
        className="w-full gap-0 p-0 sm:max-w-xl"
      >
        {draft ? (
          <>
            <SheetHeader className="border-b border-border/80 px-5 py-4">
              <div className="flex flex-wrap items-center gap-2">
                <SheetTitle>
                  {draft.isNew
                    ? isAdminMode
                      ? '新建组织级标准 Skill'
                      : '新建个人级 Skill'
                    : `${draft.readOnly ? '查看' : '编辑'} Skill · ${draft.name}`}
                </SheetTitle>
                <ToneBadge tone={draft.scope === 'org' ? 'brand' : 'warning'}>
                  {GOVERNANCE_SCOPE_LABELS[draft.scope]}
                </ToneBadge>
                {draft.builtIn ? <ToneBadge tone="info">内置只读</ToneBadge> : null}
                {statusMeta ? (
                  <ToneBadge tone={statusMeta.tone}>{statusMeta.label}</ToneBadge>
                ) : null}
                {!draft.isNew ? (
                  <ToneBadge tone="neutral">v{draft.currentVersion}</ToneBadge>
                ) : null}
              </div>
              <SheetDescription>
                使用原生 SKILL.md 与受控参考资料沉淀专业操作规程；挂载至智能体后按需加载，不占用首轮上下文。
              </SheetDescription>
            </SheetHeader>

            <ScrollArea className="min-h-0 flex-1">
              <div className="@container/sheet space-y-5 px-5 py-4 pr-6">
                {draft.readOnly ? (
                  <ReadOnlyCloneBanner
                    message={
                      draft.builtIn
                        ? '仓库内置标准 Skill 正文为只读，可一键复制为自定义副本后自由改写。'
                        : '组织级已发布 Skill 在个人空间为只读，可复制为个人副本定制。'
                    }
                    cloneLabel="复制为副本"
                    cloneTestId="ai-clone-skill-btn"
                    onClone={onCloneAsCustom}
                    onExport={onExportMarkdown}
                  />
                ) : null}

                {isAdminMode &&
                !draft.isNew &&
                draft.publishStatus === 'pending_review' &&
                onDecidePromotion ? (
                  <PromotionReviewBanner
                    ownerLogin={draft.ownerLogin}
                    targetLabel="Skill "
                    approveTestId="ai-approve-skill-promotion-btn"
                    saving={saving}
                    onDecide={onDecidePromotion}
                  />
                ) : null}

                {!draft.readOnly || isAdminMode ? (
                  <div className="flex items-center justify-between gap-3 rounded-lg border border-border/80 bg-muted/25 px-3.5 py-2.5">
                    <div>
                      <div className="text-control font-medium text-foreground">启用该技能</div>
                      <div className="text-caption text-muted-foreground">
                        停用后已挂载该技能的智能体在本轮会话中不再加载此规程
                      </div>
                    </div>
                    <Switch
                      checked={draft.enabled}
                      disabled={draft.readOnly && !isAdminMode}
                      aria-label="切换技能启用状态"
                      onCheckedChange={(checked) => onChange({ ...draft, enabled: checked })}
                    />
                  </div>
                ) : null}

                <div className="grid grid-cols-1 gap-3.5 @lg/sheet:grid-cols-2">
                  <Field>
                    <FieldLabel>技能名称</FieldLabel>
                    <Input
                      value={draft.name}
                      disabled={draft.readOnly}
                      placeholder="如 水工计算书复核规程"
                      onChange={(e) => onChange({ ...draft, name: e.target.value })}
                    />
                  </Field>
                  <Field>
                    <FieldLabel>唯一标识（Slug）</FieldLabel>
                    <Input
                      value={draft.slug}
                      disabled={!draft.isNew}
                      placeholder="如 hydro-calc-review"
                      onChange={(e) => onChange({ ...draft, slug: e.target.value })}
                    />
                  </Field>
                </div>

                <Field>
                  <FieldLabel>适用场景与触发描述</FieldLabel>
                  <Input
                    value={draft.description}
                    disabled={draft.readOnly}
                    placeholder="简述何时应由智能体按需加载该技能（此摘要将注入智能体技能目录）"
                    onChange={(e) => onChange({ ...draft, description: e.target.value })}
                  />
                </Field>

                <Field>
                  <FieldLabel>预声明协同工具（allowed-tools）</FieldLabel>
                  <FieldDescription>
                    技能加载时仅按需激活此处声明且已在智能体授权上限内的工具，绝不突破上限提权。
                  </FieldDescription>
                  <CatalogToolsMultiSelect
                    testId="skill-declared-tools-selector"
                    catalogTools={catalogTools}
                    value={draft.declaredTools}
                    onChange={(declaredTools) => {
                      if (!draft.readOnly) onChange({ ...draft, declaredTools });
                    }}
                  />
                </Field>

                <Separator />

                <Field>
                  <FieldLabel>标准操作规程正文（SKILL.md Markdown）</FieldLabel>
                  <Textarea
                    rows={10}
                    value={draft.instructionsMarkdown}
                    disabled={draft.readOnly}
                    placeholder="编写分步专业核查流程、参数判据与输出模板…"
                    onChange={(e) =>
                      onChange({ ...draft, instructionsMarkdown: e.target.value })
                    }
                  />
                </Field>

                <Separator />

                <SkillReferencesEditor
                  references={draft.references}
                  readOnly={draft.readOnly}
                  onChange={(references) => onChange({ ...draft, references })}
                />

                {!draft.isNew && versions.length > 0 ? (
                  <>
                    <Separator />
                    <VersionHistorySection
                      versions={versions}
                      currentVersion={draft.currentVersion}
                      canRollback={!draft.builtIn && !draft.readOnly}
                      saving={saving}
                      onRollback={onRollbackVersion}
                    />
                  </>
                ) : null}
              </div>
            </ScrollArea>

            <EditorSheetFooter
              more={
                !draft.isNew ? (
                  <>
                    <DropdownMenuItem onSelect={onExportMarkdown}>
                      <Download className="size-3.5" aria-hidden="true" />
                      复制 SKILL.md
                    </DropdownMenuItem>
                    {!draft.builtIn && !draft.readOnly ? (
                      <>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          className={DANGER_MENU_ITEM}
                          disabled={saving}
                          onSelect={onDelete}
                        >
                          <Trash2 className="size-3.5" aria-hidden="true" />
                          删除技能
                        </DropdownMenuItem>
                      </>
                    ) : null}
                  </>
                ) : undefined
              }
              actions={
                <>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={saving}
                    onClick={() => onOpenChange(false)}
                  >
                    取消
                  </Button>
                  {!draft.readOnly &&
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
                      提交组织级审批
                    </Button>
                  ) : null}
                  {!draft.readOnly || (draft.builtIn && isAdminMode) ? (
                    <Button
                      type="button"
                      size="sm"
                      data-testid="ai-save-skill-btn"
                      disabled={saving}
                      onClick={() => onSave()}
                    >
                      {saving ? (
                        <Spinner className="size-4" aria-hidden="true" />
                      ) : (
                        <Save className="size-4" aria-hidden="true" />
                      )}
                      保存技能
                    </Button>
                  ) : null}
                </>
              }
            />
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  );
}
