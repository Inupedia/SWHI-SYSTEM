import { mockDatabase, ServiceError } from './production'
import type { StandardFormDraft, StandardFormExportEvent } from '../types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const formCodes = new Set(['017', '018', '019', '020', '021', '022', '023', '025', '026', '027', '028', '029', '030', '053', '054', '055', '056', '057', '058', '059', '060'])
type ProjectFieldSource = 'projectName' | 'projectCode' | 'contract' | 'customer' | 'stage' | 'projectType' | 'location' | 'managementGoals' | 'projectScope' | 'projectLead'
const projectFieldSources: Record<string, ProjectFieldSource> = {
  'FM017-01': 'projectName', 'FM017-02': 'customer', 'FM017-03': 'projectScope',
  'FM018-02': 'projectScope', 'FM018-09': 'projectCode', 'FM018-10': 'stage', 'FM018-12': 'projectType',
  'FM018-13': 'location', 'FM018-15': 'projectLead', 'FM018-16': 'customer', 'FM018-17': 'managementGoals',
  'FM020-01': 'projectName', 'FM020-03': 'stage', 'FM021-01': 'projectName', 'FM021-02': 'stage',
  'FM022-01': 'stage', 'FM025-02': 'projectCode', 'FM025-04': 'contract', 'FM054-01': 'projectName',
  'FM059-01': 'projectName', 'FM059-02': 'stage',
}

function assertFormScope(projectId: string, stageId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!project || !stage) throw new ServiceError('NOT_FOUND', '项目或阶段不存在，或当前演示身份无权访问。')
  return { project, stage }
}

function seedDraft(formCode: string, projectId: string, stageId: string, sourceRecordId?: string) {
  const { project, stage } = assertFormScope(projectId, stageId)
  const values: Record<string, string> = {}
  const projectLead = mockDatabase.people.find((person) => person.id === project.leadId)?.name
  const projectValues = {
    projectName: project.name,
    projectCode: project.code,
    contract: project.contract,
    customer: project.owner,
    stage: stage.name,
    projectType: project.type,
    location: project.location ?? project.region,
    managementGoals: project.managementGoals,
    projectScope: project.projectScope,
    projectLead,
  }
  for (const [fieldId, source] of Object.entries(projectFieldSources)) {
    if (!fieldId.startsWith(`FM${formCode}-`)) continue
    const projectValue = projectValues[source]
    if (projectValue?.trim() && !/待补充|待核实/.test(projectValue)) values[fieldId] = projectValue
  }
  const repeatedRows: string[][] = []
  let repeatedRowsSource: StandardFormDraft['repeatedRowsSource'] = 'manual'
  if (formCode === '020') {
    values['FM020-01'] = project.name
    values['FM020-03'] = stage.name
    const materials = mockDatabase.materials.filter((item) => item.projectId === projectId && item.stageId === stageId)
    if (materials.length) repeatedRowsSource = 'materials'
    for (const material of materials) {
      repeatedRows.push([material.receivedDate, material.name, material.transferMethod, material.sender, material.receiver, material.note])
    }
  }
  if (formCode === '023' || formCode === '025') {
    const batch = sourceRecordId
      ? mockDatabase.deliveryBatches.find((item) => item.id === sourceRecordId && item.projectId === projectId && item.stageId === stageId)
      : undefined
    if (sourceRecordId && !batch) throw new ServiceError('NOT_FOUND', '所选交付批次不存在，或不属于当前项目阶段。')
    const archive = batch && mockDatabase.archiveTransfers.find((item) => item.deliveryBatchId === batch.id && item.status === '已归档')
    if (batch && formCode === '023') {
      const item = batch.items[0]
      values['FM023-01'] = item?.productLevel ?? ''
      values['FM023-03'] = item?.productName ?? ''
      values['FM023-04'] = item?.productCode ?? ''
      values['FM023-05'] = archive?.archiveNo ?? ''
      values['FM023-07'] = item ? `产品成果：${item.productName}\n产品编码：${item.productCode}` : ''
      values['FM023-08'] = item?.qualityResult === '质量通过' ? '☑ 所有数据和公式\n☑ 图、表与计算一致\n☑ 产品格式符合院要求' : ''
    }
    if (batch && formCode === '025') {
      repeatedRowsSource = 'deliveryBatch'
      values['FM025-01'] = batch.recipientUnit
      values['FM025-02'] = project.code
      values['FM025-03'] = String(batch.batchNo)
      values['FM025-04'] = project.contract
      values['FM025-12'] = batch.receipt ? batch.recipientUnit : ''
      repeatedRows.push(...batch.items.map((item) => [item.productName, '1', '本', item.productCode]))
    }
  }
  return { values, repeatedRows, repeatedRowsSource }
}

