import { canManageProject, mockDatabase, ServiceError } from './production'
import { updateEnterpriseProject } from '@/integration/enterprise-api'
import { joinCommaList } from './enterprise-archiving'
import type { Stage } from '../types/domain'

export interface ProjectBasicsInput {
  name: string
  type: string
  subTypes?: string[]
  engineeringGrade?: string
  engineeringScale?: string
  constructionNature?: string
  region: string
  basin: string
  location: string
  customerContactName: string
  customerContactPhone: string
  projectScope: string
  managementGoals: string
  engineeringTraits: string
}

export interface NewStageInput {
  name: string
  plannedStart: string
  plannedEnd: string
}

let stageSequence = 0

function requireProjectLead(projectId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && item.accessible)
  if (!project) throw new ServiceError('NOT_FOUND', '项目不存在或当前演示身份没有访问范围。')
  if (project.status === '已关闭') throw new ServiceError('CONFLICT', '已关闭项目不能修改基础信息或新增阶段。')
  if (!canManageProject(projectId, actorId)) throw new ServiceError('FORBIDDEN', '仅项目设总或获明确委派的副设总可以维护这些项目资料。')
  return project
}

function required(value: string, label: string, maxLength: number) {
  const normalized = value.trim()
  if (!normalized) throw new ServiceError('VALIDATION', `请填写${label}。`)
  if (normalized.length > maxLength) throw new ServiceError('VALIDATION', `${label}不能超过 ${maxLength} 个字符。`)
  return normalized
}

function optional(value: string, label: string, maxLength: number) {
  const normalized = value.trim()
  if (normalized.length > maxLength) throw new ServiceError('VALIDATION', `${label}不能超过 ${maxLength} 个字符。`)
  return normalized
}

function validDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T00:00:00Z`)
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value
}

export async function updateProjectBasics(projectId: string, actorId: string, input: ProjectBasicsInput) {
  const project = requireProjectLead(projectId, actorId)
  const normalizedType = required(input.type, '工程类型', 100)
  const normalizedSubTypes = normalizedType === '多类型组合'
    ? [...new Set((input.subTypes ?? []).map((item) => item.trim()).filter(Boolean))]
    : undefined
  if (normalizedType === '多类型组合' && (!normalizedSubTypes || normalizedSubTypes.length < 2)) {
    throw new ServiceError('VALIDATION', '选择「多类型组合」时，请至少选择两个具体组成工程类型。')
  }
  const next: ProjectBasicsInput = {
    name: required(input.name, '项目名称', 200),
    type: normalizedType,
    subTypes: normalizedSubTypes,
    engineeringGrade: optional(input.engineeringGrade ?? '', '工程等别', 50) || undefined,
    engineeringScale: optional(input.engineeringScale ?? '', '工程规模', 50) || undefined,
    constructionNature: optional(input.constructionNature ?? '', '建设性质', 50) || undefined,
    region: required(input.region, '行政区域', 100),
    basin: optional(input.basin, '流域', 100),
    location: required(input.location, '工程所在地', 200),
    customerContactName: required(input.customerContactName, '顾客联系人', 100),
    customerContactPhone: required(input.customerContactPhone, '顾客联系电话', 50),
    projectScope: required(input.projectScope, '工程及承接范围', 10000),
    managementGoals: required(input.managementGoals, '项目管理目标', 10000),
    engineeringTraits: optional(input.engineeringTraits, '工程特征与设计依据', 10000),
  }
  if (project.sourceSystem === 'enterprise-pm') {
    await updateEnterpriseProject({
      id: project.id,
      ...(project.engineeringId ? { engineeringId: project.engineeringId } : {}),
      projectName: next.name,
      engineeringType: next.type,
      ...(next.subTypes?.length ? { engineeringSubTypes: joinCommaList(next.subTypes) } : {}),
      ...(next.engineeringGrade ? { engineeringGrade: next.engineeringGrade } : {}),
      ...(next.engineeringScale ? { engineeringScale: next.engineeringScale } : {}),
      ...(next.constructionNature ? { constructionNature: next.constructionNature } : {}),
      ...(project.ossId ? { ossId: project.ossId } : {}),
    })
  }
  Object.assign(project, next, {
    updatedAt: new Date().toISOString(),
  })
  return structuredClone(project)
}

export async function addProjectStage(projectId: string, actorId: string, input: NewStageInput) {
  const project = requireProjectLead(projectId, actorId)
  const name = required(input.name, '阶段名称', 100)
  if (!validDate(input.plannedStart) || !validDate(input.plannedEnd) || input.plannedStart > input.plannedEnd)
    throw new ServiceError('VALIDATION', '请填写有效的阶段计划日期，并确保开始日期不晚于结束日期。')

  const id = `stage-${Date.now().toString(36)}-${(++stageSequence).toString(36)}`
  const stage: Stage = {
    id,
    projectId,
    name,
    status: '未开始',
    start: input.plannedStart,
    end: input.plannedEnd,
    approvedHours: 0,
  }
  mockDatabase.stages.push(stage)
  project.stageIds.push(id)
  project.currentStageId = id
  project.updatedAt = new Date().toISOString()
  return structuredClone(stage)
}

export async function renameProjectStage(projectId: string, stageId: string, actorId: string, nameInput: string) {
  const project = requireProjectLead(projectId, actorId)
  const stage = mockDatabase.stages.find((item) => item.id === stageId && item.projectId === projectId)
  if (!stage || !project.stageIds.includes(stageId))
    throw new ServiceError('NOT_FOUND', '阶段不存在或不属于当前项目。')
  stage.name = required(nameInput, '阶段名称', 100)
  project.updatedAt = new Date().toISOString()
  return structuredClone(stage)
}
