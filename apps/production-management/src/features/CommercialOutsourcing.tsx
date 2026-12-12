import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  RecordTableRow,
  TableViewport,
  WorkspaceSearch,
  WorkspaceSplit,
  WorkspaceTabs,
  WorkspaceToolbar,
} from '@swhi/system-ui/patterns/workspace'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  ArrowDownToLine,
  BriefcaseBusiness,
  Check,
  CheckCircle2,
  ChevronDown,
  CircleDollarSign,
  ClipboardCheck,
  Clock3,
  FileText,
  Plus,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
} from '@swhi/system-ui/icons'
import { useShallow } from 'zustand/react/shallow'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import {
  DetailPlaceholder,
  Empty,
  KeyValue,
  MetricCard,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { FormField } from '@swhi/system-ui/patterns/form'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { TaskProgress } from '@swhi/system-ui/patterns/domain'
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from '@swhi/system-ui/ui/collapsible'
import { ScrollableTabsContent, Tabs, TabsTrigger } from '@swhi/system-ui/ui/tabs'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { cn } from '@swhi/system-ui/lib/cn'
import { useOperations } from '@/stores/operations'
import { useProduction } from '@/stores/production'
import type { OutsourcingRecord, RevenueAllocation, RevenueBasis } from '@/types/domain'
import type { OutsourcingDraftInput } from '@/services/outsourcing'
import { exportCsvFile, isLeafTask, today } from '@/app/utils'

const currentMonth = () => today().slice(0, 7)
const money = (amount: number) => `¥${new Intl.NumberFormat('zh-CN', { maximumFractionDigits: 2 }).format(amount)}`
const personName = (people: Array<{ id: string; name: string }>, id: string) => people.find((item) => item.id === id)?.name ?? '未知人员'
const controlClass = 'h-10 text-control'
const formGridClass = 'grid gap-3 sm:grid-cols-2'

type CommercialWorkspace = 'basis' | 'allocation' | 'cost' | 'improvement' | 'portfolio'
const commercialWorkspaceLabels: Record<CommercialWorkspace, string> = {
  basis: '生产依据',
  allocation: '产值分配',
  cost: '成本归属',
  improvement: '偏差改进',
  portfolio: '授权项目汇总',
}

export function Commercial() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const requestedWorkspace = params.get('tab')
  const [workspace, setWorkspace] = useState<CommercialWorkspace>(
    (['basis', 'allocation', 'cost', 'improvement', 'portfolio'] as const).includes(requestedWorkspace as CommercialWorkspace)
      ? requestedWorkspace as CommercialWorkspace
      : 'basis',
  )
  const handledDeepLink = useRef('')
  const workspaceRef = useRef<HTMLDivElement>(null)
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(useShallow((state) => ({
    saveBasis: state.saveBasis, submitBasis: state.submitBasis, reviewBasis: state.reviewBasis, confirmRevenue: state.confirmRevenue,
    saveAllocation: state.saveAllocation, submitAllocation: state.submitAllocation, reviewAllocation: state.reviewAllocation, confirmAllocation: state.confirmAllocation,
    createCostReview: state.createCostReview, reviewCostOwnership: state.reviewCostOwnership, confirmCost: state.confirmCost,
    reviseCostReview: state.reviseCostReview, addImprovementAction: state.addImprovementAction, updateImprovementAction: state.updateImprovementAction,
  })))
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const people = production?.people ?? []
  const appointments = production?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ?? []
  const disciplines = production?.disciplines ?? []
  const [basisFormOpen, setBasisFormOpen] = useState(false)
  const [basisKind, setBasisKind] = useState<RevenueBasis['kind']>('产值')
  const [basisDisciplineId, setBasisDisciplineId] = useState('')
  const [basisPeriod, setBasisPeriod] = useState(currentMonth())
  const [basisTaskId, setBasisTaskId] = useState('')
  const [basisQuantity, setBasisQuantity] = useState('1')
  const [basisUnit, setBasisUnit] = useState('项')
  const [basisNote, setBasisNote] = useState('')
  const [basisEvidence, setBasisEvidence] = useState('')
  const [basisEditId, setBasisEditId] = useState('')
  const [workflowNote, setWorkflowNote] = useState('')
  const [sourceResultId, setSourceResultId] = useState('')
  const [sourceMode, setSourceMode] = useState<'接口引用' | '归口登记'>('归口登记')
  const [amountYuan, setAmountYuan] = useState('')
  const [financeEvidence, setFinanceEvidence] = useState('')
  const [correctionBasisId, setCorrectionBasisId] = useState('')
  const [correctionOfResultId, setCorrectionOfResultId] = useState('')
  const [correctionReason, setCorrectionReason] = useState('')
  const [allocationResultId, setAllocationResultId] = useState('')
  const [allocationRows, setAllocationRows] = useState<RevenueAllocation['rows']>([{ disciplineId: '', personId: '', amountYuan: 0, note: '' }])
  const [allocationId, setAllocationId] = useState('')
  const [allocationNote, setAllocationNote] = useState('')
  const [costPeriod, setCostPeriod] = useState(currentMonth())
  const [costSourceId, setCostSourceId] = useState('')
  const [costName, setCostName] = useState('')
  const [costSource, setCostSource] = useState('成本系统引用')
  const [costAmount, setCostAmount] = useState('')
  const [costNote, setCostNote] = useState('')
  const [costEditId, setCostEditId] = useState('')
  const [improvementPeriod, setImprovementPeriod] = useState(currentMonth())
  const [deviation, setDeviation] = useState('')
  const [cause, setCause] = useState('')
  const [actionOwner, setActionOwner] = useState('')
  const [actionDue, setActionDue] = useState('')

  const bases = (operations?.bases ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const resultHistory = (operations?.results ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const results = resultHistory.filter((item) => !item.supersededByResultId)
  const allocations = operations?.allocations.filter((item) => results.some((result) => result.id === item.revenueResultId)) ?? []
  const costs = (operations?.costReviews ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const improvementActions = (operations?.actions ?? []).filter((item) => item.projectId === projectId && item.stageId === stageId)
  const isFinance = people.find((person) => person.id === actorId)?.department === '财务部'
  const isCommercial = people.find((person) => person.id === actorId)?.department === '经营合同部'
  const isProjectLead = project?.leadId === actorId
  const scrollToWorkspaceForm = (selector: string) => document.querySelector(selector)?.scrollIntoView({
    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
    block: 'start',
  })
  const leadDisciplines = appointments.filter((item) => item.personId === actorId && item.role === '专业负责人').map((item) => item.disciplineId)
  const basisDisciplineOptions = disciplines.filter((item) => leadDisciplines.includes(item.id))
  const resolvedBasisDiscipline = basisDisciplineId || basisDisciplineOptions[0]?.id || ''
  const basisTasks = production?.tasks.filter((item) => item.projectId === projectId && item.stageId === stageId && item.disciplineId === resolvedBasisDiscipline && isLeafTask(item, production.tasks)) ?? []
  const confirmedRevenue = results.reduce((sum, item) => sum + item.amountYuan, 0)
  const approvedHours = useMemo(() => (operations?.batches ?? []).filter((batch) => batch.projectId === projectId && batch.stageId === stageId && batch.status === '已审批' && !batch.supersededByBatchId).reduce((sum, batch) => sum + batch.totalHours, 0), [operations?.batches, projectId, stageId])
  const confirmedCostPeriods = new Set(costs.filter((item) => item.status === '已确认').map((item) => item.period))
  const officialCost = costs.filter((item) => item.status === '已确认').reduce((sum, item) => sum + item.costItems.reduce((rowSum, row) => rowSum + row.amountYuan, 0), 0)
  const revenueByPeriod = new Map<string, number>()
  results.forEach((result) => revenueByPeriod.set(result.period, (revenueByPeriod.get(result.period) ?? 0) + result.amountYuan))
  const costByPeriod = new Map<string, number>()
  costs.filter((item) => item.status === '已确认').forEach((review) => costByPeriod.set(review.period, (costByPeriod.get(review.period) ?? 0) + review.costItems.reduce((sum, row) => sum + row.amountYuan, 0)))
  const comparablePeriods = [...revenueByPeriod.keys()].filter((period) => confirmedCostPeriods.has(period))
  const officialProfit = comparablePeriods.reduce((sum, period) => sum + (revenueByPeriod.get(period) ?? 0) - (costByPeriod.get(period) ?? 0), 0)
  const crossProjectRows = (production?.projects ?? []).filter((item) => item.accessible).map((item) => {
    const projectResults = (operations?.results ?? []).filter((result) => result.projectId === item.id && !result.supersededByResultId)
    const projectCosts = (operations?.costReviews ?? []).filter((review) => review.projectId === item.id && review.status === '已确认')
    const projectRevenuePeriods = [...new Set(projectResults.map((result) => result.period))]
    const projectCostByPeriod = new Map<string, number>()
    projectCosts.forEach((review) => projectCostByPeriod.set(review.period, (projectCostByPeriod.get(review.period) ?? 0) + review.costItems.reduce((sum, row) => sum + row.amountYuan, 0)))
    const allPeriodsComplete = projectRevenuePeriods.length > 0 && projectRevenuePeriods.every((period) => projectCostByPeriod.has(period))
    const revenue = projectResults.reduce((sum, result) => sum + result.amountYuan, 0)
    const cost = projectCosts.reduce((sum, review) => sum + review.costItems.reduce((itemSum, row) => itemSum + row.amountYuan, 0), 0)
    const hours = (operations?.batches ?? []).filter((batch) => batch.projectId === item.id && batch.status === '已审批' && !batch.supersededByBatchId).reduce((sum, batch) => sum + batch.totalHours, 0)
    const balance = allPeriodsComplete ? projectRevenuePeriods.reduce((sum, period) => sum + projectResults.filter((result) => result.period === period).reduce((value, result) => value + result.amountYuan, 0) - (projectCostByPeriod.get(period) ?? 0), 0) : null
    return { project: item, revenue, cost, hours, balance, periods: projectRevenuePeriods }
  })
  const selectedResult = results.find((item) => item.id === allocationResultId) ?? results[0]
  const currentAllocation = allocations.find((item) => item.id === allocationId && item.revenueResultId === selectedResult?.id)
  const allocationHasChanges = currentAllocation
    ? JSON.stringify(allocationRows) !== JSON.stringify(currentAllocation.rows) || allocationNote !== currentAllocation.note
    : true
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
    const basis = type === 'result' ? operations.results.find((item) => item.id === id && item.projectId === projectId && item.stageId === stageId)?.basisId : id
    const exists = type === 'basis' || type === 'result'
      ? operations.bases.some((item) => item.id === basis && item.projectId === projectId && item.stageId === stageId)
      : type === 'allocation'
        ? operations.allocations.some((item) => item.id === id && operations.results.some((result) => result.id === item.revenueResultId && result.projectId === projectId && result.stageId === stageId && !result.supersededByResultId))
        : operations.costReviews.some((item) => item.id === id && item.projectId === projectId && item.stageId === stageId)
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
      const isHistoricalResult = type === 'result' && operations.results.some((item) => item.id === id && item.supersededByResultId)
      const target = document.getElementById(isHistoricalResult ? `commercial-result-${id}` : `commercial-${targetWorkspace}-${type === 'result' ? basis : id}`)
      target?.focus({ preventScroll: true })
      target?.scrollIntoView({ block: 'nearest' })
    })
  }, [deepLink, operations, production, projectId, stageId, actorId, project?.leadId])
  /* oxlint-enable react/set-state-in-effect */

  const setActionResult = (command: () => unknown, success: string): boolean => {
    try {
      command()
      notify.success(success)
      return true
    } catch (cause) {
      notify.error(messageOf(cause, '操作失败，请检查后重试。'))
      return false
    }
  }
  const saveBasis = (event: FormEvent) => {
    event.preventDefault()
    try {
      const saved = actions.saveBasis(actorId, {
        projectId, stageId, disciplineId: resolvedBasisDiscipline, period: basisPeriod, kind: basisKind, taskId: basisTaskId || undefined,
        quantity: Number(basisQuantity), unit: basisUnit, basisNote, evidenceNames: basisEvidence.split('\n').map((value) => value.trim()).filter(Boolean),
      }, basisEditId || undefined)
      if (basisEditId) {
        actions.submitBasis(saved.id, actorId)
        notify.success('生产依据已更新并提交经营核对')
      } else {
        notify.info('生产依据草稿已保存', { description: '补齐证据后可提交经营核对。' })
      }
      setBasisEditId(''); setBasisNote(''); setBasisEvidence(''); setBasisTaskId('')
    } catch (cause) { notify.error(messageOf(cause, '生产依据保存失败。')) }
  }
  const startBasisEdit = (basis: RevenueBasis) => {
    setBasisFormOpen(true)
    setBasisEditId(basis.id); setBasisDisciplineId(basis.disciplineId); setBasisPeriod(basis.period); setBasisKind(basis.kind)
    setBasisTaskId(basis.taskId ?? ''); setBasisQuantity(String(basis.quantity)); setBasisUnit(basis.unit); setBasisNote(basis.basisNote); setBasisEvidence(basis.evidence.map((item) => item.filename).join('\n'))
    requestAnimationFrame(() => {
      scrollToWorkspaceForm('[data-commercial-basis-form]')
      document.querySelector<HTMLInputElement>('[data-commercial-basis-form] input')?.focus({ preventScroll: true })
    })
  }
  const createAllocation = (event: FormEvent) => {
    event.preventDefault()
    if (!selectedResult) return
    setActionResult(() => {
      const saved = actions.saveAllocation(actorId, selectedResult.id, allocationRows, allocationNote, allocationId || undefined)
      setAllocationId(saved.id)
      setAllocationRows(saved.rows.map((row) => ({ ...row })))
      setAllocationNote(saved.note)
      return saved
    }, '人工分配草稿已保存；系统不会按工时自动分配金额。')
  }
  const submitAllocation = () => {
    if (!currentAllocation || allocationHasChanges) return
    setActionResult(() => actions.submitAllocation(currentAllocation.id, actorId), '分配方案已提交各涉及专业负责人逐一核对。')
  }
  const confirmBasis = (basis: RevenueBasis) => setActionResult(() => actions.confirmRevenue(basis.id, actorId, {
    sourceResultId, sourceMode, amountYuan: Number(amountYuan), evidenceNames: financeEvidence.split('\n').filter((value) => value.trim()),
    supersedesResultId: correctionBasisId === basis.id ? correctionOfResultId : undefined,
    correctionReason: correctionBasisId === basis.id ? correctionReason : undefined,
  }), correctionBasisId === basis.id ? '外部更正结果已登记；旧来源版本保留并退出正式汇总。' : '外部财务结果已登记，现计入正式产值汇总。')
  const exportReport = () => {
    const headers = ['周期', '类别', '专业', '生产依据', '确认金额(CNY)', '来源编号', '状态']
    const rows = bases.map((basis) => [basis.period, basis.kind, disciplines.find((item) => item.id === basis.disciplineId)?.name ?? '', basis.basisNote, String(results.find((result) => result.basisId === basis.id)?.amountYuan ?? ''), results.find((result) => result.basisId === basis.id)?.sourceResultId ?? '', basis.status])
    exportCsvFile('产值成本分析.csv', headers, rows)
    notify.info('已导出产值成本分析 CSV')
  }
  if (!production || !operations || !project || !stage)
    return (
      <PageLayout>
        <Empty
          title="项目或阶段不可用"
          detail="请从有权项目的阶段空间重新进入产值成本分析。"
          action={<Button asChild className="h-10"><Link to="/projects">返回全部项目</Link></Button>}
        />
      </PageLayout>
    )

  return (
    <PageLayout>
      <PageHeader
        title="产值成本与分析"
      >
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={exportReport}>
          <ArrowDownToLine size={14} />
          导出当前分析
        </Button>
      </PageHeader>

      <div className="shrink-0">
        <div className="grid grid-cols-2 gap-2 sm:gap-3 xl:grid-cols-4">
          <MetricCard compact
            label="已确认产值 · CNY"
            value={money(confirmedRevenue)}
            hint={`${results.length} 条有效确认结果`}
            icon={CircleDollarSign}
            tone="brand"
          />
          <MetricCard compact
            label="已审批实际工时"
            value={approvedHours.toFixed(1)}
            hint={`${(operations?.batches ?? []).filter((batch) => batch.projectId === projectId && batch.stageId === stageId && batch.status === '已审批' && !batch.supersededByBatchId).length} 个有效工时批次`}
            icon={Clock3}
            tone="info"
          />
          <MetricCard compact
            label="正式确认成本 · CNY"
            value={confirmedCostPeriods.size ? money(officialCost) : '未形成'}
            hint={confirmedCostPeriods.size ? `${confirmedCostPeriods.size} 个已确认成本周期` : '尚无已确认成本周期'}
            icon={ReceiptText}
            tone="warning"
          />
          <MetricCard compact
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
          setParams((current) => {
            const next = new URLSearchParams(current)
            next.set('tab', nextWorkspace)
            return next
          }, { replace: true })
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
                <TabsTrigger
                  key={value}
                  value={value}
                  className="h-8 px-3 text-control"
                >
                  {label}
                </TabsTrigger>
              ))}
            </WorkspaceTabs>
          }
        />

          <div ref={workspaceRef} role="region" tabIndex={0} aria-label="经营工作区内容" className="flex min-h-0 min-w-0 flex-1 flex-col focus-visible:outline-none">
            <ScrollableTabsContent value="basis" aria-label="生产依据" forceMount tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="生产依据与权威产值"
                  actions={<ToneBadge tone="brand">{bases.length} 条依据</ToneBadge>}
                />
              </div>
              <div className="space-y-4 p-4">
                {basisDisciplineOptions.length > 0 && (
                  <Collapsible open={basisFormOpen} onOpenChange={setBasisFormOpen}>
                    <CollapsibleTrigger asChild>
                      <Button type="button" variant="outline" className="h-10 w-full justify-between gap-2 bg-card sm:w-auto">
                        <span className="inline-flex items-center gap-2">
                          <Plus size={14} />
                          {basisEditId ? '编辑生产依据' : '填写生产依据'}
                        </span>
                        <ChevronDown
                          size={15}
                          className={cn('transition-transform', basisFormOpen && 'rotate-180')}
                          aria-hidden="true"
                        />
                      </Button>
                    </CollapsibleTrigger>
                    <CollapsibleContent className="mt-3 rounded-xl border border-border bg-muted/20 p-3 sm:p-4">
                      <form data-commercial-basis-form onSubmit={saveBasis} className="space-y-4">
                        <div className={formGridClass}>
                          <FormField label="责任专业" required>
                            <SelectControl
                              label="责任专业"
                              value={resolvedBasisDiscipline}
                              onChange={setBasisDisciplineId}
                              options={basisDisciplineOptions.map((item) => ({ value: item.id, label: item.name }))}
                            />
                          </FormField>
                          <FormField label="核算周期" htmlFor="commercial-basis-period" required>
                            <DatePicker
                              id="commercial-basis-period"
                              type="month"
                              value={basisPeriod}
                              onChange={setBasisPeriod}
                              required
                              className={controlClass}
                            />
                          </FormField>
                          <FormField label="依据类别" required>
                            <SelectControl
                              label="依据类别"
                              value={basisKind}
                              onChange={(value) => setBasisKind(value as RevenueBasis['kind'])}
                              options={['产值', '生产工作量'].map((value) => ({ value, label: value }))}
                            />
                          </FormField>
                          <FormField label="关联任务">
                            <SelectControl
                              label="关联任务"
                              value={basisTaskId}
                              onChange={setBasisTaskId}
                              options={[{ value: '', label: '不关联具体任务' }, ...basisTasks.map((item) => ({ value: item.id, label: item.title }))]}
                            />
                          </FormField>
                          <FormField label="完成工作量" htmlFor="commercial-basis-quantity" required>
                            <Input
                              id="commercial-basis-quantity"
                              type="number"
                              min="0.01"
                              step="0.01"
                              value={basisQuantity}
                              onChange={(event) => setBasisQuantity(event.target.value)}
                              required
                              className={controlClass}
                            />
                          </FormField>
                          <FormField label="计量单位" htmlFor="commercial-basis-unit" required>
                            <Input
                              id="commercial-basis-unit"
                              value={basisUnit}
                              onChange={(event) => setBasisUnit(event.target.value)}
                              placeholder="项、米、立方米等"
                              required
                              className={controlClass}
                            />
                          </FormField>
                          <FormField label="生产依据说明" htmlFor="commercial-basis-note" required className="sm:col-span-2">
                            <Textarea
                              id="commercial-basis-note"
                              rows={2}
                              value={basisNote}
                              onChange={(event) => setBasisNote(event.target.value)}
                              required
                              className="text-control"
                            />
                          </FormField>
                          <FormField label="证据文件名 / 成果引用" htmlFor="commercial-basis-evidence" required className="sm:col-span-2">
                            <Textarea
                              id="commercial-basis-evidence"
                              rows={2}
                              value={basisEvidence}
                              onChange={(event) => setBasisEvidence(event.target.value)}
                              placeholder="每行一个文件名或受控成果引用"
                              className="text-control"
                            />
                          </FormField>
                        </div>
                        <div className="flex flex-col gap-3 border-t border-border pt-3 sm:flex-row sm:items-center sm:justify-between">
                          <p className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
                            不同计量单位分别保存，不跨单位直接累加；财务结果不能由项目人员直接修改。
                          </p>
                          <Button type="submit" className="h-10 shrink-0">
                            {basisEditId ? '更新并提交依据' : '保存依据草稿'}
                          </Button>
                        </div>
                      </form>
                    </CollapsibleContent>
                  </Collapsible>
                )}
                {basisDisciplineOptions.length === 0 && (
                  <p className="rounded-xl bg-surface-secondary px-3.5 py-2.5 text-supporting leading-relaxed text-muted-foreground">
                    当前演示身份不是本项目阶段的专业负责人；可切换到专业负责人填报业务依据。
                  </p>
                )}

                {bases.length > 0 ? (
                  <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
                    {bases.map((basis) => {
                      const basisResultHistory = resultHistory.filter((item) => item.basisId === basis.id).sort((a, b) => b.confirmedAt.localeCompare(a.confirmedAt))
                      const result = results.find((item) => item.basisId === basis.id)
                      const canReview = isCommercial && basis.status === '待经营核对'
                      const canConfirm = isFinance && basis.status === '待正式确认'
                      const correcting = isFinance && correctionBasisId === basis.id && correctionOfResultId === result?.id
                      return (
                        <article
                          id={`commercial-basis-${basis.id}`}
                          tabIndex={-1}
                          className="grid gap-3 p-4 outline-none md:grid-cols-[minmax(0,1fr)_220px]"
                          key={basis.id}
                        >
                          <div className="min-w-0 space-y-1.5">
                            <div className="flex flex-wrap items-center gap-2">
                              <strong className="text-control font-semibold text-foreground">
                                {basis.period} · {disciplines.find((item) => item.id === basis.disciplineId)?.name} · {basis.kind}
                              </strong>
                              <Status value={basis.status} />
                            </div>
                            <p className="text-supporting leading-relaxed text-muted-foreground">{basis.basisNote}</p>
                            <small className="block text-supporting leading-relaxed text-muted-foreground">
                              {basis.quantity} {basis.unit}{basis.taskId ? ` · ${production.tasks.find((task) => task.id === basis.taskId)?.title ?? ''}` : ''} · 提交人 {personName(people, basis.submittedBy)}
                            </small>
                            {basis.evidence.map((file) => (
                              <small className="flex items-start gap-1.5 text-supporting leading-relaxed text-muted-foreground" key={file.id}>
                                <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                                {file.filename}
                              </small>
                            ))}
                            {basis.reviewNote && (
                              <small className="block text-balance text-supporting leading-relaxed text-muted-foreground">最近核对：{basis.reviewNote}</small>
                            )}
                          </div>
                          <div className="flex flex-col items-start gap-1.5 md:items-end md:text-right">
                            {result ? (
                              <>
                                <strong className="tabular text-body font-semibold text-foreground">{money(result.amountYuan)}</strong>
                                <small className="text-supporting text-muted-foreground">{result.sourceResultId} · {result.sourceMode}</small>
                                <small className="text-supporting text-muted-foreground">财务确认：{personName(people, result.confirmedBy)}</small>
                                {result.correctionReason && (
                                  <small className="text-supporting text-muted-foreground">更正：{result.correctionReason}</small>
                                )}
                                {isFinance && (
                                  <Button
                                    type="button"
                                    variant="link"
                                    size="sm"
                                    className="h-auto p-0 text-control"
                                    onClick={() => {
                                      setCorrectionBasisId(basis.id); setCorrectionOfResultId(result.id); setSourceResultId(''); setAmountYuan(String(result.amountYuan)); setFinanceEvidence(''); setCorrectionReason('')
                                    }}
                                  >
                                    更正正式金额
                                  </Button>
                                )}
                              </>
                            ) : ['草稿', '退回补充'].includes(basis.status) && basis.submittedBy === actorId && basisDisciplineOptions.some((item) => item.id === basis.disciplineId) ? (
                              <>
                                <Button type="button" variant="link" size="sm" className="h-auto p-0 text-control" onClick={() => startBasisEdit(basis)}>
                                  编辑依据
                                </Button>
                                <Button
                                  type="button"
                                  variant="link"
                                  size="sm"
                                  className="h-auto p-0 text-control"
                                  disabled={!basis.evidence.length}
                                  onClick={() => setActionResult(() => actions.submitBasis(basis.id, actorId), '生产依据已提交经营核对。')}
                                >
                                  提交经营核对
                                </Button>
                              </>
                            ) : (
                              <span className="text-supporting text-muted-foreground">
                                {['草稿', '退回补充'].includes(basis.status) && basis.submittedBy === actorId ? '当前无该专业填报权限' : '未形成正式金额'}
                              </span>
                            )}
                          </div>
                          {canReview && (
                            <div className="flex flex-col gap-2.5 border-t border-border pt-3 md:col-span-2 sm:flex-row sm:items-end">
                              <FormField label="经营核对意见" htmlFor={`commercial-basis-review-${basis.id}`} className="flex-1">
                                <Input
                                  id={`commercial-basis-review-${basis.id}`}
                                  value={workflowNote}
                                  onChange={(event) => setWorkflowNote(event.target.value)}
                                  placeholder="说明口径与依据是否满足"
                                  className={controlClass}
                                />
                              </FormField>
                              <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-10"
                                  disabled={!workflowNote.trim()}
                                  onClick={() => setActionResult(() => actions.reviewBasis(basis.id, actorId, '退回', workflowNote), '生产依据已退回补充。')}
                                >
                                  退回补充
                                </Button>
                                <Button
                                  type="button"
                                  className="h-10"
                                  disabled={!workflowNote.trim()}
                                  onClick={() => setActionResult(() => actions.reviewBasis(basis.id, actorId, '通过', workflowNote), '依据已核对，等待财务授权确认金额。')}
                                >
                                  核对通过
                                </Button>
                              </div>
                            </div>
                          )}
                          {(canConfirm || correcting) && (
                            <div className="grid gap-3 border-t border-border pt-3 md:col-span-2 sm:grid-cols-2 xl:grid-cols-4">
                              <FormField label={correcting ? '外部更正结果编号' : '权威结果编号'} htmlFor={`commercial-source-result-${basis.id}`}>
                                <Input
                                  id={`commercial-source-result-${basis.id}`}
                                  value={sourceResultId}
                                  onChange={(event) => setSourceResultId(event.target.value)}
                                  className={controlClass}
                                />
                              </FormField>
                              <FormField label="来源方式">
                                <SelectControl
                                  label="来源方式"
                                  value={sourceMode}
                                  onChange={(value) => setSourceMode(value as '接口引用' | '归口登记')}
                                  options={['接口引用', '归口登记'].map((value) => ({ value, label: value }))}
                                />
                              </FormField>
                              <FormField label="确认金额 (CNY)" htmlFor={`commercial-amount-${basis.id}`}>
                                <Input
                                  id={`commercial-amount-${basis.id}`}
                                  type="number"
                                  min="0"
                                  step="0.01"
                                  value={amountYuan}
                                  onChange={(event) => setAmountYuan(event.target.value)}
                                  className={controlClass}
                                />
                              </FormField>
                              <FormField label="确认凭据" htmlFor={`commercial-evidence-${basis.id}`}>
                                <Input
                                  id={`commercial-evidence-${basis.id}`}
                                  value={financeEvidence}
                                  onChange={(event) => setFinanceEvidence(event.target.value)}
                                  className={controlClass}
                                />
                              </FormField>
                              {correcting && (
                                <FormField label="外部冲销 / 更正原因" required className="sm:col-span-2 xl:col-span-4" htmlFor={`commercial-correction-${basis.id}`}>
                                  <Input
                                    id={`commercial-correction-${basis.id}`}
                                    value={correctionReason}
                                    onChange={(event) => setCorrectionReason(event.target.value)}
                                    className={controlClass}
                                  />
                                </FormField>
                              )}
                              <div className="flex justify-start sm:col-span-2 xl:col-span-4">
                                <Button type="button" className="h-10" onClick={() => confirmBasis(basis)}>
                                  {correcting ? '登记更正结果并替换旧版本' : '登记正式结果'}
                                </Button>
                              </div>
                            </div>
                          )}
                          {linkedHistoricalResult?.basisId === basis.id && (
                            <div
                              id={`commercial-result-${linkedHistoricalResult.id}`}
                              tabIndex={-1}
                              className="grid gap-1 rounded-lg border border-warning/20 bg-warning-soft/40 p-3 md:col-span-2"
                              aria-label="历史经营结果"
                            >
                              <strong className="text-control font-semibold text-warning">
                                已替换的历史结果 · {money(linkedHistoricalResult.amountYuan)}
                              </strong>
                              <span className="text-supporting text-muted-foreground">
                                {linkedHistoricalResult.period} · {linkedHistoricalResult.sourceResultId} · {linkedHistoricalResult.sourceMode}
                              </span>
                              <span className="text-supporting text-muted-foreground">
                                确认人 {personName(people, linkedHistoricalResult.confirmedBy)} · {new Intl.DateTimeFormat('zh-CN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Shanghai' }).format(new Date(linkedHistoricalResult.confirmedAt))}
                              </span>
                              {linkedHistoricalResult.evidence.map((file) => (
                                <span className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
                                  <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                                  {file.filename}
                                </span>
                              ))}
                            </div>
                          )}
                          {basisResultHistory.length > 1 && (
                            <small className="text-supporting leading-relaxed text-muted-foreground md:col-span-2">
                              来源版本历史：{basisResultHistory.map((item) => `${item.sourceResultId} ${item.supersededByResultId ? '（已替换）' : '（当前）'}`).join(' → ')}
                            </small>
                          )}
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  <Empty title="还没有生产依据" detail="由专业负责人记录计量单位、完成量和受控成果引用。" />
                )}
              </div>
            </Panel>
          </ScrollableTabsContent>

          <ScrollableTabsContent value="allocation" aria-label="产值分配" forceMount tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="产值分配核对"
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneBadge tone="brand">{allocations.length} 份</ToneBadge>
                      <Button
                        type="submit"
                        form="allocation-editor-form"
                        variant="outline"
                        size="sm"
                        className="h-9"
                        disabled={!isProjectLead || !selectedResult}
                        title={isProjectLead ? '保存人工分配' : '仅项目设总可保存分配'}
                      >
                        保存分配
                      </Button>
                    </div>
                  }
                />
              </div>
              <div className="space-y-4 p-4">
                {selectedResult && (
                  <>
                    <FormField label="确认产值结果" className="max-w-xl">
                      <SelectControl
                        label="确认产值结果"
                        value={allocationResultId || selectedResult.id}
                        onChange={(value) => {
                          setAllocationResultId(value); setAllocationId(''); setAllocationRows([{ disciplineId: '', personId: '', amountYuan: 0, note: '' }]); setAllocationNote('')
                        }}
                        options={results.map((item) => ({ value: item.id, label: `${item.period} · ${money(item.amountYuan)} · ${item.sourceResultId}` }))}
                      />
                    </FormField>
                    <form id="allocation-editor-form" data-allocation-editor onSubmit={createAllocation} className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4">
                      <div className="space-y-2.5">
                        {allocationRows.map((row, index) => (
                          <div key={index} className="grid gap-2.5 rounded-xl bg-card p-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_auto] lg:items-end">
                            <FormField label="专业">
                              <SelectControl
                                label={`分配专业 ${index + 1}`}
                                value={row.disciplineId}
                                onChange={(value) => setAllocationRows((current) => current.map((item, i) => i === index ? { ...item, disciplineId: value, personId: '' } : item))}
                                options={[{ value: '', label: '选择专业' }, ...disciplines.map((item) => ({ value: item.id, label: item.name }))]}
                              />
                            </FormField>
                            <FormField label="人员">
                              <SelectControl
                                label={`分配人员 ${index + 1}`}
                                value={row.personId}
                                onChange={(value) => setAllocationRows((current) => current.map((item, i) => i === index ? { ...item, personId: value } : item))}
                                options={[{ value: '', label: '选择人员' }, ...appointments.filter((item) => item.disciplineId === row.disciplineId).map((item) => ({ value: item.personId, label: personName(people, item.personId) }))]}
                                disabled={!row.disciplineId}
                              />
                            </FormField>
                            <FormField label="分配金额" htmlFor={`commercial-allocation-amount-${index}`}>
                              <Input
                                id={`commercial-allocation-amount-${index}`}
                                type="number"
                                min="0"
                                step="0.01"
                                value={row.amountYuan}
                                onChange={(event) => setAllocationRows((current) => current.map((item, i) => i === index ? { ...item, amountYuan: Number(event.target.value) } : item))}
                                className={controlClass}
                              />
                            </FormField>
                            <FormField label="分配依据" htmlFor={`commercial-allocation-note-${index}`}>
                              <Input
                                id={`commercial-allocation-note-${index}`}
                                value={row.note}
                                onChange={(event) => setAllocationRows((current) => current.map((item, i) => i === index ? { ...item, note: event.target.value } : item))}
                                className={controlClass}
                              />
                            </FormField>
                            <Button
                              type="button"
                              variant="ghost"
                              size="sm"
                              className="h-10 justify-self-start text-muted-foreground lg:justify-self-end"
                              aria-label="移除分配行"
                              onClick={() => setAllocationRows((current) => current.filter((_, i) => i !== index))}
                            >
                              移除
                            </Button>
                          </div>
                        ))}
                      </div>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          className="h-9"
                          onClick={() => setAllocationRows((current) => [...current, { disciplineId: '', personId: '', amountYuan: 0, note: '' }])}
                        >
                          <Plus size={13} />
                          增加分配行
                        </Button>
                        <span className="tabular text-supporting text-muted-foreground">
                          合计 {money(allocationRows.reduce((sum, row) => sum + row.amountYuan, 0))} / {money(selectedResult.amountYuan)}
                        </span>
                      </div>
                      <FormField label="分配说明" htmlFor="commercial-allocation-note">
                        <Input
                          id="commercial-allocation-note"
                          value={allocationNote}
                          onChange={(event) => setAllocationNote(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-3">
                        <Button type="submit" variant="outline" className="h-10" disabled={!isProjectLead}>
                          保存人工分配
                        </Button>
                        <Button
                          type="button"
                          className="h-10"
                          disabled={!currentAllocation || allocationHasChanges || !isProjectLead || !['草稿', '有争议'].includes(currentAllocation.status)}
                          onClick={submitAllocation}
                        >
                          提交专业核对
                        </Button>
                      </div>
                    </form>
                  </>
                )}
                {!results.length && <Empty title="还没有确认金额" detail="产值分配须基于经营财务确认的结果，不能从草稿依据生成。" />}
                {allocations.length > 0 ? (
                  <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
                    {allocations.map((allocation) => {
                      const result = results.find((item) => item.id === allocation.revenueResultId)
                      const actorDiscipline = allocation.rows.find((row) => appointments.some((appointment) => appointment.personId === actorId && appointment.disciplineId === row.disciplineId && appointment.role === '专业负责人') && !allocation.reviewedDisciplineIds.includes(row.disciplineId))?.disciplineId
                      return (
                        <article
                          id={`commercial-allocation-${allocation.id}`}
                          tabIndex={-1}
                          className="grid gap-2.5 p-4 outline-none"
                          key={allocation.id}
                        >
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="text-control font-semibold text-foreground">{result?.period} · {result?.sourceResultId}</strong>
                            <Status value={allocation.status} />
                          </div>
                          <div className="space-y-1">
                            {allocation.rows.map((row, index) => (
                              <small className="block text-supporting leading-relaxed text-muted-foreground" key={`${allocation.id}-${index}`}>
                                {disciplines.find((item) => item.id === row.disciplineId)?.name} · {personName(people, row.personId)} · {money(row.amountYuan)} · {row.note}
                              </small>
                            ))}
                          </div>
                          {allocation.note && <p className="text-supporting leading-relaxed text-muted-foreground">{allocation.note}</p>}
                          {isProjectLead && ['草稿', '有争议'].includes(allocation.status) && (
                            <div>
                              <Button
                                type="button"
                                variant="link"
                                size="sm"
                                className="h-auto p-0 text-control"
                                onClick={() => {
                                  setAllocationResultId(allocation.revenueResultId); setAllocationId(allocation.id); setAllocationRows(allocation.rows.map((row) => ({ ...row }))); setAllocationNote(allocation.note); requestAnimationFrame(() => { scrollToWorkspaceForm('[data-allocation-editor]'); document.querySelector<HTMLInputElement>('[data-allocation-editor] input')?.focus({ preventScroll: true }) })
                                }}
                              >
                                编辑分配方案
                              </Button>
                            </div>
                          )}
                          {allocation.status === '待专业核对' && actorDiscipline && !allocation.reviewedDisciplineIds.includes(actorDiscipline) && (
                            <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                              <FormField label={`${disciplines.find((item) => item.id === actorDiscipline)?.name ?? ''}专业核对意见`} htmlFor={`commercial-allocation-review-${allocation.id}`} className="flex-1">
                                <Input
                                  id={`commercial-allocation-review-${allocation.id}`}
                                  value={workflowNote}
                                  onChange={(event) => setWorkflowNote(event.target.value)}
                                  className={controlClass}
                                />
                              </FormField>
                              <div className="flex flex-wrap justify-end gap-2">
                                <Button
                                  type="button"
                                  className="h-10"
                                  disabled={!workflowNote.trim()}
                                  onClick={() => setActionResult(() => actions.reviewAllocation(allocation.id, actorId, '通过', workflowNote), '本专业分配已核对；其他涉及专业也需确认。')}
                                >
                                  本专业核对通过
                                </Button>
                                <Button
                                  type="button"
                                  variant="outline"
                                  className="h-10"
                                  disabled={!workflowNote.trim()}
                                  onClick={() => setActionResult(() => actions.reviewAllocation(allocation.id, actorId, '有争议', workflowNote), '分配已退回修改。')}
                                >
                                  提出争议
                                </Button>
                              </div>
                            </div>
                          )}
                          {allocation.status === '待经营确认' && isCommercial && (
                            <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                              <FormField label="经营确认意见" htmlFor={`commercial-allocation-confirm-${allocation.id}`} className="flex-1">
                                <Input
                                  id={`commercial-allocation-confirm-${allocation.id}`}
                                  value={workflowNote}
                                  onChange={(event) => setWorkflowNote(event.target.value)}
                                  className={controlClass}
                                />
                              </FormField>
                              <Button
                                type="button"
                                className="h-10"
                                disabled={!workflowNote.trim()}
                                onClick={() => setActionResult(() => actions.confirmAllocation(allocation.id, actorId, workflowNote), '人工分配已正式确认。')}
                              >
                                确认分配
                              </Button>
                            </div>
                          )}
                        </article>
                      )
                    })}
                  </div>
                ) : (
                  results.length > 0 ? (
                    <Empty
                      title="还没有分配方案"
                      detail="基于已确认产值结果，逐专业录入分配金额后提交核对。"
                    />
                  ) : null
                )}
              </div>
            </Panel>
          </ScrollableTabsContent>

          <ScrollableTabsContent value="cost" aria-label="成本归属" forceMount tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="正式成本归属核对"
                  actions={<ToneBadge tone="brand">{costs.length} 份引用</ToneBadge>}
                />
              </div>
              <div className="space-y-4 p-4">
                {isFinance && (
                  <form
                    data-cost-entry-form
                    className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4"
                    onSubmit={(event) => {
                      event.preventDefault()
                      const ok = setActionResult(() => costEditId
                        ? actions.reviseCostReview(costEditId, actorId, { costItems: [{ sourceResultId: costSourceId, name: costName, amountYuan: Number(costAmount), source: costSource }], ownershipNote: costNote })
                        : actions.createCostReview(actorId, { projectId, stageId, period: costPeriod, costItems: [{ sourceResultId: costSourceId, name: costName, amountYuan: Number(costAmount), source: costSource }], ownershipNote: costNote }),
                      costEditId ? '成本引用已修订并重新提交设总核对。' : '外部成本已登记为待设总归属核对，不会提前进入正式成本。')
                      if (ok) {
                        setCostEditId('')
                        setCostSourceId('')
                        setCostName('')
                        setCostAmount('')
                        setCostNote('')
                      }
                    }}
                  >
                    <div className={formGridClass}>
                      <FormField label="成本周期" htmlFor="commercial-cost-period">
                        <DatePicker
                          id="commercial-cost-period"
                          type="month"
                          value={costPeriod}
                          onChange={setCostPeriod}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="成本来源编号" htmlFor="commercial-cost-source-id">
                        <Input
                          id="commercial-cost-source-id"
                          value={costSourceId}
                          onChange={(event) => setCostSourceId(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="成本摘要" htmlFor="commercial-cost-name">
                        <Input
                          id="commercial-cost-name"
                          value={costName}
                          onChange={(event) => setCostName(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="外部来源" htmlFor="commercial-cost-source">
                        <Input
                          id="commercial-cost-source"
                          value={costSource}
                          onChange={(event) => setCostSource(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="成本金额 (CNY)" htmlFor="commercial-cost-amount">
                        <Input
                          id="commercial-cost-amount"
                          type="number"
                          min="0"
                          step="0.01"
                          value={costAmount}
                          onChange={(event) => setCostAmount(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="成本业务归属说明" htmlFor="commercial-cost-note" className="sm:col-span-2">
                        <Textarea
                          id="commercial-cost-note"
                          rows={2}
                          value={costNote}
                          onChange={(event) => setCostNote(event.target.value)}
                          className="text-control"
                        />
                      </FormField>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <Button type="submit" variant="outline" className="h-10">
                        {costEditId ? '修订并重提成本引用' : '登记外部成本引用'}
                      </Button>
                      {costEditId && (
                        <Button
                          type="button"
                          variant="ghost"
                          className="h-10 text-muted-foreground"
                          onClick={() => {
                            setCostEditId('')
                            setCostSourceId('')
                            setCostName('')
                            setCostAmount('')
                            setCostNote('')
                          }}
                        >
                          取消编辑
                        </Button>
                      )}
                    </div>
                  </form>
                )}

                {costs.length > 0 ? (
                  <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
                    {costs.map((cost) => (
                      <article id={`commercial-cost-${cost.id}`} tabIndex={-1} className="grid gap-2.5 p-4 outline-none" key={cost.id}>
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <strong className="tabular text-control font-semibold text-foreground">
                            {cost.period} · {money(cost.costItems.reduce((sum, item) => sum + item.amountYuan, 0))}
                          </strong>
                          <Status value={cost.status} />
                        </div>
                        {cost.costItems.map((item, index) => (
                          <small className="block text-supporting leading-relaxed text-muted-foreground" key={`${cost.id}-${index}`}>
                            {item.name} · {item.sourceResultId} · {item.source}
                          </small>
                        ))}
                        {cost.ownershipNote && <p className="text-supporting leading-relaxed text-muted-foreground">{cost.ownershipNote}</p>}
                        {cost.leadNote && (
                          <small className="block text-supporting leading-relaxed text-muted-foreground">设总核对：{cost.leadNote}</small>
                        )}
                        {cost.status === '待设总核对' && isProjectLead && (
                          <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                            <FormField label="生产归属核对意见" htmlFor={`commercial-cost-lead-${cost.id}`} className="flex-1">
                              <Input
                                id={`commercial-cost-lead-${cost.id}`}
                                value={workflowNote}
                                onChange={(event) => setWorkflowNote(event.target.value)}
                                className={controlClass}
                              />
                            </FormField>
                            <div className="flex flex-wrap justify-end gap-2">
                              <Button
                                type="button"
                                variant="outline"
                                className="h-10"
                                disabled={!workflowNote.trim()}
                                onClick={() => setActionResult(() => actions.reviewCostOwnership(cost.id, actorId, '退回', workflowNote), '成本已退回财务核实，未进入正式成本汇总。')}
                              >
                                退回财务核实
                              </Button>
                              <Button
                                type="button"
                                className="h-10"
                                disabled={!workflowNote.trim()}
                                onClick={() => setActionResult(() => actions.reviewCostOwnership(cost.id, actorId, '通过', workflowNote), '生产归属已核对，等待财务完成正式确认。')}
                              >
                                归属核对通过
                              </Button>
                            </div>
                          </div>
                        )}
                        {cost.status === '退回核实' && isFinance && (
                          <div className="border-t border-border pt-3">
                            <Button
                              type="button"
                              variant="outline"
                              className="h-10"
                              onClick={() => {
                                setCostEditId(cost.id); setCostPeriod(cost.period); setCostSourceId(cost.costItems[0]?.sourceResultId ?? ''); setCostName(cost.costItems[0]?.name ?? ''); setCostSource(cost.costItems[0]?.source ?? ''); setCostAmount(String(cost.costItems[0]?.amountYuan ?? '')); setCostNote(cost.ownershipNote); requestAnimationFrame(() => { scrollToWorkspaceForm('[data-cost-entry-form]'); document.querySelector<HTMLInputElement>('[data-cost-entry-form] input')?.focus({ preventScroll: true }) })
                              }}
                            >
                              编辑成本引用
                            </Button>
                          </div>
                        )}
                        {cost.status === '待财务核实' && isFinance && (
                          <div className="flex flex-col gap-2.5 border-t border-border pt-3 sm:flex-row sm:items-end">
                            <FormField label="财务核实意见" htmlFor={`commercial-cost-finance-${cost.id}`} className="flex-1">
                              <Input
                                id={`commercial-cost-finance-${cost.id}`}
                                value={workflowNote}
                                onChange={(event) => setWorkflowNote(event.target.value)}
                                className={controlClass}
                              />
                            </FormField>
                            <Button
                              type="button"
                              className="h-10"
                              disabled={!workflowNote.trim()}
                              onClick={() => setActionResult(() => actions.confirmCost(cost.id, actorId, workflowNote), '成本已正式确认并纳入汇总。')}
                            >
                              财务确认成本
                            </Button>
                          </div>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty title="尚无正式成本引用" detail="在财务归集并经设总核对之前，经营分析不展示正式利润。" />
                )}
              </div>
            </Panel>
          </ScrollableTabsContent>

          <ScrollableTabsContent value="improvement" aria-label="偏差改进" forceMount tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
            <Panel className="overflow-hidden">
              <div className="border-b border-border p-4">
                <SectionHeading
                  title="经营偏差与改进"
                  actions={
                    <div className="flex flex-wrap items-center gap-2">
                      <ToneBadge tone="brand">{improvementActions.length} 项</ToneBadge>
                      <Button
                        type="submit"
                        form="improvement-action-form"
                        variant="outline"
                        size="sm"
                        className="h-9"
                        disabled={!isProjectLead}
                        title={isProjectLead ? '记录改进措施' : '仅项目设总可记录改进措施'}
                      >
                        记录措施
                      </Button>
                    </div>
                  }
                />
              </div>
              <div className="space-y-4 p-4">
                {isProjectLead && (
                  <form
                    id="improvement-action-form"
                    className="space-y-3 rounded-xl bg-surface-secondary/75 p-3.5 sm:p-4"
                    onSubmit={(event) => {
                      event.preventDefault(); setActionResult(() => actions.addImprovementAction(actorId, { projectId, stageId, period: improvementPeriod, deviationYuan: Number(deviation), cause, ownerId: actionOwner, dueDate: actionDue, result: '' }), '改进措施已创建并分派责任人。')
                    }}
                  >
                    <div className={formGridClass}>
                      <FormField label="偏差周期" htmlFor="commercial-improvement-period">
                        <DatePicker
                          id="commercial-improvement-period"
                          type="month"
                          value={improvementPeriod}
                          onChange={setImprovementPeriod}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="偏差金额 (CNY)" htmlFor="commercial-deviation">
                        <Input
                          id="commercial-deviation"
                          type="number"
                          step="0.01"
                          value={deviation}
                          onChange={(event) => setDeviation(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="责任人">
                        <SelectControl
                          label="改进措施责任人"
                          value={actionOwner}
                          onChange={setActionOwner}
                          options={[{ value: '', label: '选择责任人' }, ...people.map((item) => ({ value: item.id, label: item.name }))]}
                        />
                      </FormField>
                      <FormField label="完成期限" htmlFor="commercial-action-due">
                        <DatePicker
                          id="commercial-action-due"
                          value={actionDue}
                          onChange={setActionDue}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="偏差原因与措施" htmlFor="commercial-cause" className="sm:col-span-2">
                        <Textarea
                          id="commercial-cause"
                          rows={2}
                          value={cause}
                          onChange={(event) => setCause(event.target.value)}
                          className="text-control"
                        />
                      </FormField>
                    </div>
                    <Button type="submit" variant="outline" className="h-10">记录改进措施</Button>
                  </form>
                )}
                {improvementActions.length > 0 ? (
                  <div className="divide-y divide-border/80 rounded-xl bg-surface-secondary/60">
                    {improvementActions.map((action) => (
                      <article className="grid gap-2.5 p-4 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-start" key={action.id}>
                        <div className="min-w-0 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-2">
                            <strong className="tabular text-control font-semibold text-foreground">{action.period} · 偏差 {money(action.deviationYuan)}</strong>
                            <Status value={action.status} />
                          </div>
                          <p className="text-supporting leading-relaxed text-muted-foreground">{action.cause}</p>
                          <small className="block text-supporting leading-relaxed text-muted-foreground">
                            {personName(people, action.ownerId)} · 截止 {action.dueDate} {action.result ? `· ${action.result}` : ''}
                          </small>
                        </div>
                        {action.ownerId === actorId && action.status !== '已完成' && (
                          <Button
                            type="button"
                            variant="outline"
                            className="h-10 justify-self-start sm:justify-self-end"
                            onClick={() => setActionResult(() => actions.updateImprovementAction(action.id, actorId, '已完成', '按责任计划完成改进，复核证据待接入。'), '改进措施已标记完成并保留说明。')}
                          >
                            标记完成
                          </Button>
                        )}
                      </article>
                    ))}
                  </div>
                ) : (
                  <Empty title="暂无经营偏差记录" detail="由设总记录偏差原因与改进措施，并分派责任人。" />
                )}
              </div>
            </Panel>
          </ScrollableTabsContent>

          <ScrollableTabsContent value="portfolio" aria-label="授权项目汇总" forceMount tabIndex={0} className="m-0 min-h-0 flex-1 focus-visible:outline-none">
            <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
              <div className="shrink-0 border-b border-border p-4">
                <SectionHeading
                  title="授权项目经营汇总"
                  actions={<ToneBadge tone="brand">{crossProjectRows.length} 个项目</ToneBadge>}
                />
              </div>
              <TableViewport className="flex-1 rounded-none border-0" aria-label="授权项目经营汇总，可横向滚动">
                <Table containerProps={null} className="min-w-[880px] text-control">
                  <TableHeader>
                    <TableRow className="hover:bg-transparent">
                      <TableHead className="pl-4">项目</TableHead>
                      <TableHead>确认产值 (CNY)</TableHead>
                      <TableHead>已确认成本 (CNY)</TableHead>
                      <TableHead>已审批工时</TableHead>
                      <TableHead>正式结余 (CNY)</TableHead>
                      <TableHead className="pr-4">结果周期</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {crossProjectRows.map((row) => (
                      <RecordTableRow key={row.project.id}>
                        <TableCell className="pl-4">
                          <Link data-row-action className="font-medium text-foreground hover:text-primary" to={`/projects/${row.project.id}/stages/${row.project.currentStageId}/commercial`}>
                            {row.project.name}
                          </Link>
                        </TableCell>
                        <TableCell className="tabular">{money(row.revenue)}</TableCell>
                        <TableCell className="tabular">{row.cost ? money(row.cost) : '—'}</TableCell>
                        <TableCell className="tabular">{row.hours.toFixed(1)} 小时</TableCell>
                        <TableCell className="tabular">{row.balance === null ? '成本范围未齐' : money(row.balance)}</TableCell>
                        <TableCell className="pr-4 text-muted-foreground">{row.periods.join('、') || '无已确认产值'}</TableCell>
                      </RecordTableRow>
                    ))}
                  </TableBody>
                </Table>
              </TableViewport>
            </Panel>
          </ScrollableTabsContent>
          </div>
        </Tabs>

    </PageLayout>
  )
}

const initialOutsourcingDraft = (projectId: string, stageId: string, disciplineId: string, acceptanceOwnerId: string): OutsourcingDraftInput => ({
  projectId, stageId, disciplineId, qualityTaskId: undefined, acceptanceOwnerId, name: '', scope: '', reason: '', budgetYuan: 0,
  contact: '', method: '询价', customerConsent: '不适用', customerConsentEvidence: '', dueDate: '',
})

export function Outsourcing() {
  const { projectId = '', stageId = '' } = useParams()
  const [params, setParams] = useSearchParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const operations = useOperations((state) => state.data)
  const actions = useOperations(useShallow((state) => ({
    createOutsourcingDraft: state.createOutsourcingDraft, updateOutsourcingDraft: state.updateOutsourcingDraft,
    submitOutsourcingRequest: state.submitOutsourcingRequest, reviewOutsourcingProcurement: state.reviewOutsourcingProcurement,
    startOutsourcing: state.startOutsourcing, updateOutsourcingProgress: state.updateOutsourcingProgress,
    submitOutsourcingAcceptance: state.submitOutsourcingAcceptance, decideOutsourcingAcceptance: state.decideOutsourcingAcceptance,
    addSettlementReference: state.addSettlementReference, evaluateOutsourcing: state.evaluateOutsourcing,
  })))
  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const records = operations?.outsourcingRecords.filter((item) => item.projectId === projectId && item.stageId === stageId) ?? []
  const people = production?.people ?? []
  const disciplines = production?.disciplines ?? []
  const appointments = production?.teamAppointments.filter((item) => item.projectId === projectId && item.stageId === stageId && item.active) ?? []
  const [creating, setCreating] = useState(false)
  const [editingDraftId, setEditingDraftId] = useState('')
  const outsourcingSearch = params.get('q') ?? ''
  const outsourcingStatus = params.get('status') ?? ''
  const outsourcingDiscipline = params.get('discipline') ?? ''
  const outsourcingDueDate = params.get('due') ?? ''
  const updateOutsourcingParam = (key: string, value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setOutsourcingSearch = (value: string) => updateOutsourcingParam('q', value)
  const setOutsourcingStatus = (value: string) => updateOutsourcingParam('status', value)
  const setOutsourcingDiscipline = (value: string) => updateOutsourcingParam('discipline', value)
  const setOutsourcingDueDate = (value: string) => updateOutsourcingParam('due', value)
  const selectOutsourcingRecord = (recordId: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set('record', recordId)
    return next
  }, { replace: true })
  const firstLeadDiscipline = appointments.find((item) => item.personId === actorId && item.role === '专业负责人')?.disciplineId ?? disciplines[0]?.id ?? ''
  const [draft, setDraft] = useState<OutsourcingDraftInput>(() => initialOutsourcingDraft(projectId, stageId, firstLeadDiscipline, people.find((item) => item.id !== actorId)?.id ?? ''))
  const [procurement, setProcurement] = useState({ supplierRef: '', contractRef: '', procurementRef: '', source: '采购归口登记', note: '' })
  const [briefing, setBriefing] = useState('')
  const [startConditions, setStartConditions] = useState('')
  const [progress, setProgress] = useState('')
  const [progressNote, setProgressNote] = useState('')
  const [actualQuantity, setActualQuantity] = useState('')
  const [actualUnit, setActualUnit] = useState('项')
  const [submissionNote, setSubmissionNote] = useState('')
  const [submissionFile, setSubmissionFile] = useState('')
  const [acceptanceNote, setAcceptanceNote] = useState('')
  const [settlementRef, setSettlementRef] = useState('')
  const [settlementQuantity, setSettlementQuantity] = useState<string | null>(null)
  const [performance, setPerformance] = useState<NonNullable<OutsourcingRecord['performance']>>('合格')
  const [performanceEvidence, setPerformanceEvidence] = useState('')
  const filteredRecords = records.filter((item) => (!outsourcingSearch || `${item.name} ${item.supplierRef} ${item.contractRef} ${item.procurementRef}`.toLowerCase().includes(outsourcingSearch.toLowerCase())) && (!outsourcingStatus || item.status === outsourcingStatus) && (!outsourcingDiscipline || item.disciplineId === outsourcingDiscipline) && (!outsourcingDueDate || item.dueDate === outsourcingDueDate))
  const selected = filteredRecords.find((item) => item.id === params.get('record')) ?? filteredRecords[0]
  const selectedRecordId = selected?.id ?? ''
  /* oxlint-disable react/set-state-in-effect -- Reset record-scoped inline forms when switching outsourcing records. */
  useEffect(() => {
    setProcurement({ supplierRef: '', contractRef: '', procurementRef: '', source: '采购归口登记', note: '' })
    setBriefing('')
    setStartConditions('')
    setProgress('')
    setProgressNote('')
    setActualQuantity('')
    setActualUnit('项')
    setSubmissionNote('')
    setSubmissionFile('')
    setAcceptanceNote('')
    setSettlementRef('')
    setSettlementQuantity(null)
    setPerformance('合格')
    setPerformanceEvidence('')
  }, [selectedRecordId])
  /* oxlint-enable react/set-state-in-effect */
  const isLead = Boolean(selected && appointments.some((item) => item.personId === actorId && item.role === '专业负责人' && item.disciplineId === selected.disciplineId))
  const department = people.find((person) => person.id === actorId)?.department
  const canReviewProcurement = department === '经营合同部' || department === '生产管理部'
  const isAcceptanceOwner = selected?.acceptanceOwnerId === actorId
  const canCreate = appointments.some((item) => item.personId === actorId && item.role === '专业负责人')
  const taskOptions = production?.tasks.filter((task) => task.projectId === projectId && task.stageId === stageId && task.disciplineId === draft.disciplineId && isLeafTask(task, production.tasks)) ?? []
  const run = (command: () => unknown, success: string): boolean => { try { command(); notify.success(success); return true } catch (cause) { notify.error(messageOf(cause, '外协操作失败，请检查后重试。')); return false } }
  const startEdit = (record: OutsourcingRecord) => {
    setEditingDraftId(record.id); setDraft({ projectId: record.projectId, stageId: record.stageId, disciplineId: record.disciplineId, qualityTaskId: record.qualityTaskId, acceptanceOwnerId: record.acceptanceOwnerId, name: record.name, scope: record.scope, reason: record.reason, budgetYuan: record.budgetYuan, contact: record.contact, method: record.method, customerConsent: record.customerConsent, customerConsentEvidence: record.customerConsentEvidence, dueDate: record.dueDate }); setCreating(true)
  }
  const saveRequest = (event: FormEvent) => {
    event.preventDefault()
    try {
      const record = editingDraftId ? actions.updateOutsourcingDraft(editingDraftId, actorId, draft) : actions.createOutsourcingDraft(actorId, draft)
      selectOutsourcingRecord(record.id); setEditingDraftId(''); setCreating(false)
      notify.success(editingDraftId ? '外协需求已更新' : '外协需求草稿已创建')
    } catch (cause) { notify.error(messageOf(cause, '外协需求未保存。')) }
  }
  const submitRequest = () => {
    if (!selected) return
    run(() => actions.submitOutsourcingRequest(selected.id, actorId), '外协需求已提交采购与经营归口核对。')
  }
  const submitOutput = (event: FormEvent) => {
    event.preventDefault()
    if (!selected) return
    if (run(() => actions.submitOutsourcingAcceptance(selected.id, actorId, { actualQuantity: Number(actualQuantity), unit: actualUnit, note: submissionNote, filename: submissionFile }), '外协成果已生成新版本并提交指定验收人。')) {
      setActualQuantity('')
      setSubmissionNote('')
      setSubmissionFile('')
    }
  }
  const exportRecords = () => {
    const headers = ['外协名称', '专业', '供方引用', '采购结果', '合同引用', '期限', '预算(CNY)', '进度', '验收状态', '外部结算引用']
    const rows = filteredRecords.map((item) => [item.name, disciplines.find((discipline) => discipline.id === item.disciplineId)?.name ?? '', item.supplierRef, item.procurementRef, item.contractRef, item.dueDate, String(item.budgetYuan), `${item.progress}%`, item.status, item.settlementRef ?? ''])
    exportCsvFile('项目外协清单.csv', headers, rows)
    notify.info('已导出项目外协清单 CSV')
  }
  if (!production || !operations || !project || !stage)
    return (
      <PageLayout>
        <Empty
          title="项目或阶段不可用"
          detail="请从有权项目的阶段空间重新进入外协管理。"
          action={<Button asChild className="h-10"><Link to="/projects">返回全部项目</Link></Button>}
        />
      </PageLayout>
    )

  return (
    <PageLayout>
      <PageHeader
        title="分包与外协"
      >
        <Button type="button" variant="outline" size="sm" className="h-9" onClick={exportRecords}>
          <ArrowDownToLine size={14} />
          导出外协清单
        </Button>
        <Button
          type="button"
          size="sm"
          className="h-9"
          disabled={!canCreate}
          onClick={() => {
            setEditingDraftId(''); setDraft(initialOutsourcingDraft(projectId, stageId, firstLeadDiscipline, people.find((item) => item.id !== actorId)?.id ?? '')); setCreating((value) => !value)
          }}
        >
          <Plus size={14} />
          新增外协需求
        </Button>
      </PageHeader>

      <div className="shrink-0">
        <div className="grid gap-3 sm:grid-cols-3">
          <MetricCard compact label="阶段外协记录" value={records.length} icon={BriefcaseBusiness} tone="brand" />
          <MetricCard compact label="待指定人验收" value={records.filter((item) => item.status === '待验收').length} icon={ClipboardCheck} tone="info" />
          <MetricCard compact label="整改复验中" value={records.filter((item) => item.status === '整改中').length} icon={RefreshCw} tone="warning" />
        </div>
      </div>

      <div className="flex shrink-0 items-center gap-2 px-0.5 text-supporting text-muted-foreground">
        <ShieldCheck size={14} className="shrink-0" aria-hidden="true" />
        <span className="text-pretty">验收通过不代表结算或付款；供方信用结果仍归采购系统维护。</span>
      </div>


        <WorkspaceToolbar
          standalone
          search={
            <WorkspaceSearch
              id="outsourcing-search"
              label="搜索外协记录"
              placeholder="名称、供方或合同"
              value={outsourcingSearch}
              onChange={setOutsourcingSearch}
            />
          }
          filters={
            <>
              <FormField label="执行状态" className="w-auto">
                <SelectControl
                  label="执行状态"
                  value={outsourcingStatus}
                  onChange={setOutsourcingStatus}
                  options={[
                    { value: '', label: '全部状态' },
                    ...[
                      '需求草稿',
                      '归口核对中',
                      '需求退回',
                      '需求已批准',
                      '执行中',
                      '待验收',
                      '整改中',
                      '验收通过',
                      '已评价',
                    ].map((value) => ({ value, label: value })),
                  ]}
                />
              </FormField>
              <FormField label="责任专业" className="w-auto">
                <SelectControl
                  label="责任专业筛选"
                  value={outsourcingDiscipline}
                  onChange={setOutsourcingDiscipline}
                  options={[
                    { value: '', label: '全部专业' },
                    ...disciplines.map((item) => ({ value: item.id, label: item.name })),
                  ]}
                />
              </FormField>
              <FormField label="成果期限" htmlFor="outsourcing-due-date" className="w-auto">
                <DatePicker
                  id="outsourcing-due-date"
                  value={outsourcingDueDate}
                  onChange={setOutsourcingDueDate}
                  className={controlClass}
                />
              </FormField>
            </>
          }
          filterCount={
            [outsourcingStatus, outsourcingDiscipline, outsourcingDueDate].filter(Boolean).length
          }
          onResetFilters={() => {
            setOutsourcingStatus('')
            setOutsourcingDiscipline('')
            setOutsourcingDueDate('')
          }}
        />


      <Dialog
        open={creating}
        onOpenChange={(open) => {
          setCreating(open)
          if (!open) setEditingDraftId('')
        }}
      >
        <DialogContent
          className="max-h-[90vh] rounded-3xl sm:max-w-3xl"
          footer={
            <div className="flex flex-col gap-3 border-t border-border pt-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="max-w-xl text-supporting leading-relaxed text-muted-foreground">
                正式供方、合同和采购结果由采购经营归口核对后引用。
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="outline" className="h-10" onClick={() => { setCreating(false); setEditingDraftId('') }}>
                  取消
                </Button>
                <Button type="submit" form="outsourcing-request-form" className="h-10">保存需求</Button>
              </div>
            </div>
          }
        >
          <DialogHeader>
            <DialogTitle className="text-detail-title">{editingDraftId ? '修订外协需求' : '新建外协需求'}</DialogTitle>
            <DialogDescription>填写生产外协范围、预算与验收责任人。</DialogDescription>
          </DialogHeader>
          <form id="outsourcing-request-form" className="space-y-4" onSubmit={saveRequest}>
            <div className={formGridClass}>
              <FormField label="外协名称" htmlFor="outsourcing-name" required>
                <Input
                  id="outsourcing-name"
                  value={draft.name}
                  onChange={(event) => setDraft((current) => ({ ...current, name: event.target.value }))}
                  required
                  className={controlClass}
                />
              </FormField>
              <FormField label="责任专业" required>
                <SelectControl
                  label="责任专业"
                  value={draft.disciplineId}
                  onChange={(value) => setDraft((current) => ({ ...current, disciplineId: value, qualityTaskId: undefined }))}
                  options={disciplines.filter((item) => appointments.some((appointment) => appointment.personId === actorId && appointment.role === '专业负责人' && appointment.disciplineId === item.id)).map((item) => ({ value: item.id, label: item.name }))}
                />
              </FormField>
              <FormField label="预算金额 (CNY)" htmlFor="outsourcing-budget" required>
                <Input
                  id="outsourcing-budget"
                  type="number"
                  min="0.01"
                  step="0.01"
                  value={draft.budgetYuan || ''}
                  onChange={(event) => setDraft((current) => ({ ...current, budgetYuan: Number(event.target.value) }))}
                  required
                  className={controlClass}
                />
              </FormField>
              <FormField label="联系人" htmlFor="outsourcing-contact" required>
                <Input
                  id="outsourcing-contact"
                  value={draft.contact}
                  onChange={(event) => setDraft((current) => ({ ...current, contact: event.target.value }))}
                  required
                  className={controlClass}
                />
              </FormField>
              <FormField label="采购方式" required>
                <SelectControl
                  label="采购方式"
                  value={draft.method}
                  onChange={(value) => setDraft((current) => ({ ...current, method: value as OutsourcingDraftInput['method'] }))}
                  options={['招标', '询价', '指定'].map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="顾客同意外包" required>
                <SelectControl
                  label="顾客同意外包"
                  value={draft.customerConsent}
                  onChange={(value) => setDraft((current) => ({ ...current, customerConsent: value as OutsourcingDraftInput['customerConsent'] }))}
                  options={['有', '无', '不适用'].map((value) => ({ value, label: value }))}
                />
              </FormField>
              <FormField label="指定验收责任人" required>
                <SelectControl
                  label="指定验收责任人"
                  value={draft.acceptanceOwnerId}
                  onChange={(value) => setDraft((current) => ({ ...current, acceptanceOwnerId: value }))}
                  options={[{ value: '', label: '选择与提交人不同的人员' }, ...people.filter((item) => item.id !== actorId).map((item) => ({ value: item.id, label: `${item.name} · ${item.department}` }))]}
                />
              </FormField>
              <FormField label="成果期限" htmlFor="outsourcing-due-date-input" required>
                <DatePicker
                  id="outsourcing-due-date-input"
                  value={draft.dueDate}
                  onChange={(nextDate) => setDraft((current) => ({ ...current, dueDate: nextDate }))}
                  required
                  className={controlClass}
                />
              </FormField>
              <FormField label="关联质量任务">
                <SelectControl
                  label="关联质量任务"
                  value={draft.qualityTaskId ?? ''}
                  onChange={(value) => setDraft((current) => ({ ...current, qualityTaskId: value || undefined }))}
                  options={[{ value: '', label: '不关联质量任务' }, ...taskOptions.map((task) => ({ value: task.id, label: task.title }))]}
                />
              </FormField>
              <FormField label="顾客同意依据" htmlFor="outsourcing-consent-evidence">
                <Input
                  id="outsourcing-consent-evidence"
                  value={draft.customerConsentEvidence}
                  onChange={(event) => setDraft((current) => ({ ...current, customerConsentEvidence: event.target.value }))}
                  placeholder="适用时需填写文件编号或证据"
                  className={controlClass}
                />
              </FormField>
              <FormField label="外协范围 / 技术要求" htmlFor="outsourcing-scope" required className="sm:col-span-2">
                <Textarea
                  id="outsourcing-scope"
                  rows={2}
                  value={draft.scope}
                  onChange={(event) => setDraft((current) => ({ ...current, scope: event.target.value }))}
                  required
                  className="text-control"
                />
              </FormField>
              <FormField label="外协原因" htmlFor="outsourcing-reason" required className="sm:col-span-2">
                <Textarea
                  id="outsourcing-reason"
                  rows={2}
                  value={draft.reason}
                  onChange={(event) => setDraft((current) => ({ ...current, reason: event.target.value }))}
                  required
                  className="text-control"
                />
              </FormField>
            </div>
          </form>
        </DialogContent>
      </Dialog>


        <WorkspaceSplit>
          <SelectionList
            title="外协记录"
            count={`${filteredRecords.length} 项`}
            icon={<BriefcaseBusiness />}
            ariaLabel="外协记录列表"
            empty={
              filteredRecords.length ? undefined : (
                <SelectionListEmpty
                  title={records.length ? '没有符合条件的外协记录' : '暂无外协记录'}
                  detail={records.length ? '可清除筛选后重试。' : '由专业负责人按需新增外协需求。'}
                  action={records.length ? (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-9"
                      onClick={() => setParams((current) => {
                        const next = new URLSearchParams(current)
                        for (const key of ['q', 'status', 'discipline', 'due']) next.delete(key)
                        return next
                      }, { replace: true })}
                    >
                      清除筛选
                    </Button>
                  ) : undefined}
                />
              )
            }
          >
            {filteredRecords.map((record) => (
              <SelectionRow
                key={record.id}
                onClick={() => selectOutsourcingRecord(record.id)}
                selected={selected?.id === record.id}
                title={record.name}
                status={<Status value={record.status} />}
                meta={`${disciplines.find((item) => item.id === record.disciplineId)?.name} · ${money(record.budgetYuan)}`}
                footer={`期限 ${record.dueDate} · 进度 ${record.progress}%`}
              />
            ))}
          </SelectionList>

          {selected ? (
            <Panel aria-label={`外协记录：${selected.name}`} className="min-h-0 min-w-0 flex flex-col">
              <ScrollArea className="flex-1">
              <div className="border-b border-border p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0 space-y-1">
                    <p className="text-supporting text-muted-foreground">
                      {disciplines.find((item) => item.id === selected.disciplineId)?.name ?? '未指定'} 专业
                    </p>
                    <h2 className="text-balance text-detail-title font-semibold text-foreground">{selected.name}</h2>
                    <p className="max-w-3xl text-supporting leading-relaxed text-muted-foreground">{selected.scope}</p>
                  </div>
                  <Status value={selected.status} />
                </div>
              </div>

              <dl className="grid gap-x-4 gap-y-3 border-b border-border px-4 py-4 sm:grid-cols-2 xl:grid-cols-3">
                <KeyValue label="预算">
                  <span className="tabular">{money(selected.budgetYuan)}</span>
                </KeyValue>
                <KeyValue label="负责人">{personName(people, selected.ownerId)}</KeyValue>
                <KeyValue label="期限">{selected.dueDate}</KeyValue>
                <KeyValue label="顾客同意">
                  {selected.customerConsent}{selected.customerConsentEvidence ? ` · ${selected.customerConsentEvidence}` : ''}
                </KeyValue>
                <KeyValue label="采购结果">{selected.procurementRef || '待归口核对'}</KeyValue>
                <KeyValue label="合同引用">{selected.contractRef || '待归口核对'}</KeyValue>
              </dl>

              <TaskProgress
                className="border-b border-border px-4 py-4"
                value={selected.progress}
                label="执行进度"
                ariaLabel="外协执行进度"
                detail={(
                  <span className="block leading-relaxed">
                    更新进度按版本留痕；到 100% 仍需提交实际完成量和成果进行验收。
                  </span>
                )}
              />

              <div className="space-y-3 p-4">
                {['需求草稿', '需求退回'].includes(selected.status) && isLead && (
                  <section className="space-y-2 rounded-xl bg-surface-secondary p-4">
                    <h3 className="text-control font-semibold text-foreground">需求申请</h3>
                    <p className="text-supporting leading-relaxed text-muted-foreground">采购、合同及供方结果由归口岗位确认后回填引用。</p>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button type="button" variant="outline" className="h-10" onClick={() => startEdit(selected)}>
                        {selected.status === '需求草稿' ? '编辑草稿' : '编辑退回需求'}
                      </Button>
                      <Button type="button" className="h-10" onClick={submitRequest}>
                        提交归口核对
                      </Button>
                    </div>
                  </section>
                )}

                {selected.status === '归口核对中' && canReviewProcurement && (
                  <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
                    <h3 className="text-control font-semibold text-foreground">采购与经营归口核对</h3>
                    <div className={formGridClass}>
                      <FormField label="供方引用" htmlFor="outsourcing-procurement-supplier">
                        <Input
                          id="outsourcing-procurement-supplier"
                          value={procurement.supplierRef}
                          onChange={(event) => setProcurement((current) => ({ ...current, supplierRef: event.target.value }))}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="合同引用" htmlFor="outsourcing-procurement-contract">
                        <Input
                          id="outsourcing-procurement-contract"
                          value={procurement.contractRef}
                          onChange={(event) => setProcurement((current) => ({ ...current, contractRef: event.target.value }))}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="采购结果编号" htmlFor="outsourcing-procurement-ref">
                        <Input
                          id="outsourcing-procurement-ref"
                          value={procurement.procurementRef}
                          onChange={(event) => setProcurement((current) => ({ ...current, procurementRef: event.target.value }))}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="归口来源" htmlFor="outsourcing-procurement-source">
                        <Input
                          id="outsourcing-procurement-source"
                          value={procurement.source}
                          onChange={(event) => setProcurement((current) => ({ ...current, source: event.target.value }))}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="核对意见" htmlFor="outsourcing-procurement-note" className="sm:col-span-2">
                        <Textarea
                          id="outsourcing-procurement-note"
                          rows={2}
                          value={procurement.note}
                          onChange={(event) => setProcurement((current) => ({ ...current, note: event.target.value }))}
                          className="text-control"
                        />
                      </FormField>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          if (run(() => actions.reviewOutsourcingProcurement(selected.id, actorId, '退回', procurement), '需求已退回专业负责人补充。')) {
                            setProcurement({ supplierRef: '', contractRef: '', procurementRef: '', source: '采购归口登记', note: '' })
                          }
                        }}
                      >
                        退回补充
                      </Button>
                      <Button
                        type="button"
                        className="h-10"
                        onClick={() => {
                          if (run(() => actions.reviewOutsourcingProcurement(selected.id, actorId, '通过', procurement), '归口采购结果已核对；现在可记录交底并下达执行。')) {
                            setProcurement({ supplierRef: '', contractRef: '', procurementRef: '', source: '采购归口登记', note: '' })
                          }
                        }}
                      >
                        <Check size={14} />
                        核对通过
                      </Button>
                    </div>
                  </section>
                )}

                {selected.status === '需求已批准' && isLead && (
                  <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
                    <h3 className="text-control font-semibold text-foreground">技术交底与开工条件</h3>
                    <div className={formGridClass}>
                      <FormField label="技术交底" htmlFor="outsourcing-briefing" required className="sm:col-span-2">
                        <Textarea
                          id="outsourcing-briefing"
                          rows={2}
                          value={briefing}
                          onChange={(event) => setBriefing(event.target.value)}
                          placeholder="成果深度、坐标系统、质量安全与保密要求"
                          className="text-control"
                        />
                      </FormField>
                      <FormField label="开工条件" htmlFor="outsourcing-start-conditions" required className="sm:col-span-2">
                        <Textarea
                          id="outsourcing-start-conditions"
                          rows={2}
                          value={startConditions}
                          onChange={(event) => setStartConditions(event.target.value)}
                          placeholder="进场、安全许可、输入资料和交付节点"
                          className="text-control"
                        />
                      </FormField>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        className="h-10"
                        onClick={() => {
                          if (run(() => actions.startOutsourcing(selected.id, actorId, { technicalBriefing: briefing, startConditions }), '外协已下达执行，进入履约跟踪。')) {
                            setBriefing('')
                            setStartConditions('')
                          }
                        }}
                      >
                        记录交底并下达执行
                      </Button>
                    </div>
                  </section>
                )}

                {selected.status === '执行中' && isLead && (
                  <section className="space-y-3 rounded-xl bg-surface-secondary p-4">
                    <h3 className="text-control font-semibold text-foreground">执行跟踪</h3>
                    <div className={formGridClass}>
                      <FormField label="执行进度 (%)" htmlFor="outsourcing-progress">
                        <Input
                          id="outsourcing-progress"
                          type="number"
                          min="0"
                          max="100"
                          step="1"
                          value={progress}
                          onChange={(event) => setProgress(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="本次进展说明" htmlFor="outsourcing-progress-note">
                        <Input
                          id="outsourcing-progress-note"
                          value={progressNote}
                          onChange={(event) => setProgressNote(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          if (run(() => actions.updateOutsourcingProgress(selected.id, actorId, Number(progress), progressNote), '外协进度及说明已留痕。')) {
                            setProgress('')
                            setProgressNote('')
                          }
                        }}
                      >
                        更新执行进度
                      </Button>
                    </div>
                    <form className="space-y-3 border-t border-border pt-3" onSubmit={submitOutput}>
                      <h4 className="text-control font-semibold text-foreground">提交成果并申请验收</h4>
                      <div className={formGridClass}>
                        <FormField label="实际完成量" htmlFor="outsourcing-actual-quantity">
                          <Input
                            id="outsourcing-actual-quantity"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={actualQuantity}
                            onChange={(event) => setActualQuantity(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="计量单位" htmlFor="outsourcing-actual-unit">
                          <Input
                            id="outsourcing-actual-unit"
                            value={actualUnit}
                            onChange={(event) => setActualUnit(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="成果文件名 / 引用" htmlFor="outsourcing-submission-file">
                          <Input
                            id="outsourcing-submission-file"
                            value={submissionFile}
                            onChange={(event) => setSubmissionFile(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="提交说明" htmlFor="outsourcing-submission-note">
                          <Input
                            id="outsourcing-submission-note"
                            value={submissionNote}
                            onChange={(event) => setSubmissionNote(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                      </div>
                      <small className="block text-supporting leading-relaxed text-muted-foreground">
                        每次提交都会生成新版本记录，验收通过后才可登记外部结算引用。
                      </small>
                      <div className="flex justify-end">
                        <Button type="submit" className="h-10">提交验收</Button>
                      </div>
                    </form>
                  </section>
                )}

                {selected.status === '整改中' && isLead && (
                  <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                    <h3 className="text-control font-semibold text-foreground">按验收意见整改后重新提交</h3>
                    <p className="rounded-lg border border-warning/20 bg-warning-soft/40 px-3 py-2 text-supporting leading-relaxed text-warning">
                      验收意见：{selected.acceptanceNote}
                    </p>
                    <form className="space-y-3" onSubmit={submitOutput}>
                      <div className={formGridClass}>
                        <FormField label="本次实际完成量" htmlFor="outsourcing-rectify-quantity">
                          <Input
                            id="outsourcing-rectify-quantity"
                            type="number"
                            min="0.01"
                            step="0.01"
                            value={actualQuantity}
                            onChange={(event) => setActualQuantity(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="计量单位" htmlFor="outsourcing-rectify-unit">
                          <Input
                            id="outsourcing-rectify-unit"
                            value={actualUnit}
                            onChange={(event) => setActualUnit(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="整改成果文件引用" htmlFor="outsourcing-rectify-file">
                          <Input
                            id="outsourcing-rectify-file"
                            value={submissionFile}
                            onChange={(event) => setSubmissionFile(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                        <FormField label="整改说明" htmlFor="outsourcing-rectify-note">
                          <Input
                            id="outsourcing-rectify-note"
                            value={submissionNote}
                            onChange={(event) => setSubmissionNote(event.target.value)}
                            required
                            className={controlClass}
                          />
                        </FormField>
                      </div>
                      <div className="flex justify-end">
                        <Button type="submit" className="h-10">提交新版本复验</Button>
                      </div>
                    </form>
                  </section>
                )}

                {selected.status === '待验收' && isAcceptanceOwner && selected.submissions[0] && selected.submissions[0].submittedBy !== actorId && (
                  <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                    <h3 className="text-control font-semibold text-foreground">指定验收人核对</h3>
                    <p className="text-supporting leading-relaxed text-muted-foreground">
                      当前版本 {selected.submissions[0].versionNo} · {selected.submissions[0].actualQuantity} {selected.submissions[0].unit} · 上传人 {personName(people, selected.submissions[0].submittedBy)}
                    </p>
                    {selected.submissions[0].files.map((file) => (
                      <small className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
                        <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {file.filename}
                      </small>
                    ))}
                    <FormField label="范围、深度、完成量及验收意见" htmlFor="outsourcing-acceptance-note" required>
                      <Textarea
                        id="outsourcing-acceptance-note"
                        rows={3}
                        value={acceptanceNote}
                        onChange={(event) => setAcceptanceNote(event.target.value)}
                        className="text-control"
                      />
                    </FormField>
                    <div className="flex flex-wrap justify-end gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        disabled={!acceptanceNote.trim()}
                        onClick={() => {
                          if (run(() => actions.decideOutsourcingAcceptance(selected.id, actorId, '整改', acceptanceNote), '成果已退回整改；重新提交会生成下一个版本。')) {
                            setAcceptanceNote('')
                          }
                        }}
                      >
                        退回整改
                      </Button>
                      <Button
                        type="button"
                        className="h-10"
                        disabled={!acceptanceNote.trim()}
                        onClick={() => {
                          if (run(() => actions.decideOutsourcingAcceptance(selected.id, actorId, '通过', acceptanceNote), '验收已通过；结算与付款仍需从外部财务系统确认。')) {
                            setAcceptanceNote('')
                          }
                        }}
                      >
                        验收通过
                      </Button>
                    </div>
                  </section>
                )}

                {['验收通过', '已评价'].includes(selected.status) && isLead && (
                  <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                    <h3 className="text-control font-semibold text-foreground">验收后交接</h3>
                    <p className="text-supporting leading-relaxed text-muted-foreground">验收通过不自动代表结算或付款；此处只登记外部引用。</p>
                    <div className={formGridClass}>
                      <FormField label="外部结算凭据" htmlFor="outsourcing-settlement-ref">
                        <Input
                          id="outsourcing-settlement-ref"
                          value={settlementRef}
                          onChange={(event) => setSettlementRef(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                      <FormField label="核定完成量" htmlFor="outsourcing-settlement-quantity">
                        <Input
                          id="outsourcing-settlement-quantity"
                          type="number"
                          min="0.01"
                          step="0.01"
                          value={settlementQuantity ?? String(selected.measuredQuantity ?? '')}
                          onChange={(event) => setSettlementQuantity(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          const qty = settlementQuantity !== null ? Number(settlementQuantity) : Number(selected.measuredQuantity ?? 0)
                          if (run(() => actions.addSettlementReference(selected.id, actorId, settlementRef, qty), '外部结算凭据已登记；系统未改变付款状态。')) {
                            setSettlementRef('')
                            setSettlementQuantity(null)
                          }
                        }}
                      >
                        登记结算引用
                      </Button>
                      {selected.settlementRef && (
                        <small className="text-supporting text-muted-foreground">
                          外部结算引用：{selected.settlementRef} · 核定量 {selected.measuredQuantity}
                        </small>
                      )}
                    </div>
                  </section>
                )}

                {selected.status === '验收通过' && isLead && (
                  <section className="space-y-3 rounded-lg border border-border bg-muted/20 p-3.5">
                    <h3 className="text-control font-semibold text-foreground">外协履约评价</h3>
                    <div className={formGridClass}>
                      <FormField label="履约评价">
                        <SelectControl
                          label="履约评价"
                          value={performance}
                          onChange={(value) => setPerformance(value as NonNullable<OutsourcingRecord['performance']>)}
                          options={['优秀', '合格', '需改进'].map((value) => ({ value, label: value }))}
                        />
                      </FormField>
                      <FormField label="评价依据" htmlFor="outsourcing-performance-evidence">
                        <Input
                          id="outsourcing-performance-evidence"
                          value={performanceEvidence}
                          onChange={(event) => setPerformanceEvidence(event.target.value)}
                          className={controlClass}
                        />
                      </FormField>
                    </div>
                    <div className="flex justify-end">
                      <Button
                        type="button"
                        variant="outline"
                        className="h-10"
                        onClick={() => {
                          if (run(() => actions.evaluateOutsourcing(selected.id, actorId, performance, performanceEvidence), '履约评价及证据已留存；供方信用仍以采购归口为准。')) {
                            setPerformanceEvidence('')
                          }
                        }}
                      >
                        保存履约评价
                      </Button>
                    </div>
                  </section>
                )}

                {selected.status === '已评价' && (
                  <div className="flex items-start gap-2.5 rounded-lg border border-success/20 bg-success-soft px-3.5 py-3 text-success">
                    <CheckCircle2 size={16} className="mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="min-w-0">
                      <strong className="block text-control font-semibold">外协生产闭环完成</strong>
                      <span className="mt-0.5 block text-supporting leading-relaxed">
                        {selected.performance} · {selected.performanceEvidence} · 付款结果请查询财务归口系统
                      </span>
                    </div>
                  </div>
                )}
              </div>

              <section className="space-y-3 border-t border-border px-4 py-4">
                <h3 className="text-control font-semibold text-foreground">执行与验收记录</h3>
                {selected.technicalBriefing && (
                  <div className="grid gap-2 rounded-lg border border-border bg-muted/20 p-3">
                    <div>
                      <strong className="block text-control font-semibold text-foreground">技术交底</strong>
                      <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{selected.technicalBriefing}</p>
                    </div>
                    <div>
                      <strong className="block text-control font-semibold text-foreground">开工条件</strong>
                      <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">{selected.startConditions}</p>
                    </div>
                  </div>
                )}
                {selected.submissions.map((submission) => (
                  <article className="grid gap-1.5 border-b border-border pb-3 last:border-b-0 last:pb-0" key={submission.id}>
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <strong className="text-control font-semibold text-foreground">
                        {submission.versionNo} · {submission.actualQuantity} {submission.unit}
                      </strong>
                      <small className="text-supporting text-muted-foreground">
                        {personName(people, submission.submittedBy)} · {submission.submittedAt.slice(0, 16).replace('T', ' ')}
                      </small>
                    </div>
                    <p className="text-supporting leading-relaxed text-muted-foreground">{submission.note}</p>
                    {submission.files.map((file) => (
                      <small className="flex items-start gap-1.5 text-supporting text-muted-foreground" key={file.id}>
                        <FileText size={12} className="mt-0.5 shrink-0" aria-hidden="true" />
                        {file.filename}
                      </small>
                    ))}
                  </article>
                ))}
                {selected.events.map((event) => (
                  <article className="grid gap-1 border-l-2 border-border pl-3" key={event.id}>
                    <span className="text-supporting font-medium text-foreground">{event.action}</span>
                    <p className="text-supporting leading-relaxed text-muted-foreground">{event.detail}</p>
                    <small className="text-supporting text-muted-foreground">
                      {personName(people, event.actorId)} · {event.createdAt.slice(0, 16).replace('T', ' ')}
                    </small>
                  </article>
                ))}
                {!selected.technicalBriefing && !selected.submissions.length && !selected.events.length && (
                  <Empty
                    title="暂无执行与验收记录"
                    detail="需求提交后，交底、进度、成果版本与验收留痕会出现在这里。"
                    className="min-h-[180px]"
                  />
                )}
              </section>
              </ScrollArea>
            </Panel>
          ) : (
            <Panel as="div" className="flex min-h-0 flex-col overflow-hidden">
              <DetailPlaceholder
                icon={<BriefcaseBusiness size={22} strokeWidth={1.5} aria-hidden="true" />}
                title="选择外协记录"
                detail="从左侧选择一条外协记录，查看需求、采购结果、执行版本和验收留痕。"
                items={[
                  {
                    icon: <ClipboardCheck size={15} aria-hidden="true" />,
                    title: '需求与采购',
                    detail: '核对供方、合同、预算和采购结果。',
                  },
                  {
                    icon: <ShieldCheck size={15} aria-hidden="true" />,
                    title: '执行与验收',
                    detail: '查看执行进度、成果版本和验收留痕。',
                  },
                  {
                    icon: <ReceiptText size={15} aria-hidden="true" />,
                    title: '结算边界',
                    detail: '验收通过不自动代表结算或付款。',
                  },
                ]}
              />
            </Panel>
          )}
        </WorkspaceSplit>


    </PageLayout>
  )
}
