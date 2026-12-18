import { enterpriseApi } from '@/integration/enterprise-api'
import type { Project, SpatialLayer, SpatialObject } from '@/types/domain'
import { mapEnterpriseProjectToDomainView, toIdString } from './enterprise-archiving'

export async function loadMapProjects(catalog: Project[], projectId?: string, signal?: AbortSignal) {
  const api = enterpriseApi.pm.map
  const callOptions = signal ? { signal } : undefined
  const items = projectId
    ? [(await api.projectDetail({ projectId }, callOptions))?.project].filter(item => item != null)
    : (await api.projects({}, callOptions))?.projects ?? []
  const projects: Project[] = []
  const objects: SpatialObject[] = []
  const byId = new Map(catalog.map(project => [project.id, project]))
  const layerId = 'pm-project-points'
  for (const item of items) {
    const id = toIdString(item.projectId)
    if (!id) continue
    // Global map can be opened before the project directory. Use only returned map records.
    const project = byId.get(id) ?? (!projectId && !catalog.length
      ? mapEnterpriseProjectToDomainView({ ...item, id }).project
      : undefined)
    if (!project || (projectId && projectId !== id)) continue
    if (item.engineeringId != null && project.engineeringId !== toIdString(item.engineeringId)) continue
    projects.push(project)
    if (item.located === false || item.longitude == null || item.latitude == null ||
      !String(item.longitude).trim() || !String(item.latitude).trim()) continue
    const lon = Number(item.longitude)
    const lat = Number(item.latitude)
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lon) > 180 || Math.abs(lat) > 90) continue
    objects.push({
      id: 'project-' + id, projectId: id, layerId, type: '工程范围', name: project.name,
      geometry: { type: 'Point', coordinates: [lon, lat] }, ownerId: project.leadId,
      updatedAt: project.updatedAt, source: '项目点位',
    })
  }
  const layers: SpatialLayer[] = [{
    id: layerId, name: '项目点位', source: '项目一张图', version: 1, ownerId: '', crs: '未知',
    filename: '', status: '已发布', errorReason: '', featureIds: objects.map(item => item.id),
    visible: true, order: 0, opacity: 1, updatedAt: '',
  }]
  return { projects, objects, layers }
}
