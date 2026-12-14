import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDownToLine,
  CircleDollarSign,
  Clock3,
  ReceiptText,
  TrendingUp,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  Empty,
  MetricCard,
  PageHeader,
  PageLayout,
} from '@swhi/system-ui/patterns/patterns'
import { WorkspaceTabs, WorkspaceToolbar } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { RevenueAllocation } from '@/types/domain'
import { exportCsvFile } from '@/app/utils'
import { CommercialAllocationTab } from './CommercialAllocationTab'
import { CommercialBasisTab } from './CommercialBasisTab'
import { CommercialCostTab } from './CommercialCostTab'
import { CommercialImprovementTab } from './CommercialImprovementTab'
import { CommercialPortfolioTab } from './CommercialPortfolioTab'
import { commercialWorkspaceLabels, money, type CommercialWorkspace } from './shared'

export function Commercial() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedWorkspace = params.get('tab')
  const [workspace, setWorkspace] = useState<CommercialWorkspace>(
    (['basis', 'allocation', 'cost', 'improvement', 'portfolio'] as const).includes(
      requestedWorkspace as CommercialWorkspace,
    )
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

  const bases = (operations?.bases ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const resultHistory = (operations?.results ?? []).filter(
    (item) => item.projectId === projectId && item.stageId === stageId,
  )
  const results = resultHistory.filter((item) => !item.supersededByResultId)
  const allocations =
    operations?.allocations.filter((item) => results.some((result) => result.id === item.revenueResultId)) ?? []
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
  const confirmedCostPeriods = new Set(costs.filter((item) => item.status === '已确认').map((item) => item.period))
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
        (costByPeriod.get(review.period) ?? 0) + review.costItems.reduce((sum, row) => sum + row.amountYuan, 0),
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
        ? operations.bases.some((item) => item.id === basis && item.projectId === projectId && item.stageId === stageId)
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

  if (!production || !operations || !project || !stage) {
    return (
      <PageLayout>
        <Empty
          title="项目或阶段不可用"
          detail="请从有权项目的阶段空间重新进入产值成本分析。"
          action={
            <Button asChild className="h-10">
              <Link to="/projects">返回全部项目</Link>
            </Button>
          }
        />
      </PageLayout>
    )
  }

  return (
    <PageLayout>
      <PageHeader title="产值成本与分析">
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={exportReport}>
          <ArrowDownToLine size={14} />
          导出当前分析
        </Button>
      </PageHeader>

      <div className="shrink-0">
        <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          <MetricCard
            compact
            label="已确认产值 · CNY"
            value={money(confirmedRevenue)}
            hint={`${results.length} 条有效确认结果`}
            icon={CircleDollarSign}
            tone="brand"
          />
          <MetricCard
            compact
            label="已审批实际工时"
            value={approvedHours.toFixed(1)}
            hint={`${approvedBatches.length} 个有效工时批次`}
            icon={Clock3}
            tone="info"
          />
          <MetricCard
            compact
            label="正式确认成本 · CNY"
            value={confirmedCostPeriods.size ? money(officialCost) : '未形成'}
            hint={confirmedCostPeriods.size ? `${confirmedCostPeriods.size} 个已确认成本周期` : '尚无已确认成本周期'}
            icon={ReceiptText}
            tone="warning"
          />
          <MetricCard
            compact
            label="可比周期正式结余 · CNY"
            value={comparablePeriods.length ? money(officialProfit) : '—'}
            hint={comparablePeriods.length ? `${comparablePeriods.length} 个可比周期` : '成本未齐时不展示'}
            icon={TrendingUp}
            tone={officialProfit >= 0 ? 'success' : 'danger'}
          />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <TrendingUp size={14} className="shrink-0" aria-hidden="true" />
        <span>
          {comparablePeriods.length
            ? `仅含产值、成本均确认的 ${comparablePeriods.sort().join('、')} 周期。`
            : '没有成本已确认的匹配周期，暂不展示正式利润。'}
        </span>
      </div>

      <Tabs
        value={workspace}
        onValueChange={(value) => {
          const nextWorkspace = value as CommercialWorkspace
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
        }}
        className="flex min-h-0 flex-1 flex-col gap-3"
      >
        <WorkspaceToolbar
          standalone
          compactViewsLabel={commercialWorkspaceLabels[workspace]}
          views={
            <WorkspaceTabs aria-label="经营工作区">
              {(
                [
                  ['basis', '生产依据'],
                  ['allocation', '产值分配'],
                  ['cost', '成本归属'],
                  ['improvement', '偏差改进'],
                  ['portfolio', '授权项目汇总'],
                ] as const
              ).map(([value, label]) => (
                <TabsTrigger key={value} value={value} className="h-8 px-3 text-control">
                  {label}
                </TabsTrigger>
              ))}
            </WorkspaceTabs>
          }
        />

        <div
          ref={workspaceRef}
          role="region"
          tabIndex={0}
          aria-label="经营工作区内容"
          className="flex min-h-0 min-w-0 flex-1 flex-col focus-visible:outline-none"
        >
          <ScrollableTabsContent
            value="basis"
            aria-label="生产依据"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialBasisTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              people={people}
              disciplines={disciplines}
              tasks={production.tasks}
              basisDisciplineOptions={basisDisciplineOptions}
              bases={bases}
              results={results}
              resultHistory={resultHistory}
              linkedHistoricalResult={linkedHistoricalResult}
              isCommercial={isCommercial}
              isFinance={isFinance}
              runAction={runAction}
              onSaveBasis={actions.saveBasis}
              onSubmitBasis={actions.submitBasis}
              onReviewBasis={actions.reviewBasis}
              onConfirmRevenue={actions.confirmRevenue}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="allocation"
            aria-label="产值分配"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialAllocationTab
              actorId={actorId}
              people={people}
              disciplines={disciplines}
              appointments={appointments}
              results={results}
              allocations={allocations}
              isProjectLead={isProjectLead}
              isCommercial={isCommercial}
              allocationResultId={allocationResultId}
              setAllocationResultId={setAllocationResultId}
              allocationId={allocationId}
              setAllocationId={setAllocationId}
              allocationRows={allocationRows}
              setAllocationRows={setAllocationRows}
              allocationNote={allocationNote}
              setAllocationNote={setAllocationNote}
              runAction={runAction}
              onSaveAllocation={actions.saveAllocation}
              onSubmitAllocation={actions.submitAllocation}
              onReviewAllocation={actions.reviewAllocation}
              onConfirmAllocation={actions.confirmAllocation}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="cost"
            aria-label="成本归属"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialCostTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              costs={costs}
              isFinance={isFinance}
              isProjectLead={isProjectLead}
              runAction={runAction}
              onCreateCostReview={actions.createCostReview}
              onReviseCostReview={actions.reviseCostReview}
              onReviewCostOwnership={actions.reviewCostOwnership}
              onConfirmCost={actions.confirmCost}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="improvement"
            aria-label="偏差改进"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialImprovementTab
              projectId={projectId}
              stageId={stageId}
              actorId={actorId}
              people={people}
              improvementActions={improvementActions}
              isProjectLead={isProjectLead}
              runAction={runAction}
              onAddImprovementAction={actions.addImprovementAction}
              onUpdateImprovementAction={actions.updateImprovementAction}
            />
          </ScrollableTabsContent>

          <ScrollableTabsContent
            value="portfolio"
            aria-label="授权项目汇总"
            forceMount
            tabIndex={0}
            className="m-0 min-h-0 flex-1 focus-visible:outline-none"
          >
            <CommercialPortfolioTab rows={crossProjectRows} />
          </ScrollableTabsContent>
        </div>
      </Tabs>
    </PageLayout>
  )
}
