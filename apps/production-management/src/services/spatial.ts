import { assertScopeOpen, canAccessProject, canAccessProjectStage, mockDatabase, ServiceError } from './production'
import type { Scenario, SpatialGeometry, SpatialLayer, SpatialObject } from '../types/domain'

const now = () => new Date().toISOString()
const makeId = (prefix: string) => `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`
const visibleProjects = (actorId: string) => new Set(mockDatabase.projects.filter((item) => canAccessProject(item.id, actorId)).map((item) => item.id))
export const GEOJSON_MAX_FILE_BYTES = 20 * 1024 * 1024
export const GEOJSON_MAX_FEATURES = 10_000

function requireProject(projectId: string, actorId: string) {
  const project = mockDatabase.projects.find((item) => item.id === projectId && canAccessProject(item.id, actorId))
  if (!project) throw new ServiceError('NOT_FOUND', '空间对象对应项目不存在或无权访问。')
  return project
}

function requireSpatialMaintainer(actorId: string) {
  const config = mockDatabase.systemConfigReleases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]
  if (!config?.spatialMaintainerIds.includes(actorId)) throw new ServiceError('FORBIDDEN', '当前演示身份没有空间图层维护权限。')
}

function allPositions(value: unknown, result: number[][] = []): number[][] {
  if (!Array.isArray(value)) return result
  if (value.length >= 2 && typeof value[0] === 'number' && typeof value[1] === 'number') result.push(value as number[])
  else value.forEach((child) => allPositions(child, result))
  return result
}

function validGeometry(value: unknown): value is SpatialGeometry {
  if (!value || typeof value !== 'object') return false
  const geometry = value as { type?: unknown; coordinates?: unknown }
  if (!['Point', 'LineString', 'Polygon'].includes(String(geometry.type))) return false
  const isPosition = (position: unknown): position is number[] => Array.isArray(position) && position.length >= 2 && position.every((coordinate) => typeof coordinate === 'number' && Number.isFinite(coordinate))
  if (geometry.type === 'Point' && !isPosition(geometry.coordinates)) return false
  if (geometry.type === 'LineString' && (!Array.isArray(geometry.coordinates) || geometry.coordinates.length < 2 || !geometry.coordinates.every(isPosition))) return false
  const positions = allPositions(geometry.coordinates)
  if (!positions.length || positions.some(([lng, lat]) => !Number.isFinite(lng) || !Number.isFinite(lat) || lng < -180 || lng > 180 || lat < -90 || lat > 90)) return false
  if (geometry.type === 'Polygon') {
    const rings = geometry.coordinates as unknown[]
    if (!Array.isArray(rings)) return false
    const validRings = rings.filter((ring): ring is unknown[] => Array.isArray(ring))
    if (validRings.length !== rings.length || validRings.some((ring) => ring.length < 4 || !ring.every(isPosition))) return false
    if (validRings.some((ring) => JSON.stringify(ring[0]) !== JSON.stringify(ring[ring.length - 1]))) return false
  }
  return true
}

function recordRejected(actorId: string, projectId: string, stageId: string, filename: string, reason: string) {
  const timestamp = now()
  const layer: SpatialLayer = {
    id: makeId('spatial-layer'), projectId, stageId, name: filename || '未命名图层', source: 'Mock 导入校验', version: 1,
    ownerId: actorId, crs: '未知', filename, status: '拒绝发布', errorReason: reason, featureIds: [], visible: false,
    order: mockDatabase.spatialLayers.length + 1, opacity: 1, updatedAt: timestamp,
  }
  mockDatabase.spatialLayers.unshift(layer)
  mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '空间', objectId: layer.id, action: '拒绝空间图层', detail: reason, createdAt: timestamp })
  return structuredClone(layer)
}

