import { assertScopeOpen, mockDatabase, ServiceError, simulate } from './production'
import { hasCurrentQualification } from './team'
import type {
  Assignment,
  PlanNode,
  PlanVersion,
  Role,
  Scenario,
  Task,
  TeamRole,
  WorkloadPersonEvidence,
  WorkloadReview,
} from '../types/domain'

const loadReviewers = new Set(['person-lin'])
const today = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Shanghai' }).format(new Date())
const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const roleAppointment: Partial<Record<Role, TeamRole>> = {
  '设计主办': '设计',
  '校核主办': '校核',
  '审查主办': '审查',
}
const requiredRoles: Role[] = ['设计主办', '校核主办', '审查主办']

export interface AssignmentInput {
  personId: string
  role: Role
  isPrimary: boolean
  plannedDays: number
  plannedStart: string
  plannedEnd: string
}

export interface TaskDraftInput {
  title: string
  description: string
  objectRef: string
  deliverable: string
  priority: '普通' | '紧急'
  plannedStart: string
  plannedEnd: string
  assignments: AssignmentInput[]
}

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

function currentPublished(projectId: string, stageId: string) {
  return mockDatabase.planVersions
    .filter((item) => item.projectId === projectId && item.stageId === stageId && item.status === '已发布')
    .sort((a, b) => (b.publishedAt ?? '').localeCompare(a.publishedAt ?? '') || b.versionNo.localeCompare(a.versionNo, 'zh-CN', { numeric: true }))[0]
}

function planNodes(plan: PlanVersion): PlanNode[] {
  return structuredClone(plan.publishedSnapshot?.nodes ?? mockDatabase.planNodes.filter((item) => item.planVersionId === plan.id))
}

function requireProjectStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  return { project, stage }
}

function packageContext(projectId: string, stageId: string, packageId: string) {
  const { project, stage } = requireProjectStage(projectId, stageId)
  const plan = currentPublished(projectId, stageId)
  if (!plan) throw new ServiceError('CONFLICT', '当前阶段没有已发布的批准计划。')
  if (!(plan.workPackageSourceIds ?? []).includes(packageId))
    throw new ServiceError('NOT_FOUND', '该工作包不属于当前已发布基线。请刷新后重新进入。')
  const node = planNodes(plan).find((item) => item.id === packageId)
  if (!node || !node.disciplineId) throw new ServiceError('VALIDATION', '批准工作包缺少专业归属。')
  return { project, stage, plan, node }
}

function activePackageOwner(projectId: string, stageId: string, node: PlanNode, actorId: string) {
  const date = today()
  const appointment = mockDatabase.teamAppointments.find((item) =>
    item.projectId === projectId && item.stageId === stageId && item.disciplineId === node.disciplineId &&
    item.personId === actorId && item.active &&
    item.effectiveFrom <= date && (!item.effectiveTo || item.effectiveTo >= date),
  )
  if (!node.ownerId || node.ownerId !== actorId || !appointment) {
    const ownerName = mockDatabase.people.find((item) => item.id === node.ownerId)?.name ?? '尚未任命'
    throw new ServiceError('FORBIDDEN', `当前工作包负责人为 ${ownerName}；只有本人且任命有效的工作包负责人可以分解和派发任务。`)
  }
  return appointment
}

function authorizePackage(projectId: string, stageId: string, packageId: string, actorId: string) {
  assertScopeOpen(projectId, stageId)
  const context = packageContext(projectId, stageId, packageId)
  activePackageOwner(projectId, stageId, context.node, actorId)
  return context
}

function taskForPackage(taskId: string, packageId?: string) {
  const task = mockDatabase.tasks.find((item) => item.id === taskId && (!packageId || item.sourceWorkPackageId === packageId))
  if (!task) throw new ServiceError('NOT_FOUND', '没有找到该专业任务或工作包来源已变化。')
  return task
}

function childrenOf(taskId: string) {
  return mockDatabase.tasks.filter((item) => item.parentTaskId === taskId)
}

function taskDepth(task: Task) {
  let depth = 1
  let current = task
  const seen = new Set<string>([task.id])
  while (current.parentTaskId) {
    if (seen.has(current.parentTaskId)) throw new ServiceError('VALIDATION', '任务层级存在循环引用。')
    seen.add(current.parentTaskId)
    const parent = mockDatabase.tasks.find((item) => item.id === current.parentTaskId)
    if (!parent) break
    depth += 1
    current = parent
  }
  return depth
}

function isIsoDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

function invalidateOpenReviews(exceptId?: string) {
  for (const review of mockDatabase.workloadReviews) {
    if (review.id === exceptId || !['待核对', '需协调', '可安排'].includes(review.status)) continue
    review.status = '已失效'
    for (const taskId of review.taskIds) {
      const task = mockDatabase.tasks.find((item) => item.id === taskId)
      if (task && task.dispatchState !== '已派工') task.dispatchState = '待重核'
    }
  }
}

function assignmentsForTask(taskId: string) {
  return mockDatabase.assignments.filter((item) => item.taskId === taskId)
}

function snapshotTask(task: Task) {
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

function snapshotMatches(review: WorkloadReview) {
  return review.arrangementSnapshot.every((snapshot) => {
    const task = mockDatabase.tasks.find((item) => item.id === snapshot.taskId)
    if (!task || task.arrangementRevision !== snapshot.arrangementRevision) return false
    const current = assignmentsForTask(task.id)
    return JSON.stringify(current.map((item) => ({
      id: item.id, personId: item.personId, role: item.role, isPrimary: item.isPrimary,
      plannedDays: item.plannedDays, plannedStart: item.plannedStart, plannedEnd: item.plannedEnd,
    }))) === JSON.stringify(snapshot.assignments)
  })
}

function blockingAssignmentConflict(review: WorkloadReview) {
  const selectedTaskIds = new Set(review.taskIds)
  const peopleById = new Map(mockDatabase.people.map((person) => [person.id, person.name]))
  for (const snapshot of review.arrangementSnapshot) {
    for (const candidate of snapshot.assignments) {
      for (const existing of mockDatabase.assignments) {
        if (selectedTaskIds.has(existing.taskId) || existing.personId !== candidate.personId) continue
        const other = mockDatabase.tasks.find((task) => task.id === existing.taskId)
        if (!other || other.dispatchState !== '已派工' || other.state === '已完成' || other.state === '已终止') continue
        const start = existing.plannedStart ?? other.plannedStart
        const end = existing.plannedEnd ?? other.plannedEnd
        if (start && end && candidate.plannedStart && candidate.plannedEnd && start <= candidate.plannedEnd && end >= candidate.plannedStart) {
          const personName = peopleById.get(candidate.personId) ?? '该人员'
          return `${personName}与已派任务“${other.title}”的投入日期重叠`
        }
      }
    }
  }
  return undefined
}

function markReviewStale(review: WorkloadReview) {
  review.status = '已失效'
  for (const taskId of review.taskIds) {
    const task = mockDatabase.tasks.find((item) => item.id === taskId)
    if (task && task.dispatchState !== '已派工') task.dispatchState = '待重核'
  }
}

function requestedDays(review: WorkloadReview, personId: string) {
  return review.arrangementSnapshot.flatMap((item) => item.assignments)
    .filter((assignment) => assignment.personId === personId)
    .reduce((total, assignment) => total + (assignment.plannedDays ?? 0), 0)
}

function relatedCommitments(review: WorkloadReview): WorkloadCommitment[] {
  const taskIds = new Set(review.taskIds)
  const snapshots = review.arrangementSnapshot.flatMap((item) => item.assignments.map((assignment) => ({
    ...assignment,
    task: mockDatabase.tasks.find((task) => task.id === item.taskId),
  })))
  const people = new Set(snapshots.map((item) => item.personId))
  const candidates: WorkloadCommitment[] = []
  for (const assignment of mockDatabase.assignments) {
    if (!people.has(assignment.personId) || taskIds.has(assignment.taskId)) continue
    const task = mockDatabase.tasks.find((item) => item.id === assignment.taskId)
    if (!task || task.state === '已完成' || task.state === '已终止') continue
    const project = mockDatabase.projects.find((item) => item.id === task.projectId || item.stageIds.includes(task.stageId))
    const stage = mockDatabase.stages.find((item) => item.id === task.stageId)
    if (!project?.accessible || !stage) continue
    const start = assignment.plannedStart ?? task.plannedStart
    const end = assignment.plannedEnd ?? task.plannedEnd
    const deadlineDate = task.deadline.slice(0, 10)
    const proposedWindows = snapshots.filter((item) => item.personId === assignment.personId && item.task)
      .map((item) => ({ start: item.plannedStart ?? item.task?.plannedStart, end: item.plannedEnd ?? item.task?.plannedEnd }))
    const exactOverlap = Boolean(start && end && proposedWindows.some((window) => window.start && window.end && start <= window.end && end >= window.start))
    const deadlineInWindow = proposedWindows.some((window) => window.start && window.end && deadlineDate >= window.start && deadlineDate <= window.end)
    const knownOtherWindow = Boolean(start && end)
    candidates.push({
      taskId: task.id, personId: assignment.personId, projectId: project.id, projectCode: project.code, projectName: project.name,
      stageName: stage.name, title: task.title, state: task.state, role: assignment.role,
      deadline: task.deadline, plannedStart: start, plannedEnd: end, plannedDays: assignment.plannedDays,
      windowRelation: exactOverlap ? '时间重叠' : deadlineInWindow ? '截止日落入时间窗' : knownOtherWindow ? '不重叠' : '时间范围未记录',
    })
  }
  return candidates.sort((a, b) => a.deadline.localeCompare(b.deadline) || a.projectCode.localeCompare(b.projectCode))
}

function detailFor(review: WorkloadReview): WorkloadReviewDetail {
  const tasks = review.taskIds.map((id) => mockDatabase.tasks.find((item) => item.id === id)).filter((item): item is Task => Boolean(item))
  const peopleById = new Map(mockDatabase.people.map((person) => [person.id, person]))
  const personIds = [...new Set(review.arrangementSnapshot.flatMap((snapshot) => snapshot.assignments.map((item) => item.personId)))]
  return {
    review: structuredClone(review),
    tasks: structuredClone(tasks),
    people: personIds.map((personId) => ({
      personId, personName: peopleById.get(personId)?.name ?? '已停用人员',
      proposedDays: requestedDays(review, personId),
      evidence: structuredClone(review.evidence.find((item) => item.personId === personId)),
    })),
    commitments: relatedCommitments(review),
  }
}

function taskIsLeaf(taskId: string) {
  return !mockDatabase.tasks.some((item) => item.parentTaskId === taskId)
}

function nodeBelongsToPackage(plan: PlanVersion, packageId: string, nodeId: string) {
  const nodes = planNodes(plan)
  const byId = new Map(nodes.map((node) => [node.id, node]))
  let current = byId.get(nodeId)
  const seen = new Set<string>()
  while (current && !seen.has(current.id)) {
    if (current.id === packageId) return true
    seen.add(current.id)
    current = current.parentId ? byId.get(current.parentId) : undefined
  }
  return false
}

function validateLeafTask(task: Task, packageNode: PlanNode, plan: PlanVersion) {
  if (task.baselineVersionId !== plan.id) throw new ServiceError('CONFLICT', `“${task.title}”绑定的批准基线已变化，请重新核对工作包。`)
  if (!task.title.trim()) throw new ServiceError('VALIDATION', '任务名称不能为空。')
  if (!task.objectRef?.trim() || !nodeBelongsToPackage(plan, packageNode.id, task.objectRef))
    throw new ServiceError('VALIDATION', `请为“${task.title}”关联当前批准工作包内的工程对象或目录。`)
  if (!task.deliverable.trim()) throw new ServiceError('VALIDATION', `请填写“${task.title}”的成果要求。`)
  if (!task.plannedStart || !task.plannedEnd || !isIsoDate(task.plannedStart) || !isIsoDate(task.plannedEnd) || task.plannedStart > task.plannedEnd)
    throw new ServiceError('VALIDATION', `“${task.title}”的拟起止日期无效。`)
  if (task.plannedStart < packageNode.startDate || task.plannedEnd > packageNode.endDate)
    throw new ServiceError('VALIDATION', `“${task.title}”的拟起止日期超出批准工作包范围。`)
  const assignments = assignmentsForTask(task.id)
  const primaryCounts = new Map(requiredRoles.map((role) => [role, assignments.filter((item) => item.role === role && item.isPrimary).length]))
  const missingRole = requiredRoles.find((role) => primaryCounts.get(role) !== 1)
  if (missingRole) throw new ServiceError('VALIDATION', `“${task.title}”必须为${missingRole}指定且只指定一名主办。`)
  if (assignments.some((item) => !item.confirmed || !item.plannedDays || item.plannedDays <= 0 || !item.plannedStart || !item.plannedEnd))
    throw new ServiceError('VALIDATION', `“${task.title}”的每位主办／协作人都需配置正数工日和投入日期。`)
  if (assignments.some((item) => item.plannedStart! < task.plannedStart! || item.plannedEnd! > task.plannedEnd! || item.plannedStart! > item.plannedEnd!))
    throw new ServiceError('VALIDATION', `“${task.title}”的人员投入日期必须位于任务起止日期内。`)
  const totalDays = assignments.reduce((total, item) => total + (item.plannedDays ?? 0), 0)
  if (totalDays <= 0 || Math.abs(totalDays - task.plannedDays) > 0.001)
    throw new ServiceError('VALIDATION', `“${task.title}”预计总工日必须等于岗位明细之和。`)
}

function invalidateOnePackage(projectId: string, stageId: string, packageId: string, keepReviewId?: string) {
  for (const review of mockDatabase.workloadReviews) {
    if (review.id === keepReviewId || review.projectId !== projectId || review.stageId !== stageId || review.workPackageId !== packageId) continue
    if (['待核对', '需协调', '可安排'].includes(review.status)) markReviewStale(review)
  }
}

function activeReview(reviewId: string) {
  const review = mockDatabase.workloadReviews.find((item) => item.id === reviewId)
  if (!review) throw new ServiceError('NOT_FOUND', '没有找到该负荷核对记录。')
  return review
}

function checkReviewCurrent(review: WorkloadReview) {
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

export const dispatchService = {
  snapshot() {
    return {
      tasks: structuredClone(mockDatabase.tasks),
      assignments: structuredClone(mockDatabase.assignments),
      reviews: structuredClone(mockDatabase.workloadReviews),
      resourceRevision: mockDatabase.resourceRevision,
    }
  },

  async listAll(scenario: Scenario) {
    await simulate(scenario)
    if (scenario === 'empty') return { tasks: [] as Task[], assignments: [] as Assignment[], reviews: [] as WorkloadReview[], resourceRevision: 1 }
    return {
      tasks: structuredClone(mockDatabase.tasks),
      assignments: structuredClone(mockDatabase.assignments),
      reviews: structuredClone(mockDatabase.workloadReviews),
      resourceRevision: mockDatabase.resourceRevision,
    }
  },

  listWorkPackages(projectId: string, stageId: string) {
    requireProjectStage(projectId, stageId)
    const published = currentPublished(projectId, stageId)
    if (!published) return []
    const nodes = planNodes(published)
    return structuredClone((published.workPackageSourceIds ?? []).map((id) => nodes.find((node) => node.id === id)).filter((node): node is PlanNode => Boolean(node)))
  },

  listPackageTasks(projectId: string, stageId: string, packageId: string) {
    packageContext(projectId, stageId, packageId)
    return structuredClone(mockDatabase.tasks.filter((task) => task.projectId === projectId && task.stageId === stageId && task.sourceWorkPackageId === packageId))
  },

  saveTask(projectId: string, stageId: string, packageId: string, actorId: string, taskId: string | null, parentTaskId: string | null, input: TaskDraftInput, expectedRevision?: number) {
    const { project, stage, plan, node } = authorizePackage(projectId, stageId, packageId, actorId)
    let task = taskId ? taskForPackage(taskId, packageId) : undefined
    if (task && (task.projectId !== project.id || task.stageId !== stage.id)) throw new ServiceError('NOT_FOUND', '任务不属于当前项目阶段。')
    if (task && expectedRevision !== task.arrangementRevision) throw new ServiceError('CONFLICT', '任务安排已被更新，请刷新后重新编辑。')
    if (task?.dispatchState === '已派工' && task.state !== '待开始')
      throw new ServiceError('CONFLICT', '任务已开始办理，不能直接改派；请走受控换人或终止流程。')
    let parent: Task | undefined
    if (parentTaskId) {
      parent = taskForPackage(parentTaskId, packageId)
      if (parent.state !== '待开始' || parent.dispatchState === '已派工') throw new ServiceError('CONFLICT', '已派工或已开始办理的任务不能再拆成子任务。')
      if (parent.id === task?.id) throw new ServiceError('VALIDATION', '任务不能作为自己的父任务。')
      if (task && parentTaskId === task.id) throw new ServiceError('VALIDATION', '任务不能作为自己的父任务。')
      if (taskDepth(parent) >= 3) throw new ServiceError('VALIDATION', '专业任务树最多三级。')
    }
    if (task && taskId) {
      const oldDepth = taskDepth(task)
      const newParentDepth = parent ? taskDepth(parent) + 1 : 1
      if (parentTaskId && newParentDepth <= oldDepth && parentTaskId !== task.parentTaskId) {
        let cursor: Task | undefined = parent
        while (cursor) {
          if (cursor.id === task.id) throw new ServiceError('VALIDATION', '不能把任务移动到自己的子项中。')
          cursor = cursor.parentTaskId ? mockDatabase.tasks.find((item) => item.id === cursor!.parentTaskId) : undefined
        }
      }
    }
    const parentId = task ? task.parentTaskId ?? null : parentTaskId
    const id = task?.id ?? makeId('task')
    if (input.objectRef && !nodeBelongsToPackage(plan, packageId, input.objectRef))
      throw new ServiceError('VALIDATION', '工程对象／所属目录必须引用当前批准工作包或其下级目录。')
    const assignments = input.assignments.filter((entry) => entry.personId).map((entry) => {
      const mappedRole = roleAppointment[entry.role]
      const appointment = mappedRole && mockDatabase.teamAppointments.find((item) =>
        item.projectId === projectId && item.stageId === stageId && item.disciplineId === node.disciplineId &&
        item.personId === entry.personId && item.role === mappedRole && item.active &&
        item.effectiveFrom <= today() && (!item.effectiveTo || item.effectiveTo >= today()) &&
        hasCurrentQualification(item.personId, item.role, item.qualificationId, today()),
      )
      if (!appointment) throw new ServiceError('VALIDATION', `所选人员没有当前工作包所需的有效${entry.role}任命及岗位资格。`)
      return {
        id: makeId('assignment'), taskId: id, personId: entry.personId, role: entry.role,
        isPrimary: entry.isPrimary, plannedDays: entry.plannedDays,
        plannedStart: entry.plannedStart, plannedEnd: entry.plannedEnd, confirmed: true,
      } satisfies Assignment
    })
    const hasChildren = childrenOf(id).length > 0
    if (hasChildren && assignments.length) throw new ServiceError('VALIDATION', '父任务只做汇总，岗位任命必须放到叶任务。')
    if (input.plannedStart && input.plannedEnd) {
      if (!isIsoDate(input.plannedStart) || !isIsoDate(input.plannedEnd) || input.plannedStart > input.plannedEnd)
        throw new ServiceError('VALIDATION', '任务拟起止日期无效。')
      if (input.plannedStart < node.startDate || input.plannedEnd > node.endDate)
        throw new ServiceError('VALIDATION', '任务日期必须位于批准工作包的日期范围内。')
    }
    if (input.title.length > 200 || input.description.length > 5000 || input.deliverable.length > 5000)
      throw new ServiceError('VALIDATION', '任务名称、说明或成果要求超出允许长度。')
    const totalDays = assignments.reduce((sum, item) => sum + (item.plannedDays ?? 0), 0)
    const next: Task = {
      ...(task ?? { id, stageId, title: '', disciplineId: node.disciplineId, state: '待开始' as const, deadline: '', deliverable: '', version: 'V1', plannedDays: 0, updatedAt: now() }),
      projectId, stageId, sourceWorkPackageId: packageId, baselineVersionId: plan.id,
      parentTaskId: parentId, title: input.title.trim(), description: input.description.trim(),
      disciplineId: node.disciplineId!, objectRef: input.objectRef.trim(), deliverable: input.deliverable.trim(),
      priority: input.priority, plannedStart: input.plannedStart, plannedEnd: input.plannedEnd,
      deadline: input.plannedEnd ? `${input.plannedEnd}T18:00:00+08:00` : '',
      plannedDays: totalDays, estimatedDays: totalDays,
      dispatchState: hasChildren ? '编制中' : '编制中',
      arrangementRevision: (task?.arrangementRevision ?? 0) + 1, loadReviewId: undefined, updatedAt: now(),
    }
    if (task) {
      mockDatabase.assignments = mockDatabase.assignments.filter((item) => item.taskId !== task!.id)
      Object.assign(task, next)
    } else {
      mockDatabase.tasks.push(next)
      task = next
    }
    mockDatabase.assignments.push(...assignments)
    if (parent && !taskId) {
      mockDatabase.assignments = mockDatabase.assignments.filter((item) => item.taskId !== parent!.id)
      parent.dispatchState = '编制中'
      parent.plannedDays = 0
      parent.estimatedDays = 0
      parent.arrangementRevision = (parent.arrangementRevision ?? 0) + 1
      parent.loadReviewId = undefined
    }
    invalidateOpenReviews()
    mockDatabase.resourceRevision += 1
    return structuredClone(task)
  },

  deleteDraftTask(projectId: string, stageId: string, packageId: string, taskId: string, actorId: string) {
    authorizePackage(projectId, stageId, packageId, actorId)
    const task = taskForPackage(taskId, packageId)
    if (task.dispatchState === '已派工' || task.state !== '待开始') throw new ServiceError('CONFLICT', '已派工或已开始的任务不可直接删除。')
    if (childrenOf(taskId).length) throw new ServiceError('CONFLICT', '请先删除全部子任务，再删除父任务。')
    mockDatabase.assignments = mockDatabase.assignments.filter((item) => item.taskId !== taskId)
    mockDatabase.tasks = mockDatabase.tasks.filter((item) => item.id !== taskId)
    invalidateOpenReviews()
    mockDatabase.resourceRevision += 1
  },

  submitForReview(projectId: string, stageId: string, packageId: string, actorId: string) {
    const { plan, node } = authorizePackage(projectId, stageId, packageId, actorId)
    const packageTasks = mockDatabase.tasks.filter((item) => item.projectId === projectId && item.stageId === stageId && item.sourceWorkPackageId === packageId)
    const candidates = packageTasks.filter((task) => task.dispatchState !== '已派工' && task.state === '待开始' && taskIsLeaf(task.id))
    if (!candidates.length) throw new ServiceError('VALIDATION', '当前工作包没有待核对的叶任务。')
    for (const task of candidates) validateLeafTask(task, node, plan)
    const snapshots = candidates.map(snapshotTask)
    if (snapshots.some((item) => item.assignments.some((assignment) => !assignment.plannedDays || assignment.plannedDays <= 0)))
      throw new ServiceError('VALIDATION', '每项岗位拟派工日必须大于零。')
    invalidateOnePackage(projectId, stageId, packageId)
    const review: WorkloadReview = {
      id: makeId('load-review'), projectId, stageId, workPackageId: packageId,
      baselineVersionId: plan.id, taskIds: candidates.map((item) => item.id),
      arrangementSnapshot: snapshots, resourceRevision: mockDatabase.resourceRevision,
      status: '待核对', evidence: [], coordinationNote: '', createdBy: actorId, createdAt: now(),
    }
    mockDatabase.workloadReviews.unshift(review)
    candidates.forEach((task) => { task.dispatchState = '待负荷核对'; task.loadReviewId = review.id })
    return structuredClone(review)
  },

  listReviews() {
    return structuredClone(mockDatabase.workloadReviews)
  },

  getReviewDetail(reviewId: string) {
    return detailFor(activeReview(reviewId))
  },

  reviewLoad(reviewId: string, actorId: string, conclusion: '需协调' | '可安排', evidence: WorkloadPersonEvidence[], coordinationNote: string) {
    const review = activeReview(reviewId)
    assertScopeOpen(review.projectId, review.stageId)
    if (!loadReviewers.has(actorId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有跨项目负荷核对权限。')
    if (!['待核对', '需协调'].includes(review.status)) throw new ServiceError('CONFLICT', '此安排已核对或已失效，请刷新列表。')
    checkReviewCurrent(review)
    const detail = detailFor(review)
    if (!coordinationNote.trim()) throw new ServiceError('VALIDATION', '请填写负荷核对意见或协调记录。')
    const people = new Set(detail.people.map((person) => person.personId))
    const evidenceByPerson = new Map(evidence.map((item) => [item.personId, item]))
    if (evidenceByPerson.size !== people.size || [...people].some((personId) => !evidenceByPerson.has(personId)))
      throw new ServiceError('VALIDATION', '必须逐人记录可用工日来源和核实结论。')
    if (conclusion === '可安排') {
      for (const person of detail.people) {
        const item = evidenceByPerson.get(person.personId)!
        if (item.availableDays === null || !Number.isFinite(item.availableDays) || item.availableDays <= 0 || !item.source.trim() || !isIsoDate(item.asOfDate) || !item.assignmentScopeComplete)
          throw new ServiceError('VALIDATION', `请补齐${person.personName}的可用工日、来源、数据日期及已核对任务范围。`)
        if (item.availableDays < person.proposedDays)
          throw new ServiceError('VALIDATION', `${person.personName}的可用工日小于本次明确拟派工日，请记录协调后重核。`)
      }
      const blockingConflict = blockingAssignmentConflict(review)
      if (blockingConflict)
        throw new ServiceError('CONFLICT', `${blockingConflict}，请先调整人员或投入日期，再重新提交核对。`)
      if (detail.commitments.some((item) => ['时间重叠', '截止日落入时间窗'].includes(item.windowRelation)) && !coordinationNote.trim())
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
  },

  dispatch(reviewId: string, actorId: string, expectedResourceRevision: number) {
    const review = activeReview(reviewId)
    const { plan, node } = authorizePackage(review.projectId, review.stageId, review.workPackageId, actorId)
    if (review.status !== '可安排') throw new ServiceError('CONFLICT', '只有生产管理核对为“可安排”的批次才能正式派工。')
    if (expectedResourceRevision !== review.resourceRevision || review.resourceRevision !== mockDatabase.resourceRevision) {
      markReviewStale(review)
      throw new ServiceError('CONFLICT', '人员资源版本已变化，不能按旧核对结果派工；请重新负荷核对。')
    }
    checkReviewCurrent(review)
    const currentPlan = currentPublished(review.projectId, review.stageId)
    if (plan.id !== currentPlan?.id || plan.id !== review.baselineVersionId)
      throw new ServiceError('CONFLICT', '批准基线已变化，不能按旧工作包正式派工。')
    const packageNode = planNodes(plan).find((item) => item.id === review.workPackageId)
    if (!packageNode) throw new ServiceError('NOT_FOUND', '当前批准工作包已不存在。')
    for (const task of review.taskIds.map((id) => taskForPackage(id, review.workPackageId))) {
      if (!taskIsLeaf(task.id)) throw new ServiceError('CONFLICT', '任务新增了子项，父任务不能派发；请重新整理任务树。')
      validateLeafTask(task, node ?? packageNode, plan)
    }
    const taskIds = new Set(review.taskIds)
    const selectedAssignments = review.taskIds.flatMap(assignmentsForTask)
    const colliding = selectedAssignments.some((candidate) => mockDatabase.assignments.some((existing) => {
      if (taskIds.has(existing.taskId) || existing.personId !== candidate.personId) return false
      const other = mockDatabase.tasks.find((item) => item.id === existing.taskId)
      if (!other || other.dispatchState !== '已派工' || other.state === '已完成' || other.state === '已终止') return false
      const start = existing.plannedStart ?? other.plannedStart
      const end = existing.plannedEnd ?? other.plannedEnd
      return Boolean(start && end && candidate.plannedStart && candidate.plannedEnd && start <= candidate.plannedEnd && end >= candidate.plannedStart)
    }))
    if (colliding) {
      markReviewStale(review)
      throw new ServiceError('CONFLICT', '人员安排与其他已派任务发生时间冲突，请返回负荷核对处理。')
    }
    const dispatchedAt = now()
    for (const task of review.taskIds.map((id) => taskForPackage(id, review.workPackageId))) {
      task.dispatchState = '已派工'
      task.state = '待开始'
      task.updatedAt = dispatchedAt
      for (const assignment of assignmentsForTask(task.id)) {
        assignment.confirmed = false
        if (assignment.isPrimary) mockDatabase.todos.unshift({
          id: makeId('task-confirmation'), businessId: task.id, assigneeId: assignment.personId,
          assignmentId: assignment.id, action: `确认任务安排：${task.title}`,
        })
      }
    }
    review.status = '已派工'
    mockDatabase.resourceRevision += 1
    invalidateOpenReviews(review.id)
    return structuredClone(review.taskIds.map((id) => taskForPackage(id, review.workPackageId)))
  },
}
