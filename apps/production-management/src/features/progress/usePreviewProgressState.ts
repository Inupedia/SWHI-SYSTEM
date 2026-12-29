import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { useLocation, useParams, useSearchParams } from 'react-router-dom'
import { messageOf, notify } from '@swhi/system-ui'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { today } from '@/app/utils'
import {
  getLatestStageProgress,
  type PlanChangeItemInput,
  type ProgressInput,
} from '@/services/progress'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import { useProgress } from '@/stores/progress'
import type { PlanChange } from '@/types/domain'
import {
  disciplineName,
  emptyProgress,
  latestByTime,
  loadChangeDraft,
  type ProgressTabKey,
} from './shared'

export function usePreviewProgressState() {
  const { projectId = '', stageId = '' } = useParams()
  const location = useLocation()
  const [searchParams, setSearchParams] = useSearchParams()
  const processedLocation = useRef('')
  const selectedChangeRef = useRef<HTMLDivElement>(null)
  const focusSelectedChange = useRef(false)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const planningData = usePlanning((state) => state.data)
  const {
    data: progressData,
    reportProgress,
    reviewProgress,
    createCorrection,
    updateCorrection,
    createPlanChange,
    revisePlanChange,
    reviewChangeImpact,
    submitChangeForApproval,
    decideChangeApproval,
    publishChange,
  } = useProgress()

  const [workspaceView, setWorkspaceView] = useState<ProgressTabKey>(() => {
    const requested = new URLSearchParams(location.search).get('tab')
    return (['feedback', 'correction', 'change', 'history'] as const).includes(
      requested as ProgressTabKey,
    )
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
  const setDisciplineFilter = (value: string) =>
    updateFilterParam('discipline', value === 'all' ? '' : value)
  const setShowDelayedOnly = (value: boolean) => updateFilterParam('delayed', value ? '1' : '')
  const setChangeStatusFilter = (value: string) =>
    updateFilterParam('changeStatus', value === 'all' ? '' : value)

  const [selectedNodeId, setSelectedNodeId] = useState('')
  const [reportForm, setReportForm] = useState<ProgressInput | null>(null)
  const [reportDialogOpen, setReportDialogOpen] = useState(false)
  const [selectedChangeId, setSelectedChangeId] = useState('')
  const [changeReason, setChangeReason] = useState<string | null>(null)
  const [changeItems, setChangeItems] = useState<PlanChangeItemInput[] | null>(null)
  const [busy, setBusy] = useState(false)

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find(
    (item) => item.id === stageId && item.projectId === projectId,
  )
  const publishedPlan = currentPublishedPlan(planningData, projectId, stageId)
  const nodes = useMemo(
    () => planVersionNodes(planningData, publishedPlan),
    [planningData, publishedPlan],
  )
  const rootNode = nodes.find((node) => node.parentId === null)
  const packages = nodes.filter(
    (node) =>
      !node.isMilestone &&
      Boolean(node.disciplineId) &&
      nodes.every((candidate) => candidate.parentId !== node.id),
  )
  const currentReports =
    progressData?.reports.filter((r) => r.projectId === projectId && r.stageId === stageId) ?? []
  const corrections =
    progressData?.corrections.filter((r) => r.projectId === projectId && r.stageId === stageId) ?? []
  const changes =
    progressData?.changes.filter((r) => r.projectId === projectId && r.stageId === stageId) ?? []
  const visibleChanges = changes.filter(
    (item) => changeStatusFilter === 'all' || item.status === changeStatusFilter,
  )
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
    return (
      (disciplineFilter === 'all' || node.disciplineId === disciplineFilter) &&
      (!showDelayedOnly || delayed)
    )
  })
  const defaultReportNodeId =
    packages.find((node) =>
      appointments.some(
        (item) => item.personId === actorId && item.disciplineId === node.disciplineId,
      ),
    )?.id ??
    packages[0]?.id ??
    ''
  const activeSelectedNodeId = lead
    ? selectedNodeId
    : packages.some(
          (node) =>
            node.id === selectedNodeId &&
            appointments.some(
              (item) => item.personId === actorId && item.disciplineId === node.disciplineId,
            ),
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
  const openChange = changes.find(
    (item) => item.baseVersionId === publishedPlan?.id && item.status !== '已发布',
  )
  const selectedChange = changes.find((item) => item.id === selectedChangeId) ?? openChange
  const packageLead = reportNode?.disciplineId
    ? appointments.find(
        (item) => item.disciplineId === reportNode.disciplineId && item.role === '专业负责人',
      )
    : undefined
  const packageReviewerId =
    packageLead?.personId === actorId ? project?.leadId : packageLead?.personId
  const canReportSelected = activeSelectedNodeId
    ? appointments.some(
        (item) => item.personId === actorId && item.disciplineId === reportNode?.disciplineId,
      ) &&
      Boolean(packageLead) &&
      packageReviewerId !== actorId
    : lead
  const activeWorkForActor = appointments.some((item) => item.personId === actorId)
  const canManageCorrections =
    lead || appointments.some((item) => item.personId === actorId && item.role === '专业负责人')
  const pendingReviews = currentReports.filter(
    (item) => item.status === '待专业核对' && item.reviewerId === actorId,
  )
  const stageStart = rootNode?.startDate ?? stage?.start ?? ''
  const stageEnd = rootNode?.endDate ?? stage?.end ?? ''

  useEffect(() => {
    if (workspaceView === 'change' && focusSelectedChange.current && selectedChangeRef.current) {
      focusSelectedChange.current = false
      selectedChangeRef.current.focus()
    }
  }, [workspaceView, selectedChangeId])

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
      const draft = ['变更核对中', '变更退回'].includes(change.status)
        ? loadChangeDraft(change)
        : null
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
          reportProgress(
            projectId,
            stageId,
            activeSelectedNodeId || null,
            actorId,
            publishedPlan.id,
            reportFormValue,
          ),
        '进度报告已提交，历史版本已保留。',
      )
    ) {
      setReportForm(null)
      setReportDialogOpen(false)
    }
  }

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

  const reportOptions = production
    ? [
        ...(lead && stage ? [{ value: '', label: `阶段总体 · ${stage.name}` }] : []),
        ...packages
          .filter(
            (node) =>
              lead ||
              appointments.some(
                (item) => item.personId === actorId && item.disciplineId === node.disciplineId,
              ),
          )
          .map((node) => ({
            value: node.id,
            label: `${disciplineName(node.disciplineId, production.disciplines)} · ${node.name}`,
          })),
      ]
    : []

  return {
    projectId,
    stageId,
    production,
    actorId,
    planningData,
    progressData,
    project,
    stage,
    publishedPlan,
    packages,
    visiblePackages,
    currentReports,
    corrections,
    changes,
    visibleChanges,
    stageReport,
    appointments,
    lead,
    nodeById,
    personById,
    activeSelectedNodeId,
    selectedCurrentReport,
    reportFormValue,
    appointedDisciplines,
    openChange,
    selectedChange,
    selectedChangeRef,
    canReportSelected,
    activeWorkForActor,
    canManageCorrections,
    pendingReviews,
    stageStart,
    stageEnd,
    workspaceView,
    setWorkspaceView,
    setSearchParams,
    linkedReportId,
    setLinkedReportId,
    disciplineFilter,
    setDisciplineFilter,
    showDelayedOnly,
    setShowDelayedOnly,
    changeStatusFilter,
    setChangeStatusFilter,
    reportDialogOpen,
    setReportDialogOpen,
    changeReason,
    setChangeReason,
    changeItems,
    setChangeItems,
    setSelectedChangeId,
    busy,
    reportOptions,
    runAction,
    submitReport,
    selectReportNode,
    updateReportForm,
    selectChange,
    reviewProgress,
    createCorrection,
    updateCorrection,
    createPlanChange,
    revisePlanChange,
    reviewChangeImpact,
    submitChangeForApproval,
    decideChangeApproval,
    publishChange,
  }
}
