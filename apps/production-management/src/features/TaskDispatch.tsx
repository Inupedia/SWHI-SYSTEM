import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import {
  onTableViewportKeyDown,
  WorkspaceChoice,
  WorkspaceSearch,
  WorkspaceSplit,
} from '@swhi/system-ui/patterns/workspace'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useMemo, useRef, useState, type FormEvent } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  CalendarDays,
  Check,
  ChevronDown,
  ClipboardCheck,
  ListTree,
  Plus,
  Save,
  Send,
  Trash2,
  Users,
  X,
} from '@swhi/system-ui/icons'
import {
  BackLink,
  Empty,
  KeyValue,
  PageHeader,
  PageLayout,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { dateText } from '@/app/utils'
import { useDispatch } from '@/stores/dispatch'
import { usePlanning } from '@/stores/planning'
import { SelectionList, SelectionListEmpty, SelectionRow } from '@swhi/system-ui/patterns/selection-list'
import { useProduction } from '@/stores/production'
import type { Assignment, PlanNode, Role, Task } from '@/types/domain'
import type { AssignmentInput, TaskDraftInput } from '@/services/dispatch'
import { hasCurrentQualification } from '@/services/team'
import { cn } from '@swhi/system-ui/lib/cn'
import { notify, messageOf } from '@swhi/system-ui/lib/feedback'
import { useConfirm } from '@swhi/system-ui/patterns/confirm-context'
import { FormField } from '@swhi/system-ui/patterns/form'
import { Button } from '@swhi/system-ui/ui/button'
import { DatePicker } from '@swhi/system-ui/ui/date-picker'
import { Input } from '@swhi/system-ui/ui/input'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import { Label } from '@swhi/system-ui/ui/label'

const taskRoles: Role[] = ['设计主办', '校核主办', '审查主办']
const appointmentRole: Partial<Record<Role, string>> = {
  设计主办: '设计',
  校核主办: '校核',
  审查主办: '审查',
}
const emptyInput = (): TaskDraftInput => ({
  title: '',
  description: '',
  objectRef: '',
  deliverable: '',
  priority: '普通',
  plannedStart: '',
  plannedEnd: '',
  assignments: [],
})
const dateToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())

function treeRows(
  tasks: Task[],
  parentId: string | null = null,
  depth = 0,
): Array<{ task: Task; depth: number }> {
  const children = tasks
    .filter((task) => (task.parentTaskId ?? null) === parentId)
    .sort((a, b) => a.updatedAt.localeCompare(b.updatedAt) || a.id.localeCompare(b.id))
  return children.flatMap((task) => [{ task, depth }, ...treeRows(tasks, task.id, depth + 1)])
}

function underPackage(nodeId: string, packageId: string, nodes: PlanNode[]) {
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let node = byId.get(nodeId)
  const seen = new Set<string>()
  while (node && !seen.has(node.id)) {
    if (node.id === packageId) return true
    seen.add(node.id)
    node = node.parentId ? byId.get(node.parentId) : undefined
  }
  return false
}

function personName(
  assignments: Assignment[],
  role: Role,
  people: Array<{ id: string; name: string }>,
) {
  const assignment = assignments.find((item) => item.role === role && item.isPrimary)
  return people.find((item) => item.id === assignment?.personId)?.name ?? '待配置'
}

