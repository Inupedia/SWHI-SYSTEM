import {
  AppPage,
  Button,
  ContentSurface,
  DropdownMenuItem,
  DropdownMenuSeparator,
  Empty,
  IconButton,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Spinner,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
} from '@swhi/system-ui';
import {
  Download,
  Eye,
  Pencil,
  Plus,
  Trash2,
  Upload,
} from '@swhi/system-ui/icons';
import {
  GOVERNANCE_SCOPE_LABELS,
  PUBLISH_STATUS_META,
} from '../shared/ai-labels';
import {
  DANGER_MENU_ITEM,
  STAGE_COLUMN,
  StageMetaItem,
  StageRowActions,
  StageRowMeta,
} from '../shared/stage-layout';
import { SkillEditorSheet } from './SkillEditorSheet';
import { SkillImportDialog } from './SkillImportDialog';
import {
  useSkillsController,
  type SkillFilterTab,
} from './useSkillsController';

export interface SkillsPanelProps {
  mode: 'personal' | 'admin';
  currentUserId: string;
  onChanged?: () => void;
}

export function SkillsPanel({ mode, currentUserId, onChanged }: SkillsPanelProps) {
  const isAdminMode = mode === 'admin';
  const ctrl = useSkillsController({ isAdminMode, currentUserId, onChanged });

  const filterOptions: ReadonlyArray<{ value: SkillFilterTab; label: string }> = isAdminMode
    ? [
        { value: 'all', label: '全部' },
        { value: 'org', label: '组织标准库' },
        { value: 'pending', label: '待审批升级' },
      ]
    : [
        { value: 'all', label: '全部可用' },
        { value: 'mine', label: '我创建的' },
        { value: 'org', label: '组织标准库' },
      ];

  return (
    <AppPage layout="scroll" width="contained">
      <PageHeader
        title={isAdminMode ? 'Skills 标准库与审批' : '我的 Skills'}
        description={
          isAdminMode
            ? '治理企业级 SKILL.md 专业操作规程、不可变版本快照与员工个人技能升级审批。'
            : '创建或导入个人专业 SKILL.md 规程与核查参考清单，挂载至智能体按需加载。'
        }
        actions={
          <>
            <Button
              variant="outline"
              data-testid="ai-open-import-skill-btn"
              onClick={() => ctrl.setImportOpen(true)}
            >
              <Upload className="size-4" aria-hidden="true" />
              导入 SKILL.md
            </Button>
            <Button data-testid="ai-create-skill-btn" onClick={ctrl.handleOpenCreate}>
              <Plus className="size-4" aria-hidden="true" />
              {isAdminMode ? '新建标准 Skill' : '新建个人 Skill'}
            </Button>
          </>
        }
      />

      <ContentSurface variant="card">
        <PageToolbar
          variant="attached"
          collapseBelow={640}
          start={({ isCompact }) =>
            isCompact ? (
              <SelectControl
                label="筛选技能范围"
                width="narrow"
                value={ctrl.filterTab}
                onChange={(v: string) => ctrl.setFilterTab(v as SkillFilterTab)}
                options={filterOptions.map((o) => ({ value: o.value, label: o.label }))}
              />
            ) : (
              <SegmentedControl<SkillFilterTab>
                ariaLabel="筛选技能范围"
                value={ctrl.filterTab}
                onValueChange={ctrl.setFilterTab}
                options={[...filterOptions]}
              />
            )
          }
          search={
            <SearchInput
              value={ctrl.query}
              onValueChange={ctrl.setQuery}
              clearable
              placeholder="搜索技能名称、标识或声明工具…"
            />
          }
        />

        {ctrl.loading ? (
          <div className="flex items-center justify-center gap-2 py-12 text-supporting text-muted-foreground">
            <Spinner className="size-4" aria-hidden="true" />
            <span>正在加载专业技能库…</span>
          </div>
        ) : ctrl.filteredSkills.length === 0 ? (
          <Empty
            fill
            variant={ctrl.skills.length === 0 ? 'empty' : 'search'}
            title={ctrl.skills.length === 0 ? '暂无专业技能' : '未找到匹配的技能'}
            detail="可点击右上角新建或直接导入标准 SKILL.md 文档。"
          />
        ) : (
          <Table data-testid="ai-skills-table">
            <TableHeader>
              <TableRow>
                <TableHead className="w-full">技能规程</TableHead>
                <TableHead className={STAGE_COLUMN.lg}>归属 / 状态</TableHead>
                <TableHead className={STAGE_COLUMN.xl}>版本与资料</TableHead>
                <TableHead className="text-right">操作</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {ctrl.filteredSkills.map((skill) => {
                const statusMeta = PUBLISH_STATUS_META[skill.publishStatus];
                const refCount =
                  'referencePaths' in skill ? skill.referencePaths.length : skill.references.length;
                const canEdit =
                  !skill.builtIn &&
                  (isAdminMode || (skill.scope === 'personal' && skill.ownerUserId === currentUserId));
                const openLabel = canEdit
                  ? skill.publishStatus === 'pending_review' && isAdminMode
                    ? '审阅'
                    : '编辑'
                  : '查看 / 复制';
                const OpenIcon = canEdit ? Pencil : Eye;
                const versionText = `v${skill.currentVersion} · 工具 ${skill.declaredTools.length} · 资料 ${refCount}`;

                return (
                  <TableRow key={skill.slug} data-testid={`skill-row-${skill.slug}`}>
                    <TableCell className="min-w-48 max-w-0">
                      <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                        <span className="min-w-0 truncate font-medium text-foreground">{skill.name}</span>
                        {skill.builtIn ? <ToneBadge tone="info">内置</ToneBadge> : null}
                      </div>
                      <div className="line-clamp-1 text-caption text-muted-foreground">
                        {skill.description}
                      </div>
                      <StageRowMeta hideFrom="xl">
                        <StageMetaItem tier="lg">
                          {GOVERNANCE_SCOPE_LABELS[skill.scope]} · {statusMeta.label}
                        </StageMetaItem>
                        <StageMetaItem tier="xl" className="tabular">
                          {versionText}
                        </StageMetaItem>
                      </StageRowMeta>
                    </TableCell>
                    <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.lg}`}>
                      <div className="flex items-center gap-1.5">
                        <ToneBadge tone={skill.scope === 'org' ? 'brand' : 'warning'}>
                          {GOVERNANCE_SCOPE_LABELS[skill.scope]}
                        </ToneBadge>
                        <ToneBadge tone={statusMeta.tone}>{statusMeta.label}</ToneBadge>
                      </div>
                    </TableCell>
                    <TableCell className={`whitespace-nowrap ${STAGE_COLUMN.xl}`}>
                      <div className="flex items-center gap-1.5">
                        <ToneBadge tone="neutral">v{skill.currentVersion}</ToneBadge>
                        <span className="tabular text-caption text-muted-foreground">
                          工具 {skill.declaredTools.length} · 资料 {refCount}
                        </span>
                      </div>
                    </TableCell>
                    <TableCell className="whitespace-nowrap text-right">
                      <StageRowActions
                        label={`${skill.name} 操作`}
                        inline={
                          <>
                            <Button
                              type="button"
                              size="xs"
                              variant="outline"
                              onClick={() => void ctrl.handleOpenSkill(skill)}
                            >
                              <OpenIcon className="size-3.5" aria-hidden="true" />
                              {openLabel}
                            </Button>
                            <IconButton
                              type="button"
                              size="xs"
                              variant="ghost"
                              aria-label={`导出 ${skill.name} SKILL.md`}
                              tooltip="复制 SKILL.md 到剪贴板"
                              onClick={() => void ctrl.handleExport(skill.slug)}
                            >
                              <Download className="size-3.5" aria-hidden="true" />
                            </IconButton>
                            {canEdit ? (
                              <IconButton
                                type="button"
                                size="xs"
                                variant="ghost"
                                aria-label={`删除 ${skill.name}`}
                                tooltip="删除技能"
                                onClick={() => void ctrl.handleDelete(skill.slug, skill.name)}
                              >
                                <Trash2 className="size-3.5 text-destructive" aria-hidden="true" />
                              </IconButton>
                            ) : null}
                          </>
                        }
                        menu={
                          <>
                            <DropdownMenuItem onSelect={() => void ctrl.handleOpenSkill(skill)}>
                              <OpenIcon className="size-3.5" aria-hidden="true" />
                              {openLabel}
                            </DropdownMenuItem>
                            <DropdownMenuItem onSelect={() => void ctrl.handleExport(skill.slug)}>
                              <Download className="size-3.5" aria-hidden="true" />
                              复制 SKILL.md
                            </DropdownMenuItem>
                            {canEdit ? (
                              <>
                                <DropdownMenuSeparator />
                                <DropdownMenuItem
                                  className={DANGER_MENU_ITEM}
                                  onSelect={() => void ctrl.handleDelete(skill.slug, skill.name)}
                                >
                                  <Trash2 className="size-3.5" aria-hidden="true" />
                                  删除
                                </DropdownMenuItem>
                              </>
                            ) : null}
                          </>
                        }
                      />
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
        )}
      </ContentSurface>

      <SkillImportDialog
        open={ctrl.importOpen}
        isOrgScope={isAdminMode}
        submitting={ctrl.saving}
        onOpenChange={ctrl.setImportOpen}
        onSubmit={ctrl.handleImport}
      />

      <SkillEditorSheet
        open={ctrl.sheetOpen}
        draft={ctrl.draft}
        isAdminMode={isAdminMode}
        catalogTools={ctrl.catalogTools}
        versions={ctrl.versions}
        saving={ctrl.saving}
        onOpenChange={ctrl.setSheetOpen}
        onChange={ctrl.setDraft}
        onSave={(status) => void ctrl.handleSave(status)}
        onCloneAsCustom={ctrl.handleCloneDraft}
        onExportMarkdown={() => {
          if (ctrl.draft) void ctrl.handleExport(ctrl.draft.slug);
        }}
        onRollbackVersion={(ver) => void ctrl.handleRollback(ver)}
        onDecidePromotion={
          isAdminMode ? (decision) => void ctrl.handleDecidePromotion(decision) : undefined
        }
        onDelete={() => {
          if (ctrl.draft && !ctrl.draft.isNew && !ctrl.draft.builtIn) {
            void ctrl.handleDelete(ctrl.draft.slug, ctrl.draft.name);
          }
        }}
      />
    </AppPage>
  );
}
