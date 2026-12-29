import { useState } from 'react'
import { FileUp } from '@swhi/system-ui/icons'
import { Input, ScrollArea, SelectControl, Slider, Switch } from '@swhi/system-ui'
import {
  Empty,
  EngineeringAlert,
  FormField,
  Status,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import type { Person, Project, SpatialLayer, SpatialViewPreference } from '@/types/domain'

export interface SpatialLayersPanelProps {
  isMaintainer: boolean
  enterprise: boolean
  projects: Project[]
  people: Person[]
  actorId: string
  layerProject: string
  layerProjectId: string
  onLayerProjectChange: (projectId: string) => void
  loadingFile: boolean
  onImportFile: (file?: File) => Promise<void>
  projectLayers: SpatialLayer[]
  preferencesList: SpatialViewPreference[]
  onUpdatePreference: (
    layerId: string,
    key: 'visible' | 'order' | 'opacity',
    value: boolean | number,
  ) => void
}

export function SpatialLayersPanel({
  isMaintainer,
  enterprise,
  projects,
  people,
  actorId,
  layerProject,
  layerProjectId,
  onLayerProjectChange,
  loadingFile,
  onImportFile,
  projectLayers,
  preferencesList,
  onUpdatePreference,
}: SpatialLayersPanelProps) {
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({})

  return (
    <>
      {isMaintainer ? (
        <div className="shrink-0 space-y-2 border-b border-border bg-muted/30 p-4">
          <div className="flex flex-wrap items-end gap-3">
            <FormField label="导入项目" className="w-[220px]">
              <SelectControl
                label="GeoJSON 项目"
                value={layerProject}
                onChange={onLayerProjectChange}
                options={projects.map((item) => ({ value: item.id, label: item.name }))}
              />
            </FormField>
            <FileButton
              accept=".geojson,.json,application/geo+json,application/json"
              disabled={loadingFile}
              onSelect={(files) => void onImportFile(files[0])}
            >
              <FileUp size={14} aria-hidden="true" />
              {loadingFile ? '校验中…' : '选择 GeoJSON'}
            </FileButton>
          </div>
          <small className="block text-supporting leading-relaxed text-muted-foreground">
            {enterprise
              ? '仅接受声明 EPSG:4326 / WGS84 的 FeatureCollection。'
              : '仅接受声明 EPSG:4326 / WGS84 的 FeatureCollection；当前保存空间图层元数据。'}
          </small>
        </div>
      ) : (
        <p className="shrink-0 border-b border-border bg-muted/30 px-4 py-3 text-supporting leading-relaxed text-muted-foreground">
          当前账号可查看有权项目的空间清单；仅已配置空间维护岗可导入图层。
        </p>
      )}

      <ScrollArea
        className="min-h-0 flex-1 focus-visible:outline-none"
        viewportProps={{
          role: 'region',
          tabIndex: 0,
          onKeyDown: onTableViewportKeyDown,
          'aria-label': '专题图层工作区',
        }}
      >
        {projectLayers.map((layer) => {
          const preference = preferencesList.find(
            (item) => item.actorId === actorId && item.layerId === layer.id,
          )
          const visible = preference?.visible ?? layer.visible
          const order = preference?.order ?? layer.order
          const opacity = preference?.opacity ?? layer.opacity
          return (
            <article key={layer.id} className="space-y-3 border-b border-border p-4 last:border-b-0">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div className="min-w-0">
                  <strong className="block truncate text-control font-semibold text-foreground">
                    {layer.name}
                  </strong>
                  <small className="mt-0.5 block break-words font-mono text-supporting text-muted-foreground">
                    {layer.filename} · V{layer.version} · {layer.source} · {layer.crs}
                  </small>
                </div>
                <Status value={layer.status} />
              </div>
              {layer.status === '拒绝发布' ? (
                <EngineeringAlert level="emergency" title="图层拒绝发布">
                  {layer.errorReason}
                </EngineeringAlert>
              ) : (
                <>
                  <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[auto_120px_minmax(0,1fr)] lg:items-end">
                    <label className="flex h-10 items-center gap-2">
                      <Switch
                        checked={visible}
                        onCheckedChange={(checked) => onUpdatePreference(layer.id, 'visible', checked)}
                        aria-label={`显示图层：${layer.name}`}
                      />
                      <span className="text-control text-foreground">显示</span>
                    </label>
                    <FormField label="顺序">
                      <Input
                        type="number"
                        min="1"
                        step="1"
                        value={orderDrafts[layer.id] ?? String(order)}
                        aria-label={`图层顺序：${layer.name}`}
                        onChange={(event) =>
                          setOrderDrafts((current) => ({ ...current, [layer.id]: event.target.value }))
                        }
                        onBlur={() => {
                          const raw = orderDrafts[layer.id]
                          if (raw === undefined) return
                          const parsed = Math.floor(Number(raw))
                          setOrderDrafts((current) => {
                            const next = { ...current }
                            delete next[layer.id]
                            return next
                          })
                          if (Number.isFinite(parsed) && parsed >= 1 && parsed !== order) {
                            onUpdatePreference(layer.id, 'order', parsed)
                          }
                        }}
                        onKeyDown={(event) => {
                          if (event.key === 'Enter') {
                            event.currentTarget.blur()
                          }
                        }}
                        className="tabular"
                      />
                    </FormField>
                    <FormField
                      label={
                        <>
                          透明度 <span className="tabular">{Math.round(opacity * 100)}%</span>
                        </>
                      }
                      className="w-auto"
                    >
                      <Slider
                        min={0}
                        max={1}
                        step={0.05}
                        value={[opacity]}
                        aria-label={`图层透明度：${layer.name}`}
                        aria-valuetext={`${Math.round(opacity * 100)}%`}
                        onValueChange={([value]) => onUpdatePreference(layer.id, 'opacity', value)}
                        className="h-(--control-height)"
                      />
                    </FormField>
                  </div>
                  <small className="block text-supporting leading-relaxed text-muted-foreground">
                    {layer.featureIds.length} 个要素 · 所有者{' '}
                    {people.find((person) => person.id === layer.ownerId)?.name ?? '未知人员'} ·{' '}
                    {layerProjectId && layer.projectId === layerProjectId ? '当前项目图层' : '项目业务图层'}
                  </small>
                </>
              )}
            </article>
          )
        })}
        {!projectLayers.length ? (
          <div className="p-3">
            <Empty
              title="没有专题图层"
              detail="尚未关联或导入可用的空间业务图层。"
              className="min-h-[220px]"
            />
          </div>
        ) : null}
      </ScrollArea>
    </>
  )
}
