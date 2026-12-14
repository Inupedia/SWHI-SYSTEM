import { useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowLeftRight,
  CalendarRange,
  CheckCheck,
  CircleAlert,
  Clock3,
  FileCheck2,
  Layers3,
  SlidersHorizontal,
  Users,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Avatar,
  AvatarFallback,
  Button,
  Checkbox,
  ControlSizeProvider,
  DatePicker,
  Input,
  PageHeader,
  PageToolbar,
  Panel,
  Popover,
  PopoverContent,
  PopoverTrigger,
  Progress,
  ScrollArea,
  SearchInput,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  Textarea,
  ToneBadge,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  DetailPlaceholder,
  Empty,
  FormField,
  MetricCard,
  Notice,
  SectionHeading,
  Select,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  TableViewport,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import { useDispatch } from '@/stores/dispatch'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { WorkloadPersonEvidence, WorkloadReview } from '@/types/domain'
import type { WorkloadReviewDetail } from '@/services/dispatch'
import { dateText } from '@/app/utils'

const isoToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
const EMPTY_REVIEWS: WorkloadReview[] = []
const EMPTY_PEOPLE: Array<{ id: string; name: string; department: string }> = []
const statusOptions = [
  { value: 'active', label: '待处理与需协调' },
  { value: '待核对', label: '待核对' },
  { value: '需协调', label: '需协调' },
  { value: '可安排', label: '可安排' },
  { value: 'all', label: '全部记录' },
]

function reviewDateWindow(review: WorkloadReview) {
  const dates = review.arrangementSnapshot.flatMap((snapshot) => snapshot.assignments.flatMap((item) => [item.plannedStart, item.plannedEnd])).filter((item): item is string => Boolean(item)).sort()
  return dates.length ? { start: dates[0], end: dates.at(-1)! } : null
}

function emptyEvidence(personId: string): WorkloadPersonEvidence {
  return { personId, availableDays: null, source: '', asOfDate: isoToday(), assignmentScopeComplete: false }
}

export function Workload() {
  const production = useProduction((state) => state.data)
  const planning = usePlanning((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const dispatchData = useDispatch((state) => state.data)
  const reviewLoad = useDispatch((state) => state.reviewLoad)
  const getReviewDetail = useDispatch((state) => state.getReviewDetail)
  const [params, setParams] = useSearchParams()
  const selectedId = params.get('reviewId') ?? ''
  const statusParam = params.get('status')
  const statusFilter = statusParam && ['active', 'all', '待核对', '需协调', '可安排'].includes(statusParam)
    ? statusParam
    : params.has('reviewId')
      ? 'all'
      : 'active'
  const search = params.get('q') ?? ''
  const personFilter = params.get('person') ?? 'all'
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''
  const updateParam = (key: string, value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setStatusFilter = (value: string) => updateParam('status', value)
  const setSearch = (value: string) => updateParam('q', value)
  const setPersonFilter = (value: string) => updateParam('person', value === 'all' ? '' : value)
  const setDateFrom = (value: string) => updateParam('from', value)
  const setDateTo = (value: string) => updateParam('to', value)
  const [draft, setDraft] = useState<{
    reviewId: string
    evidence: Record<string, WorkloadPersonEvidence>
    note?: string
  }>()
  const [requiredNoteReviewId, setRequiredNoteReviewId] = useState('')
  const [busy, setBusy] = useState(false)

  const reviews = dispatchData?.reviews ?? EMPTY_REVIEWS
  const people = production?.people ?? EMPTY_PEOPLE
  const productionManager = actorId === 'person-lin'
  const visibleReviews = reviews.filter((review) => {
    if (statusFilter === 'active' && !['待核对', '需协调', '可安排'].includes(review.status)) return false
    if (statusFilter !== 'active' && statusFilter !== 'all' && review.status !== statusFilter) return false
    const plan = planning?.versions.find((item) => item.id === review.baselineVersionId)
    const packageNode = planning?.nodes.find((item) => item.id === review.workPackageId)
    const project = production?.projects.find((item) => item.id === review.projectId)
    const window = reviewDateWindow(review)
    const assignments = review.arrangementSnapshot.flatMap((snapshot) => snapshot.assignments)
    const personMatch = personFilter === 'all' || assignments.some((assignment) => assignment.personId === personFilter)
    const matchedPerson = assignments.some((assignment) => (people.find((person) => person.id === assignment.personId)?.name ?? '').toLowerCase().includes(search.trim().toLowerCase()))
    const textMatch = !search.trim() || `${project?.name ?? ''} ${project?.code ?? ''} ${packageNode?.name ?? ''} ${plan?.versionNo ?? ''}`.toLowerCase().includes(search.trim().toLowerCase()) || matchedPerson
    const dateMatch = (!dateFrom || (window?.end ?? '') >= dateFrom) && (!dateTo || (window?.start ?? '') <= dateTo)
    return personMatch && textMatch && dateMatch
  }).sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const selectedReview = visibleReviews.find((review) => review.id === selectedId) ?? visibleReviews[0]
  let detail: WorkloadReviewDetail | null = null
  if (selectedReview) {
    try { detail = getReviewDetail(selectedReview.id) } catch { detail = null }
  }
  const activeDraft = draft?.reviewId === selectedReview?.id ? draft : undefined
  const evidence = activeDraft?.evidence ?? {}
  const coordinationNote = activeDraft?.note

  function updateEvidence(personId: string, patch: Partial<WorkloadPersonEvidence>) {
    if (!selectedReview) return
    setDraft((previous) => {
      const current = previous?.reviewId === selectedReview.id ? previous : { reviewId: selectedReview.id, evidence: {} }
      const source = current.evidence[personId] ?? detail?.people.find((person) => person.personId === personId)?.evidence ?? emptyEvidence(personId)
      return { ...current, evidence: { ...current.evidence, [personId]: { ...source, personId, ...patch } } }
    })
  }

  function selectReview(review: WorkloadReview) {
    const next = new URLSearchParams(params)
    next.set('reviewId', review.id)
    setParams(next, { replace: true })
  }

  function submit(conclusion: '需协调' | '可安排') {
    if (!selectedReview || !detail) return
    const note = coordinationNote ?? detail.review.coordinationNote
    if (!note.trim()) {
      setRequiredNoteReviewId(selectedReview.id)
      document.getElementById('workload-coordination')?.focus()
      return
    }
    setBusy(true)
    try {
      reviewLoad(selectedReview.id, actorId, conclusion, detail.people.map((person) => evidence[person.personId] ?? person.evidence ?? emptyEvidence(person.personId)), note)
      setDraft(undefined)
      if (conclusion === '可安排') {
        notify.success('负荷结论已记录', { description: '返回对应工作包正式派工。' })
      } else {
        notify.info('已记录需协调结论', { description: '请由专业负责人调整安排后重新提交。' })
      }
    } catch (error) {
      notify.error(messageOf(error, '负荷核对失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  const project = detail ? production?.projects.find((item) => item.id === detail.review.projectId) : null
  const stage = detail ? production?.stages.find((item) => item.id === detail.review.stageId) : null
  const packageNode = detail ? planning?.nodes.find((item) => item.id === detail.review.workPackageId) : null
  const currentCoordinationNote = coordinationNote ?? detail?.review.coordinationNote ?? ''
  const noteInvalid = selectedReview?.id === requiredNoteReviewId && !currentCoordinationNote.trim()
  const canReview = productionManager && detail && ['待核对', '需协调'].includes(detail.review.status)
  const maxProposedDays = detail ? Math.max(0.01, ...detail.people.map((person) => person.proposedDays)) : 0.01
  const commitmentRows = detail
    ? detail.people.flatMap((person) =>
        detail.commitments
          .filter((item) => item.personId === person.personId)
          .map((item) => ({ person, item })),
      )
    : []

  const extraFilterCount = [personFilter !== 'all', dateFrom, dateTo].filter(Boolean).length
  const totalFilterCount = [statusFilter !== 'active', personFilter !== 'all', dateFrom, dateTo].filter(Boolean).length
  const resetFilters = () => setParams((current) => {
    const next = new URLSearchParams(current)
    next.set('status', 'active')
    next.delete('person')
    next.delete('from')
    next.delete('to')
    return next
  }, { replace: true })

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="跨项目负荷核对"
        description="系统只提示已知任务日期重叠；最终负荷结论由核对人按来源和协调情况确认，不推算负荷率。"
        actions={<ToneBadge tone="brand">{productionManager ? '生产管理核对人' : '只读演示身份'}</ToneBadge>}
      />

      <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3 sm:gap-3">
        <MetricCard compact
          label="待核对"
          value={reviews.filter((item) => item.status === '待核对').length}
          hint="等待生产管理核对结论"
          icon={Clock3}
          tone="info"
        />
        <MetricCard compact
          label="需协调"
          value={reviews.filter((item) => item.status === '需协调' || item.status === '已失效').length}
          hint="含已失效的旧核对批次"
          icon={CircleAlert}
          tone="warning"
        />
        <MetricCard compact
          label="可安排"
          value={reviews.filter((item) => item.status === '可安排').length}
          hint="可返回工作包执行正式派工"
          icon={CheckCheck}
          tone="success"
        />
      </div>

      <PageToolbar
        variant="standalone"
        search={
          <SearchInput
            id="workload-search"
            aria-label="搜索安排"
            placeholder="项目、工作包或人员"
            value={search}
            onValueChange={setSearch}
            className="w-full sm:w-64"
          />
        }
        filters={
          <>
            <SelectControl
              label="核对状态"
              width="compact"
              value={statusFilter}
              onChange={setStatusFilter}
              options={statusOptions}
            />
            <Popover>
              <PopoverTrigger asChild>
                <Button type="button" variant="outline" className="gap-1.5">
                  <SlidersHorizontal size={14} aria-hidden="true" />
                  更多筛选
                  {extraFilterCount > 0 ? (
                    <span className="rounded-full bg-primary/15 px-1.5 text-supporting font-medium tabular text-primary">
                      {extraFilterCount}
                    </span>
                  ) : null}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-80 space-y-3 p-4">
                <ControlSizeProvider value="default">
                  <Select
                    label="拟派人员"
                    value={personFilter}
                    onChange={setPersonFilter}
                    options={[
                      { value: 'all', label: '全部人员' },
                      ...people.map((person) => ({ value: person.id, label: person.name })),
                    ]}
                  />
                  <div className="grid grid-cols-2 gap-2">
                    <FormField label="开始" htmlFor="workload-date-from">
                      <DatePicker
                        id="workload-date-from"
                        aria-label="拟派日期开始"
                        value={dateFrom}
                        onChange={setDateFrom}
                      />
                    </FormField>
                    <FormField label="结束" htmlFor="workload-date-to">
                      <DatePicker
                        id="workload-date-to"
                        aria-label="拟派日期结束"
                        value={dateTo}
                        onChange={setDateTo}
                      />
                    </FormField>
                  </div>
                  {totalFilterCount > 0 ? (
                    <div className="flex justify-end border-t border-border pt-2">
                      <Button type="button" variant="ghost" size="sm" onClick={resetFilters}>
                        重置筛选
                      </Button>
                    </div>
                  ) : null}
                </ControlSizeProvider>
              </PopoverContent>
            </Popover>
          </>
        }
      />


      <WorkspaceSplit>
        <SelectionList
          title="安排批次"
          count={`${visibleReviews.length} 条记录`}
          icon={<FileCheck2 />}
          ariaLabel="待核对安排列表"
          empty={
            visibleReviews.length ? undefined : (
              <SelectionListEmpty
                title="没有符合条件的核对批次"
                detail="专业负责人提交任务安排后，批次会出现在这里。"
              />
            )
          }
          footer={
            reviews.some((item) => item.status === '已失效') ? (
              <p className="leading-relaxed">
                安排或资源版本变化后，旧核对会标记为已失效；请返回任务分解与派工重新提交。
              </p>
            ) : undefined
          }
        >
          {visibleReviews.map((review) => {
            const projectItem = production?.projects.find((item) => item.id === review.projectId)
            const packageItem = planning?.nodes.find((item) => item.id === review.workPackageId)
            const window = reviewDateWindow(review)
            return (
              <SelectionRow
                key={review.id}
                selected={selectedReview?.id === review.id}
                onClick={() => selectReview(review)}
                overline={
                  <>
                    <Status value={review.status} />
                    <span className="truncate font-mono">{review.baselineVersionId}</span>
                  </>
                }
                title={packageItem?.name ?? '已变更工作包'}
                meta={`${projectItem?.code} · ${projectItem?.name}`}
                footer={
                  <>
                    <span className="truncate">
                      {window ? `${dateText(window.start)} – ${dateText(window.end)}` : '未设置拟派日期'}
                    </span>
                    <span className="shrink-0">{review.taskIds.length} 项叶任务</span>
                  </>
                }
              />
            )
          })}
        </SelectionList>

          <Panel aria-label="负荷核对详情" className="flex min-h-0 min-w-0 flex-col overflow-hidden">

            {!detail || !project || !stage ? (
              <DetailPlaceholder
                icon={<FileCheck2 size={22} strokeWidth={1.5} aria-hidden="true" />}
                title="选择一条安排批次"
                detail="从左侧选择专业工作包的安排批次，核对人员时间线、已有项目任务与可用时间来源。"
                items={[
                  {
                    icon: <CalendarRange size={15} aria-hidden="true" />,
                    title: '时间线核对',
                    detail: '对照拟派区间与已有任务，确认是否存在日期重叠。',
                  },
                  {
                    icon: <Users size={15} aria-hidden="true" />,
                    title: '人员负荷',
                    detail: '查看承接人、岗位和跨项目安排，判断是否需要协调。',
                  },
                  {
                    icon: <FileCheck2 size={15} aria-hidden="true" />,
                    title: '来源证据',
                    detail: '保留任务、项目和可用时间来源，便于复核结论。',
                  },
                ]}
              />
            ) : (
              <>
                <div className="shrink-0 border-b border-border p-4">
                  <SectionHeading
                    title={`${packageNode?.name ?? '专业工作包'} · 跨项目安排`}
                    description={`${project.code} · ${project.name} · ${stage.name} · ${detail.review.baselineVersionId}`}
                    actions={<Status value={detail.review.status} />}
                  />
                </div>

                <ScrollArea key={detail.review.id} className="app-detail-view min-h-0 flex-1">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 border-b border-border px-4 py-2.5 text-supporting text-muted-foreground">
                  <span className="inline-flex items-center gap-1.5">
                    <Layers3 size={14} aria-hidden="true" />
                    {detail.tasks.length} 项叶任务
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <CalendarRange size={14} aria-hidden="true" />
                    资源版本 <span className="tabular">{detail.review.resourceRevision}</span>
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Users size={14} aria-hidden="true" />
                    {detail.people.length} 位人员
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <Clock3 size={14} aria-hidden="true" />
                    提交于 {dateText(detail.review.createdAt.slice(0, 10))}
                  </span>
                </div>

                <div className="grid gap-2.5 border-b border-border/80 p-4 sm:grid-cols-2">
                  {detail.tasks.map((task) => (
                    <div key={task.id} className="rounded-xl bg-surface-secondary p-3">
                      <strong className="block text-control font-medium text-foreground">{task.title}</strong>
                      <span className="mt-1 block text-supporting leading-relaxed text-muted-foreground">
                        {dateText(task.plannedStart ?? '')} – {dateText(task.plannedEnd ?? '')} ·{' '}
                        <span className="tabular">{task.plannedDays.toFixed(2)}</span> 工日 · {task.priority ?? '普通'}
                      </span>
                      <small className="mt-0.5 block text-supporting leading-relaxed text-muted-foreground">
                        {task.deliverable}
                      </small>
                    </div>
                  ))}
                </div>

                <div className="space-y-3 border-b border-border/80 p-4">
                  <SectionHeading
                    level={3}
                    icon={Users}
                    title="按人员核对"
                  />
                  <div className="grid gap-3 md:grid-cols-2">
                    {detail.people.map((person) => {
                      const personEvidence = evidence[person.personId] ?? person.evidence ?? emptyEvidence(person.personId)
                      const personCommitments = detail.commitments.filter((item) => item.personId === person.personId)
                      const flaggedCount = personCommitments.filter(
                        (item) => item.windowRelation === '时间重叠' || item.windowRelation === '截止日落入时间窗',
                      ).length
                      const relativeDays = Math.min(100, Math.round((person.proposedDays / maxProposedDays) * 100))
                      return (
                        <article key={person.personId} className="space-y-3 rounded-xl bg-surface-secondary/80 p-3.5">
                          <div className="flex items-start gap-2.5">
                            <Avatar className="size-8">
                              <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                                {person.personName.slice(0, 1)}
                              </AvatarFallback>
                            </Avatar>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-control font-semibold text-foreground">{person.personName}</p>
                              <p className="tabular text-supporting text-muted-foreground">
                                本次拟派 {person.proposedDays.toFixed(2)} 工日
                              </p>
                            </div>
                            <ToneBadge tone={flaggedCount ? 'warning' : 'neutral'}>{flaggedCount} 项同窗线索</ToneBadge>
                          </div>

                          <div className="space-y-1">
                            <div className="flex items-center justify-between gap-2 text-supporting text-muted-foreground">
                              <span>本批次拟派工日对比</span>
                              <span className="tabular text-foreground">{relativeDays}%</span>
                            </div>
                            <Progress
                              value={relativeDays}
                              className="h-1.5"
                              aria-label={`本批次拟派工日对比：${person.proposedDays.toFixed(2)} 工日，同批最高 ${maxProposedDays.toFixed(2)} 工日`}
                            />
                            <p className="text-supporting text-muted-foreground">仅按本批次拟派工日对比，不推算负荷率。</p>
                          </div>

                          {personCommitments.length === 0 ? (
                            <p className="text-supporting leading-relaxed text-muted-foreground">
                              未发现当前系统可见的其他已派任务；请核实数据范围完整性。
                            </p>
                          ) : null}

                          {canReview ? (
                            <div className="space-y-2.5 rounded-lg bg-card p-3">
                              <p className="text-supporting font-medium text-muted-foreground">核对证据</p>
                              <div className="grid gap-2.5 sm:grid-cols-2">
                                <FormField label="核实后可用工日" htmlFor={`workload-available-${person.personId}`} required>
                                  <Input
                                    id={`workload-available-${person.personId}`}
                                    type="number"
                                    min="0.01"
                                    step="0.01"
                                    value={personEvidence.availableDays ?? ''}
                                    onChange={(event) =>
                                      updateEvidence(person.personId, {
                                        availableDays: event.target.value === '' ? null : Number(event.target.value),
                                      })
                                    }
                                    placeholder="人工核对后填写"
                                  />
                                </FormField>
                                <FormField label="数据日期" htmlFor={`workload-asof-${person.personId}`} required>
                                  <DatePicker
                                    id={`workload-asof-${person.personId}`}
                                    value={personEvidence.asOfDate}
                                    onChange={(nextDate) =>
                                      updateEvidence(person.personId, { asOfDate: nextDate })
                                    }
                                  />
                                </FormField>
                                <FormField label="可用时间来源" htmlFor={`workload-source-${person.personId}`} required className="sm:col-span-2">
                                  <Input
                                    id={`workload-source-${person.personId}`}
                                    maxLength={500}
                                    value={personEvidence.source}
                                    onChange={(event) => updateEvidence(person.personId, { source: event.target.value })}
                                    placeholder="例如：生产管理部核实的驻场计划"
                                  />
                                </FormField>
                              </div>
                              <label className="flex items-start gap-2 text-control leading-relaxed text-foreground">
                                <Checkbox
                                  className="mt-0.5"
                                  checked={personEvidence.assignmentScopeComplete}
                                  onCheckedChange={(value) =>
                                    updateEvidence(person.personId, { assignmentScopeComplete: value === true })
                                  }
                                />
                                <span>已核对可见范围内该人员的在办／拟派任务</span>
                              </label>
                            </div>
                          ) : null}
                        </article>
                      )
                    })}
                  </div>
                </div>

                <div className="space-y-2 border-b border-border p-4">
                  <SectionHeading
                    level={3}
                    icon={Layers3}
                    title="跨项目在办与拟派任务"
                  />
                  {commitmentRows.length ? (
                    <TableViewport
                      className="max-h-[420px]"
                      aria-label="跨项目在办与拟派任务，可横向滚动查看全部列"
                  >
                    <Table containerProps={null} className="min-w-[960px] text-control">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="pl-3">人员</TableHead>
                          <TableHead>项目</TableHead>
                          <TableHead>任务</TableHead>
                          <TableHead>阶段 / 岗位</TableHead>
                          <TableHead>截止</TableHead>
                          <TableHead>工日</TableHead>
                          <TableHead className="pr-3">同窗关系</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {commitmentRows.map(({ person, item }) => {
                          const flagged =
                            item.windowRelation === '时间重叠' || item.windowRelation === '截止日落入时间窗'
                          return (
                            <TableRow
                              key={`${item.personId}-${item.taskId}-${item.role}`}
                              className={cn(flagged && 'bg-warning-soft/40')}
                            >
                              <TableCell className="pl-3">
                                <span className="flex items-center gap-2">
                                  <Avatar className="size-6">
                                    <AvatarFallback className="bg-accent text-supporting font-medium text-accent-foreground">
                                      {person.personName.slice(0, 1)}
                                    </AvatarFallback>
                                  </Avatar>
                                  <span className="truncate text-control font-medium text-foreground">
                                    {person.personName}
                                  </span>
                                </span>
                              </TableCell>
                              <TableCell>
                                {item.projectCode}
                                <span className="mt-0.5 block text-supporting text-muted-foreground">{item.projectName}</span>
                              </TableCell>
                              <TableCell className="whitespace-normal">{item.title}</TableCell>
                              <TableCell>
                                {item.stageName}
                                <span className="mt-0.5 block text-supporting text-muted-foreground">{item.role}</span>
                              </TableCell>
                              <TableCell className="tabular">{dateText(item.deadline.slice(0, 10))}</TableCell>
                              <TableCell className="text-supporting text-muted-foreground">
                                {item.plannedDays ? (
                                  <>
                                    <span className="tabular">{item.plannedDays}</span> 工日（按岗位记录）
                                  </>
                                ) : (
                                  '个人工日未记录'
                                )}
                              </TableCell>
                              <TableCell className="pr-3">
                                <ToneBadge tone={flagged ? 'warning' : 'neutral'}>{item.windowRelation}</ToneBadge>
                              </TableCell>
                            </TableRow>
                          )
                        })}
                      </TableBody>
                    </Table>
                  </TableViewport>
                ) : (
                  <Empty fill
                    title="未发现在办或拟派任务"
                    detail="请核实当前可见数据范围的完整性，再提交核对结论。"
                   
                  />
                )}
              </div>

              <div className="border-b border-border p-4">
                <FormField label="核对意见与协调记录" htmlFor="workload-coordination" required>
                  <Textarea
                    id="workload-coordination"
                    maxLength={5000}
                    aria-invalid={noteInvalid || undefined}
                    aria-describedby={noteInvalid ? 'workload-coordination-error' : undefined}
                    value={currentCoordinationNote}
                    onChange={(event) => {
                      const note = event.target.value
                      setDraft({ reviewId: detail.review.id, evidence, note })
                    }}
                    disabled={!canReview}
                    placeholder="说明来源完整性、同窗任务协调结果或需调整的人员／时间；信息不足时选择需协调。"
                    className="min-h-24 text-control"
                  />
                  {noteInvalid && (
                    <p id="workload-coordination-error" role="alert" className="app-view text-supporting text-danger">
                      请填写负荷核对意见或协调记录。
                    </p>
                  )}
                </FormField>
              </div>

              {!productionManager ? (
                <div className="flex items-start gap-2 border-b border-border bg-muted/30 px-4 py-3 text-supporting leading-relaxed text-muted-foreground">
                  <FileCheck2 size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                  <span>当前演示身份只读；负荷核对由配置的生产管理人员办理。</span>
                </div>
              ) : null}

              {canReview ? (
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border p-4">
                  <small className="max-w-md text-supporting leading-relaxed text-muted-foreground">
                    核对结论绑定当前人员安排修订和资源版本；后续变化会使其失效。
                  </small>
                  <div className="flex flex-wrap items-center gap-2">
                    <Button variant="outline" type="button" disabled={busy} onClick={() => submit('需协调')}>
                      <ArrowLeftRight size={14} />
                      需协调并退回
                    </Button>
                    <Button type="button" disabled={busy} onClick={() => submit('可安排')}>
                      <CheckCheck size={14} />
                      核对可安排
                    </Button>
                  </div>
                </div>
              ) : null}

              {detail.review.status === '可安排' ? (
                <Notice
                  tone="success"
                  icon={CheckCheck}
                  className="rounded-none border-x-0 border-t-0 px-4 py-3"
                >
                  已形成可安排结论。请回到对应工作包，由专业负责人执行正式派工。
                </Notice>
              ) : null}

              {detail.review.status === '已失效' ? (
                <Notice
                  tone="warning"
                  icon={CircleAlert}
                  className="rounded-none border-x-0 border-t-0 px-4 py-3"
                >
                  人员安排或资源版本已经变化，本条记录不可用于正式派工。
                </Notice>
              ) : null}

              <footer className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-supporting text-muted-foreground">
                <span className="tabular">
                  安排修订快照 {detail.review.arrangementSnapshot.map((item) => item.arrangementRevision).join(' · ')}
                </span>
                <Link
                  className="inline-flex items-center gap-1 font-medium text-primary hover:underline"
                  to={`/projects/${project.id}/stages/${stage.id}/tasks?packageId=${encodeURIComponent(detail.review.workPackageId)}`}
                >
                  返回对应工作包 →
                </Link>
              </footer>
              </ScrollArea>
            </>
          )}

        </Panel>
      </WorkspaceSplit>
    </AppPage>
  )
}
