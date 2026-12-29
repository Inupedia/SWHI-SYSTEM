import { assertScopeOpen, mockDatabase, ServiceError, simulate } from '@/services/production'
import type {
  Role,
  Scenario,
  Task,
  TaskDraftArtifact,
  TaskReviewOpinion,
  TaskSubmission,
  TaskWorkflowEvent,
  WorkflowFile,
} from '@/types/domain'

const requiredRoles: Role[] = ['设计主办', '校核主办', '审查主办']
const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

export interface NewWorkflowFile {
  filename: string
  size: number
  changeNote: string
}

export interface TaskSubmissionInput {
  summary: string
  files: NewWorkflowFile[]
  draftArtifactIds: string[]
}

export interface TaskOpinionInput {
  severity: '一般' | '重要' | '重大'
  location: string
  content: string
}

function requireTask(taskId: string) {
  const task = mockDatabase.tasks.find((item) => item.id === taskId)
  if (!task) throw new ServiceError('NOT_FOUND', '任务不存在，请返回任务列表刷新。')
  const project = mockDatabase.projects.find((item) => item.id === task.projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === task.stageId && item.projectId === project?.id)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '任务所属项目或阶段不存在，或当前身份无访问范围。')
  return { task, project, stage }
}

function taskAssignments(taskId: string) {
  return mockDatabase.assignments.filter((item) => item.taskId === taskId)
}

function assignmentFor(taskId: string, actorId: string, role?: Role) {
  return taskAssignments(taskId).find((item) => item.personId === actorId && (!role || item.role === role))
}

function requireAssignment(taskId: string, actorId: string, role?: Role) {
  const { project, stage } = requireTask(taskId)
  assertScopeOpen(project.id, stage.id)
  const assignment = assignmentFor(taskId, actorId, role)
  if (!assignment) throw new ServiceError('FORBIDDEN', '当前演示身份没有该任务的有效岗位任命。')
  return assignment
}

function requirePrimary(taskId: string, actorId: string, role: Role) {
  const assignment = requireAssignment(taskId, actorId, role)
  if (!assignment.isPrimary) throw new ServiceError('FORBIDDEN', '只有该岗位主办可以提交正式结论。协作人可保存草稿供主办确认。')
  return assignment
}

function appendEvent(taskId: string, actorId: string, action: string, detail: string) {
  const event: TaskWorkflowEvent = { id: makeId('task-event'), taskId, actorId, action, detail, createdAt: now() }
  mockDatabase.taskWorkflowEvents.unshift(event)
  return event
}

function clearWorkflowTodos(taskId: string) {
  mockDatabase.todos = mockDatabase.todos.filter((todo) => todo.businessId !== taskId)
}

function addTodo(task: Task, role: Role, action: string) {
  const assignment = taskAssignments(task.id).find((item) => item.role === role && item.isPrimary)
  if (!assignment) return
  mockDatabase.todos.unshift({
    id: makeId('workflow-todo'), businessId: task.id, assigneeId: assignment.personId,
    assignmentId: assignment.id, action,
  })
}

function assertAllPrimariesConfirmed(taskId: string) {
  const assignments = taskAssignments(taskId)
  const missing = requiredRoles.filter((role) => !assignments.some((item) => item.role === role && item.isPrimary && item.confirmed))
  if (missing.length) throw new ServiceError('VALIDATION', `任务仍有主办未确认：${missing.join('、')}。`)
}

function nextSubmissionVersion(taskId: string) {
  const revisions = mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId)
  return { revisionNo: revisions.length + 1, versionNo: `V${revisions.length + 1}.0` }
}

