import { useMemo, useRef, useState, type PointerEvent, type WheelEvent } from 'react'
import { Link } from 'react-router-dom'
import {
  ArrowRight,
  Compass,
  Layers3,
  MapPin,
  Maximize2,
  Minus,
  Plus,
  Settings,
  X,
} from '@swhi/system-ui/icons'
import { GisLegend, ObjectStatus, type DomainSwatch } from '@swhi/system-ui/patterns/domain'
import { Status, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { Button } from '@swhi/system-ui/ui/button'
import { cn } from '@swhi/system-ui/lib/cn'
import type { BasemapConfig, Project, SpatialObject } from '@/types/domain'

const TILE_SIZE = 256
const DEFAULT_CENTER: [number, number] = [120.135, 30.23]
const DEFAULT_ZOOM = 12

function lngToWorldX(lng: number, zoom: number): number {
  return ((lng + 180) / 360) * TILE_SIZE * Math.pow(2, zoom)
}

function latToWorldY(lat: number, zoom: number): number {
  const rad = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180
  return (
    ((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2) *
    TILE_SIZE *
    Math.pow(2, zoom)
  )
}

function worldXToLng(x: number, zoom: number): number {
  return (x / (TILE_SIZE * Math.pow(2, zoom))) * 360 - 180
}

function worldYToLat(y: number, zoom: number): number {
  const n = Math.PI - (2 * Math.PI * y) / (TILE_SIZE * Math.pow(2, zoom))
  return (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n)))
}

function extractPoints(geometry: SpatialObject['geometry']): Array<[number, number]> {
  if (geometry.type === 'Point') return [geometry.coordinates]
  if (geometry.type === 'LineString') return geometry.coordinates
  if (geometry.type === 'Polygon') return geometry.coordinates.flat()
  return []
}

function featureCentroid(geometry: SpatialObject['geometry']): [number, number] | null {
  const pts = extractPoints(geometry)
  if (!pts.length) return null
  const sum = pts.reduce((acc, [lng, lat]) => [acc[0] + lng, acc[1] + lat], [0, 0])
  return [sum[0] / pts.length, sum[1] / pts.length]
}

function tiandituTileUrls(config: BasemapConfig, z: number, x: number, y: number): string[] {
  if (config.serviceType === '演示底图' || !config.token.trim()) return []
  const sub = ((x + y) & 7).toString()
  const tk = encodeURIComponent(config.token.trim())
  if (config.serviceType === '自定义WMTS' && config.urlTemplate) {
    return [
      config.urlTemplate
        .replace('{s}', sub)
        .replace('{z}', String(z))
        .replace('{x}', String(x))
        .replace('{y}', String(y))
        .replace('{tk}', tk),
    ]
  }
  const pairs: Record<string, [string, string]> = {
    天地图矢量: ['vec', 'cva'],
    天地图影像: ['img', 'cia'],
    天地图地形: ['ter', 'cta'],
  }
  const [base, anno] = pairs[config.serviceType] ?? ['vec', 'cva']
  return [
    `https://t${sub}.tianditu.gov.cn/${base}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${base}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${tk}`,
    `https://t${sub}.tianditu.gov.cn/${anno}_w/wmts?SERVICE=WMTS&REQUEST=GetTile&VERSION=1.0.0&LAYER=${anno}&STYLE=default&TILEMATRIXSET=w&FORMAT=tiles&TILEMATRIX=${z}&TILEROW=${y}&TILECOL=${x}&tk=${tk}`,
  ]
}

const legendItems: Array<{ id: string; label: string; swatch: DomainSwatch }> = [
  { id: 'scope', label: '工程范围', swatch: 'water' },
  { id: 'feature', label: '勘探点 / 建筑物', swatch: 'selected' },
  { id: 'issue', label: '现场问题', swatch: 'warning' },
  { id: 'deliverable', label: '成果要素', swatch: 'hydro' },
]

