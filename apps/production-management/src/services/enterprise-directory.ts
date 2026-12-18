import { createRuoYiCondition, type PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import { enterpriseApi } from '@/integration/enterprise-api'
import { toIdString } from './enterprise-archiving'

/** The PM page operation requires engineeringId even when filtering by a specific project. */
export function engineeringCondition(value: string | null | undefined) {
  const id = toIdString(value)
  if (!id) throw new Error('请先选择所属工程。')
  return createRuoYiCondition('engineeringId', 'eq', id)
}

export async function projectPage(engineeringId: string, pageNum: number, pageSize: number, search = '') {
  const conditions = [engineeringCondition(engineeringId)]
  if (search.trim()) conditions.push(createRuoYiCondition('projectName', 'like', search.trim()))
  const page = await enterpriseApi.pm.project.page({ pageNum, pageSize, conditions })
  const rows = page.rows.map(row => {
    const owner = toIdString(row.engineeringId)
    if (owner && owner !== engineeringId) throw new Error('项目所属工程与查询条件不一致。')
    return { ...row, engineeringId }
  })
  return { ...page, rows }
}

const size = 100

/**
 * Every retained project shares `delFlag = 0`. `/project/v1/list` is called with only
 * that condition. Search, status, type, region, basin, lead and stage stay on the client.
 */
export function allProjectsCondition() {
  return [createRuoYiCondition('delFlag', 'eq', '0')]
}

export async function listEnterpriseProjects(pageNum: number, pageSize: number) {
  return enterpriseApi.pm.project.v1List({
    pageNum,
    pageSize,
    conditions: allProjectsCondition(),
  })
}

export async function loadEveryEnterpriseProject(active: () => boolean = () => true) {
  return allPages(pageNum => listEnterpriseProjects(pageNum, size), active)
}
async function allPages<T extends { id?: string }>(
  request: (page: number) => Promise<{ rows: T[]; total: number }>,
  active: () => boolean,
) {
  const items = new Map<string, T>()
  for (let page = 1; active(); page++) {
    const result = await request(page)
    if (!active()) break
    const before = items.size
    for (const item of result.rows) {
      const id = toIdString(item.id)
      if (!id) throw new Error('工程或项目缺少编号，无法关联。')
      items.set(id, item)
    }
    if (items.size >= result.total) break
    if (items.size === before) throw new Error('工程或项目分页数据未更新，请刷新重试。')
  }
  return [...items.values()]
}

// Global views share a session index. Never assume that the first engineering owns every project.
export async function loadProjectDirectory(active: () => boolean) {
  const engineers = await allPages(
    pageNum => enterpriseApi.pm.engineering.page({ pageNum, pageSize: size }), active,
  )
  const groups: PmProjectVo[][] = []
  const pending = engineers.filter(engineering => String(engineering.projectCount) !== '0')
  let cursor = 0
  let failed = false
  const current = () => !failed && active()
  async function worker() {
    while (current() && cursor < pending.length) {
      const index = cursor++
      const engineering = pending[index]!
      const id = toIdString(engineering.id)
      const projects = await allPages(page => projectPage(id, page, size), current)
      groups[index] = projects.map(row => ({
        ...row,
        engineeringName: row.engineeringName || engineering.engineeringName,
        engineeringCode: row.engineeringCode || engineering.engineeringCode,
      }))
    }
  }
  try {
    await Promise.all(Array.from({ length: Math.min(3, pending.length) }, worker))
  } catch (error) {
    failed = true
    throw error
  }
  return active() ? groups.flat() : []
}
