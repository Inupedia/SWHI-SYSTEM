import type { PmWorkbenchItemVo, PmWorkbenchQueryBo, PmWorkbenchSummaryVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import type { Stage } from '@/types/domain'
import { toIdString } from './enterprise-archiving'

const pageSize = 100

export interface HostedWorkbenchRow {
  id: string
  projectId?: string
  title: string
  projectName: string
  stageName: string
  role: string
  state: string
  action: string
  deadline: string
  handledAt: string
  route: string
}

function deadlineOf(item: PmWorkbenchItemVo) {
  const due = item.dueDate?.trim() || item.endTime?.trim() || ''
  if (!due) return ''
  if (due.length === 10) return `${due}T18:00:00+08:00`
  return due
}

function stageIdOf(stages: readonly Stage[], projectId: string, stageName: string) {
  return (
    stages.find((stage) => stage.projectId === projectId && stage.name === stageName)?.id ??
    stages.find((stage) => stage.projectId === projectId)?.id ??
    ''
  )
}

export function workbenchItemRoute(item: PmWorkbenchItemVo, stages: readonly Stage[] = []) {
  const projectId = toIdString(item.pmProjectId)
  const sourceId = toIdString(item.sourceId)
  if (item.sourceModule === 'MEETING' || item.itemType === '会议') return '/workbench?view=calendar'
  if (!projectId) return '/workbench'
  const stageId = stageIdOf(stages, projectId, item.constructionStage?.trim() ?? '')
  if (!stageId) return '/projects'
  const base = `/projects/${projectId}/stages/${stageId}`
  switch (item.sourceModule) {
    case 'DESIGN_TASK':
      return sourceId ? `${base}/tasks/${sourceId}` : `${base}/execution`
    case 'SURVEY':
      return `${base}/field-service`
    case 'EXCHANGE':
      return `${base}/collaboration`
    case 'DELIVERABLE':
      return `${base}/closeout`
    case 'TIME_ADJUSTMENT':
      return `${base}/progress`
    default:
      return `${base}/overview`
  }
}

export function mapWorkbenchItem(
  item: PmWorkbenchItemVo,
  stages: readonly Stage[] = [],
): HostedWorkbenchRow | undefined {
  const sourceId = toIdString(item.sourceId)
  const projectId = toIdString(item.pmProjectId)
  if (!sourceId) return
  const handled = item.category === 'DONE'
  return {
    id: [projectId, item.sourceModule, sourceId].filter(Boolean).join('/'),
    ...(projectId ? { projectId } : {}),
    title: item.title?.trim() || item.itemType?.trim() || '未命名事项',
    projectName: item.projectName?.trim() || '未命名项目',
    stageName: item.constructionStage?.trim() || '未填阶段',
    role: item.actionRole?.trim() || item.itemType?.trim() || '协同办理',
    state: item.handleStatus?.trim() || (handled ? '已办理' : '待办理'),
    action: item.actionRole?.trim() || item.handleStatus?.trim() || (handled ? '已办理' : '待办理'),
    deadline: handled ? '' : deadlineOf(item),
    handledAt: handled ? item.updateTime?.trim() || item.endTime?.trim() || item.dueDate?.trim() || '' : '',
    route: workbenchItemRoute(item, stages),
  }
}

async function walkPages(
  request: (pageNum: number) => Promise<{ rows: PmWorkbenchItemVo[]; total: number }>,
  active: () => boolean,
) {
  const rows: PmWorkbenchItemVo[] = []
  for (let pageNum = 1; active(); pageNum += 1) {
    const page = await request(pageNum)
    if (!active()) break
    rows.push(...page.rows)
    if (rows.length >= page.total || page.rows.length === 0) break
  }
  return rows
}

export async function loadWorkbenchSummary(query: PmWorkbenchQueryBo = {}) {
  return enterpriseApi.pm.workbench.summary({ dueSoonDays: 7, ...query })
}

export async function loadWorkbenchItems(category: 'TODO' | 'DONE' | 'ALL', query: PmWorkbenchQueryBo = {}) {
  return enterpriseApi.pm.workbench.items({ ...query, category })
}

export async function loadEveryWorkbenchTodo(active: () => boolean = () => true, query: PmWorkbenchQueryBo = {}) {
  return walkPages(
    (pageNum) => enterpriseApi.pm.workbench.todoPage({ ...query, pageNum, pageSize }),
    active,
  )
}

export async function loadEveryWorkbenchDone(active: () => boolean = () => true, query: PmWorkbenchQueryBo = {}) {
  return walkPages(
    (pageNum) => enterpriseApi.pm.workbench.donePage({ ...query, pageNum, pageSize }),
    active,
  )
}

export function mapWorkbenchRows(items: readonly PmWorkbenchItemVo[], stages: readonly Stage[] = []) {
  return items.flatMap((item) => {
    const row = mapWorkbenchItem(item, stages)
    return row ? [row] : []
  })
}

export type { PmWorkbenchSummaryVo }
