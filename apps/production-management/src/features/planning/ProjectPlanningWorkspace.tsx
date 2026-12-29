import { Link } from 'react-router-dom'
import {
  Download,
  FileSpreadsheet,
  GanttChart,
  ListTree,
  MessageSquareText,
  Plus,
  Save,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  Panel,
  ScrollArea,
  SearchInput,
  SelectControl,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  notify,
} from '@swhi/system-ui'
import { Empty, Select, Status } from '@swhi/system-ui/patterns'
import type { PlanVersion } from '@/types/domain'
import { PlanInspector } from './PlanInspector'
import { PlanPasteDialog } from './PlanPasteDialog'
import { PlanWorkflowPanel } from './PlanWorkflowPanel'
import {
  PlanningBatchSelectionBar,
  PlanningWbsStructureActions,
} from './PlanningWbsBars'
import { WbsGantt } from './WbsGantt'
import { WbsTree } from './WbsTree'
import type { ViewMode } from './planning-helpers'
import { useProjectPlanningState } from './useProjectPlanningState'

const STATUS_CHOICES = ['全部版本', '草稿', '评审中', '待审批', '退回', '批准待发布', '已发布']

export function ProjectPlanningWorkspace() {
  const vm = useProjectPlanningState()

  if (!vm.production || !vm.project || !vm.stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不存在"
          detail="请从有权限的项目空间重新进入。"
          action={
            <Button asChild>
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </AppPage>
    )
  }

  const versionChoices = vm.filteredVersions.map((item) => ({
    value: item.id,
    label: `${item.versionNo} · ${item.status}`,
  }))
  const latestReviewRound = Math.max(0, ...(vm.latestPlan?.reviews ?? []).map((item) => item.round))
  const currentReviews =
    vm.latestPlan?.reviews.filter((item) => item.round === latestReviewRound) ?? []
  const latestApprovalRound = Math.max(
    0,
    ...(vm.latestPlan?.approvalSteps ?? []).map((item) => item.round),
  )
  const currentApprovals =
    vm.latestPlan?.approvalSteps.filter((item) => item.round === latestApprovalRound) ?? []

  const inspector = (
    <PlanInspector
      node={vm.selectedNode}
      nodes={vm.draftNodes}
      editable={vm.selectedNodeEditable}
      disciplines={vm.participatingDisciplines}
      people={vm.projectPeople}
      appointments={vm.production.teamAppointments.filter(
        (item) => item.projectId === vm.project!.id && item.stageId === vm.stage!.id,
      )}
      onChange={(patch) => vm.selectedNode && vm.editNode(vm.selectedNode.id, patch)}
    />
  )

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="项目策划"
        meta={
          <>
            <ToneBadge tone="brand">现行基线 {vm.currentPublished?.versionNo ?? '尚无'}</ToneBadge>
            {vm.latestPlan ? <Status value={vm.latestPlan.status} /> : null}
            {vm.latestPlan ? (
              <ToneBadge tone="neutral" className="tabular">
                {vm.draftNodes.length} 个目录 · {vm.milestoneCount} 个里程碑
              </ToneBadge>
            ) : null}
          </>
        }
        description={
          vm.latestPlanStale
            ? `当前版本基于 ${vm.baseVersion?.versionNo ?? '首次编制'}，现行基线已更新至 ${vm.currentPublished?.versionNo ?? '最新版'}；请新建版本继续编辑。`
            : undefined
        }
        actions={
          <>
            {vm.isEditable ? (
              <>
                <Button variant="outline" type="button" onClick={() => vm.setPasteOpen(true)}>
                  <FileSpreadsheet size={14} />
                  批量粘贴
                </Button>
                <Button
                  type="button"
                  disabled={vm.busy || !vm.unsaved}
                  onClick={() => void vm.handleSave()}
                >
                  <Save size={14} />
                  {vm.busy ? '保存中…' : '保存草稿'}
                </Button>
              </>
            ) : null}
            <Button type="button" variant="outline" onClick={vm.openCsv} disabled={!vm.latestPlan}>
              <Download size={14} aria-hidden="true" />
              导出 CSV
            </Button>
            {vm.canManage && !vm.hasActiveVersion ? (
              <Button type="button" disabled={vm.busy} onClick={() => void vm.handleCreate()}>
                <Plus size={15} />
                新建策划版本
              </Button>
            ) : null}
          </>
        }
      />

      <Tabs
        value={vm.mode}
        onValueChange={(value) => vm.chooseMode(value as ViewMode)}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          collapseBelow={920}
          aria-label="策划计划筛选与视图"
          start={
            <TabsList aria-label="策划计划视图">
              <TabsTrigger value="目录编制" className="gap-1.5">
                <ListTree size={14} aria-hidden="true" />
                WBS 目录
              </TabsTrigger>
              <TabsTrigger value="甘特视图" className="gap-1.5">
                <GanttChart size={14} aria-hidden="true" />
                甘特图
              </TabsTrigger>
              <TabsTrigger value="编审发布" className="gap-1.5">
                <MessageSquareText size={14} aria-hidden="true" />
                编审发布
              </TabsTrigger>
            </TabsList>
          }
          search={
            vm.mode !== '编审发布' ? (
              <SearchInput
                id="planning-search"
                aria-label="搜索计划目录"
                shortcut="/"
                placeholder="目录、成果或负责人"
                value={vm.search}
                onChange={vm.setSearch}
              />
            ) : undefined
          }
          end={({ isCompact }) =>
            !isCompact ? (
              <ToolbarGroup>
                <SelectControl
                  label="版本状态"
                  width="narrow"
                  value={vm.versionFilter}
                  onChange={(nextValue) =>
                    void vm.guardUnsavedSwitch(() => vm.setVersionFilter(nextValue))
                  }
                  options={STATUS_CHOICES.map((status) => ({ value: status, label: status }))}
                />
                {!!vm.filteredVersions.length && (
                  <SelectControl
                    label="查看版本"
                    width="standard"
                    value={vm.plan?.id ?? ''}
                    onChange={(nextId) => void vm.guardUnsavedSwitch(() => vm.setVersionId(nextId))}
                    options={versionChoices}
                  />
                )}
              </ToolbarGroup>
            ) : (
              <ToolbarFilterPopover
                label={vm.plan?.versionNo ? `版本 · ${vm.plan.versionNo}` : '版本'}
                title="策划版本切换"
                activeCount={vm.versionFilter !== '全部版本' ? 1 : 0}
                onReset={() => void vm.guardUnsavedSwitch(() => vm.setVersionFilter('全部版本'))}
              >
                <Select
                  label="版本状态"
                  value={vm.versionFilter}
                  onChange={(nextValue) =>
                    void vm.guardUnsavedSwitch(() => vm.setVersionFilter(nextValue))
                  }
                  options={STATUS_CHOICES.map((status) => ({ value: status, label: status }))}
                />
                {!!vm.filteredVersions.length && (
                  <Select
                    label="查看版本"
                    value={vm.plan?.id ?? ''}
                    onChange={(nextId) => void vm.guardUnsavedSwitch(() => vm.setVersionId(nextId))}
                    options={versionChoices}
                  />
                )}
              </ToolbarFilterPopover>
            )
          }
        />

        {!vm.filteredVersions.length ? (
          <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
            <Empty
              fill
              title={
                vm.versionFilter === '全部版本'
                  ? '当前阶段还没有策划计划'
                  : `没有“${vm.versionFilter}”版本`
              }
              detail={
                vm.versionFilter === '全部版本'
                  ? '创建策划草稿后，可在目录表中逐级细化专业工作包。'
                  : '请调整版本状态筛选。'
              }
              action={
                vm.versionFilter === '全部版本' && vm.canManage ? (
                  <Button type="button" disabled={vm.busy} onClick={() => void vm.handleCreate()}>
                    <Plus size={15} />
                    创建第一份策划
                  </Button>
                ) : undefined
              }
            />
          </ScrollArea>
        ) : !vm.latestPlan ? (
          <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
            <Empty fill title="当前筛选下没有计划" detail="切换版本状态，或选择其他阶段。" />
          </ScrollArea>
        ) : (
          <>
            <TabsContent
              value="目录编制"
              aria-label="WBS 目录"
              className="m-0 min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea
                className="h-full xl:[&>[data-orientation=vertical]]:hidden"
                contentClassName="grid min-h-full gap-4 xl:h-full xl:grid-cols-[minmax(0,1fr)_330px] xl:grid-rows-[minmax(0,1fr)]"
                viewportProps={{ className: 'xl:overflow-y-hidden!' }}
              >
                <div className="flex h-full min-h-[420px] min-w-0 flex-col xl:min-h-0">
                  <PlanningBatchSelectionBar
                    open={vm.isEditable && vm.checkedNodeIds.size > 0}
                    count={
                      vm.checkedNodeIds.size > 0 ? vm.checkedNodeIds.size : vm.cachedCheckedCount
                    }
                    onCopy={vm.copyCheckedNodes}
                    onDelete={() => void vm.requestDeleteWbsNodes(vm.checkedRoots())}
                    onClear={() => vm.setCheckedNodeIds(new Set())}
                  />
                  <Panel className="flex min-h-0 flex-1 flex-col overflow-hidden">
                    <WbsTree
                      key={vm.latestPlan?.id ?? 'no-plan'}
                      nodes={vm.draftNodes}
                      selectedId={vm.activeNodeId}
                      onSelect={(id) => {
                        vm.setSelectedNodeId(id)
                        vm.revealWbsNode(id)
                      }}
                      editable={vm.isEditable}
                      canEditNode={vm.canEditNode}
                      canAddRoot={vm.canEditProjectPlan || vm.actorDisciplines.length === 1}
                      expandedIds={vm.expandedIds}
                      expandedInitialized={vm.expandedInitialized}
                      onExpandedChange={(ids) => vm.setExpandedIds(ids)}
                      checkedIds={vm.checkedNodeIds}
                      onToggleChecked={(id, checked) =>
                        vm.setCheckedNodeIds((current) => {
                          const next = new Set(current)
                          if (checked) next.add(id)
                          else next.delete(id)
                          return next
                        })
                      }
                      onMove={vm.moveWbsNode}
                      onAdd={(parentId) => vm.addWbsNode(parentId)}
                      onIndent={vm.indentWbsNode}
                      onOutdent={vm.outdentWbsNode}
                      onDuplicate={vm.duplicateWbsNode}
                      onDelete={vm.requestDeleteWbsNode}
                      onRename={(id, name) => vm.editNode(id, { name })}
                      disciplineName={vm.disciplineName}
                      personName={vm.personName}
                      search={vm.search}
                      structureActions={
                        vm.isEditable ? (
                          <PlanningWbsStructureActions
                            selectedNode={vm.selectedNode}
                            onAdd={vm.addWbsNode}
                            onIndent={vm.indentWbsNode}
                            onOutdent={vm.outdentWbsNode}
                            onDuplicate={vm.duplicateWbsNode}
                            onDelete={vm.requestDeleteWbsNode}
                          />
                        ) : undefined
                      }
                    />
                  </Panel>
                </div>
                <div
                  key={vm.activeNodeId ?? 'empty'}
                  className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden"
                >
                  {inspector}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent
              value="甘特视图"
              aria-label="甘特图"
              className="m-0 min-h-0 flex-1 overflow-hidden"
            >
              <ScrollArea
                className="h-full xl:[&>[data-orientation=vertical]]:hidden"
                contentClassName="grid min-h-full gap-4 xl:h-full xl:grid-cols-[minmax(0,1fr)_330px] xl:grid-rows-[minmax(0,1fr)]"
                viewportProps={{ className: 'xl:overflow-y-hidden!' }}
              >
                <div className="flex h-full min-h-[420px] min-w-0 flex-col xl:min-h-0">
                  <WbsGantt
                    nodes={vm.draftNodes}
                    baselineNodes={vm.baseNodes}
                    stageStart={vm.stage.start}
                    stageEnd={vm.stage.end}
                    editable={vm.isEditable}
                    selectedId={vm.activeNodeId}
                    onSelect={(id) => {
                      vm.setSelectedNodeId(id)
                      vm.revealWbsNode(id)
                    }}
                    onDateChange={(id, dates) => vm.editNode(id, dates)}
                    onResourceTreeChange={vm.applyGanttTree}
                    onFeedback={(message) => {
                      if (message.includes('不能') || message.includes('需要'))
                        notify.warning(message)
                      else notify.info(message)
                    }}
                    disciplineName={vm.disciplineName}
                  />
                </div>
                <div
                  key={vm.activeNodeId ?? 'empty'}
                  className="app-detail-view min-h-[420px] xl:min-h-0 xl:overflow-hidden"
                >
                  {inspector}
                </div>
              </ScrollArea>
            </TabsContent>

            <TabsContent
              value="编审发布"
              aria-label="编审发布"
              className="m-0 min-h-0 flex-1 overflow-hidden"
            >
              <PlanWorkflowPanel
                project={vm.project}
                stage={vm.stage}
                plan={vm.latestPlan}
                nodes={vm.draftNodes}
                people={vm.projectPeople}
                disciplines={vm.disciplines}
                teamAppointments={vm.production.teamAppointments.filter(
                  (item) => item.projectId === vm.project!.id && item.stageId === vm.stage!.id,
                )}
                actorId={vm.actorId}
                isProjectLead={!!vm.isProjectLead}
                canEditPlanContents={vm.canEditProjectPlan}
                meta={vm.meta}
                editable={vm.isEditable}
                busy={vm.busy}
                reviewDrafts={vm.reviewDrafts}
                resolutionDrafts={vm.resolutionDrafts}
                handoffDrafts={vm.handoffDrafts}
                approvalOpinion={vm.approvalOpinion}
                setMeta={vm.setMeta}
                setReviewDrafts={vm.setReviewDrafts}
                setResolutionDrafts={vm.setResolutionDrafts}
                setHandoffDrafts={vm.setHandoffDrafts}
                setApprovalOpinion={vm.setApprovalOpinion}
                runAction={vm.runAction}
                actions={vm.actions}
                reviews={currentReviews}
                approvals={currentApprovals}
                onUploadSignIn={vm.uploadSignIn}
                baseVersion={vm.baseVersion ?? null}
                isStale={vm.latestPlanStale}
                currentPublishedVersionNo={vm.currentPublished?.versionNo ?? '无'}
                versionHistory={vm.stageVersions}
                onSelectVersion={(id) =>
                  void vm.guardUnsavedSwitch(() => {
                    vm.setVersionFilter('全部版本')
                    vm.setVersionId(id)
                  })
                }
                diff={vm.changedNodes}
                unsaved={vm.unsaved}
                showDiff={vm.showDiff}
                setShowDiff={vm.setShowDiff}
              />
            </TabsContent>
          </>
        )}
      </Tabs>

      <PlanPasteDialog
        open={vm.pasteOpen}
        plan={
          vm.latestPlan ??
          ({
            id: '',
            projectId: vm.projectId,
            stageId: vm.stageId,
            versionNo: '',
            status: '草稿',
            revision: 0,
            basedOnVersionId: null,
            designScheme: '',
            reviewScope: '',
            riskAssessment: '',
            distributionIds: [],
            handoffs: [],
            reviews: [],
            approvalSteps: [],
            signInFiles: [],
          } as PlanVersion)
        }
        nodes={vm.draftNodes}
        selectedNode={vm.selectedNode}
        stageStart={vm.stage.start}
        stageEnd={vm.stage.end}
        disciplines={vm.disciplines}
        people={vm.projectPeople}
        onClose={() => vm.setPasteOpen(false)}
        onApply={vm.applyPaste}
      />
    </AppPage>
  )
}
