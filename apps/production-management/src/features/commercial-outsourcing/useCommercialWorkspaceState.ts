import { useEffect, useMemo, useRef, useState } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { useShallow } from 'zustand/react/shallow'
import { messageOf, notify } from '@swhi/system-ui'
import { exportCsvFile } from '@/app/utils'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { RevenueAllocation } from '@/types/domain'
import type { CommercialWorkspace } from './shared'

const WORKSPACES = ['basis', 'allocation', 'cost', 'improvement', 'portfolio'] as const

export function useCommercialWorkspaceState() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedWorkspace = params.get('tab')
  const [workspace, setWorkspace] = useState<CommercialWorkspace>(
    WORKSPACES.includes(requestedWorkspace as CommercialWorkspace)
      ? (requestedWorkspace as CommercialWorkspace)
      : 'basis',
  )
  const handledDeepLink = useRef('')
  const workspaceRef = useRef<HTMLDivElement>(null)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(
    useShallow((state) => ({
      saveBasis: state.saveBasis,
      submitBasis: state.submitBasis,
      reviewBasis: state.reviewBasis,
      confirmRevenue: state.confirmRevenue,
      saveAllocation: state.saveAllocation,
      submitAllocation: state.submitAllocation,
      reviewAllocation: state.reviewAllocation,
      confirmAllocation: state.confirmAllocation,
      createCostReview: state.createCostReview,
      reviewCostOwnership: state.reviewCostOwnership,
      confirmCost: state.confirmCost,
      reviseCostReview: state.reviseCostReview,
      addImprovementAction: state.addImprovementAction,
      updateImprovementAction: state.updateImprovementAction,
    })),
  )

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = production?.people ?? []
  const appointments =
    production?.teamAppointments.filter(
      (item) => item.projectId === projectId && item.stageId === stageId && item.active,
    ) ?? []
  const disciplines = production?.disciplines ?? []

  const [allocationResultId, setAllocationResultId] = useState('')
  const [allocationRows, setAllocationRows] = useState<RevenueAllocation['rows']>([
    { disciplineId: '', personId: '', amountYuan: 0, note: '' },
  ])
  const [allocationId, setAllocationId] = useState('')
  const [allocationNote, setAllocationNote] = useState('')

  const bases = (operations?.bases ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const resultHistory = (operations?.results ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const results = resultHistory.filter((item) => !item.supersededByResultId)
  const allocations =
    operations?.allocations.filter((item) => results.some((result) => result.id === item.revenueResultId)) ??
    []
  const costs = (operations?.costReviews ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const improvementActions = (operations?.actions ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )

  const isFinance = people.find((person) => person.id === actorId)?.department === '财务部'
  const isCommercial = people.find((person) => person.id === actorId)?.department === '经营合同部'
  const isProjectLead = project?.leadId === actorId
  const leadDisciplines = appointments
    .filter((item) => item.personId === actorId && item.role === '专业负责人')
    .map((item) => item.disciplineId)
  const basisDisciplineOptions = disciplines.filter((item) => leadDisciplines.includes(item.id))

  const confirmedRevenue = results.reduce((sum, item) => sum + item.amountYuan, 0)
  const approvedBatches = useMemo(
    () =>
      (operations?.batches ?? []).filter(
        (batch) =>
          batch.projectId === projectId &&
          batch.stageId === stageId &&
          batch.status === '已审批' &&
          !batch.supersededByBatchId,
      ),
    [operations?.batches, projectId, stageId],
  )
  const approvedHours = useMemo(
    () => approvedBatches.reduce((sum, batch) => sum + batch.totalHours, 0),
    [approvedBatches],
  )
  const confirmedCostPeriods = new Set(
    costs.filter((item) => item.status === '已确认').map((item) => item.period),
  )
  const officialCost = costs
    .filter((item) => item.status === '已确认')
    .reduce((sum, item) => sum + item.costItems.reduce((rowSum, row) => rowSum + row.amountYuan, 0), 0)

  const revenueByPeriod = new Map<string, number>()
  results.forEach((result) =>
    revenueByPeriod.set(result.period, (revenueByPeriod.get(result.period) ?? 0) + result.amountYuan),
  )
  const costByPeriod = new Map<string, number>()
  costs
    .filter((item) => item.status === '已确认')
    .forEach((review) =>
      costByPeriod.set(
        review.period,
        (costByPeriod.get(review.period) ?? 0) +
          review.costItems.reduce((sum, row) => sum + row.amountYuan, 0),
      ),
    )
  const comparablePeriods = [...revenueByPeriod.keys()].filter((period) => confirmedCostPeriods.has(period))
  const officialProfit = comparablePeriods.reduce(
    (sum, period) => sum + (revenueByPeriod.get(period) ?? 0) - (costByPeriod.get(period) ?? 0),
    0,
  )

  const crossProjectRows = (production?.projects ?? [])
    .filter((item) => item.accessible)
    .map((item) => {
      const projectResults = (operations?.results ?? []).filter(
        (result) => result.projectId === item.id && !result.supersededByResultId,
      )
      const projectCosts = (operations?.costReviews ?? []).filter(
        (review) => review.projectId === item.id && review.status === '已确认',
      )
      const projectRevenuePeriods = [...new Set(projectResults.map((result) => result.period))]
      const projectCostByPeriod = new Map<string, number>()
      projectCosts.forEach((review) =>
        projectCostByPeriod.set(
          review.period,
          (projectCostByPeriod.get(review.period) ?? 0) +
            review.costItems.reduce((sum, row) => sum + row.amountYuan, 0),
        ),
      )
      const allPeriodsComplete =
        projectRevenuePeriods.length > 0 &&
        projectRevenuePeriods.every((period) => projectCostByPeriod.has(period))
      const revenue = projectResults.reduce((sum, result) => sum + result.amountYuan, 0)
      const cost = projectCosts.reduce(
        (sum, review) => sum + review.costItems.reduce((itemSum, row) => itemSum + row.amountYuan, 0),
        0,
      )
      const hours = (operations?.batches ?? [])
        .filter((batch) => batch.projectId === item.id && batch.status === '已审批' && !batch.supersededByBatchId)
        .reduce((sum, batch) => sum + batch.totalHours, 0)
      const balance = allPeriodsComplete
        ? projectRevenuePeriods.reduce(
            (sum, period) =>
              sum +
              projectResults
                .filter((result) => result.period === period)
                .reduce((value, result) => value + result.amountYuan, 0) -
              (projectCostByPeriod.get(period) ?? 0),
            0,
          )
        : null
      return { project: item, revenue, cost, hours, balance, periods: projectRevenuePeriods }
    })

  const linkedHistoricalResult = params.get('result')
    ? resultHistory.find((item) => item.id === params.get('result') && item.supersededByResultId)
    : undefined
  const deepLink = params.toString()

  /* oxlint-disable react/set-state-in-effect -- Deep links hydrate the commercial editor from async workspace data. */
  useEffect(() => {
    if (!production || !operations) return
    const query = new URLSearchParams(deepLink)
    const type = (['basis', 'allocation', 'cost', 'result'] as const).find((key) => query.has(key))
    const id = type ? query.get(type) : null
    const requestKey = `${projectId}:${stageId}:${deepLink}`
    if (!type || !id) {
      handledDeepLink.current = ''
      return
    }
    if (handledDeepLink.current === requestKey) return
    handledDeepLink.current = requestKey
    const basis =
      type === 'result'
        ? operations.results.find(
            (item) => item.id === id && item.projectId === projectId && item.stageId === stageId,
          )?.basisId
        : id
    const exists =
      type === 'basis' || type === 'result'
        ? operations.bases.some(
            (item) => item.id === basis && item.projectId === projectId && item.stageId === stageId,
          )
        : type === 'allocation'
          ? operations.allocations.some(
              (item) =>
                item.id === id &&
                operations.results.some(
                  (result) =>
                    result.id === item.revenueResultId &&
                    result.projectId === projectId &&
                    result.stageId === stageId &&
                    !result.supersededByResultId,
                ),
            )
          : operations.costReviews.some(
              (item) => item.id === id && item.projectId === projectId && item.stageId === stageId,
            )
    if (!exists) {
      notify.warning('该经营记录不可用', { description: '请检查当前项目阶段或返回待办重试。' })
      return
    }
    const targetWorkspace = type === 'result' ? 'basis' : type
    if (type === 'allocation') {
      const allocation = operations.allocations.find((item) => item.id === id)
      if (allocation) {
        setAllocationResultId(allocation.revenueResultId)
        if (['草稿', '有争议'].includes(allocation.status) && project?.leadId === actorId) {
          setAllocationId(allocation.id)
          setAllocationRows(allocation.rows.map((row) => ({ ...row })))
          setAllocationNote(allocation.note)
        } else {
          setAllocationId('')
          setAllocationRows([{ disciplineId: '', personId: '', amountYuan: 0, note: '' }])
          setAllocationNote('')
        }
      }
    }
    setWorkspace(targetWorkspace)
    requestAnimationFrame(() => {
      const isHistoricalResult =
        type === 'result' && operations.results.some((item) => item.id === id && item.supersededByResultId)
      const target = document.getElementById(
        isHistoricalResult
          ? `commercial-result-${id}`
          : `commercial-${targetWorkspace}-${type === 'result' ? basis : id}`,
      )
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
  }, [deepLink, operations, production, projectId, stageId, actorId, project?.leadId])
  /* oxlint-enable react/set-state-in-effect */

  const runAction = (command: () => unknown, success: string): boolean => {
    try {
      command()
      notify.success(success)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请检查后重试。'))
      return false
    }
  }

  const exportReport = () => {
    const headers = ['周期', '类别', '专业', '生产依据', '确认金额(CNY)', '来源编号', '状态']
    const rows = bases.map((basis) => [
      basis.period,
      basis.kind,
      disciplines.find((item) => item.id === basis.disciplineId)?.name ?? '',
      basis.basisNote,
      String(results.find((result) => result.basisId === basis.id)?.amountYuan ?? ''),
      results.find((result) => result.basisId === basis.id)?.sourceResultId ?? '',
      basis.status,
    ])
    exportCsvFile('产值成本分析.csv', headers, rows)
    notify.info('已导出产值成本分析 CSV')
  }

  const switchWorkspace = (nextWorkspace: CommercialWorkspace) => {
    setWorkspace(nextWorkspace)
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('tab', nextWorkspace)
        return next
      },
      { replace: true },
    )
    workspaceRef.current?.scrollTo({ top: 0 })
  }

  return {
    projectId,
    stageId,
    production,
    operations,
    project,
    stage,
    actorId,
    people,
    appointments,
    disciplines,
    workspace,
    switchWorkspace,
    workspaceRef,
    actions,
    bases,
    results,
    resultHistory,
    linkedHistoricalResult,
    allocations,
    costs,
    improvementActions,
    isFinance,
    isCommercial,
    isProjectLead,
    basisDisciplineOptions,
    confirmedRevenue,
    approvedHours,
    confirmedCostPeriods,
    officialCost,
    comparablePeriods,
    officialProfit,
    crossProjectRows,
    allocationResultId,
    setAllocationResultId,
    allocationRows,
    setAllocationRows,
    allocationId,
    setAllocationId,
    allocationNote,
    setAllocationNote,
    runAction,
    exportReport,
  }
}
