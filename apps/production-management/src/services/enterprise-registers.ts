import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { integerList, requiredId } from './enterprise-project-operations'

export const registers = {
  engineering: '工程档案',
  project: '项目档案',
  projectSpecialty: '专业任命',
  planNode: '策划节点',
  sourceMaterial: '来源材料',
  taskReview: '校审记录',
  collectTask: '收资任务',
  provideTask: '提资任务',
  surveyAssignee: '踏勘人员',
  surveyRecord: '踏勘记录',
  deliverable: '成果',
} as const
export type Register = keyof typeof registers
export type BusinessRow = Record<string, unknown>
export interface Scope {
  projectId?: string
  nodeId?: string
  engineeringId?: string
}

export const moduleRegisters: Record<string, Register[]> = {
  overview: ['project', 'engineering'],
  team: ['projectSpecialty'],
  planning: ['planNode'],
  materials: ['sourceMaterial'],
  execution: ['taskReview'],
  collaboration: ['provideTask', 'collectTask'],
  'field-service': ['surveyRecord', 'surveyAssignee'],
  closeout: ['deliverable'],
}

export function nodeKey(kind: Register) {
  if (kind === 'taskReview') return 'taskNodeId'
  if (kind === 'surveyAssignee' || kind === 'surveyRecord') return 'planNodeId'
  return undefined
}

export function scopeFields(kind: Register, scope: Scope): Record<string, string> {
  if (kind === 'engineering') return scope.projectId ? { id: requiredId(scope.engineeringId) } : {}
  if (kind === 'project') return scope.projectId ? { id: requiredId(scope.projectId) } : {}
  const key = nodeKey(kind)
  requiredId(scope.projectId)
  if (key) return { [key]: requiredId(scope.nodeId) }
  return { pmProjectId: requiredId(scope.projectId) }
}

export function verifyScope(kind: Register, scope: Scope, row: BusinessRow) {
  const expected = scopeFields(kind, scope)
  for (const [field, value] of Object.entries(expected)) {
    // Deliverable, collect and provide VOs omit pmProjectId, although the BO accepts it.
    if (
      row[field] == null &&
      field === 'pmProjectId' &&
      ['deliverable', 'collectTask', 'provideTask'].includes(kind)
    )
      continue
    if (row[field] !== value) throw new Error('记录与当前业务范围不一致，已停止操作。')
  }
  if (row.pmProjectId != null && row.pmProjectId !== scope.projectId) throw new Error('项目编号不一致。')
}

export function registerQuery(kind: Register, scope: Scope, pageNum: number, search = '') {
  const conditions = Object.entries(scopeFields(kind, scope)).map(([name, value]) =>
    createRuoYiCondition(name, 'eq', value),
  )
  if (search.trim() && (kind === 'project' || kind === 'engineering'))
    conditions.push(createRuoYiCondition(kind + 'Name', 'like', search.trim()))
  return { conditions, pageNum, pageSize: 15 }
}

export async function loadRegister(
  kind: Register,
  scope: Scope,
  page: number,
  list: boolean,
  search: string,
) {
  const api = enterpriseApi.pm[kind]
  const request = registerQuery(kind, scope, page, search)
  const response = list ? await api.list(request) : await api.page(request)
  const rows = Array.isArray(response) ? response : response.rows
  for (const row of rows) verifyScope(kind, scope, row)
  return {
    rows,
    total: Array.isArray(response) ? rows.length : response.total,
  }
}

export async function registerDetail(kind: Register, scope: Scope, id: string) {
  const data = await enterpriseApi.pm[kind].details({
    conditions: [createRuoYiCondition('id', 'eq', requiredId(id))],
  })
  if (!data || data.id !== id) throw new Error('详情与所选记录不一致。')
  verifyScope(kind, scope, data)
  return data
}

export function excelBody(file: File) {
  if (!file.size || !/[.]xlsx?$/i.test(file.name)) throw new Error('请选择非空的 Excel 文件')
  const body = new FormData()
  body.append('file', file, file.name)
  return body
}

export interface ImportTarget {
  projectId?: string
  bidId?: string
  modelId?: string
}
export function importTarget(scope: Scope, modelId: string, bidId: string) {
  return {
    projectId: requiredId(scope.projectId),
    ...(modelId.trim() ? { modelId: modelId.trim() } : {}),
    ...(bidId.trim() ? { bidId: bidId.trim() } : {}),
  }
}

