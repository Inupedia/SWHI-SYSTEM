import { assertScopeOpen, mockDatabase, ServiceError } from '@/services/production'
import type {
  PlanVersion,
  Role,
  Task,
  WorkloadPersonEvidence,
  WorkloadReview,
} from '@/types/domain'

const loadReviewers = new Set(['person-lin'])
const now = () => new Date().toISOString()

export interface WorkloadCommitment {
  taskId: string
  personId: string
  projectId: string
  projectCode: string
  projectName: string
  stageName: string
  title: string
  state: Task['state']
  role: Role
  deadline: string
  plannedStart?: string
  plannedEnd?: string
  plannedDays?: number
  windowRelation: '时间重叠' | '截止日落入时间窗' | '不重叠' | '时间范围未记录'
}

export interface WorkloadReviewDetail {
  review: WorkloadReview
  tasks: Task[]
  people: Array<{
    personId: string
    personName: string
    proposedDays: number
    evidence: WorkloadPersonEvidence | undefined
  }>
  commitments: WorkloadCommitment[]
}

export function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export function currentPublished(projectId: string, stageId: string): PlanVersion | undefined {
  return mockDatabase.planVersions
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布')
    .sort(
      (a, b) =>
        (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') ||
        b.versionNo.localeCompare(a.versionNo, 'zh-CN', { numeric: true }),
    )[0]
}

export function assignmentsForTask(taskId: string) {
  return mockDatabase.assignments.filter((item) => item.taskId === taskId)
}

export function invalidateOpenReviews(exceptId?: string) {
  for (const review of mockDatabase.workloadReviews) {
    if (review.id === exceptId || !['待核对', '需协调', '可安排'].includes(review.status)) continue
    review.status = '已失效'
    for (const taskId of review.taskIds) {
      const task = mockDatabase.tasks.find((item) => item.id === taskId)
      if (task && task.dispatchState !== '已派工') task.dispatchState = '待重核'
    }
  }
}

export function snapshotTask(task: Task) {
  return {
    taskId: task.id,
    arrangementRevision: task.arrangementRevision ?? 0,
    assignments: assignmentsForTask(task.id).map((item) => ({
      id: item.id,
      personId: item.personId,
      role: item.role,
      isPrimary: item.isPrimary,
      plannedDays: item.plannedDays,
      plannedStart: item.plannedStart,
      plannedEnd: item.plannedEnd,
    })),
  }
}

export function snapshotMatches(review: WorkloadReview) {
  return review.arrangementSnapshot.every((snapshot) => {
    const task = mockDatabase.tasks.find((item) => item.id === snapshot.taskId)
    if (!task || task.arrangementRevision !== snapshot.arrangementRevision) return false
    const current = assignmentsForTask(task.id)
    return (
      JSON.stringify(
        current.map((item) => ({
          id: item.id,
          personId: item.personId,
          role: item.role,
          isPrimary: item.isPrimary,
          plannedDays: item.plannedDays,
          plannedStart: item.plannedStart,
          plannedEnd: item.plannedEnd,
        })),
      ) === JSON.stringify(snapshot.assignments)
    )
  })
}

export function markReviewStale(review: WorkloadReview) {
  review.status = '已失效'
  for (const taskId of review.taskIds) {
    const task = mockDatabase.tasks.find((item) => item.id === taskId)
    if (task && task.dispatchState !== '已派工') task.dispatchState = '待重核'
  }
}

export function invalidateOnePackage(
  projectId: string,
  stageId: string,
  packageId: string,
  keepReviewId?: string,
) {
  for (const review of mockDatabase.workloadReviews) {
    if (
      review.id === keepReviewId ||
      review.projectId !== projectId ||
      review.stageId !== stageId ||
      review.workPackageId !== packageId
    )
      continue
    if (['待核对', '需协调', '可安排'].includes(review.status)) markReviewStale(review)
  }
}

export function activeReview(reviewId: string) {
  const review = mockDatabase.workloadReviews.find((item) => item.id === reviewId)
  if (!review) throw new ServiceError('NOT_FOUND', '没有找到该负荷核对记录。')
  return review
}

export function checkReviewCurrent(review: WorkloadReview) {
  if (review.resourceRevision !== mockDatabase.resourceRevision || !snapshotMatches(review)) {
    markReviewStale(review)
    throw new ServiceError('CONFLICT', '人员安排或资源版本已变化，旧负荷核对失效；请返回 P11 重新提交。')
  }
  const plan = currentPublished(review.projectId, review.stageId)
  if (!plan || plan.id !== review.baselineVersionId) {
    markReviewStale(review)
    throw new ServiceError('CONFLICT', '批准计划基线已变化，旧负荷核对失效；请重新核对。')
  }
}

function blockingAssignmentConflict(review: WorkloadReview) {
  const selectedTaskIds = new Set(review.taskIds)
  const peopleById = new Map(mockDatabase.people.map((person) => [person.id, person.name]))
  for (const snapshot of review.arrangementSnapshot) {
    for (const candidate of snapshot.assignments) {
      for (const existing of mockDatabase.assignments) {
        if (selectedTaskIds.has(existing.taskId) || existing.personId !== candidate.personId) continue
        const other = mockDatabase.tasks.find((task) => task.id === existing.taskId)
        if (!other || other.dispatchState !== '已派工' || other.state === '已完成' || other.state === '已终止')
          continue
        const start = existing.plannedStart ?? other.plannedStart
        const end = existing.plannedEnd ?? other.plannedEnd
        if (
          start &&
          end &&
          candidate.plannedStart &&
          candidate.plannedEnd &&
          start <= candidate.plannedEnd &&
          end >= candidate.plannedStart
        ) {
          const personName = peopleById.get(candidate.personId) ?? '该人员'
          return `${personName}与已派任务“${other.title}”的投入日期重叠`
        }
      }
    }
  }
  return undefined
}

function requestedDays(review: WorkloadReview, personId: string) {
  return review.arrangementSnapshot
    .flatMap((item) => item.assignments)
    .filter((assignment) => assignment.personId === personId)
    .reduce((total, assignment) => total + (assignment.plannedDays ?? 0), 0)
}

function relatedCommitments(review: WorkloadReview): WorkloadCommitment[] {
  const taskIds = new Set(review.taskIds)
  const snapshots = review.arrangementSnapshot.flatMap((item) =>
    item.assignments.map((assignment) => ({
      ...assignment,
      task: mockDatabase.tasks.find((task) => task.id === item.taskId),
    })),
  )
  const people = new Set(snapshots.map((item) => item.personId))
  const candidates: WorkloadCommitment[] = []
  for (const assignment of mockDatabase.assignments) {
    if (!people.has(assignment.personId) || taskIds.has(assignment.taskId)) continue
    const task = mockDatabase.tasks.find((item) => item.id === assignment.taskId)
    if (!task || task.state === '已完成' || task.state === '已终止') continue
    const project = mockDatabase.projects.find(
      (item) => item.id === task.projectId || item.stageIds.includes(task.stageId),
    )
    const stage = mockDatabase.stages.find((item) => item.id === task.stageId)
    if (!project?.accessible || !stage) continue
    const start = assignment.plannedStart ?? task.plannedStart
    const end = assignment.plannedEnd ?? task.plannedEnd
    const deadlineDate = task.deadline.slice(0, 10)
    const proposedWindows = snapshots
      .filter((item) => item.personId === assignment.personId && item.task)
      .map((item) => ({
        start: item.plannedStart ?? item.task?.plannedStart,
        end: item.plannedEnd ?? item.task?.plannedEnd,
      }))
    const exactOverlap = Boolean(
      start &&
        end &&
        proposedWindows.some(
          (window) => window.start && window.end && start <= window.end && end >= window.start,
        ),
    )
    const deadlineInWindow = proposedWindows.some(
      (window) => window.start && window.end && deadlineDate >= window.start && deadlineDate <= window.end,
    )
    const knownOtherWindow = Boolean(start && end)
    candidates.push({
      taskId: task.id,
      personId: assignment.personId,
      projectId: project.id,
      projectCode: project.code,
      projectName: project.name,
      stageName: stage.name,
      title: task.title,
      state: task.state,
      role: assignment.role,
      deadline: task.deadline,
      plannedStart: start,
      plannedEnd: end,
      plannedDays: assignment.plannedDays,
      windowRelation: exactOverlap
        ? '时间重叠'
        : deadlineInWindow
          ? '截止日落入时间窗'
          : knownOtherWindow
            ? '不重叠'
            : '时间范围未记录',
    })
  }
  return candidates.sort(
    (a, b) => a.deadline.localeCompare(b.deadline) || a.projectCode.localeCompare(b.projectCode),
  )
}

export function detailForReview(review: WorkloadReview): WorkloadReviewDetail {
  const tasks = review.taskIds
    .map((id) => mockDatabase.tasks.find((item) => item.id === id))
    .filter((item): item is Task => Boolean(item))
  const peopleById = new Map(mockDatabase.people.map((person) => [person.id, person]))
  const personIds = [
    ...new Set(review.arrangementSnapshot.flatMap((snapshot) => snapshot.assignments.map((item) => item.personId))),
  ]
  return {
    review: structuredClone(review),
    tasks: structuredClone(tasks),
    people: personIds.map((personId) => ({
      personId,
      personName: peopleById.get(personId)?.name ?? '已停用人员',
      proposedDays: requestedDays(review, personId),
      evidence: structuredClone(review.evidence.find((item) => item.personId === personId)),
    })),
    commitments: relatedCommitments(review),
  }
}

export function executeWorkloadReview(
  reviewId: string,
  actorId: string,
  conclusion: '需协调' | '可安排',
  evidence: WorkloadPersonEvidence[],
  coordinationNote: string,
): WorkloadReview {
  const review = activeReview(reviewId)
  assertScopeOpen(review.projectId, review.stageId)
  if (!loadReviewers.has(actorId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有跨项目负荷核对权限。')
  if (!['待核对', '需协调'].includes(review.status))
    throw new ServiceError('CONFLICT', '此安排已核对或已失效，请刷新列表。')
  checkReviewCurrent(review)
  const detail = detailForReview(review)
  if (!coordinationNote.trim()) throw new ServiceError('VALIDATION', '请填写负荷核对意见或协调记录。')
  const people = new Set(detail.people.map((person) => person.personId))
  const evidenceByPerson = new Map(evidence.map((item) => [item.personId, item]))
  if (evidenceByPerson.size !== people.size || [...people].some((personId) => !evidenceByPerson.has(personId)))
    throw new ServiceError('VALIDATION', '必须逐人记录可用工日来源和核实结论。')
  if (conclusion === '可安排') {
    for (const person of detail.people) {
      const item = evidenceByPerson.get(person.personId)!
      if (
        item.availableDays === null ||
        !Number.isFinite(item.availableDays) ||
        item.availableDays <= 0 ||
        !item.source.trim() ||
        !isIsoDate(item.asOfDate) ||
        !item.assignmentScopeComplete
      )
        throw new ServiceError(
          'VALIDATION',
          `请补齐${person.personName}的可用工日、来源、数据日期及已核对任务范围。`,
        )
      if (item.availableDays < person.proposedDays)
        throw new ServiceError(
          'VALIDATION',
          `${person.personName}的可用工日小于本次明确拟派工日，请记录协调后重核。`,
        )
    }
    const blockingConflict = blockingAssignmentConflict(review)
    if (blockingConflict)
      throw new ServiceError('CONFLICT', `${blockingConflict}，请先调整人员或投入日期，再重新提交核对。`)
    if (
      detail.commitments.some((item) => ['时间重叠', '截止日落入时间窗'].includes(item.windowRelation)) &&
      !coordinationNote.trim()
    )
      throw new ServiceError('VALIDATION', '存在同窗安排时请记录已完成的协调依据。')
  }
  review.evidence = structuredClone(evidence)
  review.coordinationNote = coordinationNote.trim()
  review.status = conclusion
  review.checkedBy = actorId
  review.checkedAt = now()
  for (const taskId of review.taskIds) {
    const task = mockDatabase.tasks.find((item) => item.id === taskId)
    if (task) task.dispatchState = conclusion
  }
  return structuredClone(review)
}
