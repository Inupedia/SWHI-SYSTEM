import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { TableViewport, WorkspaceChoice, WorkspaceTabs, WorkspaceToolbar } from '@swhi/system-ui/patterns/workspace'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  Check,
  ClipboardCheck,
  ListChecks,
  Plus,
  RefreshCw,
  Send,
  ShieldCheck,
  Sparkles,
} from '@swhi/system-ui/icons'
import {
  BackLink,
  Empty,
  KeyValue,
  PageCanvas,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { dateText, today } from '@/app/utils'
import {
  getLatestStageProgress,
  type PlanChangeInput,
  type PlanChangeItemInput,
  type ProgressInput,
} from '@/services/progress'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'
import type { PlanChange, PlanNode } from '@/types/domain'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Label } from '@swhi/system-ui/ui/label'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'
import { AnimatedCircularProgressBar } from '@swhi/system-ui/magicui/animated-circular-progress-bar'

const emptyProgress: ProgressInput = {
  reportedProgress: 0, progressEvidence: '', actualStart: '', actualEnd: '', forecastStart: '', forecastEnd: '',
}
const defaultOpinion = '已核对专业成果、实际进展及预计完成日期。'
const planChangeStatuses = ['变更核对中', '变更待审批', '变更退回', '批准待发布', '已发布'] as const
const progressTones = ['bg-chart-1', 'bg-chart-2', 'bg-chart-3', 'bg-chart-4', 'bg-chart-5'] as const

function latestByTime<T extends { reportedAt: string }>(records: T[]) {
  return [...records].sort((a, b) => b.reportedAt.localeCompare(a.reportedAt))[0]
}
function disciplineName(id: string | null, disciplines: { id: string; name: string }[]) {
  return disciplines.find((item) => item.id === id)?.name ?? '阶段'
}
function initials(name: string | undefined) {
  return name?.slice(0, 1) ?? '—'
}
function inputFromNode(node: PlanNode): PlanChangeItemInput {
  return {
    nodeId: node.id, proposedStartDate: node.startDate, proposedEndDate: node.endDate,
    proposedHandoffDate: node.handoffDate, proposedOutputRequirement: node.outputRequirement,
    impactScope: '', deliverableImpact: '',
  }
}
function loadChangeDraft(change: PlanChange): PlanChangeInput {
  return { reason: change.reason, items: change.items.map((item) => ({ ...item })) }
}
function progressWidth(value: number | undefined) {
  return Math.max(0, Math.min(100, value ?? 0))
}