export function TaskDispatch() {
  const detailRef = useRef<HTMLElement>(null)
  const { projectId = '', stageId = '' } = useParams()
  const production = useProduction((state) => state.data)
  const actorId = useProduction((state) => state.actorId)
  const planning = usePlanning((state) => state.data)
  const dispatchData = useDispatch((state) => state.data)
  const saveTask = useDispatch((state) => state.saveTask)
  const deleteDraftTask = useDispatch((state) => state.deleteDraftTask)
  const submitForReview = useDispatch((state) => state.submitForReview)
  const dispatchTasks = useDispatch((state) => state.dispatch)
  const [params, setParams] = useSearchParams()
  const packageId = params.get('packageId') ?? ''
  const search = params.get('q') ?? ''
  const setSearch = (value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set('q', value)
    else next.delete('q')
    return next
  }, { replace: true })
  const [selectedTaskId, setSelectedTaskId] = useState('')
  const [parentTaskId, setParentTaskId] = useState<string | null>(null)
  const [form, setForm] = useState<TaskDraftInput>(emptyInput)
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const confirm = useConfirm()

  const project = production?.projects.find((item) => item.id === projectId && item.accessible)
  const stage = production?.stages.find((item) => item.id === stageId && item.projectId === projectId)
  const publishedPlan = currentPublishedPlan(planning, projectId, stageId)
  const allPlanNodes = useMemo(() => planVersionNodes(planning, publishedPlan), [planning, publishedPlan])
  const packageIds = new Set(publishedPlan?.workPackageSourceIds ?? [])
  const packages = allPlanNodes.filter((node) => packageIds.has(node.id))
  const visiblePackages = packages.filter((item) => matchesWorkspaceSearch(search, item.name, production?.disciplines.find((discipline) => discipline.id === item.disciplineId)?.name))
  const selectedPackage = packages.find((node) => node.id === packageId) ?? packages[0]
  const objectRefOptions = selectedPackage
    ? allPlanNodes
        .filter((node) => underPackage(node.id, selectedPackage.id, allPlanNodes))
        .map((node) => ({ value: node.id, label: node.name }))
    : []
  const tasks =
    dispatchData?.tasks.filter(
      (task) =>
        task.projectId === projectId &&
        task.stageId === stageId &&
        task.sourceWorkPackageId === selectedPackage?.id,
    ) ?? []
  const selectedTaskIdForPackage = tasks.some((task) => task.id === selectedTaskId)
    ? selectedTaskId
    : editing
      ? ''
      : (tasks[0]?.id ?? '')
  const selectedTask = tasks.find((task) => task.id === selectedTaskIdForPackage)
  const appointments =
    production?.teamAppointments.filter(
      (item) =>
        item.projectId === projectId &&
        item.stageId === stageId &&
        item.disciplineId === selectedPackage?.disciplineId &&
        item.active &&
        item.effectiveFrom <= dateToday() &&
        (!item.effectiveTo || item.effectiveTo >= dateToday()),
    ) ?? []
  const people = production?.people ?? []
  const candidatesFor = (role: Role) =>
    appointments.filter((item) =>
      item.role === appointmentRole[role] &&
      hasCurrentQualification(item.personId, item.role, item.qualificationId, dateToday()),
    )
  const ownerAppointment = appointments.find((item) => item.personId === actorId)
  const canManage = Boolean(ownerAppointment && selectedPackage?.ownerId === actorId)
  const rows = treeRows(tasks)
  const selectedAssignments = selectedTask
    ? (dispatchData?.assignments.filter((item) => item.taskId === selectedTask.id) ?? [])
    : []
  const packageReviews = (dispatchData?.reviews ?? [])
    .filter((item) => item.workPackageId === selectedPackage?.id)
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
  const review = packageReviews.find((item) => item.id === selectedTask?.loadReviewId) ?? packageReviews[0]
  const leafCount = tasks.filter((task) => !tasks.some((child) => child.parentTaskId === task.id)).length
  const dispatchedCount = tasks.filter((task) => task.dispatchState === '已派工').length
  const submittableLeafCount = tasks.filter(
    (task) =>
      !tasks.some((child) => child.parentTaskId === task.id) &&
      task.state === '待开始' &&
      task.dispatchState !== '已派工',
  ).length
  const editableTask = Boolean(
    selectedTask && selectedTask.state === '待开始' && selectedTask.dispatchState !== '已派工',
  )
  const canDispatch = canManage && review?.status === '可安排'
  const canSubmitReview = !review || !['待核对', '需协调', '可安排'].includes(review.status)
  const dispatchStateLabel =
    review?.status ??
    (dispatchedCount ? `${dispatchedCount} 项已有派工记录` : '本轮尚未提交负荷核对')
  const step3Completed =
    review?.status === '已派工' || (dispatchedCount > 0 && submittableLeafCount === 0)
  const step2Completed = Boolean(review) || step3Completed
  const selectedIsParent = Boolean(
    selectedTask && tasks.some((item) => item.parentTaskId === selectedTask.id),
  )
  const selectedCollaborators = selectedAssignments.filter((item) => !item.isPrimary)
  const formTotalDays = form.assignments.reduce(
    (sum, item) => sum + (Number(item.plannedDays) || 0),
    0,
  )

  function assignmentsForNew(packageNode: PlanNode): AssignmentInput[] {
    return taskRoles.map((role) => ({
      role,
      personId: '',
      isPrimary: true,
      plannedDays: 0,
      plannedStart: packageNode.startDate,
      plannedEnd: packageNode.endDate,
    }))
  }

  function startNew(parent: Task | null = null) {
    if (!selectedPackage) return
    setSelectedTaskId('')
    setParentTaskId(parent?.id ?? null)
    setForm({
      ...emptyInput(),
      objectRef: selectedPackage.id,
      deliverable: selectedPackage.outputRequirement,
      plannedStart: selectedPackage.startDate,
      plannedEnd: selectedPackage.endDate,
      assignments: assignmentsForNew(selectedPackage),
    })
    setEditing(true)
  }

  function editSelected() {
    if (!selectedTask || !editableTask) return
    setSelectedTaskId(selectedTask.id)
    const existingByRole = new Map(
      taskRoles.map((role) => [role, selectedAssignments.find((item) => item.role === role && item.isPrimary)]),
    )
    const primaries = taskRoles.map((role) => {
      const existing = existingByRole.get(role)
      return existing
        ? {
            personId: existing.personId,
            role,
            isPrimary: true,
            plannedDays: existing.plannedDays ?? 0,
            plannedStart: existing.plannedStart ?? selectedTask.plannedStart ?? '',
            plannedEnd: existing.plannedEnd ?? selectedTask.plannedEnd ?? '',
          }
        : {
            personId: '',
            role,
            isPrimary: true,
            plannedDays: 0,
            plannedStart: selectedTask.plannedStart ?? '',
            plannedEnd: selectedTask.plannedEnd ?? '',
          }
    })
    const collaborators = selectedAssignments
      .filter((item) => !item.isPrimary)
      .map((item) => ({
        personId: item.personId,
        role: item.role,
        isPrimary: false,
        plannedDays: item.plannedDays ?? 0,
        plannedStart: item.plannedStart ?? selectedTask.plannedStart ?? '',
        plannedEnd: item.plannedEnd ?? selectedTask.plannedEnd ?? '',
      }))
    setForm({
      title: selectedTask.title,
      description: selectedTask.description ?? '',
      objectRef: selectedTask.objectRef ?? '',
      deliverable: selectedTask.deliverable,
      priority: selectedTask.priority ?? '普通',
      plannedStart: selectedTask.plannedStart ?? '',
      plannedEnd: selectedTask.plannedEnd ?? '',
      assignments: [...primaries, ...collaborators],
    })
    setParentTaskId(selectedTask.parentTaskId ?? null)
    setEditing(true)
  }

  function save(event: FormEvent) {
    event.preventDefault()
    if (!selectedPackage) return
    setBusy(true)
    try {
      const next = saveTask(
        projectId,
        stageId,
        selectedPackage.id,
        actorId,
        selectedTaskId || null,
        parentTaskId,
        form,
        selectedTask?.arrangementRevision,
      )
      setSelectedTaskId(next.id)
      setEditing(false)
      notify.success('任务草稿已保存', { description: '岗位工日未按任务历时自动分配。' })
    } catch (error) {
      notify.error(messageOf(error, '任务草稿保存失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  async function removeTask() {
    if (!selectedTask || !selectedPackage) return
    const confirmed = await confirm({
      title: '删除这项草稿任务？',
      description: `将删除草稿任务「${selectedTask.title}」及其子任务安排。`,
      details: '删除后无法恢复。已提交负荷核对或正式派工的任务不在草稿删除范围内。',
      confirmLabel: '删除草稿',
      tone: 'danger',
    })
    if (!confirmed) return
    setBusy(true)
    try {
      deleteDraftTask(projectId, stageId, selectedPackage.id, selectedTask.id, actorId)
      setSelectedTaskId('')
      setEditing(false)
      notify.success('草稿任务已删除')
    } catch (error) {
      notify.error(messageOf(error, '删除草稿任务失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  function sendToReview() {
    if (!selectedPackage) return
    setBusy(true)
    try {
      const next = submitForReview(projectId, stageId, selectedPackage.id, actorId)
      notify.success(`已提交 ${next.taskIds.length} 项叶任务`, {
        description: '请到“资源与负荷”完成跨项目核对。',
      })
    } catch (error) {
      notify.error(messageOf(error, '提交负荷核对失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  function dispatch() {
    if (!review || !canManage) return
    setBusy(true)
    try {
      const next = dispatchTasks(review.id, actorId, review.resourceRevision)
      setSelectedTaskId(next[0]?.id ?? '')
      notify.success(`已正式派工 ${next.length} 项叶任务`, {
        description: '人员可在工作台确认安排。',
      })
    } catch (error) {
      notify.error(messageOf(error, '正式派工失败，请重试。'))
    } finally {
      setBusy(false)
    }
  }

  function patchForm(patch: Partial<TaskDraftInput>) {
    setForm((current) => ({ ...current, ...patch }))
  }
  function updateTaskDates(field: 'plannedStart' | 'plannedEnd', value: string) {
    setForm((current) => {
      const nextStart = field === 'plannedStart' ? value : current.plannedStart
      const nextEnd = field === 'plannedEnd' ? value : current.plannedEnd
      return {
        ...current,
        [field]: value,
        assignments: current.assignments.map((item) => ({
          ...item,
          plannedStart: nextStart,
          plannedEnd: nextEnd,
        })),
      }
    })
  }
  function patchAssignment(index: number, patch: Partial<AssignmentInput>) {
    setForm((current) => ({
      ...current,
      assignments: current.assignments.map((item, i) => (i === index ? { ...item, ...patch } : item)),
    }))
  }
  function addCollaborator() {
    if (!selectedPackage) return
    const role = taskRoles[0]
    setForm((current) => ({
      ...current,
      assignments: [
        ...current.assignments,
        {
          role,
          personId: '',
          isPrimary: false,
          plannedDays: 0,
          plannedStart: current.plannedStart || selectedPackage.startDate,
          plannedEnd: current.plannedEnd || selectedPackage.endDate,
        },
      ],
    }))
  }

  if (!project || !stage || !publishedPlan || !selectedPackage || !dispatchData) {
    return (
      <PageLayout>
        <Panel className="p-4">
          <Empty
            title="暂无可拆分的批准工作包"
            detail="请先完成项目团队任命，并在策划计划中发布含专业工作包的批准版本。"
            action={
              <BackLink to={`/projects/${projectId}/stages/${stageId}/planning`} label="查看策划计划" />
            }
          />
        </Panel>
      </PageLayout>
    )
  }

  return (
    <PageLayout stackBelow="xl">
      <PageHeader
        title="任务分解与派工"
        description="由已发布基线驱动拆解与派工，实际投入按岗位分别填写，不自动平均分配。"
        meta={
          <>
            <ToneBadge tone="brand">{publishedPlan.versionNo} 批准基线</ToneBadge>
            <ToneBadge tone="neutral">{packages.length} 个批准工作包</ToneBadge>
          </>
        }
      />

      <WorkspaceSplit className="lg:grid-cols-[minmax(0,17.5rem)_minmax(0,1fr)]">
        <SelectionList
          title="批准工作包"
          count={`${visiblePackages.length} 项`}
          icon={<ListTree />}
          ariaLabel="批准专业工作包"
          toolbar={
            <WorkspaceSearch
              id="dispatch-search"
              label="搜索工作包"
              placeholder="搜索工作包名称或专业"
              value={search}
              onChange={setSearch}
            />
          }
          empty={
            visiblePackages.length ? undefined : (
              <SelectionListEmpty
                title="没有匹配的工作包"
                detail="从已批准计划发布的工作包会显示在这里。"
              />
            )
          }
          footer={
            <div className="flex items-center justify-between gap-2">
              <span className="truncate">由 {publishedPlan.versionNo} 引用</span>
              <span className="shrink-0 font-medium text-foreground">
                负责人 {people.find((person) => person.id === selectedPackage.ownerId)?.name ?? '待任命'}
              </span>
            </div>
          }
        >
          {visiblePackages.map((node) => {
            const count = dispatchData.tasks.filter((task) => task.sourceWorkPackageId === node.id).length
            return (
              <SelectionRow
                key={node.id}
                selected={node.id === selectedPackage.id}
                onClick={() => {
                  if (node.id === selectedPackage.id) return
                  const applySwitch = () => {
                    const next = new URLSearchParams(params)
                    next.set('packageId', node.id)
                    setParams(next, { replace: true })
                    setSelectedTaskId('')
                    setEditing(false)
                  }
                  if (!editing) {
                    applySwitch()
                    return
                  }
                  void confirm({
                    title: '放弃当前编辑并切换工作包？',
                    description: '当前任务草稿的未保存修改将会丢失。',
                    confirmLabel: '放弃并切换',
                    tone: 'danger',
                  }).then((confirmed) => {
                    if (confirmed) applySwitch()
                  })
                }}
                overline={
                  <>
                    <ToneBadge tone="brand">
                      {production?.disciplines.find((item) => item.id === node.disciplineId)?.name ?? '专业'}
                    </ToneBadge>
                    <span className="tabular">{count} 项任务</span>
                  </>
                }
                title={node.name}
                meta={<span className="tabular">{dateText(node.startDate)} – {dateText(node.endDate)}</span>}
              />
            )
          })}
        </SelectionList>

        <Panel key={selectedPackage.id} className="app-detail-view flex min-h-0 min-w-0 flex-col overflow-hidden">
          {/* Unified package header band: title/actions + edge-to-edge workflow rail */}
          <header className="shrink-0 border-b border-border">
            <div className="px-5 py-4">
              <SectionHeading
                title={selectedPackage.name}
                badge={
                  <span className="tabular text-supporting font-normal text-muted-foreground">
                    {dateText(selectedPackage.startDate)} – {dateText(selectedPackage.endDate)}
                  </span>
                }
                description={`${selectedPackage.scope || '按批准专业范围拆分'} · 成果：${selectedPackage.outputRequirement || '待填写'}`}
                actions={
                  <div className="flex flex-wrap items-center gap-2">
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9"
                      type="button"
                      disabled={!canManage || busy}
                      onClick={() => startNew()}
                    >
                      <Plus size={14} />
                      新增任务
                    </Button>
                    <Button
                      variant="outline"
                      size="sm"
                      className="h-9"
                      type="button"
                      disabled={!canManage || busy || !submittableLeafCount || !canSubmitReview}
                      onClick={sendToReview}
                    >
                      <Send size={14} />
                      提交负荷核对
                    </Button>
                    {canDispatch && (
                      <Button
                        size="sm"
                        className="h-9"
                        type="button"
                        disabled={busy}
                        onClick={dispatch}
                      >
                        <Check size={14} />
                        正式派工
                      </Button>
                    )}
                  </div>
                }
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-border/60 bg-surface-secondary/45 px-5 py-2.5 text-supporting">
              <ol className="flex flex-wrap items-center gap-2" aria-label="派工流程阶段">
                <li className="inline-flex items-center gap-1.5 font-medium text-foreground">
                  <span className="grid size-4 place-items-center rounded-full bg-primary text-caption font-semibold text-primary-foreground">
                    1
                  </span>
                  专业分解
                </li>
                <li aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
                <li
                  className={cn(
                    'inline-flex items-center gap-1.5',
                    step2Completed ? 'font-medium text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-4 place-items-center rounded-full text-caption font-semibold',
                      step2Completed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    2
                  </span>
                  跨项目核对
                </li>
                <li aria-hidden="true" className="h-px w-4 shrink-0 bg-border" />
                <li
                  className={cn(
                    'inline-flex items-center gap-1.5',
                    step3Completed ? 'font-medium text-foreground' : 'text-muted-foreground',
                  )}
                >
                  <span
                    className={cn(
                      'grid size-4 place-items-center rounded-full text-caption font-semibold',
                      step3Completed ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground',
                    )}
                  >
                    3
                  </span>
                  正式派工
                </li>
              </ol>

              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-supporting text-muted-foreground">
                <span>
                  {dispatchStateLabel}
                  {canManage && tasks.length > 0 && !submittableLeafCount
                    ? ' · 已派工任务可在「任务办理」继续'
                    : ''}
                </span>
                {review && (
                  <>
                    <span className="hidden text-border sm:inline" aria-hidden="true">
                      |
                    </span>
                    <span className="hidden sm:inline">
                      快照 {review.arrangementSnapshot.length} 项 · 资源版本 {review.resourceRevision}
                    </span>
                    <Button
                      asChild
                      variant="link"
                      size="sm"
                      className="h-auto p-0 text-supporting font-medium text-primary"
                    >
                      <Link to={`/resources?reviewId=${encodeURIComponent(review.id)}`}>查看负荷核对</Link>
                    </Button>
                  </>
                )}
              </div>
            </div>

            {(!canManage || (canManage && submittableLeafCount > 0 && !canSubmitReview)) && (
              <div
                className={cn(
                  'border-t border-border/60 px-5 py-2 text-supporting leading-relaxed',
                  !canManage
                    ? 'bg-muted/30 text-muted-foreground'
                    : 'bg-warning-soft/65 text-warning',
                )}
              >
                {!canManage
                  ? '仅当前工作包的有效负责人可调整任务与岗位安排。'
                  : `当前负荷核对状态为“${review?.status}”；完成本轮处理后才能提交新安排。`}
              </div>
            )}
          </header>

          {/* Strictly aligned side-by-side task tree + task detail/editor */}
          <div className="grid min-h-0 flex-1 grid-cols-1 max-xl:auto-rows-max xl:grid-cols-[minmax(0,1fr)_minmax(360px,1.06fr)] xl:grid-rows-[minmax(0,1fr)]">
            <section className="flex min-h-0 min-w-0 flex-col" aria-label="专业任务树">
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-4">
                <div className="flex min-w-0 items-center gap-2">
                  <h3 className="truncate text-supporting font-semibold text-foreground">
                    任务与岗位安排
                  </h3>
                  <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-supporting tabular text-muted-foreground">
                    {rows.length} 项
                  </span>
                </div>
                <span className="shrink-0 text-supporting text-muted-foreground">预计工日 / 状态</span>
              </div>

              <ScrollArea
                className="min-h-0 flex-1"
                contentClassName="p-2.5"
                viewportProps={{
                  role: 'region',
                  tabIndex: 0,
                  onKeyDown: onTableViewportKeyDown,
                  'aria-label': '专业任务树滚动区域',
                }}
              >
                {rows.length ? (
                  <div role="list" aria-label="专业任务树" className="space-y-1">
                    {rows.map(({ task, depth }) => {
                      const assignmentRows = dispatchData.assignments.filter(
                        (item) => item.taskId === task.id,
                      )
                      const selected = task.id === selectedTaskIdForPackage
                      const parent = tasks.some((item) => item.parentTaskId === task.id)
                      return (
                        <div role="listitem" key={task.id}>
                          <WorkspaceChoice
                            className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left data-[selected=true]:ring-1 data-[selected=true]:ring-inset data-[selected=true]:ring-primary/20"
                            selected={selected}
                            onClick={() => {
                              const applyTaskSwitch = () => {
                                setSelectedTaskId(task.id)
                                setEditing(false)
                                if (window.matchMedia('(max-width: 1279px)').matches) {
                                  window.setTimeout(() => detailRef.current?.scrollIntoView({
                                    behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth',
                                    block: 'start',
                                  }), 40)
                                }
                              }
                              if (!editing || task.id === selectedTaskIdForPackage) {
                                applyTaskSwitch()
                                return
                              }
                              void confirm({
                                title: '放弃当前编辑并切换任务？',
                                description: '当前任务草稿的未保存修改将会丢失。',
                                confirmLabel: '放弃并切换',
                                tone: 'danger',
                              }).then((confirmed) => {
                                if (confirmed) applyTaskSwitch()
                              })
                            }}
                          >
                            <span
                              className="flex min-w-0 flex-1 items-start gap-2"
                              style={{ paddingLeft: depth * 16 }}
                            >
                              <span
                                className={cn('mt-1 h-4 w-px shrink-0 bg-border', depth === 0 && 'hidden')}
                                aria-hidden="true"
                              />
                              {parent ? (
                                <ChevronDown size={14} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                              ) : (
                                <span
                                  className={cn(
                                    'mt-1.5 size-1.5 shrink-0 rounded-full',
                                    selected ? 'bg-primary' : 'bg-muted-foreground/55',
                                  )}
                                  aria-hidden="true"
                                />
                              )}
                              <span className="min-w-0">
                                <strong className="line-clamp-2 text-control font-semibold leading-5 text-foreground">
                                  {task.title}
                                </strong>
                                <small className="mt-0.5 block truncate text-supporting text-muted-foreground">
                                  {personName(assignmentRows, '设计主办', people)} /{' '}
                                  {personName(assignmentRows, '校核主办', people)} /{' '}
                                  {personName(assignmentRows, '审查主办', people)}
                                </small>
                              </span>
                            </span>
                            <span className="flex shrink-0 flex-col items-end gap-1">
                              <strong className="tabular text-control font-semibold text-foreground">
                                {parent ? '汇总' : `${task.plannedDays || 0} 工日`}
                              </strong>
                              {parent ? (
                                <ToneBadge tone="neutral">父任务</ToneBadge>
                              ) : (
                                <Status value={task.dispatchState ?? '编制中'} />
                              )}
                            </span>
                          </WorkspaceChoice>
                        </div>
                      )
                    })}
                  </div>
                ) : (
                  <div className="p-4">
                    <Empty
                      title="还没有专业任务"
                      detail="从批准工作包开始，先拆分可交付的专业任务；一个成果组只建立一条任务主记录。"
                      action={
                        <Button
                          size="sm"
                          type="button"
                          disabled={!canManage}
                          onClick={() => startNew()}
                        >
                          <Plus size={14} />
                          新增任务
                        </Button>
                      }
                    />
                  </div>
                )}
              </ScrollArea>
            </section>

            <section
              ref={detailRef}
              className="flex min-h-0 min-w-0 flex-col scroll-mt-4 border-t border-border xl:border-l xl:border-t-0"
              aria-label="任务详情"
            >
              <div className="flex h-11 shrink-0 items-center justify-between gap-3 border-b border-border/70 px-5">
                {editing ? (
                  <>
                    <h3 className="truncate text-supporting font-semibold text-foreground">
                      {selectedTask ? '编辑任务草稿' : parentTaskId ? '新增子任务' : '新增专业任务'}
                    </h3>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-7 text-muted-foreground"
                      type="button"
                      aria-label="取消编辑"
                      onClick={() => setEditing(false)}
                    >
                      <X size={15} />
                    </Button>
                  </>
                ) : selectedTask ? (
                  <>
                    <div className="flex min-w-0 items-center gap-2">
                      <h3 className="truncate text-supporting font-semibold text-foreground">
                        任务详情
                      </h3>
                      <span className="truncate text-supporting text-muted-foreground">
                        {selectedTask.parentTaskId
                          ? '子任务'
                          : selectedIsParent
                            ? '父任务 · 仅汇总'
                            : '专业叶任务'}
                      </span>
                    </div>
                    <Status value={selectedTask.dispatchState ?? '编制中'} />
                  </>
                ) : (
                  <h3 className="truncate text-supporting font-semibold text-foreground">任务详情</h3>
                )}
              </div>

              {editing ? (
                <form onSubmit={save} className="flex min-h-0 flex-1 flex-col">
                  <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-4 p-5">
                    <FormField label="任务名称" htmlFor="task-title" required>
                      <Input
                        id="task-title"
                        className="h-10 text-control"
                        maxLength={200}
                        required
                        value={form.title}
                        onChange={(event) => patchForm({ title: event.target.value })}
                        placeholder="例如：溢洪道闸墩结构计算与配筋图"
                      />
                    </FormField>

                    <FormField label="任务说明" htmlFor="task-description">
                      <Textarea
                        id="task-description"
                        className="min-h-20 text-control"
                        maxLength={5000}
                        value={form.description}
                        onChange={(event) => patchForm({ description: event.target.value })}
                        placeholder="说明具体工作范围、输入和边界"
                      />
                    </FormField>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="工程对象／所属目录" required>
                        <SelectControl
                          label="工程对象或所属目录"
                          value={form.objectRef}
                          onChange={(value) => patchForm({ objectRef: value })}
                          options={objectRefOptions}
                          disabled={!canManage}
                        />
                      </FormField>
                      <FormField label="优先级">
                        <SelectControl
                          label="任务优先级"
                          value={form.priority}
                          onChange={(value) =>
                            patchForm({ priority: value as TaskDraftInput['priority'] })
                          }
                          options={[
                            { value: '普通', label: '普通' },
                            { value: '紧急', label: '紧急' },
                          ]}
                        />
                      </FormField>
                    </div>

                    <FormField label="成果要求" htmlFor="task-deliverable" required>
                      <Textarea
                        id="task-deliverable"
                        className="min-h-20 text-control"
                        required
                        maxLength={5000}
                        value={form.deliverable}
                        onChange={(event) => patchForm({ deliverable: event.target.value })}
                        placeholder="明确要提交的设计成果组"
                      />
                    </FormField>

                    <div className="grid gap-3 sm:grid-cols-2">
                      <FormField label="拟开始日期" htmlFor="task-planned-start">
                        <DatePicker
                          id="task-planned-start"
                          className="h-10 text-control"
                          min={selectedPackage.startDate}
                          max={selectedPackage.endDate}
                          value={form.plannedStart}
                          onChange={(nextDate) => updateTaskDates('plannedStart', nextDate)}
                        />
                      </FormField>
                      <FormField label="拟结束日期" htmlFor="task-planned-end">
                        <DatePicker
                          id="task-planned-end"
                          className="h-10 text-control"
                          min={form.plannedStart || selectedPackage.startDate}
                          max={selectedPackage.endDate}
                          value={form.plannedEnd}
                          onChange={(nextDate) => updateTaskDates('plannedEnd', nextDate)}
                        />
                      </FormField>
                    </div>

                    {selectedIsParent ? (
                      <div className="flex items-start gap-2 rounded-xl border border-info/20 bg-info-soft px-3.5 py-2.5 text-supporting leading-relaxed text-info">
                        <ListTree size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                        父任务只做汇总，不能配置人员工日或进入负荷核对。
                      </div>
                    ) : (
                      <div className="space-y-3 border-t border-border/70 pt-4">
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h4 className="text-control font-semibold text-foreground">
                              岗位人员与拟派工日
                            </h4>
                            <p className="mt-0.5 text-supporting leading-relaxed text-muted-foreground">
                              每个岗位一名主办；协作人按实际工日追加，不从历时推算。
                            </p>
                          </div>
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-8 shrink-0 text-primary hover:bg-accent hover:text-accent-foreground"
                            type="button"
                            onClick={addCollaborator}
                          >
                            <Plus size={14} />
                            添加协作人
                          </Button>
                        </div>

                        <div className="space-y-2.5">
                          {form.assignments.map((assignment, index) => {
                            const options = candidatesFor(assignment.role).map((item) => ({
                              value: item.personId,
                              label: `${people.find((person) => person.id === item.personId)?.name ?? '未知人员'} · ${item.responsibility}`,
                            }))
                            return (
                              <div
                                className={cn(
                                  'space-y-2.5 rounded-xl border p-3',
                                  assignment.isPrimary
                                    ? 'border-border/80 bg-surface-secondary/45'
                                    : 'border-dashed border-border bg-card',
                                )}
                                key={`${assignment.role}-${index}`}
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <div className="flex min-w-0 flex-wrap items-center gap-2">
                                    {assignment.isPrimary ? (
                                      <ToneBadge tone="brand">{assignment.role} · 主办</ToneBadge>
                                    ) : (
                                      <div className="w-40">
                                        <SelectControl
                                          label={`协作岗位 ${index + 1}`}
                                          value={assignment.role}
                                          onChange={(value) =>
                                            patchAssignment(index, { role: value as Role, personId: '' })
                                          }
                                          options={taskRoles.map((role) => ({
                                            value: role,
                                            label: `${role} · 协作`,
                                          }))}
                                          disabled={!canManage}
                                        />
                                      </div>
                                    )}
                                    {!options.length && (
                                      <small className="text-supporting text-muted-foreground">
                                        团队尚无有效任命
                                      </small>
                                    )}
                                  </div>
                                  {!assignment.isPrimary && (
                                    <Button
                                      variant="ghost"
                                      size="icon"
                                      className="size-8 text-muted-foreground hover:bg-danger-soft hover:text-danger"
                                      type="button"
                                      aria-label="移除协作人"
                                      onClick={() =>
                                        patchForm({
                                          assignments: form.assignments.filter((_, i) => i !== index),
                                        })
                                      }
                                    >
                                      <Trash2 size={15} />
                                    </Button>
                                  )}
                                </div>

                                <div className="grid gap-2.5 sm:grid-cols-[minmax(0,1fr)_7.5rem] sm:items-end">
                                  <div className="grid gap-1">
                                    <span className="text-supporting text-muted-foreground">
                                      承接人员
                                    </span>
                                    <SelectControl
                                      label={`${assignment.role}人员`}
                                      value={assignment.personId}
                                      onChange={(value) => patchAssignment(index, { personId: value })}
                                      options={[{ value: '', label: '选择已任命人员' }, ...options]}
                                      disabled={!canManage}
                                    />
                                  </div>
                                  <div className="grid gap-1">
                                    <Label
                                      htmlFor={`assignment-days-${index}`}
                                      className="text-supporting font-normal text-muted-foreground"
                                    >
                                      拟派工日
                                    </Label>
                                    <Input
                                      id={`assignment-days-${index}`}
                                      className="h-10 tabular text-control"
                                      type="number"
                                      min="0.01"
                                      step="0.01"
                                      placeholder="0.00"
                                      value={assignment.plannedDays || ''}
                                      onChange={(event) =>
                                        patchAssignment(index, { plannedDays: Number(event.target.value) })
                                      }
                                    />
                                  </div>
                                </div>
                              </div>
                            )
                          })}
                          {!form.assignments.length && (
                            <p className="text-supporting leading-relaxed text-muted-foreground">
                              父任务不配置岗位人员；叶任务至少配置三个主办岗位。
                            </p>
                          )}
                        </div>
                      </div>
                    )}
                  </ScrollArea>

                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-t border-border/70 bg-card px-5 py-3">
                    <span className="text-supporting text-muted-foreground">
                      岗位合计{' '}
                      <strong className="tabular font-semibold text-foreground">
                        {formTotalDays.toFixed(2)}
                      </strong>{' '}
                      工日
                    </span>
                    <Button size="sm" className="h-9" type="submit" disabled={busy || !canManage}>
                      <Save size={14} />
                      保存草稿
                    </Button>
                  </div>
                </form>
              ) : selectedTask ? (
                <div className="flex min-h-0 flex-1 flex-col">
                  <ScrollArea className="min-h-0 flex-1" contentClassName="space-y-5 p-5">
                    <div>
                      <h4 className="text-section-title font-semibold tracking-[-0.01em] text-foreground">
                        {selectedTask.title}
                      </h4>
                      {selectedTask.description && (
                        <p className="mt-1.5 text-control leading-relaxed text-muted-foreground">
                          {selectedTask.description}
                        </p>
                      )}
                    </div>

                    <dl className="grid gap-x-6 gap-y-3.5 rounded-xl bg-surface-secondary/50 p-4 sm:grid-cols-2">
                      <KeyValue label="批准来源">
                        {publishedPlan.versionNo} · {selectedPackage.name}
                      </KeyValue>
                      <KeyValue label="工程对象／目录">
                        {allPlanNodes.find((node) => node.id === selectedTask.objectRef)?.name ?? '待补充'}
                      </KeyValue>
                      <KeyValue label="拟安排日期">
                        {selectedTask.plannedStart
                          ? `${dateText(selectedTask.plannedStart)} – ${dateText(selectedTask.plannedEnd ?? selectedTask.plannedStart)}`
                          : '尚未设置'}
                      </KeyValue>
                      <KeyValue label="成果要求">{selectedTask.deliverable || '待补充'}</KeyValue>
                    </dl>

                    <div className="space-y-2.5">
                      <div className="flex items-baseline justify-between gap-2">
                        <span className="text-supporting font-semibold text-foreground">
                          岗位人员与拟派工日
                        </span>
                        <span className="tabular text-supporting text-muted-foreground">
                          合计{' '}
                          <strong className="font-semibold text-foreground">
                            {selectedTask.plannedDays
                              ? `${selectedTask.plannedDays.toFixed(2)} 工日`
                              : '尚未配置'}
                          </strong>
                        </span>
                      </div>

                      <div className="grid gap-2.5 sm:grid-cols-3">
                        {taskRoles.map((role) => {
                          const item = selectedAssignments.find(
                            (assignment) => assignment.role === role && assignment.isPrimary,
                          )
                          return (
                            <div
                              className="rounded-xl border border-border/80 bg-card p-3"
                              key={role}
                            >
                              <span className="text-supporting text-muted-foreground">{role}</span>
                              <strong className="mt-1 block truncate text-control font-semibold text-foreground">
                                {people.find((person) => person.id === item?.personId)?.name ?? '待配置'}
                              </strong>
                              <small className="mt-0.5 block tabular text-supporting text-muted-foreground">
                                {item?.plannedDays ? `${item.plannedDays} 工日` : '未设工日'}
                              </small>
                            </div>
                          )
                        })}
                      </div>

                      {selectedCollaborators.length > 0 && (
                        <div className="space-y-1.5 pt-1">
                          {selectedCollaborators.map((item) => (
                            <div
                              key={item.id}
                              className="flex items-center justify-between gap-2 rounded-lg bg-surface-secondary/45 px-3 py-2 text-supporting"
                            >
                              <span className="truncate text-muted-foreground">
                                {item.role} · 协作：
                                <strong className="ml-1 font-medium text-foreground">
                                  {people.find((person) => person.id === item.personId)?.name ?? '待配置'}
                                </strong>
                              </span>
                              <span className="shrink-0 tabular text-muted-foreground">
                                {item.plannedDays ? `${item.plannedDays} 工日` : '未设工日'}
                              </span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>

                    {selectedTask.dispatchState === '已派工' && (
                      <div className="flex items-start gap-2 rounded-xl border border-success/20 bg-success-soft px-3.5 py-2.5 text-supporting leading-relaxed text-success">
                        <Check size={15} className="mt-0.5 shrink-0" aria-hidden="true" />
                        已生成任务确认待办；设计／校审办理将在 P13 阶段继续。
                      </div>
                    )}
                  </ScrollArea>

                  <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/70 px-5 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      {editableTask && canManage && (
                        <Button
                          variant="outline"
                          size="sm"
                          className="h-9"
                          type="button"
                          onClick={editSelected}
                        >
                          <Save size={14} />
                          编辑安排
                        </Button>
                      )}
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9"
                        type="button"
                        onClick={() => {
                          setSelectedTaskId('')
                          startNew(selectedTask)
                        }}
                        disabled={!canManage || selectedTask.dispatchState === '已派工'}
                      >
                        <Plus size={14} />
                        新增子任务
                      </Button>
                    </div>
                    {editableTask && canManage && !selectedIsParent && (
                      <Button
                        variant="outline"
                        size="sm"
                        className="h-9 border-danger/30 text-danger hover:bg-danger-soft hover:text-danger"
                        type="button"
                        onClick={() => void removeTask()}
                      >
                        <Trash2 size={14} />
                        删除草稿
                      </Button>
                    )}
                  </div>
                </div>
              ) : (
                <div className="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
                  <span className="grid size-12 place-items-center rounded-xl border border-border bg-muted/60 text-muted-foreground">
                    <ClipboardCheck size={24} strokeWidth={1.6} aria-hidden="true" />
                  </span>
                  <strong className="text-control font-semibold text-foreground">
                    选择任务查看安排
                  </strong>
                  <span className="max-w-xs text-supporting leading-relaxed text-muted-foreground">
                    或新增任务，明确成果、时间和岗位投入。
                  </span>
                  <Button
                    variant="outline"
                    size="sm"
                    className="h-9"
                    type="button"
                    disabled={!canManage}
                    onClick={() => startNew()}
                  >
                    <Plus size={14} />
                    新增专业任务
                  </Button>
                </div>
              )}
            </section>
          </div>

          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-surface-secondary/25 px-5 py-2.5 text-supporting text-muted-foreground">
            <span className="inline-flex items-center gap-1.5">
              <CalendarDays size={14} aria-hidden="true" />
              批准工作包：{dateText(selectedPackage.startDate)} – {dateText(selectedPackage.endDate)} ·
              叶任务 <span className="tabular font-medium text-foreground">{leafCount}</span> 项
            </span>
            <span className="inline-flex items-center gap-1.5">
              <Users size={14} aria-hidden="true" />
              人员任命按岗位记录；父任务只汇总，叶任务进入负荷核对
            </span>
          </footer>
        </Panel>
      </WorkspaceSplit>
    </PageLayout>
  )
}
