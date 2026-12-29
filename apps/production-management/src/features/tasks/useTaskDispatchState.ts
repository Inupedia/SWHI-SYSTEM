import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useMemo, useState, type FormEvent } from 'react'
import { useParams, useSearchParams } from 'react-router-dom'
import { messageOf, notify } from '@swhi/system-ui'
import { useConfirm } from '@swhi/system-ui/patterns'
import { currentPublishedPlan, planVersionNodes } from '@/app/planning-utils'
import { useDispatch } from '@/stores/dispatch'
import { usePlanning } from '@/stores/planning'
import { useProduction } from '@/stores/production'
import type { Assignment, PlanNode, Role, Task } from '@/types/domain'
import type { AssignmentInput, TaskDraftInput } from '@/services/dispatch'
import { hasCurrentQualification } from '@/services/team'

export const taskRoles: Role[] = ['设计主办', '校核主办', '审查主办']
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

export function treeRows(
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

export function personName(
  assignments: Assignment[],
  role: Role,
  people: Array<{ id: string; name: string }>,
) {
  const assignment = assignments.find((item) => item.role === role && item.isPrimary)
  return people.find((item) => item.id === assignment?.personId)?.name ?? '待配置'
}

export function useTaskDispatchState() {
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
  const setSearch = (value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set('q', value)
        else next.delete('q')
        return next
      },
      { replace: true },
    )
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
  const visiblePackages = packages.filter((item) =>
    matchesWorkspaceSearch(
      search,
      item.name,
      production?.disciplines.find((discipline) => discipline.id === item.disciplineId)?.name,
    ),
  )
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
    appointments.filter(
      (item) =>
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
    review?.status ?? (dispatchedCount ? `${dispatchedCount} 项已有派工记录` : '本轮尚未提交负荷核对')
  const step3Completed =
    review?.status === '已派工' || (dispatchedCount > 0 && submittableLeafCount === 0)
  const step2Completed = Boolean(review) || step3Completed
  const selectedIsParent = Boolean(
    selectedTask && tasks.some((item) => item.parentTaskId === selectedTask.id),
  )
  const selectedCollaborators = selectedAssignments.filter((item) => !item.isPrimary)
  const formTotalDays = form.assignments.reduce((sum, item) => sum + (Number(item.plannedDays) || 0), 0)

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

  return {
    projectId,
    stageId,
    production,
    dispatchData,
    params,
    setParams,
    search,
    setSearch,
    selectedTaskIdForPackage,
    setSelectedTaskId,
    parentTaskId,
    form,
    editing,
    setEditing,
    busy,
    confirm,
    project,
    stage,
    publishedPlan,
    allPlanNodes,
    packages,
    visiblePackages,
    selectedPackage,
    objectRefOptions,
    tasks,
    selectedTask,
    people,
    candidatesFor,
    canManage,
    rows,
    selectedAssignments,
    review,
    leafCount,
    submittableLeafCount,
    editableTask,
    canDispatch,
    canSubmitReview,
    dispatchStateLabel,
    step2Completed,
    step3Completed,
    selectedIsParent,
    selectedCollaborators,
    formTotalDays,
    startNew,
    editSelected,
    save,
    removeTask,
    sendToReview,
    dispatch,
    patchForm,
    updateTaskDates,
    patchAssignment,
    addCollaborator,
  }
}