function selectedDraftFiles(taskId: string, actorId: string, draftIds: string[], versionNo: string): WorkflowFile[] {
  const uniqueIds = [...new Set(draftIds)]
  return uniqueIds.map((id) => {
    const artifact = mockDatabase.taskDraftArtifacts.find((item) => item.id === id && item.taskId === taskId)
    if (!artifact) throw new ServiceError('NOT_FOUND', '所选协作草稿已不存在，请刷新后重新选择。')
    const canSee = artifact.ownerId === actorId || taskAssignments(taskId).some((assignment) => assignment.personId === actorId && assignment.isPrimary)
    if (!canSee) throw new ServiceError('FORBIDDEN', '当前演示身份不能引用该协作草稿。')
    return {
      id: makeId('workflow-file'), filename: artifact.filename, versionNo, size: artifact.size,
      uploadedBy: artifact.ownerId, uploadedAt: artifact.createdAt,
      changeNote: artifact.note || '协作草稿纳入正式提交',
    }
  })
}

function makeFiles(taskId: string, actorId: string, input: TaskSubmissionInput, versionNo: string) {
  const ownFiles = input.files.map((item) => {
    if (!item.filename.trim() || item.size < 0) throw new ServiceError('VALIDATION', '成果文件名称或大小无效。')
    return {
      id: makeId('workflow-file'), filename: item.filename.trim(), versionNo, size: item.size,
      uploadedBy: actorId, uploadedAt: now(), changeNote: item.changeNote.trim(),
    } satisfies WorkflowFile
  })
  return [...selectedDraftFiles(taskId, actorId, input.draftArtifactIds, versionNo), ...ownFiles]
}

function setState(task: Task, state: Task['state']) {
  task.state = state
  task.updatedAt = now()
}

