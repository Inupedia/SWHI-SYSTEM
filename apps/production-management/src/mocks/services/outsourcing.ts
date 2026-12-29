import { assertScopeOpen, mockDatabase, ServiceError } from '@/services/production'
import type { OutsourcingRecord, OutsourcingSubmission, Scenario, WorkflowFile } from '@/types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function requireRecord(recordId: string) {
  const record = mockDatabase.outsourcingRecords.find((item) => item.id === recordId)
  if (!record) throw new ServiceError('NOT_FOUND', '没有找到这条外协记录。')
  const project = mockDatabase.projects.find((item) => item.id === record.projectId && item.accessible)
  if (!project || !mockDatabase.stages.some((item) => item.id === record.stageId && item.projectId === record.projectId)) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  assertScopeOpen(record.projectId, record.stageId)
  return record
}

function isLead(actorId: string, projectId: string, stageId: string, disciplineId: string) {
  return mockDatabase.teamAppointments.some((item) => item.projectId === projectId && item.stageId === stageId && item.disciplineId === disciplineId && item.personId === actorId && item.role === '专业负责人' && item.active)
}

function requireLead(actorId: string, record: Pick<OutsourcingRecord, 'projectId' | 'stageId' | 'disciplineId'>) {
  if (!isLead(actorId, record.projectId, record.stageId, record.disciplineId)) throw new ServiceError('FORBIDDEN', '仅本专业负责人可办理外协生产流程。')
}

function addEvent(record: OutsourcingRecord, actorId: string, action: string, detail: string) {
  record.events.unshift({ id: makeId('outsourcing-event'), actorId, action, detail, createdAt: now() })
  record.updatedAt = now()
}

function addTodo(record: OutsourcingRecord, assigneeId: string, action: string) {
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== record.id)
  mockDatabase.todos.unshift({
    id: makeId('outsourcing-todo'), businessId: record.id, assigneeId,
    assignmentId: `outsourcing-${record.id}-${assigneeId}`, action,
    routeTo: `/projects/${record.projectId}/stages/${record.stageId}/outsourcing?record=${record.id}`,
    projectId: record.projectId, stageId: record.stageId, dueDate: record.dueDate,
  })
}

function clearTodos(recordId: string) {
  mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== recordId)
}

function fileRef(actorId: string, filename: string, versionNo: string): WorkflowFile {
  return { id: makeId('outsourcing-file'), filename: filename.trim(), versionNo, size: 0, uploadedBy: actorId, uploadedAt: now(), changeNote: 'Mock 文件引用；正式存储与病毒扫描待接入。' }
}

export type OutsourcingDraftInput = Pick<OutsourcingRecord,
  'projectId' | 'stageId' | 'disciplineId' | 'qualityTaskId' | 'acceptanceOwnerId' | 'name' | 'scope' | 'reason' |
  'budgetYuan' | 'contact' | 'method' | 'customerConsent' | 'customerConsentEvidence' | 'dueDate'>