export const standardFormsService = {
  snapshot() {
    return {
      drafts: structuredClone(mockDatabase.standardFormDrafts),
      exports: structuredClone(mockDatabase.standardFormExports),
    }
  },

  async openDraft(formCode: string, projectId: string, stageId: string, actorId: string, sourceRecordId?: string) {
    if (!formCodes.has(formCode)) throw new ServiceError('NOT_FOUND', '未找到对应的标准表单定义。')
    assertFormScope(projectId, stageId)
    const existing = mockDatabase.standardFormDrafts.find((draft) => draft.formCode === formCode && draft.projectId === projectId && draft.stageId === stageId && draft.sourceRecordId === sourceRecordId)
    if (existing) {
      const currentSource = seedDraft(formCode, projectId, stageId, sourceRecordId)
      for (const [fieldId, value] of Object.entries(currentSource.values)) {
        if (!Object.hasOwn(existing.notApplicableReasons ?? {}, fieldId)) existing.values[fieldId] = value
      }
      existing.notApplicableReasons ??= {}
      if (existing.repeatedRowsSource !== 'manual') existing.repeatedRows = currentSource.repeatedRows
      existing.updatedAt = now()
      return structuredClone(existing)
    }
    const seeded = seedDraft(formCode, projectId, stageId, sourceRecordId)
    const draft: StandardFormDraft = {
      id: makeId(`form-${formCode}`), formCode, projectId, stageId, ...(sourceRecordId ? { sourceRecordId } : {}),
      ...seeded, notApplicableReasons: {}, updatedBy: actorId, updatedAt: now(),
    }
    mockDatabase.standardFormDrafts.unshift(draft)
    return structuredClone(draft)
  },

  saveDraft(draftId: string, actorId: string, values: Record<string, string>, repeatedRows: string[][], notApplicableReasons: Record<string, string> = {}) {
    const draft = mockDatabase.standardFormDrafts.find((item) => item.id === draftId)
    if (!draft) throw new ServiceError('NOT_FOUND', '标准表单草稿不存在，请重新打开表单。')
    if (draft.formCode === '022') throw new ServiceError('FORBIDDEN', '表022是固定规则目录，只读保留原表分类，不允许改写。')
    assertFormScope(draft.projectId, draft.stageId)
    if (Object.entries(notApplicableReasons).some(([, reason]) => !reason.trim())) throw new ServiceError('VALIDATION', '不适用区域必须填写原因。')
    const source = seedDraft(draft.formCode, draft.projectId, draft.stageId, draft.sourceRecordId)
    const sourcedValues = Object.fromEntries(Object.entries(source.values).filter(([fieldId]) => !Object.hasOwn(notApplicableReasons, fieldId)))
    const draftValues = structuredClone(values)
    for (const fieldId of Object.keys(notApplicableReasons)) delete draftValues[fieldId]
    draft.values = { ...draftValues, ...sourcedValues }
    draft.notApplicableReasons = structuredClone(notApplicableReasons)
    draft.repeatedRows = draft.repeatedRowsSource === 'manual'
      ? structuredClone(repeatedRows)
      : structuredClone(source.repeatedRows)
    if (draft.formCode === '020' && draft.repeatedRowsSource !== 'materials') draft.repeatedRowsSource = 'manual'
    if (draft.formCode === '025' && draft.repeatedRowsSource !== 'deliveryBatch') draft.repeatedRowsSource = 'manual'
    draft.updatedBy = actorId
    draft.updatedAt = now()
    return structuredClone(draft)
  },

  recordPrint(draftId: string, actorId: string): StandardFormExportEvent {
    const draft = mockDatabase.standardFormDrafts.find((item) => item.id === draftId)
    if (!draft) throw new ServiceError('NOT_FOUND', '标准表单草稿不存在，请重新打开表单。')
    assertFormScope(draft.projectId, draft.stageId)
    const filename = `表${draft.formCode}-${draft.projectId}-${draft.stageId}-Mock打印预览`
    const event: StandardFormExportEvent = {
      id: makeId('form-print'), draftId, formCode: draft.formCode, projectId: draft.projectId, stageId: draft.stageId,
      format: '打印预览', filename, actorId, createdAt: now(),
    }
    mockDatabase.standardFormExports.unshift(event)
    return structuredClone(event)
  },
}
