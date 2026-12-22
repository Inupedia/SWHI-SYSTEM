import type { PmProjectVo } from '@swhi/api-client/legacy/enterprise-pm'
import type { SysUserVo } from '@swhi/api-client/legacy/enterprise-system'
import { createEmptyDatabase } from './empty-database'
import { mapEnterpriseProjectToDomainView, toIdString } from './enterprise-archiving'

// Keep the original pages' data model. Empty domains must never inherit preview records.
export function buildEnterpriseSnapshot(
  rows: PmProjectVo[], user: { id: string; displayName: string }, profile?: SysUserVo,
) {
  const data = createEmptyDatabase()
  const actorId = toIdString(profile?.userId) || user.id
  data.people.push({ id: actorId, name: profile?.nickName || user.displayName, department: profile?.deptName || '' })
  const people = new Set([actorId])
  const projects = new Set<string>()
  for (const row of rows) {
    const { project, stage } = mapEnterpriseProjectToDomainView(row)
    if (!project.id || !project.engineeringId || projects.has(project.id)) continue
    projects.add(project.id)
    data.projects.push(project)
    data.stages.push(stage)
    if (project.leadId && row.chiefUserName && !people.has(project.leadId)) {
      people.add(project.leadId)
      data.people.push({ id: project.leadId, name: row.chiefUserName, department: '' })
    }
  }
  return { data, actorId }
}