export const outsourcingService = {
  snapshot() {
    return { records: structuredClone(mockDatabase.outsourcingRecords), todos: structuredClone(mockDatabase.todos) }
  },

  async listAll(scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '外协数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'empty') return { records: [], todos: [] }
    return this.snapshot()
  },

  createDraft(actorId: string, input: OutsourcingDraftInput) {
    assertScopeOpen(input.projectId, input.stageId)
    const project = mockDatabase.projects.find((item) => item.id === input.projectId && item.accessible)
    const stage = mockDatabase.stages.find((item) => item.id === input.stageId && item.projectId === input.projectId)
    if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
    const temporary = { projectId: input.projectId, stageId: input.stageId, disciplineId: input.disciplineId }
    requireLead(actorId, temporary)
    if (input.qualityTaskId && !mockDatabase.tasks.some((task) => task.id === input.qualityTaskId && task.projectId === input.projectId && task.stageId === input.stageId && task.disciplineId === input.disciplineId)) throw new ServiceError('VALIDATION', '关联的质量任务需属于同一阶段和专业。')
    if (!input.name.trim() || !input.scope.trim() || !input.reason.trim() || !Number.isFinite(input.budgetYuan) || input.budgetYuan <= 0 || !input.contact.trim() || !input.dueDate || !mockDatabase.people.some((person) => person.id === input.acceptanceOwnerId)) throw new ServiceError('VALIDATION', '请填写外协名称、范围、原因、正预算、联系人、期限及验收责任人。')
    const record: OutsourcingRecord = {
      ...input, id: makeId('outsourcing'), ownerId: actorId, createdBy: actorId, supplierRef: '', contractRef: '', procurementRef: '',
      procurementSource: '', technicalBriefing: '', startConditions: '', progress: 0, status: '需求草稿', submissions: [],
      acceptanceNote: '', events: [], createdAt: now(), updatedAt: now(),
    }
    mockDatabase.outsourcingRecords.unshift(record)
    addEvent(record, actorId, '保存外协需求草稿', '外协生产需求已保存，采购、合同和供方结果尚未确认。')
    return structuredClone(record)
  },

  updateDraft(recordId: string, actorId: string, input: OutsourcingDraftInput) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (record.status !== '需求草稿' && record.status !== '需求退回') throw new ServiceError('CONFLICT', '仅需求草稿或退回需求可以修改。')
    if (input.projectId !== record.projectId || input.stageId !== record.stageId || input.disciplineId !== record.disciplineId) throw new ServiceError('VALIDATION', '已建立的外协记录不能更换项目、阶段或责任专业。')
    Object.assign(record, input)
    addEvent(record, actorId, '修改外协需求草稿', '需求字段已更新。')
    return structuredClone(record)
  },

  submitRequest(recordId: string, actorId: string) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (!['需求草稿', '需求退回'].includes(record.status)) throw new ServiceError('CONFLICT', '当前需求不可提交归口审批。')
    if (!record.name.trim() || !record.scope.trim() || !record.reason.trim() || !record.contact.trim() || record.budgetYuan <= 0 || !record.dueDate) throw new ServiceError('VALIDATION', '外协需求字段不完整。')
    if (record.customerConsent === '有' && !record.customerConsentEvidence.trim()) throw new ServiceError('VALIDATION', '业主同意外包时必须附书面依据。')
    if (record.customerConsent === '无') throw new ServiceError('VALIDATION', '业主不同意该项外包，不能提交归口审批。')
    record.status = '归口核对中'
    addEvent(record, actorId, '提交外协需求', '已提交采购与经营归口核对。')
    addTodo(record, 'person-sun', '核对外协采购及合同结果')
    return structuredClone(record)
  },

  reviewProcurement(recordId: string, actorId: string, decision: '通过' | '退回', refs: { supplierRef: string; contractRef: string; procurementRef: string; source: string; note: string }) {
    const person = mockDatabase.people.find((item) => item.id === actorId)
    if (!person || !['经营合同部', '生产管理部'].includes(person.department)) throw new ServiceError('FORBIDDEN', '仅采购经营或生产管理归口授权岗位可核对外协结果。')
    const record = requireRecord(recordId)
    if (record.status !== '归口核对中') throw new ServiceError('CONFLICT', '当前外协需求不在归口核对环节。')
    if (!refs.note.trim()) throw new ServiceError('VALIDATION', '请记录归口核对意见。')
    if (decision === '通过' && [refs.supplierRef, refs.contractRef, refs.procurementRef, refs.source].some((value) => !value.trim())) throw new ServiceError('VALIDATION', '通过前必须引用已核对的供方、合同、采购结果编号和来源。')
    if (decision === '退回') {
      record.status = '需求退回'
      addEvent(record, actorId, '归口退回外协需求', refs.note.trim())
      clearTodos(record.id)
      addTodo(record, record.createdBy, '补充外协需求及采购资料')
      return structuredClone(record)
    }
    Object.assign(record, { supplierRef: refs.supplierRef.trim(), contractRef: refs.contractRef.trim(), procurementRef: refs.procurementRef.trim(), procurementSource: refs.source.trim(), procurementCheckedAt: now() })
    record.status = '需求已批准'
    addEvent(record, actorId, '核对外协采购结果', `${refs.note.trim()}；采购与合同均为外部结果引用。`)
    clearTodos(record.id)
    return structuredClone(record)
  },

  startExecution(recordId: string, actorId: string, input: { technicalBriefing: string; startConditions: string }) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (record.status !== '需求已批准' || !record.procurementCheckedAt || !record.supplierRef || !record.contractRef || !record.procurementRef) throw new ServiceError('CONFLICT', '必须先完成需求审批及供方、采购、合同结果核对。')
    if (!input.technicalBriefing.trim() || !input.startConditions.trim()) throw new ServiceError('VALIDATION', '下达执行前必须记录技术交底与开工条件。')
    record.technicalBriefing = input.technicalBriefing.trim(); record.startConditions = input.startConditions.trim(); record.progress = 0; record.status = '执行中'
    addEvent(record, actorId, '下达外协执行', '已记录任务要求、技术交底和开工条件。')
    return structuredClone(record)
  },

  updateProgress(recordId: string, actorId: string, progress: number, note: string) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (record.status !== '执行中' || !Number.isInteger(progress) || progress < 0 || progress > 100 || !note.trim()) throw new ServiceError('VALIDATION', '仅执行中的外协可更新 0–100 的进度，并需填写说明。')
    record.progress = progress
    addEvent(record, actorId, '更新外协进度', `${progress}%：${note.trim()}`)
    return structuredClone(record)
  },

  submitAcceptance(recordId: string, actorId: string, input: { actualQuantity: number; unit: string; note: string; filename: string }) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (!['执行中', '整改中'].includes(record.status)) throw new ServiceError('CONFLICT', '仅执行中或整改中的外协可提交成果验收。')
    if (actorId === record.acceptanceOwnerId) throw new ServiceError('FORBIDDEN', '成果提交人不能兼任本次验收责任人，请指定其他验收人。')
    if (!Number.isFinite(input.actualQuantity) || input.actualQuantity <= 0 || !input.unit.trim() || !input.note.trim() || !input.filename.trim()) throw new ServiceError('VALIDATION', '验收提交需填写完成量、单位、说明和成果文件引用。')
    const versionNo = `V${record.submissions.length + 1}.0`
    const submission: OutsourcingSubmission = {
      id: makeId('outsourcing-submission'), versionNo, submittedBy: actorId, submittedAt: now(),
      actualQuantity: input.actualQuantity, unit: input.unit.trim(), note: input.note.trim(), files: [fileRef(actorId, input.filename, versionNo)],
    }
    record.submissions.unshift(submission)
    record.progress = 100; record.measuredQuantity = input.actualQuantity; record.status = '待验收'
    record.acceptanceNote = ''
    addEvent(record, actorId, '提交外协成果验收', `${versionNo} · ${input.actualQuantity} ${input.unit.trim()}；等待指定验收人处理。`)
    addTodo(record, record.acceptanceOwnerId, `验收外协成果：${record.name}`)
    return structuredClone(submission)
  },

  decideAcceptance(recordId: string, actorId: string, decision: '通过' | '整改', note: string) {
    const record = requireRecord(recordId)
    if (actorId !== record.acceptanceOwnerId || !record.submissions.length || record.submissions[0].submittedBy === actorId) throw new ServiceError('FORBIDDEN', '仅指定且未参与本次成果上传的验收责任人可验收。')
    if (record.status !== '待验收' || !note.trim()) throw new ServiceError('VALIDATION', '当前记录不在验收环节，或验收意见为空。')
    record.acceptanceNote = note.trim()
    record.status = decision === '通过' ? '验收通过' : '整改中'
    addEvent(record, actorId, decision === '通过' ? '验收通过' : '退回整改', note.trim())
    clearTodos(record.id)
    if (decision === '整改') addTodo(record, record.ownerId, '整改并重新提交外协成果')
    return structuredClone(record)
  },

  addSettlementReference(recordId: string, actorId: string, settlementRef: string, measuredQuantity: number) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (!['验收通过', '待履约评价', '已评价'].includes(record.status) || !settlementRef.trim() || !Number.isFinite(measuredQuantity) || measuredQuantity <= 0) throw new ServiceError('VALIDATION', '仅验收通过后可登记外部结算凭据和核定完成量。')
    record.settlementRef = settlementRef.trim(); record.measuredQuantity = measuredQuantity
    addEvent(record, actorId, '登记外部结算凭据', '仅登记外部凭据引用，不代表已付款或结算完成。')
    return structuredClone(record)
  },

  evaluatePerformance(recordId: string, actorId: string, performance: NonNullable<OutsourcingRecord['performance']>, evidence: string) {
    const record = requireRecord(recordId)
    requireLead(actorId, record)
    if (record.status !== '验收通过' || !evidence.trim()) throw new ServiceError('CONFLICT', '需先验收通过，并提供履约评价依据。')
    record.performance = performance; record.performanceEvidence = evidence.trim(); record.status = '已评价'
    addEvent(record, actorId, '记录外协履约评价', `${performance}：${evidence.trim()}；供方信用仍以采购归口结果为准。`)
    clearTodos(record.id)
    return structuredClone(record)
  },
}
