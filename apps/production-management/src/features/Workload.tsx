import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { CheckCheck, CircleAlert, Clock3, FileCheck2 } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  DatePicker,
  PageHeader,
  PageToolbar,
  SearchInput,
  SelectControl,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  FormField,
  Select,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import type { WorkloadReviewDetail } from '@/services/dispatch-workload'
import { useDispatch } from '@/stores/dispatch'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { WorkloadPersonEvidence, WorkloadReview } from '@/types/domain'
import {
  emptyEvidence,
  WorkloadReviewDetailPane,
} from './workload/WorkloadReviewDetailPane'

const EMPTY_REVIEWS: WorkloadReview[] = []
const EMPTY_PEOPLE: Array<{ id: string; name: string; department: string }> = []
const STATUS_OPTIONS = [
  { value: 'active', label: '待处理与需协调' },
  { value: '待核对', label: '待核对' },
  { value: '需协调', label: '需协调' },
  { value: '可安排', label: '可安排' },
  { value: 'all', label: '全部记录' },
]

function reviewDateWindow(review: WorkloadReview) {
  const dates = review.arrangementSnapshot
    .flatMap((snapshot) =>
      snapshot.assignments.flatMap((item) => [item.plannedStart, item.plannedEnd]),
    )
    .filter((item): item is string => Boolean(item))
    .sort()
  return dates.length ? { start: dates[0], end: dates.at(-1)! } : null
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
  const statusFilter =
    statusParam && ['active', 'all', '待核对', '需协调', '可安排'].includes(statusParam)
      ? statusParam
      : params.has('reviewId')
        ? 'all'
        : 'active'
  const search = params.get('q') ?? ''
  const personFilter = params.get('person') ?? 'all'
  const dateFrom = params.get('from') ?? ''
  const dateTo = params.get('to') ?? ''

  const updateParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )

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

  const visibleReviews = reviews
    .filter((review) => {
      if (statusFilter === 'active' && !['待核对', '需协调', '可安排'].includes(review.status)) {
        return false
      }
      if (statusFilter !== 'active' && statusFilter !== 'all' && review.status !== statusFilter) {
        return false
      }
      const plan = planning?.versions.find((item) => item.id === review.baselineVersionId)
      const packageNode = planning?.nodes.find((item) => item.id === review.workPackageId)
      const project = production?.projects.find((item) => item.id === review.projectId)
      const window = reviewDateWindow(review)
      const assignments = review.arrangementSnapshot.flatMap((snapshot) => snapshot.assignments)
      const personMatch =
        personFilter === 'all' ||
        assignments.some((assignment) => assignment.personId === personFilter)
      const matchedPerson = assignments.some((assignment) =>
        (people.find((person) => person.id === assignment.personId)?.name ?? '')
          .toLowerCase()
          .includes(search.trim().toLowerCase()),
      )
      const textMatch =
        !search.trim() ||
        `${project?.name ?? ''} ${project?.code ?? ''} ${packageNode?.name ?? ''} ${plan?.versionNo ?? ''}`
          .toLowerCase()
          .includes(search.trim().toLowerCase()) ||
        matchedPerson
      const dateMatch =
        (!dateFrom || (window?.end ?? '') >= dateFrom) &&
        (!dateTo || (window?.start ?? '') <= dateTo)
      return personMatch && textMatch && dateMatch
    })
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))

  const selectedReview =
    visibleReviews.find((review) => review.id === selectedId) ?? visibleReviews[0]
  let detail: WorkloadReviewDetail | null = null
  if (selectedReview) {
    try {
      detail = getReviewDetail(selectedReview.id)
    } catch {
      detail = null
    }
  }
  const activeDraft = draft?.reviewId === selectedReview?.id ? draft : undefined
  const evidence = activeDraft?.evidence ?? {}
  const coordinationNote = activeDraft?.note

  function updateEvidence(personId: string, patch: Partial<WorkloadPersonEvidence>) {
    if (!selectedReview) return
    setDraft((previous) => {
      const current =
        previous?.reviewId === selectedReview.id
          ? previous
          : { reviewId: selectedReview.id, evidence: {} }
      const source =
        current.evidence[personId] ??
        detail?.people.find((person) => person.personId === personId)?.evidence ??
        emptyEvidence(personId)
      return {
        ...current,
        evidence: { ...current.evidence, [personId]: { ...source, personId, ...patch } },
      }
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
      reviewLoad(
        selectedReview.id,
        actorId,
        conclusion,
        detail.people.map(
          (person) =>
            evidence[person.personId] ?? person.evidence ?? emptyEvidence(person.personId),
        ),
        note,
      )
      setDraft(undefined)
      if (conclusion === '可安排') {
        notify.success('负荷结论已记录', { description: '可返回对应工作包正式派工。' })
      } else {
        notify.info('已记录需协调结论', { description: '请由专业负责人调整安排后重新提交。' })
      }
    } catch (error) {
      notify.error(messageOf(error, '负荷核对失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  const project = detail
    ? production?.projects.find((item) => item.id === detail.review.projectId)
    : null
  const stage = detail ? production?.stages.find((item) => item.id === detail.review.stageId) : null
  const packageNode = detail
    ? planning?.nodes.find((item) => item.id === detail.review.workPackageId)
    : null
  const currentCoordinationNote = coordinationNote ?? detail?.review.coordinationNote ?? ''
  const noteInvalid =
    selectedReview?.id === requiredNoteReviewId && !currentCoordinationNote.trim()
  const canReview = Boolean(
    productionManager && detail && ['待核对', '需协调'].includes(detail.review.status),
  )

  const pendingCount = reviews.filter((item) => item.status === '待核对').length
  const coordCount = reviews.filter(
    (item) => item.status === '需协调' || item.status === '已失效',
  ).length
  const readyCount = reviews.filter((item) => item.status === '可安排').length

  const extraFilterCount = [personFilter !== 'all', dateFrom, dateTo].filter(Boolean).length
  const totalFilterCount = [
    statusFilter !== 'active',
    personFilter !== 'all',
    dateFrom,
    dateTo,
  ].filter(Boolean).length

  const resetFilters = () =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        next.set('status', 'active')
        next.delete('person')
        next.delete('from')
        next.delete('to')
        return next
      },
      { replace: true },
    )

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="跨项目负荷核对"
        meta={
          <ToneBadge tone={productionManager ? 'brand' : 'neutral'}>
            {productionManager ? '生产管理核对人' : '只读查看'}
          </ToneBadge>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="核对状态筛选">
            <Button
              type="button"
              variant={statusFilter === '待核对' ? 'secondary' : 'outline'}
              aria-pressed={statusFilter === '待核对'}
              onClick={() => setStatusFilter(statusFilter === '待核对' ? 'active' : '待核对')}
              className="gap-1.5 tabular"
            >
              <Clock3 size={14} aria-hidden="true" />
              <span>待核对</span>
              <strong className="font-semibold">{pendingCount}</strong>
            </Button>
            <Button
              type="button"
              variant={statusFilter === '需协调' ? 'secondary' : 'outline'}
              aria-pressed={statusFilter === '需协调'}
              onClick={() => setStatusFilter(statusFilter === '需协调' ? 'active' : '需协调')}
              className="gap-1.5 tabular"
            >
              <CircleAlert size={14} aria-hidden="true" />
              <span>需协调</span>
              <strong className="font-semibold">{coordCount}</strong>
            </Button>
            <Button
              type="button"
              variant={statusFilter === '可安排' ? 'secondary' : 'outline'}
              aria-pressed={statusFilter === '可安排'}
              onClick={() => setStatusFilter(statusFilter === '可安排' ? 'active' : '可安排')}
              className="gap-1.5 tabular"
            >
              <CheckCheck size={14} aria-hidden="true" />
              <span>可安排</span>
              <strong className="font-semibold">{readyCount}</strong>
            </Button>
          </div>
        }
      />

      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col">
        <PageToolbar
          variant="attached"
          collapseBelow={760}
          aria-label="安排批次筛选"
          search={
            <SearchInput
              id="workload-search"
              aria-label="搜索安排"
              placeholder="项目、工作包或人员"
              value={search}
              onValueChange={setSearch}
            />
          }
          filters={({ isCompact }) => (
            <ToolbarGroup>
              {!isCompact ? (
                <SelectControl
                  label="核对状态"
                  width="compact"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={STATUS_OPTIONS}
                />
              ) : null}
              <ToolbarFilterPopover
                label={isCompact ? '筛选' : '更多筛选'}
                title="筛选安排批次"
                activeCount={isCompact ? totalFilterCount : extraFilterCount}
                onReset={resetFilters}
                resetLabel="重置筛选"
              >
                {isCompact ? (
                  <Select
                    label="核对状态"
                    value={statusFilter}
                    onChange={setStatusFilter}
                    options={STATUS_OPTIONS}
                  />
                ) : null}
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
              </ToolbarFilterPopover>
            </ToolbarGroup>
          )}
        />

        <WorkspaceSplit className="min-h-0 flex-1 gap-0 rounded-none border-0 shadow-none">
          <SelectionList
            className="rounded-none border-0 border-border shadow-none max-lg:border-b lg:border-r"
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
                  人员安排或资源版本变化后，旧核对自动标记为已失效。
                </p>
              ) : undefined
            }
          >
            {visibleReviews.map((review) => {
              const projectItem = production?.projects.find(
                (item) => item.id === review.projectId,
              )
              const packageItem = planning?.nodes.find(
                (item) => item.id === review.workPackageId,
              )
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
                      <span className="truncate tabular">
                        {window
                          ? `${dateText(window.start)} – ${dateText(window.end)}`
                          : '未设拟派日期'}
                      </span>
                      <span className="shrink-0 tabular">{review.taskIds.length} 项叶任务</span>
                    </>
                  }
                />
              )
            })}
          </SelectionList>

          <WorkloadReviewDetailPane
            detail={detail}
            project={project}
            stage={stage}
            packageNode={packageNode}
            productionManager={productionManager}
            canReview={canReview}
            busy={busy}
            evidence={evidence}
            currentCoordinationNote={currentCoordinationNote}
            noteInvalid={noteInvalid}
            onUpdateEvidence={updateEvidence}
            onChangeNote={(note) => {
              if (detail) setDraft({ reviewId: detail.review.id, evidence, note })
            }}
            onSubmit={submit}
          />
        </WorkspaceSplit>
      </ContentSurface>
    </AppPage>
  )
}