// Capture the typed preview with its originating SDK, so changing tabs cannot save
// an engineering spreadsheet through the project endpoint or vice versa.
async function preview<T extends BusinessRow>(
  api: {
    importPreview: (body: FormData) => Promise<T[]>
    importDataSave: (data: ImportTarget & { dataList: T[] }) => Promise<string | undefined>
  },
  file: File,
  target: ImportTarget,
) {
  const dataList = await api.importPreview(excelBody(file))
  if (!dataList.length) throw new Error('文件没有可导入的数据')
  return {
    rows: dataList,
    save: () => api.importDataSave({ ...target, dataList }),
  }
}
export function previewRegister(kind: Register, file: File, target: ImportTarget) {
  const pm = enterpriseApi.pm
  switch (kind) {
    case 'engineering':
      return preview(pm.engineering, file, target)
    case 'project':
      return preview(pm.project, file, target)
    case 'projectSpecialty':
      return preview(pm.projectSpecialty, file, target)
    case 'planNode':
      return preview(pm.planNode, file, target)
    case 'sourceMaterial':
      return preview(pm.sourceMaterial, file, target)
    case 'taskReview':
      return preview(pm.taskReview, file, target)
    case 'collectTask':
      return preview(pm.collectTask, file, target)
    case 'provideTask':
      return preview(pm.provideTask, file, target)
    case 'surveyAssignee':
      return preview(pm.surveyAssignee, file, target)
    case 'surveyRecord':
      return preview(pm.surveyRecord, file, target)
    case 'deliverable':
      return preview(pm.deliverable, file, target)
  }
}

export async function downloadRegister(blob: Blob, name: string) {
  if (!blob.size || /json|text\/html/i.test(blob.type))
    throw new Error('服务未返回有效文件，请确认导出权限和条件。')
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 30000)
}

export const fieldNames: Record<string, string> = {
  userIds: '踏勘人员编号（逗号分隔）',
  id: '编号',
  projectName: '项目名称',
  engineeringName: '工程名称',
  projectCode: '项目编码',
  engineeringCode: '工程编码',
  designStage: '设计阶段',
  constructionStage: '建设阶段',
  location: '位置',
  ownerName: '建设单位',
  chiefUserName: '设总',
  pmProjectId: '项目编号',
  specialtyLabel: '专业',
  specialtyValue: '专业值',
  leadUserName: '负责人',
  leadUserId: '负责人编号',
  inUse: '启用状态',
  taskName: '任务名称',
  nodeName: '节点名称',
  nodeUsage: '节点用途',
  parentId: '父节点',
  nodeType: '节点类型',
  handleStatus: '办理状态',
  plannedStartDate: '计划开始',
  plannedEndDate: '计划结束',
  planNodeId: '策划节点编号',
  taskNodeId: '子任务编号',
  userId: '人员编号',
  content: '内容',
  ossId: '附件编号',
  sortNo: '排序',
  opinion: '校审意见',
  reply: '整改回复',
  reviewStage: '校审阶段',
  materialName: '材料名称',
  materialCode: '材料编号',
  materialType: '材料类别',
  sourceOrg: '来源单位',
  sourceDocNo: '来源文号',
  ownerUserId: '责任人编号',
  receiveDate: '接收日期',
  remark: '备注',
  surveyTime: '踏勘时间',
  latitude: '纬度',
  longitude: '经度',
  deliverableName: '成果名称',
  versionId: '成果版本编号',
  versionNo: '版本',
  deliverStatus: '交付状态',
  createTime: '创建时间',
  updateTime: '更新时间',
}
const editFields: Partial<Record<Register, string>> = {
  collectTask: 'taskName specialtyValue planNodeId content ?ossId',
  provideTask: 'taskName specialtyValue planNodeId content ?ossId',
  deliverable: 'deliverableName planNodeId specialtyValue ossId',
  projectSpecialty: 'specialtyValue leadUserId ?inUse ?ossId',
  sourceMaterial:
    'materialName materialCode materialType ownerUserId receiveDate ?sourceOrg ?sourceDocNo ?remark ?ossId',
  taskReview: 'reply',
  surveyAssignee: 'specialtyValue userIds',
}
export function formFields(kind: Register) {
  return editFields[kind]?.split(' ') ?? []
}

