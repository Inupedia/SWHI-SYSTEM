import { Send } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  PageHeader,
  PageToolbar,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  ToneBadge,
} from '@swhi/system-ui'
import { BackLink, Empty } from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import { ProgressChangeTab } from './ProgressChangeTab'
import { ProgressCorrectionTab } from './ProgressCorrectionTab'
import { ProgressFeedbackTab } from './ProgressFeedbackTab'
import { ProgressHistoryTab } from './ProgressHistoryTab'
import { ProgressReportDialog } from './ProgressReportDialog'
import type { ProgressTabKey } from './shared'
import { usePreviewProgressState } from './usePreviewProgressState'

export function PreviewProgressWorkspace() {
  const vm = usePreviewProgressState()

  if (!vm.production || !vm.progressData || !vm.planningData || !vm.project || !vm.stage) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="项目或阶段不可用"
          detail="请从有权限的项目空间重新进入进度与变更。"
          action={<BackLink to="/projects" label="返回项目列表" />}
        />
      </AppPage>
    )
  }

  const stageReportVersion = vm.stageReport
    ? (vm.planningData.versions.find((item) => item.id === vm.stageReport!.baselineVersionId)
        ?.versionNo ?? '历史版本')
    : ''
  const openCorrections = vm.corrections.filter((item) => item.status !== '已完成').length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="进度与变更"
        meta={
          <>
            <ToneBadge tone="brand">
              现行基线 {vm.publishedPlan?.versionNo ?? '尚未发布'}
            </ToneBadge>
            <ToneBadge tone={vm.stageReport ? 'info' : 'neutral'} className="tabular">
              {vm.stageReport
                ? `阶段实际进度 ${vm.stageReport.reportedProgress}%（${stageReportVersion}）`
                : '阶段实际进度未填报'}
            </ToneBadge>
            <ToneBadge tone="neutral">
              {vm.actorId === vm.project.leadId
                ? '项目设总'
                : (vm.personById.get(vm.actorId)?.name ?? '项目成员')}
            </ToneBadge>
          </>
        }
        description={
          vm.stageStart && vm.stageEnd
            ? `阶段工期：${dateText(vm.stageStart)} – ${dateText(vm.stageEnd)}`
            : undefined
        }
        actions={
          <Button
            type="button"
            disabled={!vm.canReportSelected}
            tooltip={vm.canReportSelected ? '提交进度报告' : '当前身份或所选专业不可提交进度报告'}
            aria-haspopup="dialog"
            aria-expanded={vm.reportDialogOpen}
            onClick={() => vm.setReportDialogOpen(true)}
          >
            <Send size={14} aria-hidden="true" />
            提交进度报告
          </Button>
        }
      />

      <Tabs
        value={vm.workspaceView}
        onValueChange={(value) => {
          const nextView = value as ProgressTabKey
          vm.setWorkspaceView(nextView)
          vm.setSearchParams(
            (current) => {
              const next = new URLSearchParams(current)
              next.set('tab', nextView)
              return next
            },
            { replace: true },
          )
        }}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <PageToolbar
          variant="standalone"
          start={
            <TabsList aria-label="进度工作区" className="max-w-full flex-wrap">
              <TabsTrigger value="feedback" className="gap-2">
                进度反馈
                {vm.pendingReviews.length ? (
                  <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-supporting font-medium leading-none text-warning">
                    待核对 {vm.pendingReviews.length}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="correction" className="gap-2">
                偏差与纠偏
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-supporting font-medium leading-none text-muted-foreground">
                  {openCorrections}
                </span>
              </TabsTrigger>
              <TabsTrigger value="change" className="gap-2">
                计划变更
                {vm.openChange ? (
                  <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-supporting font-medium leading-none text-warning">
                    {vm.openChange.status}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="history" className="gap-2">
                变更历史
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-supporting font-medium leading-none text-muted-foreground">
                  {vm.changes.length}
                </span>
              </TabsTrigger>
            </TabsList>
          }
        />

        <ScrollableTabsContent
          value="feedback"
          aria-label="进度反馈"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          contentClassName="space-y-4"
        >
          <ProgressFeedbackTab
            stage={vm.stage}
            actorId={vm.actorId}
            planningData={vm.planningData}
            disciplines={vm.production.disciplines}
            appointedDisciplines={vm.appointedDisciplines}
            packages={vm.packages}
            visiblePackages={vm.visiblePackages}
            currentReports={vm.currentReports}
            pendingReviews={vm.pendingReviews}
            nodeById={vm.nodeById}
            personById={vm.personById}
            activeSelectedNodeId={vm.activeSelectedNodeId}
            activeWorkForActor={vm.activeWorkForActor}
            linkedReportId={vm.linkedReportId}
            onClearLinkedReport={() => vm.setLinkedReportId('')}
            disciplineFilter={vm.disciplineFilter}
            setDisciplineFilter={vm.setDisciplineFilter}
            showDelayedOnly={vm.showDelayedOnly}
            setShowDelayedOnly={vm.setShowDelayedOnly}
            onSelectReportNode={vm.selectReportNode}
            busy={vm.busy}
            runAction={vm.runAction}
            onReviewProgress={vm.reviewProgress}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="correction"
          aria-label="偏差与纠偏"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressCorrectionTab
            projectId={vm.projectId}
            stageId={vm.stageId}
            actorId={vm.actorId}
            lead={vm.lead}
            canManageCorrections={vm.canManageCorrections}
            busy={vm.busy}
            planningData={vm.planningData}
            disciplines={vm.production.disciplines}
            packages={vm.packages}
            appointments={vm.appointments}
            corrections={vm.corrections}
            openCorrections={openCorrections}
            nodeById={vm.nodeById}
            personById={vm.personById}
            runAction={vm.runAction}
            onCreateCorrection={vm.createCorrection}
            onUpdateCorrection={vm.updateCorrection}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="change"
          aria-label="计划变更"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressChangeTab
            projectId={vm.projectId}
            stageId={vm.stageId}
            actorId={vm.actorId}
            lead={vm.lead}
            busy={vm.busy}
            publishedPlan={vm.publishedPlan}
            planningData={vm.planningData}
            disciplines={vm.production.disciplines}
            packages={vm.packages}
            nodeById={vm.nodeById}
            personById={vm.personById}
            openChange={vm.openChange}
            selectedChange={vm.selectedChange}
            selectedChangeRef={vm.selectedChangeRef}
            changeReason={vm.changeReason}
            setChangeReason={vm.setChangeReason}
            changeItems={vm.changeItems}
            setChangeItems={vm.setChangeItems}
            setSelectedChangeId={vm.setSelectedChangeId}
            runAction={vm.runAction}
            onCreatePlanChange={vm.createPlanChange}
            onRevisePlanChange={vm.revisePlanChange}
            onReviewChangeImpact={vm.reviewChangeImpact}
            onSubmitChangeForApproval={vm.submitChangeForApproval}
            onDecideChangeApproval={vm.decideChangeApproval}
            onPublishChange={vm.publishChange}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="history"
          aria-label="变更历史"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressHistoryTab
            changes={vm.changes}
            visibleChanges={vm.visibleChanges}
            selectedChange={vm.selectedChange}
            changeStatusFilter={vm.changeStatusFilter}
            setChangeStatusFilter={vm.setChangeStatusFilter}
            planningData={vm.planningData}
            nodeById={vm.nodeById}
            onSelectChange={vm.selectChange}
          />
        </ScrollableTabsContent>
      </Tabs>

      <ProgressReportDialog
        open={vm.reportDialogOpen}
        onOpenChange={vm.setReportDialogOpen}
        actorName={vm.personById.get(vm.actorId)?.name ?? '项目成员'}
        publishedPlan={vm.publishedPlan}
        canReportSelected={vm.canReportSelected}
        busy={vm.busy}
        activeSelectedNodeId={vm.activeSelectedNodeId}
        reportOptions={vm.reportOptions}
        reportFormValue={vm.reportFormValue}
        selectedCurrentReport={vm.selectedCurrentReport}
        onSelectReportNode={vm.selectReportNode}
        onUpdateReportForm={vm.updateReportForm}
        onSubmit={vm.submitReport}
      />
    </AppPage>
  )
}
