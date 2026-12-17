import { createRuoYiCondition } from '@swhi/api-client/legacy/enterprise-pm'
import { engineeringCondition } from './enterprise-directory'
import { enterpriseApi } from '@/integration/enterprise-api'
import { requiredId } from './enterprise-project-operations'

export const registers = {
  engineering: '工程档案',
  project: '项目档案',
  planNode: '策划节点',
  sourceMaterial: '来源材料',
  taskReview: '校审记录',
  surveyRecord: '踏勘记录',
} as const
export type Register = keyof typeof registers
export type BusinessRow = Record<string, unknown>
export interface Scope {
  projectId?: string
  nodeId?: string
  engineeringId?: string
}

export function nodeKey(kind: Register) {
  if (kind === 'taskReview') return 'taskNodeId'
  if (kind === 'surveyRecord') return 'planNodeId'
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
  if (kind === 'project' && row.engineeringId != null && String(row.engineeringId) !== scope.engineeringId)
    throw new Error('项目所属工程与选择的工程不一致。')
  const expected = scopeFields(kind, scope)
  for (const [field, value] of Object.entries(expected)) {
    if (row[field] !== value) throw new Error('记录与当前业务范围不一致，已停止操作。')
  }
  if (row.pmProjectId != null && row.pmProjectId !== scope.projectId) throw new Error('项目编号不一致。')
}

export function registerQuery(kind: Register, scope: Scope, pageNum: number, search = '') {
  const conditions = Object.entries(scopeFields(kind, scope)).map(([name, value]) =>
    createRuoYiCondition(name, 'eq', value),
  )
  if (kind === 'project') conditions.unshift(engineeringCondition(scope.engineeringId))
  if (search.trim() && (kind === 'project' || kind === 'engineering'))
    conditions.push(createRuoYiCondition(kind + 'Name', 'like', search.trim()))
  return { conditions, pageNum, pageSize: 15 }
}

export async function loadRegister(
  kind: Register,
  scope: Scope,
  page: number,
  search: string,
) {
  const api = enterpriseApi.pm[kind]
  const request = registerQuery(kind, scope, page, search)
  const { rows, total } = await api.page(request)
  for (const row of rows) verifyScope(kind, scope, row)
  return { rows, total }
}

export async function registerDetail(kind: Exclude<Register, 'surveyRecord'>, scope: Scope, id: string) {
  const data = await enterpriseApi.pm[kind].details({
    conditions: [createRuoYiCondition('id', 'eq', requiredId(id))],
  })
  if (!data || data.id !== id) throw new Error('详情与所选记录不一致。')
  verifyScope(kind, scope, data)
  return data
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
