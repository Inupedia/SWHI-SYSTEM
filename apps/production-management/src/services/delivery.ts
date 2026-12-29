import { assertScopeOpen, mockDatabase, ServiceError } from '@/services/production'
import { recordPermissionDenial } from '@/services/audit'
import type { ArchiveTransfer, DeliveryBatch, DeliveryItem, Role, Scenario, WorkflowFile } from '@/types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`

function requireScope(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份没有访问范围。')
  assertScopeOpen(projectId, stageId)
  return { project, stage }
}

function requireBatch(batchId: string) {
  const batch = mockDatabase.deliveryBatches.find((item) => item.id === batchId)
  if (!batch) throw new ServiceError('NOT_FOUND', '交付批次不存在。')
  requireScope(batch.projectId, batch.stageId)
  return batch
}

function requireProjectLead(actorId: string, projectId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project || project.leadId !== actorId) throw new ServiceError('FORBIDDEN', '仅当前项目设总可编制交付与归档移交。')
  return project
}

function requireRouteActor(actorId: string, process: '产品质量核对') {
  const config = mockDatabase.systemConfigReleases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  const route = config?.approvalRoutes.find((item) => item.process === process)
  if (!route?.approverIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '当前身份不在已发布的产品质量核对授权范围。')
}

function addEvent(batch: DeliveryBatch, actorId: string, action: string, detail: string) {
  batch.events.unshift({ id: makeId('delivery-event'), actorId, action, detail, createdAt: now() })
  batch.updatedAt = now()
}

function addAudit(actorId: string, objectId: string, action: string, detail: string) {
  mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '交付', objectId, action, detail, createdAt: now() })
}

function makeFile(actorId: string, filename: string, versionNo: string, changeNote: string): WorkflowFile {
  return { id: makeId('delivery-file'), filename: filename.trim(), versionNo, size: 0, uploadedBy: actorId, uploadedAt: now(), changeNote: `Mock 文件元数据；${changeNote}` }
}

function requireDraft(batch: DeliveryBatch) {
  if (!['草稿', '退回补充'].includes(batch.status)) throw new ServiceError('CONFLICT', '已提交交付批次不可覆盖；请按退回意见另建补充批次。')
}

