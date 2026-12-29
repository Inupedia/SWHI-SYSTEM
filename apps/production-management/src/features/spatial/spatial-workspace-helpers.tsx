import { cn } from '@swhi/system-ui'
import { KeyValue, type DomainSwatch } from '@swhi/system-ui/patterns'
import type { SpatialObject } from '@/types/domain'

const coordinate = (value: number) => value.toFixed(5)

export function coordinatesFor(geometry: { type: string; coordinates: unknown }) {
  const positions: number[][] = []
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return
    if (typeof value[0] === 'number' && typeof value[1] === 'number') positions.push(value as number[])
    else value.forEach(visit)
  }
  visit(geometry.coordinates)
  if (!positions.length) return '坐标不可用'
  if (geometry.type === 'Point') {
    return `${coordinate(positions[0][1])}°N, ${coordinate(positions[0][0])}°E`
  }
  const lng = positions.map((point) => point[0])
  const lat = positions.map((point) => point[1])
  return `范围 ${coordinate(Math.min(...lat))}–${coordinate(Math.max(...lat))}°N, ${coordinate(Math.min(...lng))}–${coordinate(Math.max(...lng))}°E`
}

export const compactMapQuery = '(width < 64rem)'

export const OBJECT_SWATCH: Record<string, DomainSwatch> = {
  工程范围: 'water',
  建筑物: 'hydro',
  勘探点: 'watch',
  现场问题: 'warning',
  成果: 'selected',
}

export const GIS_LEGEND = [
  { id: 'extent', label: '工程范围', swatch: 'water' },
  { id: 'structure', label: '建筑物', swatch: 'hydro' },
  { id: 'borehole', label: '勘探点', swatch: 'watch' },
  { id: 'issue', label: '现场问题', swatch: 'warning' },
  { id: 'deliverable', label: '成果', swatch: 'selected' },
] as const

export function objectSourcePath(item: SpatialObject, currentStageId?: string) {
  const stageId = item.stageId ?? currentStageId
  if (!stageId) return undefined
  const path = `/projects/${item.projectId}/stages/${stageId}`
  if (item.fieldIssueId) return `${path}/field-service?issue=${item.fieldIssueId}`
  if (item.taskId) return `${path}/tasks/${item.taskId}`
  return undefined
}

export function ObjectDetails({ item, className }: { item: SpatialObject; className?: string }) {
  return (
    <dl className={cn('grid gap-3', className)}>
      <KeyValue label="WGS84 坐标">
        <span className="font-mono text-supporting tabular">{coordinatesFor(item.geometry)}</span>
      </KeyValue>
      <KeyValue label="来源">{item.source}</KeyValue>
      <KeyValue label="更新于">
        <span className="tabular">{item.updatedAt.slice(0, 10)}</span>
      </KeyValue>
    </dl>
  )
}

export function peopleOptions(people: Array<{ id: string; name: string }>) {
  return people.map((item) => ({ value: item.id, label: item.name }))
}
