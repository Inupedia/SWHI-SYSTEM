import { assertScopeOpen, mockDatabase, ServiceError } from '@/services/production'
import type {
  CostOwnershipReview,
  ImprovementAction,
  RevenueAllocation,
  RevenueBasis,
  RevenueResult,
  Scenario,
  WorkflowFile,
} from '@/types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function requireStage(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  assertScopeOpen(projectId, stageId)
  return { project, stage }
}

function requireBasis(basisId: string) {
  const basis = mockDatabase.revenueBases.find((item) => item.id === basisId)
  if (!basis) throw new ServiceError('NOT_FOUND', '没有找到这条生产依据。')
  requireStage(basis.projectId, basis.stageId)
  return basis
}

function requireActiveRevenueResult(resultId: string) {
  const result = mockDatabase.revenueResults.find((item) => item.id === resultId)
  if (!result) throw new ServiceError('NOT_FOUND', '没有找到这条已确认的经营结果。')
  assertScopeOpen(result.projectId, result.stageId)
  if (result.supersededByResultId) throw new ServiceError('CONFLICT', '已被更正替代的经营结果不能继续办理分配。')
  return result
}

function requireRole(actorId: string, department: string) {
  const person = mockDatabase.people.find((item) => item.id === actorId)
  if (!person || person.department !== department) throw new ServiceError('FORBIDDEN', `仅${department}授权岗位可办理此操作。`)
  return person
}

function isProjectLead(actorId: string, projectId: string) {
  return mockDatabase.projects.some((item) => item.id === projectId && item.leadId === actorId)
}

function isProfessionalLead(actorId: string, projectId: string, stageId: string, disciplineId: string) {
  return mockDatabase.teamAppointments.some((item) => item.projectId === projectId && item.stageId === stageId && item.disciplineId === disciplineId && item.personId === actorId && item.role === '专业负责人' && item.active)
}

function requireProjectManager(actorId: string, projectId: string) {
  if (!isProjectLead(actorId, projectId)) throw new ServiceError('FORBIDDEN', '仅项目设总可核对项目经营归属。')
}

function requireProfessionalLead(actorId: string, basis: Pick<RevenueBasis, 'projectId' | 'stageId' | 'disciplineId'>) {
  if (!isProfessionalLead(actorId, basis.projectId, basis.stageId, basis.disciplineId)) throw new ServiceError('FORBIDDEN', '仅本项目本阶段的专业负责人可提交该专业的生产依据。')
}

function asEvidence(actorId: string, filenames: string[]): WorkflowFile[] {
  return filenames.map((filename) => ({
    id: makeId('evidence'), filename: filename.trim(), versionNo: '引用', size: 0,
    uploadedBy: actorId, uploadedAt: now(), changeNote: 'Mock 证据引用；正式文件存储待接入。',
  }))
}

function addTodo(businessId: string, assigneeId: string, action: string, routeTo: string, projectId: string, stageId: string, assignmentId = `${businessId}-${assigneeId}`) {
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== businessId || item.assignmentId !== assignmentId)
  mockDatabase.todos.unshift({ id: makeId('commercial-todo'), businessId, assigneeId, assignmentId, action, routeTo, projectId, stageId })
}

function clearTodos(businessId: string) {
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== businessId)
}

export interface RevenueBasisInput {
  projectId: string
  stageId: string
  disciplineId: string
  period: string
  kind: RevenueBasis['kind']
  taskId?: string
  quantity: number
  unit: string
  basisNote: string
  evidenceNames: string[]
}

export interface RevenueResultInput {
  sourceResultId: string
  sourceMode: RevenueResult['sourceMode']
  amountYuan: number
  evidenceNames: string[]
  supersedesResultId?: string
  correctionReason?: string
}

export interface CostReviewInput {
  projectId: string
  stageId: string
  period: string
  costItems: CostOwnershipReview['costItems']
  ownershipNote: string
}