export const spatialService = {
  snapshot(actorId: string) {
    const allowed = visibleProjects(actorId)
    const allowedStage = (projectId: string, stageId?: string) => stageId
      ? canAccessProjectStage(projectId, stageId, actorId)
      : canAccessProject(projectId, actorId)
    return {
      objects: structuredClone(mockDatabase.spatialObjects.filter((item) => allowed.has(item.projectId) && allowedStage(item.projectId, item.stageId))),
      layers: structuredClone(mockDatabase.spatialLayers.filter((item) => !item.projectId || (allowed.has(item.projectId) && allowedStage(item.projectId, item.stageId)))),
      preferences: structuredClone(mockDatabase.spatialViewPreferences.filter((item) => item.actorId === actorId)),
      projects: structuredClone(mockDatabase.projects.filter((item) => allowed.has(item.id))),
    }
  },

  async listAll(actorId: string, scenario: Scenario) {
    if (scenario === 'error') throw new ServiceError('SERVICE_ERROR', '空间对象数据加载失败，请重试。')
    if (scenario === 'slow') await new Promise((resolve) => setTimeout(resolve, 700))
    if (scenario === 'forbidden') throw new ServiceError('FORBIDDEN', '当前演示场景无空间数据访问权。')
    if (scenario === 'empty') return { objects: [], layers: [], preferences: [], projects: [] }
    return this.snapshot(actorId)
  },

  importGeoJson(actorId: string, projectId: string, filename: string, jsonText: string) {
    requireSpatialMaintainer(actorId)
    const project = requireProject(projectId, actorId)
    const currentStage = mockDatabase.stages.find((item) => item.id === project.currentStageId && item.projectId === projectId)
    if (currentStage && !canAccessProjectStage(projectId, currentStage.id, actorId)) throw new ServiceError('NOT_FOUND', '当前身份没有此项目阶段的空间维护范围。')
    if (currentStage) assertScopeOpen(projectId, currentStage.id)
    const stageId = currentStage?.id ?? ''
    if (!filename.trim() || !jsonText.trim()) return recordRejected(actorId, projectId, stageId, filename, '文件名或 GeoJSON 内容为空。')
    if (new TextEncoder().encode(jsonText).byteLength > GEOJSON_MAX_FILE_BYTES) return recordRejected(actorId, projectId, stageId, filename, 'GeoJSON 文件超过 20 MB，未发布；请简化图层后重试。')
    let data: unknown
    try { data = JSON.parse(jsonText) } catch { return recordRejected(actorId, projectId, stageId, filename, '文件不是有效 JSON。') }
    if (!data || typeof data !== 'object') return recordRejected(actorId, projectId, stageId, filename, 'GeoJSON 根节点格式无效。')
    const root = data as { type?: unknown; crs?: { type?: unknown; properties?: { name?: unknown } } | string; features?: unknown }
    const crsName = typeof root.crs === 'string' ? root.crs : root.crs?.properties?.name
    if (typeof crsName !== 'string' || !/(EPSG:4326|CRS84|WGS.?84)/i.test(crsName)) return recordRejected(actorId, projectId, stageId, filename, '坐标系缺失或未知；只接受明确声明 WGS84 / EPSG:4326 的 GeoJSON。')
    if (root.type !== 'FeatureCollection' || !Array.isArray(root.features) || !root.features.length) return recordRejected(actorId, projectId, stageId, filename, 'GeoJSON 必须是包含要素的 FeatureCollection。')
    if (root.features.length > GEOJSON_MAX_FEATURES) return recordRejected(actorId, projectId, stageId, filename, 'GeoJSON 超过每层 10,000 个要素，未发布；请拆分或简化图层。')
    const parsed = root.features.map((feature, index) => {
      if (!feature || typeof feature !== 'object') return null
      const record = feature as { type?: unknown; geometry?: unknown; properties?: Record<string, unknown> }
      if (record.type !== 'Feature' || !validGeometry(record.geometry)) return null
      const name = String(record.properties?.name ?? '').trim()
      const type = String(record.properties?.objectType ?? '')
      if (!name || !['工程范围', '建筑物', '勘探点', '现场问题', '成果'].includes(type)) return null
      return { index, name, type: type as SpatialObject['type'], geometry: structuredClone(record.geometry), properties: record.properties ?? {} }
    })
    if (parsed.some((item) => !item)) return recordRejected(actorId, projectId, stageId, filename, '部分要素名称、对象类型或 WGS84 几何无效；整份图层未发布。')
    const timestamp = now()
    const layerId = makeId('spatial-layer')
    const features = parsed as NonNullable<(typeof parsed)[number]>[]
    const objects: SpatialObject[] = features.map((feature) => ({
      id: makeId('spatial-object'), projectId, layerId, type: feature.type, name: feature.name, geometry: feature.geometry,
      taskId: typeof feature.properties.taskId === 'string' ? feature.properties.taskId : undefined,
      fieldIssueId: typeof feature.properties.fieldIssueId === 'string' ? feature.properties.fieldIssueId : undefined,
      submissionId: typeof feature.properties.submissionId === 'string' ? feature.properties.submissionId : undefined,
      ownerId: actorId, source: `${filename} · WGS84 GeoJSON（Mock）`, updatedAt: timestamp,
    }))
    const layer: SpatialLayer = {
      id: layerId, projectId, ...(stageId ? { stageId } : {}), name: filename.replace(/\.geojson$/i, ''), source: 'Mock GeoJSON 导入', version: 1, ownerId: actorId,
      crs: 'WGS84', filename, status: '已发布', errorReason: '', featureIds: objects.map((item) => item.id), visible: true,
      order: mockDatabase.spatialLayers.filter((item) => item.projectId === projectId).length + 1, opacity: 1, updatedAt: timestamp,
    }
    mockDatabase.spatialLayers.unshift(layer)
    mockDatabase.spatialObjects.unshift(...objects)
    mockDatabase.businessAuditEvents.unshift({ id: makeId('audit'), actorId, module: '空间', objectId: layer.id, action: '发布 Mock GeoJSON 图层', detail: `${objects.length} 个 WGS84 要素；测绘精度仍待 GIS 归口验收。`, createdAt: timestamp })
    return structuredClone(layer)
  },

  saveViewPreference(actorId: string, layerId: string, input: { visible: boolean; order: number; opacity: number }) {
    const layer = mockDatabase.spatialLayers.find((item) => item.id === layerId && item.status === '已发布')
    if (!layer || (layer.projectId && (!canAccessProject(layer.projectId, actorId) || (layer.stageId && !canAccessProjectStage(layer.projectId, layer.stageId, actorId))))) throw new ServiceError('NOT_FOUND', '图层不存在或没有发布权限。')
    if (!Number.isInteger(input.order) || input.order < 1 || !Number.isFinite(input.opacity) || input.opacity < 0 || input.opacity > 1) throw new ServiceError('VALIDATION', '图层顺序需为正整数，透明度必须在 0 到 1 之间。')
    let preference = mockDatabase.spatialViewPreferences.find((item) => item.actorId === actorId && item.layerId === layerId)
    if (!preference) {
      preference = { actorId, layerId, ...input }
      mockDatabase.spatialViewPreferences.push(preference)
    } else Object.assign(preference, input)
    return structuredClone(preference)
  },
}
