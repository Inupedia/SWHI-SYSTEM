import { useState, type ComponentProps } from 'react'
import { Button, Input, SelectControl, cn } from '@swhi/system-ui'
import type { SpatialLayer, SpatialObject } from '@/types/domain'
import { finishShape, type Shape, type Vertex } from './drawingGeometry'
import { InteractiveMapCanvas } from './InteractiveMapCanvas'
import { extractPoints } from './mapGeometry'

type Sketch = {
  shape: Shape
  points: Vertex[]
  name: string
  type: SpatialObject['type']
  layerId: string
}

const defaults = { 点: '勘探点', 线: '建筑物', 面: '工程范围' } as const
const types: Sketch['type'][] = ['工程范围', '建筑物', '勘探点', '现场问题', '成果']
type Props = ComponentProps<typeof InteractiveMapCanvas> & { layers: SpatialLayer[] }

export function DrawingMap({ layers, ...map }: Props) {
  const [draft, setDraft] = useState<Sketch | null>(null)
  const [items, setItems] = useState<Sketch[]>([])
  const [selected, select] = useState<Sketch | null>(null)
  const [error, setError] = useState('')
  const candidates = layers.filter(layer => layer.status === '已发布' && map.activeStageId &&
    layer.stageId === map.activeStageId && layer.projectId === map.activeProject?.id)

  function edit(next: Sketch | null) {
    setDraft(next)
    setError('')
  }

  function finish() {
    if (!draft) return
    const geometry = finishShape(draft.shape, draft.points)
    if (typeof geometry === 'string') return setError(geometry)
    const name = draft.name.trim()
    if (!name) return setError('请填写对象名称。')
    const item = { ...draft, name, points: extractPoints(geometry) }
    setItems([...items, item])
    select(item)
    edit(null)
  }

  function pick(item: Sketch) {
    if (!draft) select(item)
  }

  return <>
    <div className="flex shrink-0 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <strong className="text-control">绘制</strong>
        {(['点', '线', '面'] as const).map(shape => (
          <Button key={shape} size="sm" type="button" aria-pressed={draft?.shape === shape}
            variant={draft?.shape === shape ? 'default' : 'outline'} disabled={!!draft}
            onClick={() => edit({ shape, type: defaults[shape], name: '', points: [], layerId: '' })}>
            {shape}
          </Button>
        ))}
        {draft && <>
          <Button size="sm" type="button" variant="ghost" disabled={!draft.points.length}
            onClick={() => edit({ ...draft, points: draft.points.slice(0, -1) })}>撤销上一步</Button>
          <Button size="sm" type="button" variant="outline" onClick={() => edit(null)}>取消</Button>
          <Button size="sm" type="button" onClick={finish}>完成绘制</Button>
        </>}
        <span className="text-supporting text-muted-foreground">仅临时预览，切换项目、视图或刷新后清除</span>
      </div>
      {draft && <>
        <div className="flex flex-wrap items-center gap-2">
          <Input className="max-w-56" aria-label="绘制对象名称" placeholder="对象名称" value={draft.name}
            onChange={e => edit({ ...draft, name: e.target.value })} />
          <SelectControl label="绘制对象类型" size="sm" width="compact" value={draft.type}
            options={types.map(value => ({ value, label: value }))}
            onChange={value => edit({ ...draft, type: value as Sketch['type'] })} />
          {!!candidates.length && <SelectControl label="拟归属图层" size="sm" width="compact" value={draft.layerId}
            options={[{ value: '', label: '暂不指定图层' }, ...candidates.map(l => ({ value: l.id, label: l.name }))]}
            onChange={layerId => edit({ ...draft, layerId })} />}
          <span className="text-supporting text-muted-foreground">
            {candidates.length ? '拟归属图层的写权限尚未核实' : '当前阶段暂无可确认的可写图层，请联系授权人创建。'}
          </span>
        </div>
        <p className="text-supporting" role="status">
          {draft.shape === '点' ? '单击定位，再次单击可调整' : draft.shape === '线' ? '依次单击至少两个不同位置' : '依次单击至少三个不共线位置，完成时自动闭合'}
          {' · '}已选 {draft.points.length} 个顶点
          {error && <span className="ml-2 text-destructive" role="alert">{error}</span>}
        </p>
      </>}
    </div>
    <InteractiveMapCanvas {...map}
      selectedObject={draft || selected ? undefined : map.selectedObject}
      onSelectObject={id => { select(null); map.onSelectObject(id) }}
      onVertex={draft ? point => edit({ ...draft, points: draft.shape === '点' ? [point] : [...draft.points, point] }) : undefined}
      renderSketches={draft || items.length ? project => (
        <>
          {items.map((item, i) => <SketchFeature key={i} item={item} project={project}
            active={selected === item && !draft} onPick={draft ? undefined : () => pick(item)} />)}
          {draft && <SketchFeature item={draft} active project={project} />}
        </>
      ) : undefined}
    />
    {!!items.length && <div className="flex shrink-0 flex-wrap items-center gap-2" aria-label="临时对象清单">
      <strong className="text-control">临时对象 · {items.length}</strong>
      {items.map((item, i) => <Button type="button" size="sm" key={i} disabled={!!draft}
        aria-pressed={selected === item} variant={selected === item ? 'secondary' : 'outline'}
        onClick={() => pick(item)}>
        {item.name} · {item.shape} · {item.type}
        {item.layerId && ' · ' + (layers.find(l => l.id === item.layerId)?.name ?? '图层不可用')}
      </Button>)}
      {selected && !draft && <Button type="button" size="sm" variant="ghost"
        onClick={() => { setItems(items.filter(item => item !== selected)); select(null) }}>移除选中</Button>}
    </div>}
  </>
}

function SketchFeature({ item, active, project, onPick }: {
  item: Sketch
  active: boolean
  project: (x: number, y: number) => Vertex
  onPick?: () => void
}) {
  const points = item.points.map(p => project(...p))
  if (!points.length) return null
  const path = points.map(p => p.join(',')).join(' ')
  return (
    <g data-feature="" onClick={onPick} aria-label={item.name || '绘制草稿'}
      className={cn(active ? 'text-domain-warning' : 'text-domain-water', onPick ? 'cursor-pointer' : 'pointer-events-none')}>
      {item.shape === '面' && points.length >= 3
        ? <polygon points={path} fill="currentColor" fillOpacity={0.22} stroke="currentColor" strokeWidth={3} />
        : <polyline points={path} fill="none" stroke="currentColor" strokeWidth={active ? 4 : 3} />}
      {points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={item.shape === '点' ? 7 : 4}
        fill="currentColor" className="stroke-background" strokeWidth={2} />)}
      <text x={points[0][0] + 10} y={points[0][1] - 8} fill="currentColor" className="stroke-background text-caption font-medium"
        strokeWidth={3} paintOrder="stroke">{item.name}</text>
    </g>
  )
}