export const commercialService = {
  snapshot() {
    return {
      bases: structuredClone(mockDatabase.revenueBases),
      results: structuredClone(mockDatabase.revenueResults),
      allocations: structuredClone(mockDatabase.revenueAllocations),
      costReviews: structuredClone(mockDatabase.costOwnershipReviews),
      actions: structuredClone(mockDatabase.improvementActions),
      todos: structuredClone(mockDatabase.todos),
    }
  },

  async listAll(scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '经营与外协数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'empty') return { bases: [], results: [], allocations: [], costReviews: [], actions: [], todos: [] }
    return this.snapshot()
  },

  saveBasisDraft(actorId: string, input: RevenueBasisInput, basisId?: string) {
    const { stage } = requireStage(input.projectId, input.stageId)
    if (!isProfessionalLead(actorId, input.projectId, input.stageId, input.disciplineId)) throw new ServiceError('FORBIDDEN', '仅对应专业负责人可维护生产依据草稿。')
    if (input.taskId) {
      const task = mockDatabase.tasks.find((item) => item.id === input.taskId && item.stageId === stage.id && item.disciplineId === input.disciplineId)
      if (!task) throw new ServiceError('VALIDATION', '关联任务必须属于所选阶段与专业。')
    }
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period) || !Number.isFinite(input.quantity) || input.quantity <= 0 || !input.unit.trim() || !input.basisNote.trim()) {
      throw new ServiceError('VALIDATION', '请填写有效的核算周期、正数工作量、单位和生产依据。')
    }
    const existing = basisId ? mockDatabase.revenueBases.find((item) => item.id === basisId) : undefined
    if (basisId && (!existing || existing.status !== '草稿' && existing.status !== '退回补充' || existing.submittedBy !== actorId)) throw new ServiceError('CONFLICT', '仅原提交人可修改草稿或退回补充的依据。')
    const timestamp = now()
    const basis: RevenueBasis = existing ?? {
      id: makeId('revenue-basis'), projectId: input.projectId, stageId: input.stageId, disciplineId: input.disciplineId,
      period: input.period, kind: input.kind, quantity: input.quantity, unit: input.unit.trim(), basisNote: input.basisNote.trim(),
      evidence: [], submittedBy: actorId, status: '草稿', reviewNote: '', createdAt: timestamp, updatedAt: timestamp,
    }
    Object.assign(basis, { ...input, unit: input.unit.trim(), basisNote: input.basisNote.trim(), evidence: asEvidence(actorId, input.evidenceNames.filter(Boolean)), updatedAt: timestamp })
    if (!existing) mockDatabase.revenueBases.unshift(basis)
    return structuredClone(basis)
  },

  submitBasis(basisId: string, actorId: string) {
    const basis = requireBasis(basisId)
    requireProfessionalLead(actorId, basis)
    if (basis.submittedBy !== actorId || !['草稿', '退回补充'].includes(basis.status)) throw new ServiceError('CONFLICT', '当前生产依据不可由此人提交。')
    if (!basis.evidence.length) throw new ServiceError('VALIDATION', '至少添加一条可追溯的生产依据或交付证据引用。')
    basis.status = '待经营核对'; basis.reviewNote = ''; basis.updatedAt = now()
    addTodo(basis.id, 'person-sun', `核对生产依据：${basis.period} · ${basis.unit}`, `/projects/${basis.projectId}/stages/${basis.stageId}/commercial?basis=${basis.id}`, basis.projectId, basis.stageId)
    return structuredClone(basis)
  },

  reviewBasis(basisId: string, actorId: string, conclusion: '通过' | '退回', note: string) {
    requireRole(actorId, '经营合同部')
    const basis = requireBasis(basisId)
    if (basis.status !== '待经营核对') throw new ServiceError('CONFLICT', '该依据当前不在经营核对环节。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写经营核对意见。')
    basis.reviewNote = note.trim(); basis.status = conclusion === '通过' ? '待正式确认' : '退回补充'; basis.updatedAt = now()
    clearTodos(basis.id)
    if (conclusion === '通过') addTodo(basis.id, 'person-gao', `确认经营结果：${basis.period}`, `/projects/${basis.projectId}/stages/${basis.stageId}/commercial?basis=${basis.id}`, basis.projectId, basis.stageId)
    else addTodo(basis.id, basis.submittedBy, `补充生产依据：${basis.period}`, `/projects/${basis.projectId}/stages/${basis.stageId}/commercial?basis=${basis.id}`, basis.projectId, basis.stageId)
    return structuredClone(basis)
  },

  confirmResult(basisId: string, actorId: string, input: RevenueResultInput) {
    requireRole(actorId, '财务部')
    const basis = requireBasis(basisId)
    const correctionSource = input.supersedesResultId ? mockDatabase.revenueResults.find((item) => item.id === input.supersedesResultId) : undefined
    if (input.supersedesResultId) {
      if (basis.status !== '已确认' || !correctionSource || correctionSource.basisId !== basis.id || correctionSource.supersededByResultId || !input.correctionReason?.trim()) throw new ServiceError('CONFLICT', '只有当前有效的正式结果可按外部冲销依据更正，且必须记录原因。')
    } else {
      if (basis.status !== '待正式确认') throw new ServiceError('CONFLICT', '经营依据尚未核对通过，不能登记正式结果。')
      if (mockDatabase.revenueResults.some((item) => item.basisId === basis.id && !item.supersededByResultId)) throw new ServiceError('CONFLICT', '该依据已有正式结果；新增金额必须按来源版本更正。')
    }
    if (!input.sourceResultId.trim() || !Number.isFinite(input.amountYuan) || input.amountYuan < 0 || !input.evidenceNames.some((name) => name.trim())) {
      throw new ServiceError('VALIDATION', '请填写权威结果编号、非负人民币金额和确认凭据。')
    }
    const result: RevenueResult = {
      id: makeId('revenue-result'), basisId: basis.id, projectId: basis.projectId, stageId: basis.stageId, period: basis.period,
      sourceResultId: input.sourceResultId.trim(), sourceMode: input.sourceMode, amountYuan: input.amountYuan, currency: 'CNY',
      confirmedBy: actorId, confirmedAt: now(), evidence: asEvidence(actorId, input.evidenceNames.filter(Boolean)),
      supersedesResultId: correctionSource?.id, correctionReason: input.correctionReason?.trim(),
    }
    mockDatabase.revenueResults.unshift(result)
    if (correctionSource) correctionSource.supersededByResultId = result.id
    basis.status = '已确认'; basis.updatedAt = result.confirmedAt
    clearTodos(basis.id)
    return structuredClone(result)
  },

  saveAllocation(actorId: string, revenueResultId: string, rows: RevenueAllocation['rows'], note: string, allocationId?: string) {
    const result = requireActiveRevenueResult(revenueResultId)
    requireProjectManager(actorId, result.projectId)
    const existing = allocationId ? mockDatabase.revenueAllocations.find((item) => item.id === allocationId) : undefined
    if (allocationId && (!existing || existing.revenueResultId !== result.id || !['草稿', '有争议'].includes(existing.status))) throw new ServiceError('CONFLICT', '当前分配记录不可编辑。')
    if (!rows.length || rows.some((row) => row.amountYuan < 0 || !Number.isFinite(row.amountYuan) || !row.note.trim() || !mockDatabase.disciplines.some((discipline) => discipline.id === row.disciplineId) || !mockDatabase.people.some((person) => person.id === row.personId))) {
      throw new ServiceError('VALIDATION', '每条分配都需指定有效专业、人员、非负金额和依据。')
    }
    const sum = rows.reduce((total, row) => total + row.amountYuan, 0)
    if (Math.round(sum * 100) !== Math.round(result.amountYuan * 100)) throw new ServiceError('VALIDATION', '人工分配合计必须等于已确认产值金额。')
    const timestamp = now()
    const allocation: RevenueAllocation = existing ?? { id: makeId('revenue-allocation'), revenueResultId, rows: [], reviewedDisciplineIds: [], status: '草稿', note: '', createdBy: actorId, updatedAt: timestamp }
    Object.assign(allocation, { rows: structuredClone(rows), reviewedDisciplineIds: [], status: '草稿', note: note.trim(), updatedAt: timestamp })
    if (!existing) mockDatabase.revenueAllocations.unshift(allocation)
    return structuredClone(allocation)
  },

  submitAllocation(allocationId: string, actorId: string) {
    const allocation = mockDatabase.revenueAllocations.find((item) => item.id === allocationId)
    if (!allocation) throw new ServiceError('NOT_FOUND', '没有找到分配记录。')
    const result = requireActiveRevenueResult(allocation.revenueResultId)
    requireProjectManager(actorId, result.projectId)
    if (!['草稿', '有争议'].includes(allocation.status)) throw new ServiceError('CONFLICT', '分配记录当前不可提交核对。')
    const disciplineIds = [...new Set(allocation.rows.map((row) => row.disciplineId))]
    const leads = disciplineIds.map((disciplineId) => ({ disciplineId, appointment: mockDatabase.teamAppointments.find((item) => item.projectId === result.projectId && item.stageId === result.stageId && item.disciplineId === disciplineId && item.role === '专业负责人' && item.active) }))
    if (leads.some((item) => !item.appointment)) throw new ServiceError('CONFLICT', '分配涉及的专业未配置有效专业负责人，不能提交核对。')
    mockDatabase.todos = mockDatabase.todos.filter((item) => !(
      item.businessId === allocation.id &&
      item.assignmentId === `${allocation.id}-${allocation.createdBy}` &&
      item.action === '修订有争议的产值分配'
    ))
    allocation.reviewedDisciplineIds = []
    allocation.status = '待专业核对'; allocation.updatedAt = now()
    leads.forEach(({ disciplineId, appointment }) => addTodo(allocation.id, appointment!.personId, `核对${mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? ''}专业产值分配`, `/projects/${result.projectId}/stages/${result.stageId}/commercial?allocation=${allocation.id}`, result.projectId, result.stageId, `${allocation.id}-${disciplineId}`))
    return structuredClone(allocation)
  },

  reviewAllocation(allocationId: string, actorId: string, conclusion: '通过' | '有争议', note: string) {
    const allocation = mockDatabase.revenueAllocations.find((item) => item.id === allocationId)
    if (!allocation) throw new ServiceError('NOT_FOUND', '没有找到分配记录。')
    const result = requireActiveRevenueResult(allocation.revenueResultId)
    const actorDiscipline = allocation.rows.find((row) => isProfessionalLead(actorId, result.projectId, result.stageId, row.disciplineId) && !allocation.reviewedDisciplineIds.includes(row.disciplineId))?.disciplineId
    if (allocation.status !== '待专业核对' || !actorDiscipline || allocation.reviewedDisciplineIds.includes(actorDiscipline)) throw new ServiceError('FORBIDDEN', '仅尚未核对的分配专业负责人可处理该方案。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写分配核对意见。')
    if (conclusion === '有争议') {
      allocation.status = '有争议'
    } else {
      allocation.reviewedDisciplineIds = [...allocation.reviewedDisciplineIds, actorDiscipline]
      const pending = [...new Set(allocation.rows.map((row) => row.disciplineId))].filter((disciplineId) => !allocation.reviewedDisciplineIds.includes(disciplineId))
      allocation.status = pending.length ? '待专业核对' : '待经营确认'
    }
    allocation.note = `${allocation.note}${allocation.note ? '；' : ''}${mockDatabase.disciplines.find((item) => item.id === actorDiscipline)?.name ?? ''}：${note.trim()}`; allocation.updatedAt = now()
    clearTodos(allocation.id)
    if (allocation.status === '待经营确认') addTodo(allocation.id, 'person-sun', '确认产值分配', `/projects/${result.projectId}/stages/${result.stageId}/commercial?allocation=${allocation.id}`, result.projectId, result.stageId)
    else if (allocation.status === '有争议') addTodo(allocation.id, allocation.createdBy, '修订有争议的产值分配', `/projects/${result.projectId}/stages/${result.stageId}/commercial?allocation=${allocation.id}`, result.projectId, result.stageId)
    else [...new Set(allocation.rows.map((row) => row.disciplineId))].filter((disciplineId) => !allocation.reviewedDisciplineIds.includes(disciplineId)).forEach((disciplineId) => {
      const appointment = mockDatabase.teamAppointments.find((item) => item.projectId === result.projectId && item.stageId === result.stageId && item.disciplineId === disciplineId && item.role === '专业负责人' && item.active)
      if (appointment) addTodo(allocation.id, appointment.personId, `核对${mockDatabase.disciplines.find((item) => item.id === disciplineId)?.name ?? ''}专业产值分配`, `/projects/${result.projectId}/stages/${result.stageId}/commercial?allocation=${allocation.id}`, result.projectId, result.stageId, `${allocation.id}-${disciplineId}`)
    })
    return structuredClone(allocation)
  },

  confirmAllocation(allocationId: string, actorId: string, note: string) {
    requireRole(actorId, '经营合同部')
    const allocation = mockDatabase.revenueAllocations.find((item) => item.id === allocationId)
    if (!allocation || allocation.status !== '待经营确认') throw new ServiceError('CONFLICT', '分配记录尚未通过专业核对。')
    requireActiveRevenueResult(allocation.revenueResultId)
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写经营确认依据。')
    allocation.status = '已确认'; allocation.note = note.trim(); allocation.updatedAt = now(); clearTodos(allocation.id)
    return structuredClone(allocation)
  },

  createCostReview(actorId: string, input: CostReviewInput) {
    requireRole(actorId, '财务部')
    requireStage(input.projectId, input.stageId)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period) || !input.costItems.length || input.costItems.some((item) => !item.sourceResultId.trim() || !item.name.trim() || !item.source.trim() || !Number.isFinite(item.amountYuan) || item.amountYuan < 0)) {
      throw new ServiceError('VALIDATION', '正式成本需包含周期、来源编号、摘要、来源名称和非负人民币金额。')
    }
    const review: CostOwnershipReview = {
      id: makeId('cost-review'), projectId: input.projectId, stageId: input.stageId, period: input.period,
      costItems: structuredClone(input.costItems), ownershipNote: input.ownershipNote.trim(), status: '待设总核对', leadNote: '',
      createdAt: now(), updatedAt: now(),
    }
    mockDatabase.costOwnershipReviews.unshift(review)
    addTodo(review.id, mockDatabase.projects.find((item) => item.id === input.projectId)!.leadId, '核对成本业务归属', `/projects/${input.projectId}/stages/${input.stageId}/commercial?cost=${review.id}`, input.projectId, input.stageId)
    return structuredClone(review)
  },

  reviewCostOwnership(reviewId: string, actorId: string, conclusion: '通过' | '退回', note: string) {
    const review = mockDatabase.costOwnershipReviews.find((item) => item.id === reviewId)
    if (!review) throw new ServiceError('NOT_FOUND', '没有找到成本归属核对单。')
    requireProjectManager(actorId, review.projectId)
    if (review.status !== '待设总核对') throw new ServiceError('CONFLICT', '该成本当前不在设总核对环节。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请说明成本归属是否准确及退回原因。')
    review.leadNote = note.trim(); review.status = conclusion === '通过' ? '待财务核实' : '退回核实'; review.updatedAt = now()
    clearTodos(review.id)
    if (conclusion === '通过') addTodo(review.id, 'person-gao', '核实成本归属并确认', `/projects/${review.projectId}/stages/${review.stageId}/commercial?cost=${review.id}`, review.projectId, review.stageId)
    else addTodo(review.id, 'person-gao', '核实成本归属依据', `/projects/${review.projectId}/stages/${review.stageId}/commercial?cost=${review.id}`, review.projectId, review.stageId)
    return structuredClone(review)
  },

  confirmCost(reviewId: string, actorId: string, note: string) {
    requireRole(actorId, '财务部')
    const review = mockDatabase.costOwnershipReviews.find((item) => item.id === reviewId)
    if (!review || review.status !== '待财务核实') throw new ServiceError('CONFLICT', '设总尚未完成成本归属核对。')
    if (!note.trim()) throw new ServiceError('VALIDATION', '请填写财务核实结论。')
    review.status = '已确认'; review.confirmedBy = actorId; review.confirmedAt = now(); review.updatedAt = now()
    review.ownershipNote = `${review.ownershipNote}${review.ownershipNote ? '；' : ''}财务核实：${note.trim()}`
    clearTodos(review.id)
    return structuredClone(review)
  },

  reviseCostReview(reviewId: string, actorId: string, input: Pick<CostReviewInput, 'costItems' | 'ownershipNote'>) {
    requireRole(actorId, '财务部')
    const review = mockDatabase.costOwnershipReviews.find((item) => item.id === reviewId)
    if (!review || review.status !== '退回核实') throw new ServiceError('CONFLICT', '仅成本归属退回核实的记录可修订。')
    if (!input.costItems.length || input.costItems.some((item) => !item.sourceResultId.trim() || !item.name.trim() || !item.source.trim() || !Number.isFinite(item.amountYuan) || item.amountYuan < 0)) throw new ServiceError('VALIDATION', '成本修订需保留完整外部来源编号、摘要、来源和金额。')
    clearTodos(review.id)
    review.costItems = structuredClone(input.costItems); review.ownershipNote = input.ownershipNote.trim(); review.status = '待设总核对'; review.updatedAt = now()
    addTodo(review.id, mockDatabase.projects.find((item) => item.id === review.projectId)!.leadId, '重新核对成本业务归属', `/projects/${review.projectId}/stages/${review.stageId}/commercial?cost=${review.id}`, review.projectId, review.stageId)
    return structuredClone(review)
  },

  addImprovementAction(actorId: string, input: Omit<ImprovementAction, 'id' | 'status' | 'createdAt' | 'updatedAt'>) {
    requireProjectManager(actorId, input.projectId)
    requireStage(input.projectId, input.stageId)
    if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(input.period) || !Number.isFinite(input.deviationYuan) || !input.cause.trim() || !input.ownerId || !input.dueDate) throw new ServiceError('VALIDATION', '请填写偏差周期、金额、原因、责任人和期限。')
    const action: ImprovementAction = { ...input, id: makeId('improvement'), status: '待办理', createdAt: now(), updatedAt: now() }
    mockDatabase.improvementActions.unshift(action)
    return structuredClone(action)
  },

  updateImprovementAction(actionId: string, actorId: string, status: ImprovementAction['status'], result: string) {
    const action = mockDatabase.improvementActions.find((item) => item.id === actionId)
    if (!action) throw new ServiceError('NOT_FOUND', '没有找到这条改进措施。')
    if (actorId !== action.ownerId && !isProjectLead(actorId, action.projectId)) throw new ServiceError('FORBIDDEN', '仅责任人或设总可更新改进措施。')
    if (status === '已完成' && !result.trim()) throw new ServiceError('VALIDATION', '完成措施时请记录处理结果。')
    action.status = status; action.result = result.trim(); action.updatedAt = now()
    return structuredClone(action)
  },
}