export const deliveryService = {
  snapshot() {
    return { batches: structuredClone(mockDatabase.deliveryBatches), archives: structuredClone(mockDatabase.archiveTransfers), todos: structuredClone(mockDatabase.todos) }
  },

  async listAll(scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '交付与归档数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'empty') return { batches: [], archives: [], todos: [] }
    return this.snapshot()
  },

  createDraft(actorId: string, projectId: string, stageId: string, taskIds: string[], input: { productLevelByTask: Record<string, 'A' | 'B' | 'C'>; productCodeByTask: Record<string, string>; signatureRequirementsByTask: Record<string, Role[]> }) {
    requireProjectLead(actorId, projectId)
    requireScope(projectId, stageId)
    const ids = [...new Set(taskIds)]
    if (!ids.length) throw new ServiceError('VALIDATION', '请至少选择一件阶段成果。')
    const items: DeliveryItem[] = ids.map((taskId) => {
      const task = mockDatabase.tasks.find((item) => item.id === taskId && item.projectId === projectId && item.stageId === stageId)
      if (!task || task.state !== '已完成') throw new ServiceError('CONFLICT', '交付清单只能引用本阶段已完成任务。')
      const submission = mockDatabase.taskSubmissions.filter((item) => item.taskId === task.id).sort((a, b) => b.revisionNo - a.revisionNo)[0]
      if (!submission) throw new ServiceError('CONFLICT', `任务“${task.title}”尚无可锁定的成果版本。`)
      const requirements = input.signatureRequirementsByTask[taskId] ?? []
      if (requirements.some((role) => !mockDatabase.assignments.some((assignment) => assignment.taskId === taskId && assignment.role === role && assignment.confirmed))) {
        throw new ServiceError('VALIDATION', `任务“${task.title}”的适用签署要求与有效任命不匹配。`)
      }
      return {
        id: makeId('delivery-item'), taskId, submissionId: submission.id, productName: task.title,
        productLevel: input.productLevelByTask[taskId] ?? 'C', productCode: input.productCodeByTask[taskId]?.trim() ?? '',
        qualityResult: '待核对', signatureRequirements: requirements, signatureEvidence: [],
      }
    })
    const timestamp = now()
    const batch: DeliveryBatch = {
      id: makeId('delivery'), projectId, stageId, batchNo: Math.max(0, ...mockDatabase.deliveryBatches.filter((item) => item.projectId === projectId && item.stageId === stageId).map((item) => item.batchNo)) + 1,
      items, recipientUnit: '', recipientPerson: '', method: '电子', status: '草稿', returnNote: '', events: [], createdBy: actorId, createdAt: timestamp, updatedAt: timestamp,
    }
    mockDatabase.deliveryBatches.unshift(batch)
    addEvent(batch, actorId, '编制交付清单', `锁定 ${items.length} 件成果的当前版本。`)
    addAudit(actorId, batch.id, '创建交付批次', `${items.length} 件产品；文件正文不进入审计摘要。`)
    return structuredClone(batch)
  },

  setRecipient(batchId: string, actorId: string, input: { unit: string; userId: string; person: string; method: DeliveryBatch['method'] }) {
    const batch = requireBatch(batchId)
    requireProjectLead(actorId, batch.projectId)
    requireDraft(batch)
    if (!input.unit.trim() || !input.userId || !mockDatabase.people.some((item) => item.id === input.userId) || !input.person.trim()) throw new ServiceError('VALIDATION', '请填写接收单位、已登记接收人员和接收人称谓。')
    Object.assign(batch, { recipientUnit: input.unit.trim(), recipientUserId: input.userId, recipientPerson: input.person.trim(), method: input.method, updatedAt: now() })
    addAudit(actorId, batch.id, '更新接收对象', `${batch.recipientUnit} · ${batch.recipientPerson}`)
    return structuredClone(batch)
  },

  recordQuality(batchId: string, itemId: string, actorId: string, result: '质量通过' | '不通过', evidenceName: string, note: string) {
    const batch = requireBatch(batchId)
    requireRouteActor(actorId, '产品质量核对')
    requireDraft(batch)
    const item = batch.items.find((entry) => entry.id === itemId)
    if (!item) throw new ServiceError('NOT_FOUND', '交付清单中的产品不存在。')
    if (!evidenceName.trim() || !note.trim()) throw new ServiceError('VALIDATION', '质量核对需要归口证据引用和核对意见。')
    const task = mockDatabase.tasks.find((entry) => entry.id === item.taskId)
    if (!task || task.state !== '已完成' || !mockDatabase.taskSubmissions.some((entry) => entry.id === item.submissionId && entry.taskId === task.id)) throw new ServiceError('CONFLICT', '成果任务状态或锁定版本已变化，请刷新交付清单。')
    item.qualityResult = result
    item.qualityEvidence = makeFile(actorId, evidenceName, `产品${item.productLevel}`, `质量核对依据：${note.trim()}`)
    addEvent(batch, actorId, '登记产品质量核对', `${item.productName}：${result}；${note.trim()}`)
    addAudit(actorId, batch.id, '登记产品质量结论', `${item.productName} · ${result}`)
    return structuredClone(batch)
  },

  addSignature(batchId: string, itemId: string, actorId: string, role: Role, filename: string) {
    const batch = requireBatch(batchId)
    requireDraft(batch)
    const item = batch.items.find((entry) => entry.id === itemId)
    const assignment = mockDatabase.assignments.find((entry) => entry.taskId === item?.taskId && entry.role === role && entry.personId === actorId && entry.confirmed)
    if (!item || !item.signatureRequirements.includes(role) || !assignment) {
      recordPermissionDenial(actorId, batch.id, '拒绝无任命代签')
      throw new ServiceError('FORBIDDEN', '签署证据必须由本任务相应有效任命人员提交，且符合当前产品签署要求。')
    }
    if (!filename.trim()) throw new ServiceError('VALIDATION', '请选择或填写签署证据文件引用。')
    item.signatureEvidence = [...item.signatureEvidence.filter((entry) => entry.requirement !== role), { requirement: role, file: makeFile(actorId, filename, item.productLevel, '签署证据引用，不代表系统电子签名。') }]
    addEvent(batch, actorId, '补充签署证据', `${item.productName} · ${role}`)
    addAudit(actorId, batch.id, '补充签署证据引用', `${item.productName} · ${role}`)
    return structuredClone(batch)
  },

  submitDelivery(batchId: string, actorId: string, recipient: { unit: string; userId: string; person: string; method: DeliveryBatch['method'] }) {
    const batch = requireBatch(batchId)
    requireProjectLead(actorId, batch.projectId)
    requireDraft(batch)
    const missing = batch.items.flatMap((item) => {
      const lacks = item.signatureRequirements.filter((role) => !item.signatureEvidence.some((entry) => entry.requirement === role))
      return [
        ...(item.qualityResult !== '质量通过' || !item.qualityEvidence ? [`${item.productName}：质量结论未通过或缺少证据`] : []),
        ...lacks.map((role) => `${item.productName}：缺少${role}签署证据`),
        ...(!mockDatabase.taskSubmissions.some((submission) => submission.id === item.submissionId && submission.taskId === item.taskId) ? [`${item.productName}：成果版本不存在`] : []),
      ]
    })
    if (missing.length) throw new ServiceError('VALIDATION', `交付齐套检查未通过：${missing.join('；')}`)
    if (!recipient.unit.trim() || !recipient.userId || !recipient.person.trim()) throw new ServiceError('VALIDATION', '正式交接前必须填写单位、指定接收人员和接收人称谓。')
    const recipientUser = mockDatabase.people.find((item) => item.id === recipient.userId)
    if (!recipientUser || recipient.userId === actorId) throw new ServiceError('VALIDATION', '接收人必须是另一个有效的演示身份。')
    Object.assign(batch, { recipientUnit: recipient.unit.trim(), recipientUserId: recipient.userId, recipientPerson: recipient.person.trim(), method: recipient.method, status: '待接收' as const, returnNote: '', updatedAt: now() })
    addEvent(batch, actorId, '提交正式交接', `向 ${batch.recipientUnit} 提交 ${batch.items.length} 件锁定版本成果。`)
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== batch.id)
    mockDatabase.todos.unshift({ id: makeId('delivery-todo'), businessId: batch.id, assigneeId: recipient.userId, assignmentId: `delivery-${batch.id}`, action: `确认成果交接：${batch.items.length} 件`, routeTo: `/projects/${batch.projectId}/stages/${batch.stageId}/closeout?tab=delivery&batch=${batch.id}`, projectId: batch.projectId, stageId: batch.stageId })
    addAudit(actorId, batch.id, '提交正式交接', `${batch.recipientUnit} · ${batch.method}`)
    return structuredClone(batch)
  },

  processReceipt(batchId: string, actorId: string, decision: '接收' | '退回', input: { receiptDate?: string; evidenceName?: string; note: string }) {
    const batch = requireBatch(batchId)
    if (batch.status !== '待接收' || batch.recipientUserId !== actorId) throw new ServiceError('FORBIDDEN', '仅此交付批次指定接收人可登记签收或退回。')
    if (!input.note.trim()) throw new ServiceError('VALIDATION', '请填写交接接收意见或退回缺项。')
    if (decision === '接收') {
      if (!input.receiptDate || !input.evidenceName?.trim()) throw new ServiceError('VALIDATION', '确认接收必须登记实际日期和回执凭据。')
      batch.status = '已交付'
      batch.receiptDate = input.receiptDate
      batch.receipt = makeFile(actorId, input.evidenceName, `批次${batch.batchNo}`, '客户实际签收回执引用。')
      batch.returnNote = ''
      addEvent(batch, actorId, '确认客户接收', `${input.receiptDate} · ${input.note.trim()}`)
    } else {
      batch.status = '退回补充'
      batch.returnNote = input.note.trim()
      addEvent(batch, actorId, '退回交付补充', batch.returnNote)
    }
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== batch.id)
    addAudit(actorId, batch.id, decision === '接收' ? '登记交付回执' : '退回交付补充', input.note.trim())
    return structuredClone(batch)
  },

  createResubmission(batchId: string, actorId: string) {
    const source = requireBatch(batchId)
    requireProjectLead(actorId, source.projectId)
    if (source.status !== '退回补充') throw new ServiceError('CONFLICT', '只有退回补充的交付批次可复制为新批次。')
    const timestamp = now()
    const batch: DeliveryBatch = {
      ...structuredClone(source), id: makeId('delivery'), batchNo: Math.max(...mockDatabase.deliveryBatches.filter((item) => item.projectId === source.projectId && item.stageId === source.stageId).map((item) => item.batchNo)) + 1,
      items: source.items.map((item) => ({ ...structuredClone(item), id: makeId('delivery-item'), signatureEvidence: [] })),
      status: '草稿', receipt: undefined, receiptDate: undefined, returnNote: '', events: [], createdBy: actorId, resubmitsBatchId: source.id, createdAt: timestamp, updatedAt: timestamp,
    }
    mockDatabase.deliveryBatches.unshift(batch)
    addEvent(batch, actorId, '建立补充交付批次', `基于 ${source.id} 另建新批次；源批次和回执保留。`)
    addAudit(actorId, batch.id, '另建补充交付批次', `来源批次 ${source.id}`)
    return structuredClone(batch)
  },

  createArchiveTransfer(batchId: string, actorId: string, receiverId: string) {
    const batch = requireBatch(batchId)
    requireProjectLead(actorId, batch.projectId)
    if (batch.status !== '已交付' || !batch.receipt || !batch.receiptDate) throw new ServiceError('CONFLICT', '归档必须引用已取得实际接收回执的交付批次。')
    if (!receiverId || receiverId === actorId || !mockDatabase.people.some((item) => item.id === receiverId)) throw new ServiceError('VALIDATION', '请指定非本人档案接收人员。')
    if (mockDatabase.archiveTransfers.some((item) => item.deliveryBatchId === batch.id && item.status !== '补充中')) throw new ServiceError('CONFLICT', '该交付批次已经有有效归档移交记录。')
    const timestamp = now()
    const record: ArchiveTransfer = {
      id: makeId('archive-transfer'), projectId: batch.projectId, stageId: batch.stageId, deliveryBatchId: batch.id,
      itemIds: batch.items.map((item) => item.id), status: '待档案接收', archiveNo: '', receiverId, note: '', createdBy: actorId, createdAt: timestamp, updatedAt: timestamp,
    }
    mockDatabase.archiveTransfers.unshift(record)
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== record.id)
    mockDatabase.todos.unshift({ id: makeId('archive-todo'), businessId: record.id, assigneeId: receiverId, assignmentId: `archive-${record.id}`, action: `接收归档移交：${batch.items.length} 件`, routeTo: `/projects/${batch.projectId}/stages/${batch.stageId}/closeout?tab=archive&archive=${record.id}`, projectId: batch.projectId, stageId: batch.stageId })
    mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '归档', objectId: record.id, action: '提交档案移交', detail: `引用已交付批次 ${batch.id}`, createdAt: timestamp })
    return structuredClone(record)
  },

  processArchive(archiveId: string, actorId: string, decision: '接收' | '补充', input: { archiveNo: string; evidenceName?: string; note: string }) {
    const record = mockDatabase.archiveTransfers.find((item) => item.id === archiveId)
    if (!record) throw new ServiceError('NOT_FOUND', '档案移交记录不存在。')
    requireScope(record.projectId, record.stageId)
    if (record.receiverId !== actorId || !['待档案接收', '补充中'].includes(record.status)) throw new ServiceError('FORBIDDEN', '仅指定档案接收岗可办理此移交。')
    if (!input.note.trim()) throw new ServiceError('VALIDATION', '请填写档案接收意见或缺项原因。')
    if (decision === '接收') {
      if (!input.archiveNo.trim() || !input.evidenceName?.trim()) throw new ServiceError('VALIDATION', '档案接收必须登记正式档号和接收凭据。')
      record.status = '已归档'; record.archiveNo = input.archiveNo.trim(); record.receivedAt = now(); record.evidence = makeFile(actorId, input.evidenceName, record.archiveNo, '档案接收回执引用。')
      record.note = input.note.trim()
    } else {
      record.status = '补充中'; record.note = input.note.trim()
    }
    record.updatedAt = now()
    mockDatabase.todos = mockDatabase.todos.filter((item) => item.businessId !== record.id)
    mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '归档', objectId: record.id, action: decision === '接收' ? '确认档案接收' : '退回档案补充', detail: record.note, createdAt: record.updatedAt })
    return structuredClone(record)
  },
}
