import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import { Activity, Send } from '@swhi/system-ui/icons'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { AnimatedCircularProgressBar } from '@swhi/system-ui/magicui/animated-circular-progress-bar'
import {
  BackLink,
  Empty,
  PageCanvas,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { WorkspaceTabs, WorkspaceToolbar } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { dateText, today } from '@/app/utils'
import {
  getLatestStageProgress,
  type PlanChangeItemInput,
  type ProgressInput,
} from '@/services/progress'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'
import type { PlanChange } from '@/types/domain'
import { ProgressChangeTab } from './ProgressChangeTab'
import { ProgressCorrectionTab } from './ProgressCorrectionTab'
import { ProgressFeedbackTab } from './ProgressFeedbackTab'
import { ProgressHistoryTab } from './ProgressHistoryTab'
import { ProgressReportDialog } from './ProgressReportDialog'
import { disciplineName, emptyProgress, latestByTime, loadChangeDraft, type ProgressTabKey } from './shared'

export function Progress() {
  const { projectId = '', stageId = '' } = useParams()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const processedLocation = useRef('')
  const selectedChangeRef = useRef<HTMLDivElement>(null)
  const focusSelectedChange = useRef(false)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const planningData = usePlanning((state) => state.data)
  const { data: progressData } = useProgress()
  const reportProgress = useProgress((state) => state.reportProgress)
  const reviewProgress = useProgress((state) => state.reviewProgress)
  const createCorrection = useProgress((state) => state.createCorrection)
  const updateCorrection = useProgress((state) => state.updateCorrection)
  const createPlanChange = useProgress((state) => state.createPlanChange)
  const revisePlanChange = useProgress((state) => state.revisePlanChange)
  const reviewChangeImpact = useProgress((state) => state.reviewChangeImpact)
  const submitChangeForApproval = useProgress((state) => state.submitChangeForApproval)
  const decideChangeApproval = useProgress((state) => state.decideChangeApproval)
  const publishChange = useProgress((state) => state.publishChange)

  const [workspaceView, setWorkspaceView] = useState<ProgressTabKey>(() => {
    const requested = new URLSearchParams(location.search).get('tab')
    return (['feedback', 'correction', 'change', 'history'] as const).includes(requested as ProgressTabKey)
      ? (requested as ProgressTabKey)
      : 'feedback'
  })
  const [linkedReportId, setLinkedReportId] = useState('')
  const disciplineFilter = searchParams.get('discipline') ?? 'all'
  const showDelayedOnly = searchParams.get('delayed') === '1'
  const changeStatusFilter = searchParams.get('changeStatus') ?? 'all'

  const updateFilterParam = (key: string, value: string) =>
    setSearchParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setDisciplineFilter = (value: string) => updateFilterParam('discipline', value === 'all' ? '' : value)
  const setShowDelayedOnly = (value: boolean) => updateFilterParam('delayed', value ? '1' : '')
  const setChangeStatusFilter = (value: string) => updateFilterParam('changeStatus', value === 'all' ? '' : value)

  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [reportForm, setReportForm] = useState<ProgressInput | null>(null)
  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [selectedChangeId, setSelectedChangeId] = useState('')
  const [changeReason, setChangeReason] = useState<string | null>(null)
  const [changeItems, setChangeItems] = useState<PlanChangeItemInput[] | null>(null)
  const [busy, setBusy] = useState(false)

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const publishedPlan = currentPublishedPlan(planningData, projectId, stageId)
  const nodes = useMemo(() => planVersionNodes(planningData, publishedPlan), [planningData, publishedPlan])
  const rootNode = nodes.find((node) => node.parentId === null)
  const packages = nodes.filter(
    (node) => !node.isMilestone && Boolean(node.disciplineId) && nodes.every((candidate) => candidate.parentId !== node.id),
  )
  const currentReports =
    progressData?.reports.filter((report) => report.projectId === projectId && report.stageId === stageId) ?? []
  const corrections =
    progressData?.corrections.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const changes =
    progressData?.changes.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const visibleChanges = changes.filter((item) => changeStatusFilter === 'all' || item.status === changeStatusFilter)
  const stageReport = getLatestStageProgress(projectId, stageId, currentReports)
  const currentDate = today()
  const appointments =
    production?.teamAppointments.filter(
      (item) =>
        item.projectId === projectId &&
        item.stageId === stageId &&
        item.active &&
        item.effectiveFrom <= currentDate &&
        (!item.effectiveTo || item.effectiveTo >= currentDate),
    ) ?? []
  const lead = project ? actorId === project.leadId : false
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const personById = new Map((production?.people ?? []).map((person) => [person.id, person]))
  const visiblePackages = packages.filter((node) => {
    const report = latestByTime(currentReports.filter((item) => item.nodeId === node.id))
    const delayed = Boolean(report?.forecastEnd && node.endDate && report.forecastEnd > node.endDate)
    return (disciplineFilter === 'all' || node.disciplineId === disciplineFilter) && (!showDelayedOnly || delayed)
  })
  const defaultReportNodeId =
    packages.find((node) =>
      appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId),
    )?.id ??
    packages[0]?.id ??
    ''
  const activeSelectedNodeId = lead
    ? selectedNodeId
    : packages.some(
          (node) =>
            node.id === selectedNodeId &&
            appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId),
        )
      ? selectedNodeId
      : defaultReportNodeId
  const reportNode = activeSelectedNodeId ? nodeById.get(activeSelectedNodeId) : null
  const selectedCurrentReport = latestByTime(
    currentReports.filter((item) => item.nodeId === (activeSelectedNodeId || null)),
  )
  const reportFormValue = reportForm ?? {
    ...emptyProgress,
    reportedProgress: selectedCurrentReport?.reportedProgress ?? 0,
    actualStart: selectedCurrentReport?.actualStart ?? '',
    forecastStart: selectedCurrentReport?.forecastStart ?? '',
    forecastEnd: selectedCurrentReport?.forecastEnd ?? '',
  }
  const appointedDisciplines = [...new Set(appointments.map((item) => item.disciplineId))]
  const openChange = changes.find((item) => item.baseVersionId === publishedPlan?.id && item.status !== '已发布')
  const selectedChange = changes.find((item) => item.id === selectedChangeId) ?? openChange
  const packageProfessionalLead = reportNode?.disciplineId
    ? appointments.find((item) => item.disciplineId === reportNode.disciplineId && item.role === '专业负责人')
    : undefined
  const packageReviewerId =
    packageProfessionalLead?.personId === actorId ? project?.leadId : packageProfessionalLead?.personId
  const canReportSelected = activeSelectedNodeId
    ? appointments.some((item) => item.personId === actorId && item.disciplineId === reportNode?.disciplineId) &&
      Boolean(packageProfessionalLead) &&
      packageReviewerId !== actorId
    : lead
  const activeWorkForActor = appointments.some((item) => item.personId === actorId)
  const canManageCorrections =
    lead || appointments.some((item) => item.personId === actorId && item.role === '专业负责人')
  const pendingReviews = currentReports.filter((item) => item.status === '待专业核对' && item.reviewerId === actorId)
  const stageStart = rootNode?.startDate ?? stage?.start ?? ''
  const stageEnd = rootNode?.endDate ?? stage?.end ?? ''

  useEffect(() => {
    if (workspaceView === 'change' && focusSelectedChange.current && selectedChangeRef.current) {
      focusSelectedChange.current = false
      selectedChangeRef.current.focus()
    }
  }, [workspaceView, selectedChangeId])

  /* oxlint-disable react/set-state-in-effect -- Deep links select the linked report or change after progress data resolves. */
  useEffect(() => {
    if (!production || !progressData || !planningData || !project || !stage) return
    const locationKey = `${projectId}/${stageId}/${location.key}/${location.search}`
    if (processedLocation.current === locationKey) return
    processedLocation.current = locationKey

    const params = new URLSearchParams(location.search)
    const changeId = params.get('change')
    const reportId = params.get('report')
    setLinkedReportId('')
    if (changeId) {
      const change = progressData.changes.find(
        (item) => item.id === changeId && item.projectId === projectId && item.stageId === stageId,
      )
      if (!change) {
        setWorkspaceView('history')
        setSelectedChangeId('')
        notify.warning('未找到该计划变更', { description: '它可能属于其他阶段，或当前身份不可查看。' })
        return
      }
      setWorkspaceView('change')
      setSelectedChangeId(change.id)
      const draft = ['变更核对中', '变更退回'].includes(change.status) ? loadChangeDraft(change) : null
      setChangeReason(draft?.reason ?? null)
      setChangeItems(draft?.items ?? null)
    } else if (reportId) {
      const report = progressData.reports.find(
        (item) => item.id === reportId && item.projectId === projectId && item.stageId === stageId,
      )
      if (!report) {
        setWorkspaceView('feedback')
        notify.warning('未找到该进度报告', { description: '它可能属于其他阶段，或当前身份不可查看。' })
        return
      }
      setWorkspaceView('feedback')
      setLinkedReportId(report.id)
    }
  }, [location.key, location.search, projectId, stageId, production, progressData, planningData, project, stage])
  /* oxlint-enable react/set-state-in-effect */

  if (!production || !progressData || !planningData || !project || !stage) {
    return (
      <PageLayout>
        <PageCanvas>
          <Empty
            title="项目或阶段不可用"
            detail="请从有权限的项目空间重新进入进度与变更。"
            action={<BackLink to="/projects" label="返回项目列表" />}
          />
        </PageCanvas>
      </PageLayout>
    )
  }

  function runAction(action: () => unknown, success: string): boolean {
    setBusy(true)
    try {
      action()
      notify.success(success)
      return true
    } catch (error) {
      notify.error(messageOf(error, '操作失败，请稍后重试。'))
      return false
    } finally {
      setBusy(false)
    }
  }

  function submitReport(event: FormEvent) {
    event.preventDefault()
    if (!publishedPlan) return
    if (
      runAction(
        () =>
          reportProgress(projectId, stageId, activeSelectedNodeId || null, actorId, publishedPlan.id, reportFormValue),
        '进度报告已提交，历史版本已保留。',
      )
    ) {
      setReportForm(null)
      setReportDialogOpen(false)
    }
  }

  const reportOptions = [
    ...(lead ? [{ value: '', label: `阶段总体 · ${stage.name}` }] : []),
    ...packages
      .filter((node) => lead || appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId))
      .map((node) => ({ value: node.id, label: `${disciplineName(node.disciplineId, production.disciplines)} · ${node.name}` })),
  ]

  function selectReportNode(value: string) {
    const report = latestByTime(currentReports.filter((item) => item.nodeId === (value || null)))
    setSelectedNodeId(value)
    setReportForm({
      reportedProgress: report?.reportedProgress ?? 0,
      progressEvidence: '',
      actualStart: report?.actualStart ?? '',
      actualEnd: '',
      forecastStart: report?.forecastStart ?? '',
      forecastEnd: report?.forecastEnd ?? '',
    })
  }

  function updateReportForm(patch: Partial<ProgressInput>) {
    setReportForm((form) => ({ ...(form ?? reportFormValue), ...patch }))
  }

  function selectChange(change: PlanChange) {
    focusSelectedChange.current = true
    setWorkspaceView('change')
    setSelectedChangeId(change.id)
    if (['变更核对中', '变更退回'].includes(change.status)) {
      const draft = loadChangeDraft(change)
      setChangeReason(draft.reason)
      setChangeItems(draft.items)
    } else {
      setChangeReason(null)
      setChangeItems(null)
    }
  }

  const stageReportVersion = stageReport
    ? (planningData.versions.find((item) => item.id === stageReport.baselineVersionId)?.versionNo ?? '历史版本')
    : ''
  const openCorrections = corrections.filter((item) => item.status !== '已完成').length

  return (
    <PageLayout>
      <PageHeader className="pb-0" title="进度与变更">
        <ToneBadge tone="brand">
          {actorId === project.leadId ? '演示设总' : (personById.get(actorId)?.name ?? '演示成员')}
        </ToneBadge>
        <Button
          type="button"
          size="sm"
          className="h-9"
          disabled={!canReportSelected}
          title={canReportSelected ? '提交进度报告' : '当前身份或所选专业不可提交进度报告'}
          aria-haspopup="dialog"
          aria-expanded={reportDialogOpen}
          onClick={() => setReportDialogOpen(true)}
        >
          <Send size={14} aria-hidden="true" />
          提交进度报告
        </Button>
      </PageHeader>

      <Panel className="shrink-0 overflow-hidden">
        <div className="flex flex-col gap-3 px-4 py-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-x-6 sm:gap-y-2 sm:py-2.5">
          <SectionHeading className="shrink-0" icon={Activity} title="进度概览" />
          <div className="flex flex-wrap items-center gap-x-6 gap-y-3">
            <div className="min-w-0">
              <p className="text-supporting font-medium tracking-wide text-muted-foreground">当前批准基线</p>
              <p className="mt-0.5 flex flex-wrap items-baseline gap-x-2">
                <span className="text-section-title font-semibold text-foreground">
                  {publishedPlan?.versionNo ?? '尚未发布'}
                </span>
                <span className="text-supporting tabular text-muted-foreground">
                  {stageStart && stageEnd ? `${dateText(stageStart)} – ${dateText(stageEnd)}` : '尚无阶段工期'}
                </span>
              </p>
            </div>
            <div className="flex items-center gap-3">
              <div className="min-w-0">
                <p className="text-supporting font-medium tracking-wide text-muted-foreground">阶段实际进度</p>
                <p className="mt-0.5 text-control font-semibold leading-snug text-foreground">
                  {stageReport ? `${stageReport.status} · ${stageReportVersion}` : '需设总提交并核对事实依据'}
                </p>
              </div>
              {stageReport ? (
                <div className="shrink-0" role="img" aria-label={`阶段实际进度 ${stageReport.reportedProgress}%`}>
                  <AnimatedCircularProgressBar
                    value={stageReport.reportedProgress}
                    max={100}
                    min={0}
                    gaugePrimaryColor="var(--chart-1)"
                    gaugeSecondaryColor="var(--chart-grid)"
                    className="size-12 text-supporting [&>span]:after:ml-0.5 [&>span]:after:content-['%']"
                  />
                </div>
              ) : (
                <div className="grid size-12 shrink-0 place-items-center rounded-full border border-dashed border-border bg-muted/30 text-supporting text-muted-foreground">
                  未填报
                </div>
              )}
            </div>
          </div>
        </div>
      </Panel>

      <Tabs
        value={workspaceView}
        onValueChange={(value) => {
          const nextView = value as ProgressTabKey
          setWorkspaceView(nextView)
          setSearchParams(
            (current) => {
              const next = new URLSearchParams(current)
              next.set('tab', nextView)
              return next
            },
            { replace: true },
          )
        }}
        className="flex min-h-0 flex-1 flex-col gap-0"
      >
        <WorkspaceToolbar
          standalone
          className="mb-3"
          compactViewsLabel={
            workspaceView === 'feedback'
              ? '进度反馈'
              : workspaceView === 'correction'
                ? '偏差与纠偏'
                : workspaceView === 'change'
                  ? '计划变更'
                  : '变更历史'
          }
          views={
            <WorkspaceTabs aria-label="进度工作区">
              <TabsTrigger value="feedback" className="h-8 gap-2 px-3 text-control font-medium">
                进度反馈
                {pendingReviews.length ? (
                  <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-supporting font-medium leading-none text-warning">
                    待核对 {pendingReviews.length}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="correction" className="h-8 gap-2 px-3 text-control font-medium">
                偏差与纠偏
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-supporting font-medium leading-none text-muted-foreground">
                  {openCorrections}
                </span>
              </TabsTrigger>
              <TabsTrigger value="change" className="h-8 gap-2 px-3 text-control font-medium">
                计划变更
                {openChange ? (
                  <span className="rounded-full bg-warning-soft px-1.5 py-0.5 text-supporting font-medium leading-none text-warning">
                    {openChange.status}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="history" className="h-8 gap-2 px-3 text-control font-medium">
                变更历史
                <span className="rounded-full bg-muted px-1.5 py-0.5 text-supporting font-medium leading-none text-muted-foreground">
                  {changes.length}
                </span>
              </TabsTrigger>
            </WorkspaceTabs>
          }
        />

        <ScrollableTabsContent
          value="feedback"
          aria-label="进度反馈"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          contentClassName="space-y-4"
        >
          <ProgressFeedbackTab
            stage={stage}
            actorId={actorId}
            planningData={planningData}
            disciplines={production.disciplines}
            appointedDisciplines={appointedDisciplines}
            packages={packages}
            visiblePackages={visiblePackages}
            currentReports={currentReports}
            pendingReviews={pendingReviews}
            nodeById={nodeById}
            personById={personById}
            activeSelectedNodeId={activeSelectedNodeId}
            activeWorkForActor={activeWorkForActor}
            linkedReportId={linkedReportId}
            onClearLinkedReport={() => setLinkedReportId('')}
            disciplineFilter={disciplineFilter}
            setDisciplineFilter={setDisciplineFilter}
            showDelayedOnly={showDelayedOnly}
            setShowDelayedOnly={setShowDelayedOnly}
            onSelectReportNode={selectReportNode}
            busy={busy}
            runAction={runAction}
            onReviewProgress={reviewProgress}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="correction"
          aria-label="偏差与纠偏"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressCorrectionTab
            projectId={projectId}
            stageId={stageId}
            actorId={actorId}
            lead={lead}
            canManageCorrections={canManageCorrections}
            busy={busy}
            planningData={planningData}
            disciplines={production.disciplines}
            packages={packages}
            appointments={appointments}
            corrections={corrections}
            openCorrections={openCorrections}
            nodeById={nodeById}
            personById={personById}
            runAction={runAction}
            onCreateCorrection={createCorrection}
            onUpdateCorrection={updateCorrection}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="change"
          aria-label="计划变更"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressChangeTab
            projectId={projectId}
            stageId={stageId}
            actorId={actorId}
            lead={lead}
            busy={busy}
            publishedPlan={publishedPlan}
            planningData={planningData}
            disciplines={production.disciplines}
            packages={packages}
            nodeById={nodeById}
            personById={personById}
            openChange={openChange}
            selectedChange={selectedChange}
            selectedChangeRef={selectedChangeRef}
            changeReason={changeReason}
            setChangeReason={setChangeReason}
            changeItems={changeItems}
            setChangeItems={setChangeItems}
            setSelectedChangeId={setSelectedChangeId}
            runAction={runAction}
            onCreatePlanChange={createPlanChange}
            onRevisePlanChange={revisePlanChange}
            onReviewChangeImpact={reviewChangeImpact}
            onSubmitChangeForApproval={submitChangeForApproval}
            onDecideChangeApproval={decideChangeApproval}
            onPublishChange={publishChange}
          />
        </ScrollableTabsContent>

        <ScrollableTabsContent
          value="history"
          aria-label="变更历史"
          className="m-0 min-h-0 flex-1 focus-visible:outline-none"
        >
          <ProgressHistoryTab
            changes={changes}
            visibleChanges={visibleChanges}
            selectedChange={selectedChange}
            changeStatusFilter={changeStatusFilter}
            setChangeStatusFilter={setChangeStatusFilter}
            planningData={planningData}
            nodeById={nodeById}
            onSelectChange={selectChange}
          />
        </ScrollableTabsContent>
      </Tabs>

      <ProgressReportDialog
        open={reportDialogOpen}
        onOpenChange={setReportDialogOpen}
        actorName={personById.get(actorId)?.name ?? '演示身份'}
        publishedPlan={publishedPlan}
        canReportSelected={canReportSelected}
        busy={busy}
        activeSelectedNodeId={activeSelectedNodeId}
        reportOptions={reportOptions}
        reportFormValue={reportFormValue}
        selectedCurrentReport={selectedCurrentReport}
        onSelectReportNode={selectReportNode}
        onUpdateReportForm={updateReportForm}
        onSubmit={submitReport}
      />
    </PageLayout>
  )
}