export function InteractiveMapCanvas({
  objects,
  selectedObject,
  onSelectObject,
  activeProject,
  activeStageId,
  basemap,
  onOpenBasemapConfig,
  onQuickBasemapChange,
  layerOpacityById,
  objectRoute,
  heightClass = 'h-[360px] lg:h-[420px]',
}: {
  objects: SpatialObject[]
  selectedObject?: SpatialObject
  onSelectObject: (id: string) => void
  activeProject?: Project
  activeStageId?: string
  basemap: BasemapConfig
  onOpenBasemapConfig: () => void
  onQuickBasemapChange: (serviceType: BasemapConfig['serviceType']) => void
  layerOpacityById: Map<string, number>
  objectRoute: (obj: SpatialObject) => { to: string; label: string } | null
  heightClass?: string
}) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [center, setCenter] = useState<[number, number]>(() => {
    const first = objects[0] ? featureCentroid(objects[0].geometry) : null
    return first ?? DEFAULT_CENTER
  })
  const [zoom, setZoom] = useState(DEFAULT_ZOOM)
  const [dragging, setDragging] = useState<{ startX: number; startY: number; worldX: number; worldY: number } | null>(null)
  const [showLegend, setShowLegend] = useState(true)
  const [infoDismissed, setInfoDismissed] = useState(false)
  const [tileFailed, setTileFailed] = useState(false)

  const width = 820
  const height = 420
  const centerWorldX = lngToWorldX(center[0], zoom)
  const centerWorldY = latToWorldY(center[1], zoom)

  const toScreen = (lng: number, lat: number): [number, number] => [
    width / 2 + (lngToWorldX(lng, zoom) - centerWorldX),
    height / 2 + (latToWorldY(lat, zoom) - centerWorldY),
  ]

  const fitAll = () => {
    const allPts = objects.flatMap((obj) => extractPoints(obj.geometry))
    if (!allPts.length) {
      setCenter(DEFAULT_CENTER)
      setZoom(DEFAULT_ZOOM)
      return
    }
    const lngs = allPts.map(([lng]) => lng)
    const lats = allPts.map(([, lat]) => lat)
    const midLng = (Math.min(...lngs) + Math.max(...lngs)) / 2
    const midLat = (Math.min(...lats) + Math.max(...lats)) / 2
    const span = Math.max(Math.max(...lngs) - Math.min(...lngs), Math.max(...lats) - Math.min(...lats))
    const nextZoom = span < 0.02 ? 14 : span < 0.08 ? 12 : span < 0.3 ? 10 : 8
    setCenter([midLng, midLat])
    setZoom(nextZoom)
  }

  const locateSelected = () => {
    const target = selectedObject ?? objects[0]
    if (!target) {
      fitAll()
      return
    }
    const c = featureCentroid(target.geometry)
    if (c) {
      setCenter(c)
      setZoom((z) => Math.max(z, 13))
      setInfoDismissed(false)
    }
  }

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if ((event.target as HTMLElement).closest('button, a')) return
    event.currentTarget.setPointerCapture(event.pointerId)
    setDragging({
      startX: event.clientX,
      startY: event.clientY,
      worldX: centerWorldX,
      worldY: centerWorldY,
    })
  }

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (!dragging) return
    const dx = event.clientX - dragging.startX
    const dy = event.clientY - dragging.startY
    const nextLng = worldXToLng(dragging.worldX - dx, zoom)
    const nextLat = worldYToLat(dragging.worldY - dy, zoom)
    setCenter([Math.max(-179, Math.min(179, nextLng)), Math.max(-82, Math.min(82, nextLat))])
  }

  const handlePointerUp = () => setDragging(null)

  const handleWheel = (event: WheelEvent<HTMLDivElement>) => {
    event.preventDefault()
    setZoom((z) => Math.max(4, Math.min(18, z + (event.deltaY < 0 ? 1 : -1))))
  }

  const useRealTiles = basemap.serviceType !== '演示底图' && Boolean(basemap.token.trim()) && !tileFailed

  const tiles = useMemo(() => {
    if (!useRealTiles) return []
    const z = Math.round(zoom)
    const maxTile = Math.pow(2, z)
    const minTileX = Math.floor((centerWorldX - width / 2) / TILE_SIZE)
    const maxTileX = Math.floor((centerWorldX + width / 2) / TILE_SIZE)
    const minTileY = Math.floor((centerWorldY - height / 2) / TILE_SIZE)
    const maxTileY = Math.floor((centerWorldY + height / 2) / TILE_SIZE)
    const result: Array<{ key: string; left: number; top: number; urls: string[] }> = []
    for (let tx = minTileX; tx <= maxTileX; tx += 1) {
      for (let ty = minTileY; ty <= maxTileY; ty += 1) {
        if (ty < 0 || ty >= maxTile) continue
        const wrappedX = ((tx % maxTile) + maxTile) % maxTile
        const left = width / 2 + (tx * TILE_SIZE - centerWorldX)
        const top = height / 2 + (ty * TILE_SIZE - centerWorldY)
        result.push({
          key: `${z}-${tx}-${ty}`,
          left,
          top,
          urls: tiandituTileUrls(basemap, z, wrappedX, ty),
        })
      }
    }
    return result
  }, [basemap, centerWorldX, centerWorldY, useRealTiles, zoom])

  const selectedRoute = selectedObject ? objectRoute(selectedObject) : null

  return (
    <div
      ref={containerRef}
      role="application"
      aria-label="项目一张图交互地图工作区"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={handlePointerUp}
      onPointerCancel={handlePointerUp}
      onWheel={handleWheel}
      className={cn(
        'relative w-full select-none overflow-hidden rounded-xl border border-border bg-surface-secondary',
        dragging ? 'cursor-grabbing' : 'cursor-grab',
        heightClass,
      )}
    >
      {/* Layer 1: Live Tianditu/WMTS Tiles OR Projected Schematic Graticule */}
      {useRealTiles ? (
        <div className="pointer-events-none absolute inset-0 overflow-hidden">
          {tiles.map((tile) =>
            tile.urls.map((url, idx) => (
              <img
                key={`${tile.key}-${idx}`}
                src={url}
                alt=""
                draggable={false}
                onError={() => setTileFailed(true)}
                className="absolute size-[256px] max-w-none"
                style={{ left: `${tile.left}px`, top: `${tile.top}px` }}
              />
            )),
          )}
        </div>
      ) : (
        <svg
          className="pointer-events-none absolute inset-0 size-full"
          viewBox={`0 0 ${width} ${height}`}
          preserveAspectRatio="xMidYMid slice"
          aria-hidden="true"
        >
          <defs>
            <pattern id="swhi-map-grid" width="48" height="48" patternUnits="userSpaceOnUse">
              <path
                d="M 48 0 L 0 0 0 48"
                fill="none"
                stroke="currentColor"
                strokeWidth="0.75"
                className="text-border/80"
              />
            </pattern>
          </defs>
          <rect width={width} height={height} fill="url(#swhi-map-grid)" />
          {/* Subtle schematic river & contour curves */}
          <path
            d={`M -40 ${height * 0.72} C ${width * 0.28} ${height * 0.56}, ${width * 0.55} ${height * 0.78}, ${width + 40} ${height * 0.34}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="12"
            className="text-domain-water/12"
          />
          <path
            d={`M -40 ${height * 0.72} C ${width * 0.28} ${height * 0.56}, ${width * 0.55} ${height * 0.78}, ${width + 40} ${height * 0.34}`}
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeDasharray="6 6"
            className="text-domain-water/35"
          />
        </svg>
      )}

      {/* Layer 2: Interactive GeoJSON Vector Features */}
      <svg
        className="absolute inset-0 size-full"
        viewBox={`0 0 ${width} ${height}`}
        preserveAspectRatio="xMidYMid slice"
      >
        {objects.map((obj) => {
          const isSelected = selectedObject?.id === obj.id
          const opacity = layerOpacityById.get(obj.layerId) ?? 1
          const colorClass =
            obj.type === '现场问题'
              ? 'text-domain-warning'
              : obj.type === '工程范围'
                ? 'text-domain-water'
                : obj.type === '成果'
                  ? 'text-domain-hydro'
                  : 'text-domain-gis'

          if (obj.geometry.type === 'Polygon') {
            const ring = obj.geometry.coordinates[0] ?? []
            const pts = ring.map(([lng, lat]) => toScreen(lng, lat).join(',')).join(' ')
            const centroid = featureCentroid(obj.geometry)
            const [cx, cy] = centroid ? toScreen(centroid[0], centroid[1]) : [0, 0]
            return (
              <g
                key={obj.id}
                style={{ opacity }}
                className={cn('cursor-pointer', colorClass)}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectObject(obj.id)
                  setInfoDismissed(false)
                }}
              >
                <polygon
                  points={pts}
                  fill="currentColor"
                  fillOpacity={isSelected ? 0.28 : 0.14}
                  stroke="currentColor"
                  strokeWidth={isSelected ? 2.5 : 1.5}
                />
                <text
                  x={cx}
                  y={cy}
                  textAnchor="middle"
                  className="fill-foreground text-[11px] font-medium"
                >
                  {obj.name}
                </text>
              </g>
            )
          }

          if (obj.geometry.type === 'LineString') {
            const pts = obj.geometry.coordinates.map(([lng, lat]) => toScreen(lng, lat).join(',')).join(' ')
            return (
              <polyline
                key={obj.id}
                points={pts}
                fill="none"
                stroke="currentColor"
                strokeWidth={isSelected ? 4 : 2.5}
                style={{ opacity }}
                className={cn('cursor-pointer', colorClass)}
                onClick={(e) => {
                  e.stopPropagation()
                  onSelectObject(obj.id)
                  setInfoDismissed(false)
                }}
              />
            )
          }

          const [px, py] = toScreen(obj.geometry.coordinates[0], obj.geometry.coordinates[1])
          return (
            <g
              key={obj.id}
              transform={`translate(${px}, ${py})`}
              style={{ opacity }}
              className={cn('cursor-pointer', colorClass)}
              onClick={(e) => {
                e.stopPropagation()
                onSelectObject(obj.id)
                setInfoDismissed(false)
              }}
            >
              {isSelected && <circle r="13" fill="currentColor" fillOpacity="0.2" />}
              <circle
                r={isSelected ? 7.5 : 6}
                fill="currentColor"
                stroke="var(--card)"
                strokeWidth="2"
              />
              <text
                x="11"
                y="4"
                className="fill-foreground text-[11px] font-medium"
              >
                {obj.name}
              </text>
            </g>
          )
        })}
      </svg>

      {/* Top-Left Status & Basemap Switcher Bar */}
      <div className="absolute left-3 top-3 z-10 flex max-w-[calc(100%-6rem)] flex-wrap items-center gap-1.5">
        <span className="inline-flex items-center gap-1.5 rounded-lg border border-border bg-card/95 px-2.5 py-1 text-supporting shadow-soft backdrop-blur-sm">
          <Compass size={13} className="text-primary" aria-hidden="true" />
          <strong className="font-medium text-foreground">{basemap.serviceName}</strong>
          <ToneBadge tone={useRealTiles ? 'success' : 'warning'}>
            {useRealTiles ? '实时底图' : tileFailed ? '底图不可达·已降级' : '演示底图'}
          </ToneBadge>
        </span>
        <div className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-card/95 p-0.5 shadow-soft backdrop-blur-sm">
          {(['演示底图', '天地图矢量', '天地图影像', '天地图地形'] as const).map((mode) => (
            <Button
              key={mode}
              type="button"
              size="xs"
              variant={basemap.serviceType === mode ? 'secondary' : 'ghost'}
              className="h-6 px-2 text-caption"
              onClick={() => {
                setTileFailed(false)
                onQuickBasemapChange(mode)
              }}
            >
              {mode.replace('天地图', '')}
            </Button>
          ))}
        </div>
      </div>

      {/* Top-Right Map Zoom & Locate Toolbar */}
      <div className="absolute right-3 top-3 z-10 flex flex-col gap-1 rounded-xl border border-border bg-card/95 p-1 shadow-soft backdrop-blur-sm">
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="放大地图"
          title="放大"
          onClick={() => setZoom((z) => Math.min(18, z + 1))}
        >
          <Plus size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="缩小地图"
          title="缩小"
          onClick={() => setZoom((z) => Math.max(4, z - 1))}
        >
          <Minus size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="回到全图"
          title="回到全图"
          onClick={fitAll}
        >
          <Maximize2 size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="定位当前选中对象"
          title="定位对象"
          onClick={locateSelected}
        >
          <MapPin size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="图层图例开关"
          title="图例"
          onClick={() => setShowLegend((v) => !v)}
        >
          <Layers3 size={14} />
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="icon-xs"
          aria-label="底图服务配置"
          title="底图设置（天地图授权）"
          onClick={onOpenBasemapConfig}
        >
          <Settings size={14} />
        </Button>
      </div>

      {/* Bottom-Left Coordinates & Legend */}
      <div className="absolute bottom-3 left-3 z-10 flex flex-col items-start gap-2">
        {showLegend && (
          <div className="rounded-xl border border-border bg-card/95 p-2 shadow-soft backdrop-blur-sm">
            <GisLegend items={legendItems} />
          </div>
        )}
        <div className="rounded-lg border border-border bg-card/90 px-2.5 py-1 font-mono text-caption tabular text-muted-foreground backdrop-blur-sm">
          {basemap.crs} · Z{zoom} · {center[0].toFixed(4)}°E, {center[1].toFixed(4)}°N · 演示坐标待测绘复核
        </div>
      </div>

      {/* Bottom-Right Feature Info Card */}
      {selectedObject && !infoDismissed && (
        <div className="absolute bottom-3 right-3 z-10 w-[min(320px,calc(100%-1.5rem))] rounded-xl border border-border bg-card/95 p-3 shadow-float backdrop-blur-md">
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-1.5">
                <strong className="truncate text-control font-semibold text-foreground">{selectedObject.name}</strong>
                <ObjectStatus label={selectedObject.type} />
              </div>
              <p className="mt-0.5 text-caption text-muted-foreground">
                {selectedObject.source}
              </p>
            </div>
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              aria-label="关闭信息卡"
              onClick={() => setInfoDismissed(true)}
            >
              <X size={13} />
            </Button>
          </div>
          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
            {activeProject && activeStageId ? (
              <Button asChild variant="ghost" size="xs" className="h-7 gap-1 px-2 text-primary">
                <Link to={`/projects/${activeProject.id}/stages/${activeStageId}/overview`}>
                  项目概况
                  <ArrowRight size={12} />
                </Link>
              </Button>
            ) : null}
            {selectedRoute ? (
              <Button asChild variant="outline" size="xs" className="h-7 gap-1">
                <Link to={selectedRoute.to}>
                  {selectedRoute.label}
                  <ArrowRight size={12} />
                </Link>
              </Button>
            ) : null}
          </div>
        </div>
      )}

      {/* Empty Overlay when project has no spatial objects */}
      {!objects.length && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
          <div className="rounded-xl border border-border bg-card/90 px-4 py-3 text-center shadow-soft backdrop-blur-sm">
            <p className="text-control font-medium text-foreground">
              {activeProject ? `「${activeProject.name}」当前待定位` : '当前筛选下无已定位空间对象'}
            </p>
            <p className="mt-0.5 text-supporting text-muted-foreground">
              无坐标项目不显示虚构点位；可导入 WGS84 GeoJSON 图层或配置底图服务。
            </p>
            {activeProject && <Status value={activeProject.status} />}
          </div>
        </div>
      )}
    </div>
  )
}