export const taskWorkflowService = {
  snapshot() {
    return {
      tasks: structuredClone(mockDatabase.tasks),
      assignments: structuredClone(mockDatabase.assignments),
      todos: structuredClone(mockDatabase.todos),
      drafts: structuredClone(mockDatabase.taskDraftArtifacts),
      submissions: structuredClone(mockDatabase.taskSubmissions),
      opinions: structuredClone(mockDatabase.taskReviewOpinions),
      events: structuredClone(mockDatabase.taskWorkflowEvents),
    }
  },

  async listAll(scenario: Scenario) {
    await simulate(scenario)
    if (scenario === 'empty') return {
      tasks: [], assignments: [], todos: [], drafts: [], submissions: [], opinions: [], events: [],
    }
    return this.snapshot()
  },

  confirmAssignment(taskId: string, actorId: string) {
    const { task, project, stage } = requireTask(taskId)
    assertScopeOpen(project.id, stage.id)
    if (task.dispatchState !== '已派工' || task.state !== '待开始') throw new ServiceError('CONFLICT', '只有已派工且待开始的任务可以确认。')
    const assignment = requireAssignment(taskId, actorId)
    if (assignment.confirmed) return structuredClone(assignment)
    assignment.confirmed = true
    mockDatabase.todos = mockDatabase.todos.filter((todo) => !(todo.businessId === taskId && todo.assignmentId === assignment.id))
    appendEvent(taskId, actorId, '确认任务', `${assignment.role}已确认任务安排。`)
    const unconfirmed = taskAssignments(taskId).filter((item) => item.isPrimary && !item.confirmed)
    if (unconfirmed.length) {
      unconfirmed.forEach((item) => mockDatabase.todos.unshift({
        id: makeId('task-confirmation'), businessId: taskId, assigneeId: item.personId,
        assignmentId: item.id, action: `确认任务安排：${task.title}`,
      }))
    } else {
      clearWorkflowTodos(taskId)
      addTodo(task, '设计主办', `开始设计：${task.title}`)
    }
    return structuredClone(assignment)
  },

  startDesign(taskId: string, actorId: string) {
    const { task } = requireTask(taskId)
    requirePrimary(taskId, actorId, '设计主办')
    if (task.dispatchState !== '已派工' || task.state !== '待开始') throw new ServiceError('CONFLICT', '当前任务不在可开始的设计环节。')
    assertAllPrimariesConfirmed(taskId)
    setState(task, '设计中')
    task.actualStart ??= now()
    clearWorkflowTodos(taskId)
    appendEvent(taskId, actorId, '开始设计', '所有主办已确认，任务进入设计中。')
    return structuredClone(task)
  },

  addDraft(taskId: string, actorId: string, file: NewWorkflowFile) {
    const { task } = requireTask(taskId)
    requireAssignment(taskId, actorId, '设计主办')
    if (!['设计中', '校核修改中', '审查修改中'].includes(task.state)) throw new ServiceError('CONFLICT', '当前任务环节不接受设计成果草稿。')
    if (!file.filename.trim() || file.size < 0) throw new ServiceError('VALIDATION', '请提供有效的文件名称和大小。')
    const artifact: TaskDraftArtifact = {
      id: makeId('draft-artifact'), taskId, ownerId: actorId, filename: file.filename.trim(),
      size: file.size, note: file.changeNote.trim(), createdAt: now(),
    }
    mockDatabase.taskDraftArtifacts.unshift(artifact)
    appendEvent(taskId, actorId, '保存成果草稿', `${artifact.filename}，仅供主办确认，不构成正式提交。`)
    return structuredClone(artifact)
  },

  submitDesign(taskId: string, actorId: string, input: TaskSubmissionInput) {
    const { task } = requireTask(taskId)
    requirePrimary(taskId, actorId, '设计主办')
    const purpose: TaskSubmission['purpose'] = task.activeChangeId && task.state === '设计中'
      ? '变更提交'
      : task.state === '设计中' ? '首次提交'
        : task.state === '校核修改中' ? '校核整改'
          : task.state === '审查修改中' ? '审查整改'
            : (() => { throw new ServiceError('CONFLICT', '当前环节不能提交设计成果。') })()
    if (!input.summary.trim()) throw new ServiceError('VALIDATION', '请填写本次成果说明。')
    const outstanding = mockDatabase.taskReviewOpinions.filter((item) => item.taskId === taskId && item.status === '待整改')
    if (purpose !== '首次提交' && outstanding.some((item) => !item.response.trim())) throw new ServiceError('VALIDATION', '请逐条填写所有待整改意见的处理说明后再提交。')
    const { revisionNo, versionNo } = nextSubmissionVersion(taskId)
    const files = makeFiles(taskId, actorId, input, versionNo)
    if (!files.length) throw new ServiceError('VALIDATION', '正式提交至少需要一个成果文件。')
    const submission: TaskSubmission = {
      id: makeId('submission'), taskId, revisionNo, versionNo, purpose, submitterId: actorId,
      submittedAt: now(), summary: input.summary.trim(), files,
      sourceChangeId: task.activeChangeId,
    }
    mockDatabase.taskSubmissions.unshift(submission)
    outstanding.forEach((item) => {
      item.status = '已回复待审查'
      item.responseSubmissionId = submission.id
    })
    task.version = versionNo
    const goesToCheck = purpose === '首次提交' || purpose === '变更提交'
    setState(task, goesToCheck ? '待校核' : '待审查')
    clearWorkflowTodos(taskId)
    addTodo(task, goesToCheck ? '校核主办' : '审查主办', `${goesToCheck ? '办理校核' : '办理审查'}：${task.title}`)
    appendEvent(taskId, actorId, '正式提交成果', `${versionNo} · ${purpose} · ${files.map((file) => file.filename).join('、')}`)
    return structuredClone(submission)
  },

  startReview(taskId: string, actorId: string, role: '校核主办' | '审查主办') {
    const { task } = requireTask(taskId)
    requirePrimary(taskId, actorId, role)
    const expectedState = role === '校核主办' ? '待校核' : '待审查'
    const nextState = role === '校核主办' ? '校核中' : '审查中'
    if (task.state !== expectedState) throw new ServiceError('CONFLICT', `${role}只能从“${expectedState}”开始办理。`)
    const latest = mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId).sort((a, b) => b.revisionNo - a.revisionNo)[0]
    if (!latest) throw new ServiceError('VALIDATION', '缺少有效成果提交，不能开始校审。')
    setState(task, nextState)
    clearWorkflowTodos(taskId)
    appendEvent(taskId, actorId, role === '校核主办' ? '开始校核' : '开始审查', `开始核验成果版本 ${latest.versionNo}。`)
    return structuredClone(task)
  },

  saveOpinionDraft(taskId: string, actorId: string, role: '校核主办' | '审查主办', input: TaskOpinionInput) {
    const { task } = requireTask(taskId)
    requireAssignment(taskId, actorId, role)
    const expected = role === '校核主办' ? '校核中' : '审查中'
    if (task.state !== expected) throw new ServiceError('CONFLICT', `${role}意见只能在${expected}环节保存。`)
    const latest = mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId).sort((a, b) => b.revisionNo - a.revisionNo)[0]
    if (!latest) throw new ServiceError('VALIDATION', '缺少当前成果提交批次。')
    if (!input.content.trim()) throw new ServiceError('VALIDATION', '意见内容不能为空。')
    const opinion: TaskReviewOpinion = {
      id: makeId('review-opinion'), taskId, submissionId: latest.id, round: latest.revisionNo,
      reviewerId: actorId, reviewerRole: role, severity: input.severity,
      location: input.location.trim(), content: input.content.trim(), status: '草稿', response: '', createdAt: now(),
    }
    mockDatabase.taskReviewOpinions.unshift(opinion)
    appendEvent(taskId, actorId, '保存校审意见草稿', `${role} · ${input.content.trim()}`)
    return structuredClone(opinion)
  },

  finishCheck(taskId: string, actorId: string, conclusion: '无意见' | '有意见') {
    const { task } = requireTask(taskId)
    requirePrimary(taskId, actorId, '校核主办')
    if (task.state !== '校核中') throw new ServiceError('CONFLICT', '当前任务不在校核中。')
    const latest = mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId).sort((a, b) => b.revisionNo - a.revisionNo)[0]
    if (!latest) throw new ServiceError('VALIDATION', '缺少当前成果提交批次。')
    const drafts = mockDatabase.taskReviewOpinions.filter((item) => item.taskId === taskId && item.submissionId === latest.id && item.reviewerRole === '校核主办' && item.status === '草稿')
    if (conclusion === '有意见' && drafts.length === 0) throw new ServiceError('VALIDATION', '请先保存至少一条具体校核意见。')
    if (conclusion === '无意见' && drafts.length > 0) throw new ServiceError('VALIDATION', '已有校核意见草稿；请确认意见后完成校核。')
    drafts.forEach((item) => { item.status = '待整改' })
    if (conclusion === '有意见') {
      setState(task, '校核修改中')
      clearWorkflowTodos(taskId)
      addTodo(task, '设计主办', `回复校核意见：${task.title}`)
    } else {
      setState(task, '待审查')
      clearWorkflowTodos(taskId)
      addTodo(task, '审查主办', `开始审查：${task.title}`)
    }
    appendEvent(taskId, actorId, '完成校核', conclusion === '有意见' ? `${drafts.length} 条意见，设计整改后直接送审查。` : '无校核意见，直接送审查。')
    return structuredClone(task)
  },

  respondToOpinion(opinionId: string, actorId: string, response: string) {
    const opinion = mockDatabase.taskReviewOpinions.find((item) => item.id === opinionId)
    if (!opinion) throw new ServiceError('NOT_FOUND', '校审意见不存在。')
    const { task } = requireTask(opinion.taskId)
    requirePrimary(task.id, actorId, '设计主办')
    if (!['校核修改中', '审查修改中'].includes(task.state) || opinion.status !== '待整改') throw new ServiceError('CONFLICT', '当前意见不在设计整改环节。')
    if (!response.trim()) throw new ServiceError('VALIDATION', '请填写逐条处理说明。')
    opinion.response = response.trim()
    appendEvent(task.id, actorId, '回复校审意见', `已填写意见“${opinion.content.slice(0, 40)}”的处理说明。`)
    return structuredClone(opinion)
  },

  finishReview(taskId: string, actorId: string, conclusion: '通过' | '退回') {
    const { task } = requireTask(taskId)
    requirePrimary(taskId, actorId, '审查主办')
    if (task.state !== '审查中') throw new ServiceError('CONFLICT', '当前任务不在审查中。')
    const latest = mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId).sort((a, b) => b.revisionNo - a.revisionNo)[0]
    if (!latest) throw new ServiceError('VALIDATION', '缺少当前成果提交批次。')
    const comments = mockDatabase.taskReviewOpinions.filter((item) => item.taskId === taskId && item.status !== '草稿')
    if (comments.some((item) => !item.response.trim() && item.status !== '待整改')) throw new ServiceError('VALIDATION', '仍有意见缺少设计人处理说明，不能形成审查结论。')
    const drafts = mockDatabase.taskReviewOpinions.filter((item) => item.taskId === taskId && item.submissionId === latest.id && item.reviewerRole === '审查主办' && item.status === '草稿')
    if (conclusion === '退回') {
      if (!drafts.length) throw new ServiceError('VALIDATION', '审查退回至少要有一条具体意见及原因。')
      drafts.forEach((item) => { item.status = '待整改' })
      setState(task, '审查修改中')
      clearWorkflowTodos(taskId)
      addTodo(task, '设计主办', `回复审查意见：${task.title}`)
      appendEvent(taskId, actorId, '审查退回', `${drafts.length} 条审查意见，设计修改后回原审查岗复审。`)
      return structuredClone(task)
    }
    if (drafts.length) throw new ServiceError('VALIDATION', '存在未处理的审查意见草稿，不能直接通过。')
    const unresolved = comments.filter((item) => item.status !== '已核验' && !item.response.trim())
    if (unresolved.length) throw new ServiceError('VALIDATION', '所有必须处理的校审意见都要有回复后才能通过。')
    comments.forEach((item) => {
      item.status = '已核验'
      item.verifiedBy = actorId
      item.verifiedAt = now()
    })
    setState(task, '已完成')
    task.actualEnd = now()
    clearWorkflowTodos(taskId)
    appendEvent(taskId, actorId, '审查通过', `成果版本 ${latest.versionNo} 质量通过；签署和交付另行办理。`)
    if (task.activeChangeId) {
      const change = mockDatabase.designChanges.find((item) => item.id === task.activeChangeId)
      if (change) {
        change.status = '已通过校审'
        change.reviewSubmissionId = latest.id
        change.updatedAt = now()
        const issue = mockDatabase.fieldIssues.find((item) => item.id === change.issueId)
        if (issue) issue.status = '待现场确认'
      }
    }
    mockDatabase.todos.unshift({
      id: makeId('delivery-todo'), businessId: task.id, assigneeId: 'person-sun',
      assignmentId: undefined, action: `成果签署与交付待办：${task.title}`,
      routeTo: `/projects/${task.projectId}/stages/${task.stageId}/closeout?tab=delivery&task=${task.id}`,
      projectId: task.projectId, stageId: task.stageId, dueDate: task.deadline.slice(0, 10),
    })
    return structuredClone(task)
  },

  listTaskOpinions(taskId: string) {
    requireTask(taskId)
    return structuredClone(mockDatabase.taskReviewOpinions.filter((item) => item.taskId === taskId).sort((a, b) => a.createdAt.localeCompare(b.createdAt)))
  },

  listTaskSubmissions(taskId: string) {
    requireTask(taskId)
    return structuredClone(mockDatabase.taskSubmissions.filter((item) => item.taskId === taskId).sort((a, b) => b.revisionNo - a.revisionNo))
  },
}