function StepIndex({ value }: { value: number }) {
  return (
    <span className="grid size-6 shrink-0 place-items-center rounded-full bg-accent text-supporting font-semibold text-accent-foreground">
      {value}
    </span>
  )
}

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
  const [workspaceView, setWorkspaceView] = useState<'feedback' | 'correction' | 'change' | 'history'>(() => {
    const requested = new URLSearchParams(location.search).get('tab')
    return (['feedback', 'correction', 'change', 'history'] as const).includes(requested as 'feedback')
      ? requested as 'feedback' | 'correction' | 'change' | 'history'
      : 'feedback'
  })
  const [linkedReportId, setLinkedReportId] = useState('')
  const disciplineFilter = searchParams.get('discipline') ?? 'all'
  const showDelayedOnly = searchParams.get('delayed') === '1'
  const changeStatusFilter = searchParams.get('changeStatus') ?? 'all'
  const updateFilterParam = (key: string, value: string) => setSearchParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setDisciplineFilter = (value: string) => updateFilterParam('discipline', value === 'all' ? '' : value)
  const setShowDelayedOnly = (value: boolean) => updateFilterParam('delayed', value ? '1' : '')
  const setChangeStatusFilter = (value: string) => updateFilterParam('changeStatus', value === 'all' ? '' : value)
  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [reportForm, setReportForm] = useState<ProgressInput | null>(null)
  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [correctionNodeId, setCorrectionNodeId] = useState('')
  const [correctionOwnerId, setCorrectionOwnerId] = useState('')
  const [correctionAction, setCorrectionAction] = useState('')
  const [correctionDue, setCorrectionDue] = useState('')
  const [correctionResults, setCorrectionResults] = useState<Record<string, string>>({})
  const [reviewNotes, setReviewNotes] = useState<Record<string, string>>({})
  const [selectedChangeId, setSelectedChangeId] = useState('')
  const [changeReason, setChangeReason] = useState<string | null>(null)
  const [changeItems, setChangeItems] = useState<PlanChangeItemInput[] | null>(null)
  const [changeOpinion, setChangeOpinion] = useState(defaultOpinion)
  const [approvalOpinion, setApprovalOpinion] = useState('同意，按专业影响核对意见执行。')
  const [busy, setBusy] = useState(false)

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const publishedPlan = currentPublishedPlan(planningData, projectId, stageId)
  const nodes = useMemo(() => planVersionNodes(planningData, publishedPlan), [planningData, publishedPlan])
  const rootNode = nodes.find((node) => node.parentId === null)
  const packages = nodes.filter((node) => !node.isMilestone && Boolean(node.disciplineId) && nodes.every((candidate) => candidate.parentId !== node.id))
  const currentReports = progressData?.reports.filter((report) => report.projectId === projectId && report.stageId === stageId) ?? []
  const corrections = progressData?.corrections.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const changes = progressData?.changes.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const visibleChanges = changes.filter((item) => changeStatusFilter === 'all' || item.status === changeStatusFilter)
  const stageReport = getLatestStageProgress(projectId, stageId, currentReports)
  const currentDate = today()
  const appointments = production?.teamAppointments.filter((item) =>
    item.projectId === projectId && item.stageId === stageId && item.active &&
    item.effectiveFrom <= currentDate && (!item.effectiveTo || item.effectiveTo >= currentDate),
  ) ?? []
  const lead = project ? actorId === project.leadId : false
  const nodeById = new Map(nodes.map((node) => [node.id, node]))
  const personById = new Map((production?.people ?? []).map((person) => [person.id, person]))
  const visiblePackages = packages.filter((node) => {
    const report = latestByTime(currentReports.filter((item) => item.nodeId === node.id))
    const delayed = Boolean(report?.forecastEnd && node.endDate && report.forecastEnd > node.endDate)
    return (disciplineFilter === 'all' || node.disciplineId === disciplineFilter) && (!showDelayedOnly || delayed)
  })
  const defaultReportNodeId = packages.find((node) => appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId))?.id ?? packages[0]?.id ?? ''
  const activeSelectedNodeId = lead
    ? selectedNodeId
    : packages.some((node) => node.id === selectedNodeId && appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId))
      ? selectedNodeId
      : defaultReportNodeId
  const reportNode = activeSelectedNodeId ? nodeById.get(activeSelectedNodeId) : null
  const selectedCurrentReport = latestByTime(currentReports.filter((item) => item.nodeId === (activeSelectedNodeId || null)))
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
  const editingChange = selectedChange && ['变更核对中', '变更退回'].includes(selectedChange.status) ? selectedChange : null
  const canEditChange = !selectedChange || Boolean(editingChange) || selectedChange.status === '已发布'
  const changeReasonValue = changeReason ?? editingChange?.reason ?? ''
  const defaultChangeItems = packages[0] ? [inputFromNode(packages[0])] : []
  const changeItemsValue = changeItems ?? editingChange?.items.map((item) => ({ ...item })) ?? defaultChangeItems
  const packageProfessionalLead = reportNode?.disciplineId
    ? appointments.find((item) => item.disciplineId === reportNode.disciplineId && item.role === '专业负责人')
    : undefined
  const packageReviewerId = packageProfessionalLead?.personId === actorId ? project?.leadId : packageProfessionalLead?.personId
  const canReportSelected = activeSelectedNodeId
    ? appointments.some((item) => item.personId === actorId && item.disciplineId === reportNode?.disciplineId) &&
      Boolean(packageProfessionalLead) && packageReviewerId !== actorId
    : lead
  const activeCorrectionNodeId = correctionNodeId || packages[0]?.id || ''
  const ownersForCorrection = appointments.filter((item) => item.disciplineId === nodeById.get(activeCorrectionNodeId)?.disciplineId)
  const activeCorrectionOwnerId = correctionOwnerId || ownersForCorrection.find((item) => item.role === '专业负责人')?.personId || ownersForCorrection[0]?.personId || ''
  const activeWorkForActor = appointments.some((item) => item.personId === actorId)
  const canManageCorrections = lead || appointments.some((item) => item.personId === actorId && item.role === '专业负责人')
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
      const change = progressData.changes.find((item) => item.id === changeId && item.projectId === projectId && item.stageId === stageId)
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
      const report = progressData.reports.find((item) => item.id === reportId && item.projectId === projectId && item.stageId === stageId)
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

  const disciplineList = production.disciplines
  const progressTone = (disciplineId: string | null) => {
    const index = disciplineList.findIndex((item) => item.id === disciplineId)
    return progressTones[(index < 0 ? 0 : index) % progressTones.length]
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
    if (runAction(() => reportProgress(projectId, stageId, activeSelectedNodeId || null, actorId, publishedPlan.id, reportFormValue), '进度报告已提交，历史版本已保留。')) {
      setReportForm(null)
      setReportDialogOpen(false)
    }
  }

  function submitCorrection(event: FormEvent) {
    event.preventDefault()
    if (runAction(() => createCorrection(projectId, stageId, actorId, {
      nodeId: activeCorrectionNodeId, ownerId: activeCorrectionOwnerId, dueDate: correctionDue, action: correctionAction,
    }), '纠偏措施已登记，并已加入责任人待办。')) {
      setCorrectionAction('')
    }
  }

  function submitChange(event: FormEvent) {
    event.preventDefault()
    const input = { reason: changeReasonValue, items: changeItemsValue }
    if (selectedChange && ['变更核对中', '变更退回'].includes(selectedChange.status)) {
      runAction(() => revisePlanChange(selectedChange.id, actorId, input, selectedChange.revision), '变更修订已保存，受影响专业需要重新核对。')
      setSelectedChangeId(selectedChange.id)
    } else {
      runAction(() => {
        const created = createPlanChange(projectId, stageId, actorId, input)
        setSelectedChangeId(created.id)
        return created
      }, '变更申请已建立；现行批准基线保持不变。')
    }
  }

  function addChangeItem() {
    const used = new Set(changeItemsValue.map((item) => item.nodeId))
    const next = packages.find((node) => !used.has(node.id))
    if (next) setChangeItems([...changeItemsValue, inputFromNode(next)])
  }

  function updateChangeItem(index: number, field: keyof PlanChangeItemInput, value: string) {
    setChangeItems(changeItemsValue.map((item, current) => {
      if (current !== index) return item
      if (field === 'nodeId') {
        const node = nodeById.get(value)
        return node ? { ...inputFromNode(node), impactScope: item.impactScope, deliverableImpact: item.deliverableImpact } : item
      }
      return { ...item, [field]: value }
    }))
  }

  const reportOptions = [
    ...(lead ? [{ value: '', label: `阶段总体 · ${stage.name}` }] : []),
    ...packages.filter((node) => lead || appointments.some((item) => item.personId === actorId && item.disciplineId === node.disciplineId)).map((node) => ({ value: node.id, label: `${disciplineName(node.disciplineId, production.disciplines)} · ${node.name}` })),
  ]

  function selectReportNode(value: string) {
    const report = latestByTime(currentReports.filter((item) => item.nodeId === (value || null)))
    setSelectedNodeId(value)
    setReportForm({
      reportedProgress: report?.reportedProgress ?? 0, progressEvidence: '',
      actualStart: report?.actualStart ?? '', actualEnd: '',
      forecastStart: report?.forecastStart ?? '', forecastEnd: report?.forecastEnd ?? '',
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
    ? planningData.versions.find((item) => item.id === stageReport.baselineVersionId)?.versionNo ?? '历史版本'
    : ''
  const openCorrections = corrections.filter((item) => item.status !== '已完成').length

  return (
    <PageLayout>
      <PageHeader
        className="pb-0"
        title="进度与变更"
      >
        <ToneBadge tone="brand">{actorId === project.leadId ? '演示设总' : personById.get(actorId)?.name ?? '演示成员'}</ToneBadge>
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
          <SectionHeading
            className="shrink-0"
            icon={Activity}
            title="进度概览"
          />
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
          const nextView = value as 'feedback' | 'correction' | 'change' | 'history'
          setWorkspaceView(nextView)
          setSearchParams((current) => {
            const next = new URLSearchParams(current)
            next.set('tab', nextView)
            return next
          }, { replace: true })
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

        <ScrollableTabsContent value="feedback" aria-label="进度反馈" className="m-0 min-h-0 flex-1 focus-visible:outline-none" contentClassName="space-y-4">
          {linkedReportId ? (() => {
            const report = currentReports.find((item) => item.id === linkedReportId)
            if (!report) {
              return (
                <Panel className="p-4">
                  <p role="status" className="text-control text-muted-foreground">该报告已不可用。</p>
                </Panel>
              )
            }
            const baseline = planningData.versions.find((version) => version.id === report.baselineVersionId)
            const linkedNode = planVersionNodes(planningData, baseline ?? null).find((node) => node.id === report.nodeId)
            return (
              <section aria-labelledby="linked-report-title">
                <Panel as="div" className="overflow-hidden">
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-border p-4">
                  <div className="min-w-0">
                    <h2 id="linked-report-title" className="flex items-center gap-2 text-section-title font-semibold wrap-anywhere text-foreground">
                      <ClipboardCheck size={16} className="text-muted-foreground" aria-hidden="true" />
                      进度报告记录
                    </h2>
                    <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
                      {linkedNode?.name ?? (report.nodeId ? '历史计划节点' : stage.name)} · {baseline?.versionNo ?? '历史基线'} · 第 {report.revision} 次报告
                    </p>
                  </div>
                  <Button type="button" variant="ghost" size="sm" className="h-8 text-muted-foreground" onClick={() => setLinkedReportId('')}>
                    关闭记录
                  </Button>
                </div>
                <div className="space-y-3 p-4">
                  <dl className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                    <KeyValue label="实际进度">
                      <span className="tabular font-semibold">{report.reportedProgress}%</span>
                    </KeyValue>
                    <KeyValue label="质量状态">{report.qualityStatus}</KeyValue>
                    <KeyValue label="核对状态">{report.status}</KeyValue>
                    <KeyValue label="报告人">{personById.get(report.reporterId)?.name ?? '未知'}</KeyValue>
                  </dl>
                  <p className="text-control leading-relaxed text-muted-foreground">
                    <strong className="font-semibold text-foreground">成果或办理事实依据</strong> {report.progressEvidence}
                  </p>
                  <p className="text-supporting leading-relaxed text-muted-foreground">
                    报告日期 {dateText(report.reportedAt)} · 核对人 {personById.get(report.reviewerId)?.name ?? '未知'}
                    {report.reviewedAt ? ` · 核对日期 ${dateText(report.reviewedAt)}` : ''}
                  </p>
                  {report.reviewNote ? (
                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      <strong className="font-semibold text-foreground">核对意见</strong> {report.reviewNote}
                    </p>
                  ) : null}
                  <p className="text-supporting leading-relaxed text-muted-foreground">
                    实际 {report.actualStart || '—'} 至 {report.actualEnd || '—'} · 预计 {report.forecastStart || '—'} 至 {report.forecastEnd || '—'}
                  </p>
                </div>
                </Panel>
              </section>
            )
          })() : null}

          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading
                icon={Activity}
                title="专业进度"
                description="报告记录必须有成果或办理事实依据，100% 仅限质量通过后填写。"
                actions={
                  <div className="flex flex-wrap items-end gap-2">
                    <Button
                      type="button"
                      variant={showDelayedOnly ? 'secondary' : 'outline'}
                      className="h-10 gap-1.5"
                      aria-pressed={showDelayedOnly}
                      onClick={() => setShowDelayedOnly(!showDelayedOnly)}
                    >
                      <ArrowDownRight size={14} aria-hidden="true" />
                      仅看预计延期
                    </Button>
                    <SelectControl
                      label="筛选专业"
                      value={disciplineFilter}
                      onChange={setDisciplineFilter}
                      options={[
                        { value: 'all', label: '全部专业' },
                        ...appointedDisciplines.map((id) => ({ value: id, label: disciplineName(id, production.disciplines) })),
                      ]}
                      size="standard"
                    />
                  </div>
                }
              />
            </div>
            <div className="p-4">
              {visiblePackages.length ? (
                <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
                  {visiblePackages.map((node) => {
                    const report = latestByTime(currentReports.filter((item) => item.nodeId === node.id))
                    const owner = personById.get(node.ownerId ?? '')
                    const delayed = Boolean(report?.forecastEnd && node.endDate && report.forecastEnd > node.endDate)
                    const selected = activeSelectedNodeId === node.id
                    const width = progressWidth(report?.reportedProgress)
                    return (
                      <div key={node.id} className="h-full">
                        <WorkspaceChoice
                          selected={selected}
                          onClick={() => selectReportNode(node.id)}
                          className={cn(
                            'flex h-full w-full flex-col gap-2.5 rounded-xl p-4 text-left transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                            selected
                              ? 'bg-accent/70 ring-1 ring-inset ring-primary/25'
                              : 'bg-surface-secondary/75 hover:bg-surface-secondary',
                          )}
                        >
                          <span className="flex flex-wrap items-center justify-between gap-2">
                            <span className="inline-flex h-5 items-center rounded-full bg-accent px-2 text-supporting font-medium leading-none text-accent-foreground">
                              {disciplineName(node.disciplineId, production.disciplines)}
                            </span>
                            <span
                              className={cn(
                                'inline-flex items-center gap-1 text-supporting',
                                delayed ? 'font-medium text-warning' : 'text-muted-foreground',
                              )}
                            >
                              {delayed ? (
                                <>
                                  <ArrowDownRight size={13} aria-hidden="true" />
                                  预计延期
                                </>
                              ) : (
                                '计划内'
                              )}
                            </span>
                          </span>
                          <strong className="line-clamp-2 text-control font-semibold leading-snug text-foreground">{node.name}</strong>
                          <span className="flex items-center gap-1.5 text-supporting text-muted-foreground">
                            <span
                              className="grid size-6 shrink-0 place-items-center rounded-full border border-border bg-muted text-supporting font-medium text-foreground"
                              aria-hidden="true"
                            >
                              {initials(owner?.name)}
                            </span>
                            <span className="truncate">
                              {owner?.name ?? '未指定负责人'} · {dateText(node.startDate)} 至 {dateText(node.endDate)}
                            </span>
                          </span>
                          <span className="mt-auto block space-y-1">
                            <span className="block h-1.5 w-full overflow-hidden rounded-full bg-muted" aria-hidden="true">
                              <span
                                className={cn('block h-full rounded-full transition-all', progressTone(node.disciplineId))}
                                style={{ width: `${width}%` }}
                              />
                            </span>
                            <span className="flex items-center justify-between gap-2">
                              <strong className="tabular text-control font-semibold text-foreground">
                                {report ? `${report.reportedProgress}%` : '未填报'}
                              </strong>
                              <small className="min-w-0 truncate text-supporting text-muted-foreground">
                                {report ? `${report.status} · ${report.qualityStatus}` : '等待实际进度反馈'}
                              </small>
                            </span>
                          </span>
                          <span className="flex flex-wrap items-center gap-x-3 gap-y-0.5 border-t border-border pt-2 text-supporting text-muted-foreground">
                            <span>预计 {report?.forecastEnd ? dateText(report.forecastEnd) : '未反馈'}</span>
                            <span>
                              实际 {report?.actualEnd ? dateText(report.actualEnd) : report?.actualStart ? `自 ${dateText(report.actualStart)} 起` : '未开始'}
                            </span>
                          </span>
                        </WorkspaceChoice>
                      </div>
                    )
                  })}
                </div>
              ) : (
                <Empty
                  title={packages.length ? '没有符合筛选条件的专业工作包' : '当前基线没有可跟踪的专业工作包'}
                  detail={
                    packages.length
                      ? '可清除专业或延期筛选查看全部工作包。'
                      : '先在策划计划中发布包含专业节点的批准基线。'
                  }
                  action={
                    packages.length ? (
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => {
                          setDisciplineFilter('all')
                          setShowDelayedOnly(false)
                        }}
                      >
                        清除筛选
                      </Button>
                    ) : undefined
                  }
                  className="min-h-[220px]"
                />
              )}
            </div>
          </Panel>

          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading
                icon={ListChecks}
                title="待我核对"
                actions={
                  <ToneBadge tone="warning">
                    {pendingReviews.length} 项
                  </ToneBadge>
                }
              />
            </div>
            {pendingReviews.length ? (
              <TableViewport
                className="max-h-[560px] rounded-none border-0"
                aria-label="待我核对的进度报告"
              >
                <Table containerProps={null} className="min-w-[920px] text-control">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4">工作包 / 报告</TableHead>
                      <TableHead>成果或办理事实依据</TableHead>
                      <TableHead className="w-[280px]">核对意见</TableHead>
                      <TableHead className="pr-4 text-right">
                        <span className="sr-only">操作</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {pendingReviews.map((report) => {
                      const node = nodeById.get(report.nodeId ?? '')
                      const noteId = `progress-review-${report.id}`
                      return (
                        <TableRow key={report.id} className="align-top">
                          <TableCell className="pl-4">
                            <strong className="block text-control font-semibold text-foreground">{node?.name ?? stage.name}</strong>
                            <span className="mt-0.5 block text-supporting text-muted-foreground">
                              {disciplineName(node?.disciplineId ?? null, production.disciplines)} · {personById.get(report.reporterId)?.name ?? '未知报告人'} · {report.reportedProgress}%
                            </span>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              <Status value="待核对" />
                            </div>
                          </TableCell>
                          <TableCell>
                            <p className="max-w-[420px] text-control leading-relaxed text-muted-foreground">{report.progressEvidence}</p>
                          </TableCell>
                          <TableCell className="align-top">
                            <div className="grid gap-1.5">
                              <Label htmlFor={noteId} className="text-control font-medium tracking-wide text-foreground">
                                核对意见<span className="ml-0.5 font-semibold text-danger" aria-hidden="true">*</span>
                              </Label>
                              <Textarea
                                id={noteId}
                                value={reviewNotes[report.id] ?? ''}
                                onChange={(event) =>
                                  setReviewNotes((current) => ({ ...current, [report.id]: event.target.value }))
                                }
                                placeholder="请填写核对结论或退回补充原因"
                                className="min-h-16 text-control"
                              />
                            </div>
                          </TableCell>
                          <TableCell className="pr-4 text-right">
                            <div className="flex flex-col items-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                size="sm"
                                className="h-8"
                                disabled={busy || !(reviewNotes[report.id] ?? '').trim()}
                                onClick={() => {
                                  const note = (reviewNotes[report.id] ?? '').trim()
                                  if (runAction(() => reviewProgress(report.id, actorId, '退回', note), '进度报告已退回，并保留意见。')) {
                                    setReviewNotes((current) => {
                                      const next = { ...current }
                                      delete next[report.id]
                                      return next
                                    })
                                  }
                                }}
                              >
                                退回补充
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                className="h-8"
                                disabled={busy || !(reviewNotes[report.id] ?? '').trim()}
                                onClick={() => {
                                  const note = (reviewNotes[report.id] ?? '').trim()
                                  if (runAction(() => reviewProgress(report.id, actorId, '已核对', note), '进度报告已核对。')) {
                                    setReviewNotes((current) => {
                                      const next = { ...current }
                                      delete next[report.id]
                                      return next
                                    })
                                  }
                                }}
                              >
                                <Check size={14} aria-hidden="true" />
                                确认核对
                              </Button>
                            </div>
                          </TableCell>
                        </TableRow>
                      )
                    })}
                  </TableBody>
                </Table>
              </TableViewport>
            ) : (
              <div className="p-4">
                <Empty
                  title="没有待我核对的进度"
                  detail={activeWorkForActor ? '新报告提交后会出现在这里。' : '切换到该专业有效负责人演示身份后可核对。'}
                  className="min-h-[200px]"
                />
              </div>
            )}
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="correction" aria-label="偏差与纠偏" className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading
                icon={RefreshCw}
                title="进度偏差与纠偏"
                actions={<ToneBadge tone={openCorrections ? 'warning' : 'neutral'}>{openCorrections} 项待办理</ToneBadge>}
              />
            </div>
            <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,360px)_minmax(0,1fr)]">
              <div className="rounded-xl border border-border bg-muted/20 p-3.5">
                <form className="grid gap-3" onSubmit={submitCorrection}>
                  <FormField label="关联工作包" required>
                    <SelectControl
                      label="纠偏工作包"
                      value={activeCorrectionNodeId}
                      onChange={(value) => {
                        setCorrectionNodeId(value)
                        const disciplineId = nodeById.get(value)?.disciplineId
                        const owners = appointments.filter((item) => item.disciplineId === disciplineId)
                        setCorrectionOwnerId(owners.find((item) => item.role === '专业负责人')?.personId ?? owners[0]?.personId ?? '')
                      }}
                      options={packages.map((node) => ({ value: node.id, label: `${disciplineName(node.disciplineId, production.disciplines)} · ${node.name}` }))}
                      disabled={!packages.length}
                    />
                  </FormField>
                  <FormField label="责任人" required>
                    <SelectControl
                      label="纠偏责任人"
                      value={activeCorrectionOwnerId}
                      onChange={setCorrectionOwnerId}
                      options={ownersForCorrection.map((item) => ({ value: item.personId, label: `${personById.get(item.personId)?.name ?? item.personId} · ${item.role}` }))}
                      disabled={!ownersForCorrection.length}
                    />
                  </FormField>
                  <FormField label="完成期限" required>
                    <DatePicker
                      required
                      value={correctionDue}
                      onChange={setCorrectionDue}
                      className="h-10 text-control"
                      aria-label="完成期限"
                    />
                  </FormField>
                  <FormField label="纠偏措施" required>
                    <Textarea
                      required
                      maxLength={2000}
                      value={correctionAction}
                      onChange={(event) => setCorrectionAction(event.target.value)}
                      placeholder="明确可执行的追回或协调动作。"
                      className="min-h-20 text-control"
                      aria-label="纠偏措施"
                    />
                  </FormField>
                  <div className="flex flex-col gap-2 border-t border-border pt-3">
                    <p className="text-supporting leading-relaxed text-muted-foreground">措施将生成责任人待办，完成时需记录实施结果。</p>
                    <Button
                      type="submit"
                      className="h-10 self-start"
                      disabled={busy || !canManageCorrections || !packages.length || !ownersForCorrection.length}
                    >
                      <Plus size={14} aria-hidden="true" />
                      登记纠偏
                    </Button>
                  </div>
                </form>
              </div>

              <div className="min-w-0">
                {corrections.length ? (
                  <TableViewport
                    className="max-h-[560px]"
                    aria-label="纠偏措施列表"
                  >
                    <Table containerProps={null} className="min-w-[960px] text-control">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-4">工作包</TableHead>
                          <TableHead>责任人 / 期限</TableHead>
                          <TableHead>纠偏措施与结果</TableHead>
                          <TableHead>状态</TableHead>
                          <TableHead className="pr-4">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {corrections.map((item) => {
                          const canAct =
                            item.status !== '已完成' &&
                            (lead ||
                              actorId === item.ownerId ||
                              appointments.some((appointment) =>
                                appointment.personId === actorId &&
                                appointment.role === '专业负责人' &&
                                appointment.disciplineId === nodeById.get(item.nodeId)?.disciplineId,
                              ))
                          return (
                            <TableRow key={item.id} className="align-top">
                              <TableCell className="pl-4">
                                <strong className="block text-control font-semibold text-foreground">
                                  {nodeById.get(item.nodeId)?.name ?? '历史计划节点'}
                                </strong>
                                <span className="mt-0.5 block text-supporting text-muted-foreground">
                                  创建于 {dateText(item.createdAt.slice(0, 10))} · 关联基线 {planningData.versions.find((version) => version.id === item.baselineVersionId)?.versionNo ?? '历史版本'}
                                </span>
                              </TableCell>
                              <TableCell>
                                {personById.get(item.ownerId)?.name ?? '未指定责任人'}
                                <span className="mt-0.5 block text-supporting text-muted-foreground">到期 {dateText(item.dueDate)}</span>
                              </TableCell>
                              <TableCell>
                                <p className="max-w-[360px] text-control leading-relaxed text-muted-foreground">{item.action}</p>
                                {item.result ? (
                                  <p className="mt-1.5 rounded-lg bg-muted/60 px-2.5 py-1.5 text-supporting leading-relaxed text-muted-foreground">
                                    办理结果：{item.result}
                                  </p>
                                ) : null}
                              </TableCell>
                              <TableCell>
                                <Status value={item.status} />
                              </TableCell>
                              <TableCell className="pr-4">
                                {canAct ? (
                                  <div className="flex min-w-[220px] flex-col gap-2">
                                    <Label htmlFor={`correction-result-${item.id}`} className="sr-only">
                                      纠偏结果
                                    </Label>
                                    <Input
                                      id={`correction-result-${item.id}`}
                                      value={correctionResults[item.id] ?? ''}
                                      onChange={(event) => setCorrectionResults((results) => ({ ...results, [item.id]: event.target.value }))}
                                      placeholder="填写实施结果后完成"
                                      className="h-10 text-control"
                                    />
                                    <div className="flex flex-wrap gap-2">
                                      {item.status === '待办理' ? (
                                        <Button
                                          type="button"
                                          variant="outline"
                                          size="sm"
                                          className="h-8"
                                          disabled={busy}
                                          onClick={() =>
                                            runAction(
                                              () => updateCorrection(item.id, actorId, '进行中', correctionResults[item.id] ?? '已接收，正在落实纠偏措施。'),
                                              '纠偏状态已更新为进行中。',
                                            )
                                          }
                                        >
                                          开始办理
                                        </Button>
                                      ) : null}
                                      <Button
                                        type="button"
                                        size="sm"
                                        className="h-8"
                                        disabled={busy || !(correctionResults[item.id] ?? '').trim()}
                                        onClick={() => runAction(() => updateCorrection(item.id, actorId, '已完成', correctionResults[item.id]), '纠偏已完成，办理结果已留档。')}
                                      >
                                        完成
                                      </Button>
                                    </div>
                                  </div>
                                ) : (
                                  <span className="text-supporting text-muted-foreground">—</span>
                                )}
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </TableViewport>
                ) : (
                  <Empty
                    title="暂无纠偏措施"
                    detail="发现预计日期晚于批准日期时，可登记有责任人和期限的措施。"
                    className="min-h-[240px]"
                  />
                )}
              </div>
            </div>
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="change" aria-label="计划变更" className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="overflow-hidden">
            <div className="border-b border-border p-4">
              <SectionHeading
                icon={ClipboardCheck}
                title="计划变更"
                description={publishedPlan?.versionNo}
                actions={openChange ? <Status value={openChange.status} /> : <ToneBadge tone="neutral">无待处理变更</ToneBadge>}
              />
            </div>
            <div className="grid xl:grid-cols-[minmax(0,1.35fr)_minmax(0,0.65fr)]">
              <div className="min-w-0 p-4">
                {lead ? (
                  <form className="space-y-4" onSubmit={submitChange}>
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h3 className="text-body font-semibold text-foreground">
                          {selectedChange && ['变更退回', '变更核对中'].includes(selectedChange.status) ? '修订变更申请' : '提出计划变更'}
                        </h3>
                        <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">
                          仅设总可发起。发布前当前基线仍为 {publishedPlan?.versionNo ?? '—'}。
                        </p>
                      </div>
                      {selectedChange ? <Status value={selectedChange.status} /> : null}
                    </div>
                    {selectedChange && !canEditChange ? (
                      <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-supporting leading-relaxed text-muted-foreground">
                        <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                        申请已进入审批或待发布状态，变更内容已锁定；待完成本次流程后再基于新基线申请。
                      </p>
                    ) : null}
                    <fieldset className="grid min-w-0 gap-4" disabled={!canEditChange}>
                      <FormField label="变更原因" required>
                        <Textarea
                          required
                          maxLength={5000}
                          value={changeReasonValue}
                          onChange={(event) => setChangeReason(event.target.value)}
                          placeholder="说明导致工期、里程碑或交付要求变化的依据。"
                          className="min-h-20 text-control"
                          aria-label="变更原因"
                        />
                      </FormField>
                      {changeItemsValue.map((item, index) => {
                        const oldNode = nodeById.get(item.nodeId)
                        return (
                          <fieldset className="min-w-0 rounded-xl border border-border bg-muted/20 p-3" key={`${item.nodeId}-${index}`}>
                            <legend className="px-1 text-supporting font-medium text-muted-foreground">影响节点 {index + 1}</legend>
                            <div className="grid gap-3">
                              <FormField label="专业工作包" required>
                                <SelectControl
                                  label={`变更节点 ${index + 1}`}
                                  value={item.nodeId}
                                  onChange={(value) => updateChangeItem(index, 'nodeId', value)}
                                  options={packages.map((node) => ({ value: node.id, label: `${disciplineName(node.disciplineId, production.disciplines)} · ${node.name}` }))}
                                />
                              </FormField>
                              <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] sm:items-end">
                                <div className="rounded-lg border border-border bg-card p-2.5">
                                  <p className="text-supporting text-muted-foreground">批准开始</p>
                                  <p className="tabular text-control font-medium text-foreground">{oldNode?.startDate ?? '—'}</p>
                                  <p className="mt-2 text-supporting text-muted-foreground">批准结束</p>
                                  <p className="tabular text-control font-medium text-foreground">{oldNode?.endDate ?? '—'}</p>
                                </div>
                                <ArrowRight size={15} className="hidden text-muted-foreground sm:block" aria-hidden="true" />
                                <div className="grid gap-2">
                                  <FormField label="拟改开始" required>
                                    <DatePicker
                                      required
                                      value={item.proposedStartDate}
                                      onChange={(nextDate) => updateChangeItem(index, 'proposedStartDate', nextDate)}
                                      className="h-10 text-control"
                                      aria-label="拟改开始"
                                    />
                                  </FormField>
                                  <FormField label="拟改结束" required>
                                    <DatePicker
                                      required
                                      value={item.proposedEndDate}
                                      onChange={(nextDate) => updateChangeItem(index, 'proposedEndDate', nextDate)}
                                      className="h-10 text-control"
                                      aria-label="拟改结束"
                                    />
                                  </FormField>
                                </div>
                              </div>
                              <div className="grid gap-3 sm:grid-cols-2">
                                <FormField label="拟改交接日期">
                                  <DatePicker
                                    value={item.proposedHandoffDate}
                                    onChange={(nextDate) => updateChangeItem(index, 'proposedHandoffDate', nextDate)}
                                    className="h-10 text-control"
                                    aria-label="拟改交接日期"
                                  />
                                </FormField>
                                <FormField label="拟改成果要求">
                                  <Input
                                    maxLength={1000}
                                    value={item.proposedOutputRequirement}
                                    onChange={(event) => updateChangeItem(index, 'proposedOutputRequirement', event.target.value)}
                                    className="h-10 text-control"
                                    aria-label="拟改成果要求"
                                  />
                                </FormField>
                              </div>
                              <FormField label="任务影响范围" required>
                                <Textarea
                                  required
                                  maxLength={2000}
                                  value={item.impactScope}
                                  onChange={(event) => updateChangeItem(index, 'impactScope', event.target.value)}
                                  placeholder="说明对本专业及关联任务的影响。"
                                  className="min-h-20 text-control"
                                  aria-label="任务影响范围"
                                />
                              </FormField>
                              <FormField label="成果与交接影响" required>
                                <Textarea
                                  required
                                  maxLength={2000}
                                  value={item.deliverableImpact}
                                  onChange={(event) => updateChangeItem(index, 'deliverableImpact', event.target.value)}
                                  placeholder="写明变化影响；如无影响请填写“无”。"
                                  className="min-h-20 text-control"
                                  aria-label="成果与交接影响"
                                />
                              </FormField>
                              {changeItemsValue.length > 1 ? (
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="sm"
                                  className="h-8 justify-self-start text-danger hover:text-danger"
                                  onClick={() => setChangeItems(changeItemsValue.filter((_, row) => row !== index))}
                                >
                                  移除此节点
                                </Button>
                              ) : null}
                            </div>
                          </fieldset>
                        )
                      })}
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10 justify-self-start"
                        onClick={addChangeItem}
                        disabled={changeItemsValue.length >= packages.length}
                      >
                        <Plus size={14} aria-hidden="true" />
                        增加受影响节点
                      </Button>
                      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-border pt-3">
                        <p className="max-w-[68%] text-supporting leading-relaxed text-muted-foreground">
                          日期、影响范围和成果交接说明会以原值／拟改值快照保存。
                        </p>
                        <Button
                          type="submit"
                          className="h-10"
                          disabled={busy || !publishedPlan || !canEditChange || !changeItemsValue.length}
                        >
                          <Send size={14} aria-hidden="true" />
                          {editingChange ? '保存并重新核对' : '发起变更核对'}
                        </Button>
                      </div>
                    </fieldset>
                  </form>
                ) : (
                  <div className="flex items-start gap-2.5 rounded-xl border border-dashed border-border bg-muted/30 px-3.5 py-3 text-muted-foreground">
                    <ShieldCheck size={18} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div>
                      <strong className="block text-control font-semibold text-foreground">设总发起计划变更</strong>
                      <p className="mt-1 text-supporting leading-relaxed">当前演示身份可查看进度。切换到项目设总后，才能记录原因、影响对象及原值／拟改值。</p>
                    </div>
                  </div>
                )}
              </div>

              <aside className="min-w-0 border-t border-border p-4 xl:border-l xl:border-t-0" aria-label="变更审批流转">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-body font-semibold text-foreground">
                    审批流转 · {selectedChange?.status ?? '等待变更申请'}
                  </h3>
                  <Sparkles size={17} className="text-muted-foreground" aria-hidden="true" />
                </div>
                {selectedChange ? (
                  <div className="mt-3 space-y-3">
                    <div
                      ref={selectedChangeRef}
                      tabIndex={-1}
                      className="rounded-xl border border-primary/25 bg-accent/40 p-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <strong className="block text-control font-semibold text-foreground">本次变更申请</strong>
                      <p className="mt-1 text-supporting leading-relaxed text-muted-foreground">{selectedChange.reason}</p>
                      <p className="mt-1 text-supporting text-muted-foreground">
                        基线 {planningData.versions.find((version) => version.id === selectedChange.baseVersionId)?.versionNo ?? '历史版本'} · {dateText(selectedChange.createdAt)}
                      </p>
                      <div className="mt-2 space-y-1">
                        {selectedChange.items.map((item) => (
                          <p key={item.nodeId} className="text-supporting leading-relaxed text-muted-foreground">
                            {nodeById.get(item.nodeId)?.name ?? '历史计划节点'} · {item.originalStartDate} 至 {item.originalEndDate} → {item.proposedStartDate} 至 {item.proposedEndDate}
                          </p>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
                      <div className="flex min-w-0 items-start gap-2">
                        <StepIndex value={1} />
                        <div className="min-w-0">
                          <strong className="block text-control font-semibold text-foreground">专业影响核对</strong>
                          <small className="mt-0.5 block text-supporting text-muted-foreground">全部受影响专业完成意见后送审</small>
                        </div>
                      </div>
                      <ToneBadge>
                        {selectedChange.impactReviews.filter((item) => item.status === '已核对').length}/{selectedChange.impactReviews.length}
                      </ToneBadge>
                    </div>

                    {selectedChange.impactReviews.map((review) => (
                      <article className="rounded-lg border border-border p-2.5" key={review.id}>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <strong className="block text-control font-semibold text-foreground">
                              {disciplineName(review.disciplineId, production.disciplines)} · {personById.get(review.reviewerId)?.name ?? '负责人'}
                            </strong>
                            <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                              {review.opinion || '等待专业负责人填写影响意见'}
                            </small>
                          </div>
                          <Status value={review.status} />
                        </div>
                        {review.reviewerId === actorId && review.status === '待核对' && selectedChange.status === '变更核对中' ? (
                          <div className="mt-2 flex flex-col gap-2">
                            <Textarea
                              aria-label={`${disciplineName(review.disciplineId, production.disciplines)}影响核对意见`}
                              value={changeOpinion}
                              onChange={(event) => setChangeOpinion(event.target.value)}
                              className="min-h-16 text-control"
                            />
                            <Button
                              type="button"
                              size="sm"
                              className="h-8 self-start"
                              disabled={busy}
                              onClick={() => runAction(() => reviewChangeImpact(selectedChange.id, review.disciplineId, actorId, changeOpinion), '专业影响意见已记录。')}
                            >
                              提交专业意见
                            </Button>
                          </div>
                        ) : null}
                      </article>
                    ))}

                    {lead && selectedChange.status === '变更核对中' ? (
                      <Button
                        type="button"
                        className="h-10 w-full"
                        disabled={busy || selectedChange.impactReviews.some((item) => item.status !== '已核对')}
                        onClick={() => runAction(() => submitChangeForApproval(selectedChange.id, actorId), '专业影响已核对，变更已送审批。')}
                      >
                        <Send size={14} aria-hidden="true" />
                        送审批
                      </Button>
                    ) : null}

                    <div className="flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
                      <div className="flex min-w-0 items-start gap-2">
                        <StepIndex value={2} />
                        <div className="min-w-0">
                          <strong className="block text-control font-semibold text-foreground">变更审批</strong>
                          <small className="mt-0.5 block text-supporting text-muted-foreground">审批结论不自动切换批准基线</small>
                        </div>
                      </div>
                      {selectedChange.approvalSteps.at(-1)?.status ? (
                        <Status value={selectedChange.approvalSteps.at(-1)!.status} />
                      ) : (
                        <ToneBadge tone="neutral">未送审</ToneBadge>
                      )}
                    </div>

                    {selectedChange.status === '变更待审批' &&
                    selectedChange.approvalSteps.filter((item) => item.status === '待审批').some((item) => item.approverId === actorId) ? (
                      <div className="grid gap-2 rounded-lg border border-border p-2.5">
                        <FormField label="审批意见" required>
                          <Textarea
                            value={approvalOpinion}
                            onChange={(event) => setApprovalOpinion(event.target.value)}
                            className="min-h-16 text-control"
                            aria-label="审批意见"
                          />
                        </FormField>
                        <div className="flex flex-wrap justify-end gap-2">
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-8"
                            disabled={busy}
                            onClick={() => runAction(() => decideChangeApproval(selectedChange.id, actorId, '退回', approvalOpinion), '变更已退回设总修订。')}
                          >
                            退回
                          </Button>
                          <Button
                            type="button"
                            size="sm"
                            className="h-8"
                            disabled={busy}
                            onClick={() => runAction(() => decideChangeApproval(selectedChange.id, actorId, '同意', approvalOpinion), '审批已完成；请设总检查后发布新版本。')}
                          >
                            <Check size={14} aria-hidden="true" />
                            同意
                          </Button>
                        </div>
                      </div>
                    ) : null}

                    {selectedChange.status === '批准待发布' ? (
                      <div className="rounded-lg border border-success/20 bg-success-soft p-3">
                        <p className="flex items-start gap-1.5 text-supporting leading-relaxed text-success">
                          <ShieldCheck size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                          审批已通过。现行基线仍为 {publishedPlan?.versionNo ?? '—'}。
                        </p>
                        {lead ? (
                          <Button
                            type="button"
                            className="mt-2 h-10 w-full"
                            disabled={busy}
                            onClick={() => {
                              if (runAction(() => publishChange(selectedChange.id, actorId), '新版计划已发布，当前基线已切换。')) {
                                setSelectedChangeId('')
                                setChangeReason(null)
                                setChangeItems(null)
                              }
                            }}
                          >
                            <Sparkles size={14} aria-hidden="true" />
                            发布新计划版本
                          </Button>
                        ) : null}
                      </div>
                    ) : null}

                    {selectedChange.status === '变更退回' && selectedChange.approvalSteps.some((item) => item.status === '已退回') ? (
                      <div className="rounded-lg border border-danger/20 bg-danger-soft p-3 text-danger">
                        <strong className="block text-control font-semibold">退回意见</strong>
                        {selectedChange.approvalSteps.filter((item) => item.status === '已退回').map((item) => (
                          <p key={item.id} className="mt-1 text-supporting leading-relaxed">
                            {personById.get(item.approverId)?.name}：{item.opinion}
                          </p>
                        ))}
                      </div>
                    ) : null}

                    {selectedChange.publishedVersionId ? (
                      <p className="flex items-center gap-1.5 text-supporting font-medium text-success">
                        <Check size={14} aria-hidden="true" />
                        已发布为 {planningData.versions.find((item) => item.id === selectedChange.publishedVersionId)?.versionNo ?? '新版本'}。
                      </p>
                    ) : null}
                  </div>
                ) : (
                  <div className="mt-3">
                    <Empty
                      title="暂无变更申请"
                      detail="先由设总记录变更原因和受影响节点，再启动专业核对。"
                      className="min-h-[200px]"
                    />
                  </div>
                )}
                {!selectedChange ? (
                  <div className="mt-3 flex items-start justify-between gap-2 rounded-lg border border-border p-2.5">
                    <div className="flex min-w-0 items-start gap-2">
                      <StepIndex value={3} />
                      <div className="min-w-0">
                        <strong className="block text-control font-semibold text-foreground">设总发布新版本</strong>
                        <small className="mt-0.5 block text-supporting text-muted-foreground">审批通过后才更新当前基线</small>
                      </div>
                    </div>
                    <Status value="未开始" />
                  </div>
                ) : null}
              </aside>
            </div>
          </Panel>
        </ScrollableTabsContent>

        <ScrollableTabsContent value="history" aria-label="变更历史" className="m-0 min-h-0 flex-1 focus-visible:outline-none">
          <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
            <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-border p-4">
              <SectionHeading title="变更历史" />
              <div className="flex flex-wrap items-end gap-2">
                <SelectControl
                  label="按变更状态筛选"
                  value={changeStatusFilter}
                  onChange={setChangeStatusFilter}
                  options={[
                    { value: 'all', label: '全部状态' },
                    ...planChangeStatuses.map((status) => ({ value: status, label: status })),
                  ]}
                  size="standard"
                />
                <ToneBadge>{visibleChanges.length} 项</ToneBadge>
              </div>
            </div>
            {visibleChanges.length ? (
              <TableViewport
                className="flex-1"
                aria-label="计划变更历史"
              >
                <Table containerProps={null} className="min-w-[980px] text-control">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4">变更原因</TableHead>
                      <TableHead>批准基线 / 创建时间</TableHead>
                      <TableHead>影响节点与日期</TableHead>
                      <TableHead>状态</TableHead>
                      <TableHead className="pr-4 text-right">
                        <span className="sr-only">操作</span>
                      </TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visibleChanges.map((change) => (
                      <TableRow key={change.id} data-state={selectedChange?.id === change.id ? 'selected' : undefined} className="align-top">
                        <TableCell className="pl-4">
                          <strong className="block max-w-[320px] text-control font-semibold leading-relaxed text-foreground">
                            {change.reason}
                          </strong>
                          <span className="mt-0.5 block text-supporting text-muted-foreground">
                            {change.items.map((item) => nodeById.get(item.nodeId)?.name ?? '历史节点').join('、')}
                          </span>
                        </TableCell>
                        <TableCell>
                          {planningData.versions.find((item) => item.id === change.baseVersionId)?.versionNo ?? '原批准版本'}
                          <span className="mt-0.5 block text-supporting text-muted-foreground">{dateText(change.createdAt.slice(0, 10))}</span>
                        </TableCell>
                        <TableCell>
                          <div className="space-y-1">
                            {change.items.map((item) => (
                              <span key={item.nodeId} className="tabular block text-supporting text-muted-foreground">
                                {item.originalStartDate} → {item.proposedStartDate} · {item.originalEndDate} → {item.proposedEndDate}
                              </span>
                            ))}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Status value={change.status} />
                        </TableCell>
                        <TableCell className="pr-4 text-right">
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            className="h-8 gap-1 text-primary"
                            onClick={() => selectChange(change)}
                          >
                            查看流程
                            <ArrowRight size={13} aria-hidden="true" />
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
            ) : (
              <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
                {changes.length ? (
                  <Empty title="没有匹配的变更申请" detail="调整状态筛选后查看其他申请。" className="min-h-[220px]" />
                ) : (
                  <Empty
                    title="还没有变更历史"
                    detail="纠偏可以先按原计划追回；确需改变批准节点或工期时再发起变更。"
                    className="min-h-[220px]"
                  />
                )}
              </ScrollArea>
            )}
          </Panel>
        </ScrollableTabsContent>
      </Tabs>

      <Dialog
        open={reportDialogOpen}
        onOpenChange={(open) => {
          setReportDialogOpen(open)
        }}
      >
        <DialogContent
          className="max-h-[90dvh] rounded-3xl border-border bg-card shadow-modal sm:max-w-2xl"
          footer={
            <DialogFooter className="flex-col-reverse items-stretch gap-2 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between sm:space-x-0">
              <p className="max-w-[68%] text-left text-supporting leading-relaxed text-muted-foreground">
                质量状态独立于进度百分比；当前 Mock 不代替正式校审签署。
              </p>
              <div className="flex flex-wrap items-center justify-end gap-2">
                <Button type="button" variant="outline" className="h-10" onClick={() => setReportDialogOpen(false)}>
                  取消
                </Button>
                <Button
                  type="submit"
                  form="progress-report-form"
                  disabled={busy || !canReportSelected || !publishedPlan}
                  className="h-10 gap-1.5 px-4"
                >
                  <Send size={14} aria-hidden="true" />
                  提交核对
                </Button>
              </div>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <div className="flex flex-wrap items-center gap-2">
              <DialogTitle className="text-detail-title">提交进度报告</DialogTitle>
              <ToneBadge tone={canReportSelected ? 'neutral' : 'warning'}>
                {canReportSelected ? '可提交' : '仅查看'}
              </ToneBadge>
            </div>
            <DialogDescription className="text-control">
              报告人：{personById.get(actorId)?.name ?? '演示身份'} · 基线 {publishedPlan?.versionNo ?? '—'}
            </DialogDescription>
          </DialogHeader>
          <form id="progress-report-form" className="grid gap-4" onSubmit={submitReport}>
            <div className="grid gap-3 sm:grid-cols-2">
              <FormField label="报告范围" className="sm:col-span-2">
                <SelectControl
                  label="进度报告范围"
                  value={activeSelectedNodeId}
                  onChange={selectReportNode}
                  options={reportOptions}
                  disabled={!reportOptions.length}
                />
              </FormField>
              <FormField label="实际进度（0–100%）" required>
                <Input
                  type="number"
                  min="0"
                  max="100"
                  step="1"
                  required
                  value={reportFormValue.reportedProgress}
                  onChange={(event) => updateReportForm({ reportedProgress: Number(event.target.value) })}
                  className="h-10 text-control"
                  aria-label="实际进度（0–100%）"
                />
              </FormField>
              <FormField label="成果或办理事实依据" required className="sm:col-span-2">
                <Textarea
                  required
                  maxLength={5000}
                  value={reportFormValue.progressEvidence}
                  onChange={(event) => updateReportForm({ progressEvidence: event.target.value })}
                  placeholder="写明已完成的成果、数量或办理事实；不可只填百分比。"
                  className="min-h-20 text-control"
                  aria-label="成果或办理事实依据"
                />
              </FormField>
              <FormField label="实际开始日期">
                <DatePicker
                  value={reportFormValue.actualStart}
                  onChange={(nextDate) => updateReportForm({ actualStart: nextDate })}
                  className="h-10 text-control"
                  aria-label="实际开始日期"
                />
              </FormField>
              <FormField label="实际完成日期">
                <DatePicker
                  value={reportFormValue.actualEnd}
                  onChange={(nextDate) => updateReportForm({ actualEnd: nextDate })}
                  className="h-10 text-control"
                  aria-label="实际完成日期"
                />
              </FormField>
              <FormField label="预计开始日期">
                <DatePicker
                  value={reportFormValue.forecastStart}
                  onChange={(nextDate) => updateReportForm({ forecastStart: nextDate })}
                  className="h-10 text-control"
                  aria-label="预计开始日期"
                />
              </FormField>
              <FormField label="预计完成日期">
                <DatePicker
                  value={reportFormValue.forecastEnd}
                  onChange={(nextDate) => updateReportForm({ forecastEnd: nextDate })}
                  className="h-10 text-control"
                  aria-label="预计完成日期"
                />
              </FormField>
              {selectedCurrentReport ? (
                <p className="flex items-start gap-1.5 rounded-lg border border-border bg-muted/40 px-3 py-2 text-supporting leading-relaxed text-muted-foreground sm:col-span-2">
                  <ShieldCheck size={14} className="mt-0.5 shrink-0" aria-hidden="true" />
                  最近报告：{selectedCurrentReport.reportedProgress}% · {selectedCurrentReport.qualityStatus} · {selectedCurrentReport.status}。新报告会追加历史，不覆盖旧记录。
                </p>
              ) : null}
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </PageLayout>
  )
}