export function registerMutation(
  kind: Register,
  scope: Scope,
  values: Record<string, string>,
  row?: BusinessRow,
) {
  if (row) verifyScope(kind, scope, row)
  const data: Record<string, string> = {}
  for (const field of formFields(kind)) {
    const key = field.replace(/^\?/, '')
    const value = values[key]?.trim()
    if (!value && !field.startsWith('?')) throw new Error('请填写' + fieldNames[key])
    if (value) data[key] = value
  }
  const body = {
    ...data,
    ...scopeFields(kind, scope),
    ...(row ? { id: requiredId(row.id) } : {}),
  }
  const pm = enterpriseApi.pm
  switch (kind) {
    case 'surveyAssignee':
      if (row) throw new Error('修改踏勘人员缺少后端记录定位字段。')
      return pm.surveyAssignee.add({
        planNodeId: requiredId(scope.nodeId),
        specialtyValue: data.specialtyValue,
        userIds: integerList(data.userIds!),
      })
    case 'collectTask':
      return row ? pm.collectTask.update(body) : pm.collectTask.add(body)
    case 'provideTask':
      return row ? pm.provideTask.update(body) : pm.provideTask.add(body)
    case 'deliverable':
      return row ? pm.deliverable.update(body) : pm.deliverable.add(body)
    case 'projectSpecialty':
      return row ? pm.projectSpecialty.update(body) : pm.projectSpecialty.add(body)
    case 'sourceMaterial':
      return row ? pm.sourceMaterial.update(body) : pm.sourceMaterial.add(body)
    case 'taskReview':
      return row ? pm.taskReview.update(body) : pm.taskReview.add(body)
    default:
      throw new Error('请使用该业务的专用表单')
  }
}

export function removeRecord(kind: Register, scope: Scope, row: BusinessRow) {
  if (kind === 'engineering' || kind === 'project') throw new Error('本期不支持删除档案')
  verifyScope(kind, scope, row)
  return enterpriseApi.pm[kind].delete({
    conditions: [createRuoYiCondition('id', 'eq', requiredId(row.id))],
  })
}

export function workflowBody(kind: Register, scope: Scope, row: BusinessRow) {
  verifyScope(kind, scope, row)
  const id = requiredId(row.id)
  // Submit only values declared on the corresponding request type, never an entire response object.
  const fields: Record<Register, string> = {
    engineering:
      'engineeringName engineeringCode ownerName location engineeringType engineeringGrade engineeringScale constructionNature',
    project:
      'projectName projectCode engineeringId chiefUserId constructionStage designStage contractNo plannedStartDate plannedEndDate',
    planNode: 'nodeName parentId nodeUsage plannedStartDate plannedEndDate workContent remark ossId',
    surveyAssignee: 'specialtyValue',
    surveyRecord: 'surveyTime location content ossId',
    taskReview: 'reply',
    collectTask: editFields.collectTask!,
    provideTask: editFields.provideTask!,
    projectSpecialty: editFields.projectSpecialty!,
    sourceMaterial: editFields.sourceMaterial!,
    deliverable: editFields.deliverable!,
  }
  const values: Record<string, string> = {}
  for (const key of fields[kind].replaceAll('?', '').split(' '))
    if (typeof row[key] === 'string') values[key] = row[key]
  if (kind === 'surveyAssignee' || kind === 'surveyRecord')
    throw new Error('该流程请求缺少可定位原记录的 ID 字段，需后端确认。')
  return { ...values, ...scopeFields(kind, scope), id }
}

export function submitWorkflow(
  kind: Register,
  scope: Scope,
  row: BusinessRow,
  request:
    { action: '发起'; template: string } | { action: '同意' | '拒绝'; instance: string; comments: string },
) {
  const bo = workflowBody(kind, scope, row)
  const api = enterpriseApi.pm[kind]
  if (request.action === '发起') {
    const projectId = kind === 'project' ? bo.id : scope.projectId
    return api.workflowStart({
      bo,
      templateId: requiredId(request.template.trim()),
      projectId,
      formData: {},
    })
  }
  const processInstanceId = requiredId(request.instance.trim())
  if (row.processInstanceId && row.processInstanceId !== processInstanceId)
    throw new Error('流程实例与所选记录不一致。')
  const comments = request.comments.trim()
  if (!comments) throw new Error('请填写审批意见。')
  const reply = { bo, processInstanceId, comments }
  return request.action === '同意' ? api.workflowAgree(reply) : api.workflowRefuse(reply)
}
