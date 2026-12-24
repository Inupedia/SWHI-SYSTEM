import { useState, type ComponentProps } from 'react'
import { CircleDot, Pentagon, Waypoints, Undo2, X } from '@swhi/system-ui/icons'
import { Button, Input, SelectControl, cn, Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@swhi/system-ui'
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
  const [details, setDetails] = useState(false)
  const [error, setError] = useState('')
  const candidates = layers.filter(layer => layer.status === '已发布' && map.activeStageId &&
    layer.stageId === map.activeStageId && layer.projectId === map.activeProject?.id)

  function edit(next: Sketch | null) {
    if (!next) setDetails(false)
    setDraft(next)
    setError('')
  }

  function endDrawing(next: Sketch) {
    const geometry = finishShape(next.shape, next.points)
    if (typeof geometry === 'string') return setError(geometry)
    edit(next)
    setDetails(true)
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
    <InteractiveMapCanvas {...map}
      selectedObject={draft || selected ? undefined : map.selectedObject}
      onSelectObject={id => { select(null); map.onSelectObject(id) }}
      drawingTools={<>
        {([['点', CircleDot], ['线', Waypoints], ['面', Pentagon]] as const).map(([shape, Icon]) => (
          <Button key={shape} size="icon-xs" type="button" aria-pressed={draft?.shape === shape}
            aria-label={`绘制${shape}`} tooltip={`绘制${shape}`}
            variant={draft?.shape === shape ? 'secondary' : 'ghost'} disabled={!!draft?.points.length}
            onClick={() => edit({ shape, type: defaults[shape], name: '', points: [], layerId: '' })}>
            <Icon size={15} />
          </Button>
        ))}
        <span className="border-t border-border" />
      </>}
      drawingStatus={draft && <div className="flex items-center gap-1 rounded-lg border border-border bg-card/95 px-2 py-1 text-supporting shadow-soft">
        <span role="status">{draft.shape === '点' ? '左键单击定位' : `左键取点，右键结束 · 已选 ${draft.points.length} 个顶点`}</span>
        {error && !details && <span role="alert" className="text-destructive">{error}</span>}
        {draft.shape !== '点' && <Button size="icon-xs" type="button" variant="ghost" disabled={!draft.points.length}
          aria-label="撤销上一步" tooltip="撤销上一步" onClick={() => edit({ ...draft, points: draft.points.slice(0, -1) })}>
          <Undo2 size={14} />
        </Button>}
        <Button size="icon-xs" type="button" variant="ghost" aria-label="取消绘制" tooltip="取消绘制" onClick={() => edit(null)}>
          <X size={14} />
        </Button>
      </div>}
      onVertex={draft && !details ? point => {
        if (draft.shape === '点') endDrawing({ ...draft, points: [point] })
        else edit({ ...draft, points: [...draft.points, point] })
      } : undefined}
      onEndDrawing={draft && draft.shape !== '点' && !details ? () => endDrawing(draft) : undefined}
      renderSketches={draft || items.length ? project => (
        <>
          {items.map((item, i) => <SketchFeature key={i} item={item} project={project}
            active={selected === item && !draft} onPick={draft ? undefined : () => pick(item)} />)}
          {draft && <SketchFeature item={draft} active project={project} />}
        </>
      ) : undefined}
    />
    {draft && details && <Dialog open onOpenChange={open => { if (!open) edit(null) }}>
      <DialogContent className="sm:max-w-md" footer={
        <DialogFooter>
          <Button type="button" variant="ghost" onClick={() => edit(null)}>取消</Button>
          <Button type="button" variant="outline" onClick={() => { setDetails(false); setError('') }}>继续调整</Button>
          <Button type="submit" form="drawing-details">完成绘制</Button>
        </DialogFooter>
      }>
        <DialogHeader>
          <DialogTitle>绘制{draft.shape} · 对象属性</DialogTitle>
          <DialogDescription>仅临时预览，切换项目、视图或刷新后清除。</DialogDescription>
        </DialogHeader>
        <form id="drawing-details" className="space-y-3" onSubmit={event => { event.preventDefault(); finish() }}>
          <div className="grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-3 text-control">
            <label htmlFor="drawing-name">对象名称</label>
            <Input id="drawing-name" autoFocus required aria-label="绘制对象名称" placeholder="请输入对象名称" value={draft.name}
              onChange={e => edit({ ...draft, name: e.target.value })} />
            <span>对象类型</span>
            <SelectControl label="绘制对象类型" size="default" width="full" value={draft.type}
              options={types.map(value => ({ value, label: value }))}
              onChange={value => edit({ ...draft, type: value as Sketch['type'] })} />
            {!!candidates.length && <>
              <span>拟归属图层</span>
              <SelectControl label="拟归属图层" size="default" width="full" value={draft.layerId}
                options={[{ value: '', label: '暂不指定图层' }, ...candidates.map(l => ({ value: l.id, label: l.name }))]}
                onChange={layerId => edit({ ...draft, layerId })} />
            </>}
          </div>
          <p className="text-supporting text-muted-foreground">
            {candidates.length ? '拟归属图层的写权限尚未核实' : '当前阶段暂无可确认的可写图层，请联系授权人创建。'}
          </p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </form>
      </DialogContent>
    </Dialog>}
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
