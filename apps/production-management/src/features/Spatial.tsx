import { classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { loadMapProjects } from '@/services/enterprise-map'
import { useSystemHostStatus } from '@/integration/host-status'
import { useEffect, useState } from 'react'
import type { BasemapConfig, SpatialObject } from '@/types/domain'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { ArrowRight, FileUp, Layers3, MapPin, PanelLeftClose, PanelLeftOpen, Settings } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  Input,
  PageHeader,
  PageToolbar,
  Panel,
  RecordDrawer,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Slider,
  Switch,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  EngineeringAlert,
  Failure,
  FormField,
  GisLegend,
  KeyValue,
  ObjectStatus,
  SectionHeading,
  Select,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  Status,
  WorkspaceChoice,
  WorkspaceSplit,
  onTableViewportKeyDown,
  type DomainSwatch,
} from '@swhi/system-ui/patterns'
import { FileButton } from '@swhi/system-ui/ui/file-input'
import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useWorkspaceFilterDraft } from '@swhi/system-ui/lib/use-workspace-filter-draft'
import { mockDatabase, ServiceError } from '@/services/production'
import { InteractiveMapCanvas } from './spatial/InteractiveMapCanvas'
import { BasemapConfigDialog, maskApiToken } from './spatial/BasemapConfigDialog'
import { useS8 } from '@/stores/s8'
import { useProduction } from '@/stores/production'
import { GEOJSON_MAX_FILE_BYTES } from '@/services/spatial'

const coordinate = (value: number) => value.toFixed(5)
function coordinatesFor(geometry: { type: string; coordinates: unknown }) {
  const positions: number[][] = []
  const visit = (value: unknown) => {
    if (!Array.isArray(value)) return
    if (typeof value[0] === 'number' && typeof value[1] === 'number') positions.push(value as number[])
    else value.forEach(visit)
  }
  visit(geometry.coordinates)
  if (!positions.length) return '坐标不可用'
  if (geometry.type === 'Point') return `${coordinate(positions[0][1])}°N, ${coordinate(positions[0][0])}°E`
  const lng = positions.map((point) => point[0]); const lat = positions.map((point) => point[1])
  return `范围 ${coordinate(Math.min(...lat))}–${coordinate(Math.max(...lat))}°N, ${coordinate(Math.min(...lng))}–${coordinate(Math.max(...lng))}°E`
}

const compactMapQuery = '(width < 64rem)'

const OBJECT_SWATCH: Record<string, DomainSwatch> = {
  工程范围: 'water',
  建筑物: 'hydro',
  勘探点: 'watch',
  现场问题: 'warning',
  成果: 'selected',
}

const GIS_LEGEND = [
  { id: 'extent', label: '工程范围', swatch: 'water' },
  { id: 'structure', label: '建筑物', swatch: 'hydro' },
  { id: 'borehole', label: '勘探点', swatch: 'watch' },
  { id: 'issue', label: '现场问题', swatch: 'warning' },
  { id: 'deliverable', label: '成果', swatch: 'selected' },
] as const

function objectSourcePath(item: SpatialObject, currentStageId?: string) {
  const stageId = item.stageId ?? currentStageId
  if (!stageId) return undefined
  const path = `/projects/${item.projectId}/stages/${stageId}`
  if (item.fieldIssueId) return `${path}/field-service?issue=${item.fieldIssueId}`
  if (item.taskId) return `${path}/tasks/${item.taskId}`
  return undefined
}

function ObjectDetails({ item, className }: { item: SpatialObject; className?: string }) {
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

function MapWorkspace({ onlyProjectId }: { onlyProjectId?: string }) {
  const production = useProduction((state) => state.data)
  const directoryError = useProduction((state) => state.directoryError)
  const reloadProduction = useProduction((state) => state.load)
  const actorId = useProduction((state) => state.actorId)
  const spatial = useS8((state) => state.data)
  const enterprise = useSystemHostStatus(s => s.hosted && s.businessAuth === 'authenticated')
  const [points, setPoints] = useState<Awaited<ReturnType<typeof loadMapProjects>>>()
  const [mapError, setMapError] = useState<ServiceError | null>(null)
  const [mapRev, setMapRev] = useState(0)
  const catalog = spatial?.projects
  useEffect(() => {
    if (!enterprise || !catalog) {
      setMapError(null)
      return
    }
    const controller = new AbortController()
    let active = true
    setMapError(null)
    Promise.resolve()
      .then(() => (active ? loadMapProjects(catalog, onlyProjectId, controller.signal) : undefined))
      .then(
        value => {
          if (active && value) {
            setPoints(value)
            setMapError(null)
          }
        },
        error => {
          if (!active || controller.signal.aborted) return
          const classified = classifyEnterpriseApiError(error)
          setMapError(
            new ServiceError(classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR', classified.message),
          )
          notify.error(classified.message)
        },
      )
    return () => {
      active = false
      controller.abort()
    }
  }, [catalog, enterprise, onlyProjectId, mapRev])
  const data = enterprise && spatial && points ? { ...spatial, ...points } : spatial
  const importGeoJson = useS8((state) => state.importGeoJson)
  const saveLayerPreference = useS8((state) => state.saveLayerPreference)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const region = params.get('region') ?? ''
  const basin = params.get('basin') ?? ''
  const stageFilter = params.get('stage') ?? ''
  const statusFilter = params.get('status') ?? ''
  const typeFilter = params.get('objectType') ?? ''
  const projectType = params.get('projectType') ?? ''
  const leadFilter = params.get('lead') ?? ''
  const appliedFilters = { q: query, region, basin, stage: stageFilter, status: statusFilter, projectType, lead: leadFilter }
  const [draft, updateDraft] = useWorkspaceFilterDraft(appliedFilters)
  const applySearch = () => {
    const next = new URLSearchParams(params)
    const submitted = { ...draft, q: draft.q.trim() }
    for (const [key, value] of Object.entries(submitted)) {
      if (value) next.set(key, value)
      else next.delete(key)
    }
    if (next.toString() !== params.toString()) setParams(next, { replace: true })
    updateDraft(submitted)
  }
  const updateParam = (key: string, value: string) => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value) next.set(key, value)
    else next.delete(key)
    return next
  }, { replace: true })
  const setTypeFilter = (value: string) => updateParam('objectType', value)
  const [selectedProjectId, setSelectedProjectId] = useState(onlyProjectId ?? data?.projects[0]?.id ?? '')
  const [selectedObjectId, setSelectedObjectId] = useState('')
  const [compactMap, setCompactMap] = useState(() => window.matchMedia(compactMapQuery).matches)
  const { record, triggerRef, openPreview, closePreview } = useRecordPreview()
  useEffect(() => {
    const media = window.matchMedia(compactMapQuery)
    const update = () => {
      setCompactMap(media.matches)
      if (!media.matches) closePreview()
    }
    update()
    media.addEventListener('change', update)
    return () => media.removeEventListener('change', update)
  }, [closePreview])
  const [loadingFile, setLoadingFile] = useState(false)
  const [orderDrafts, setOrderDrafts] = useState<Record<string, string>>({})
  const [layerProjectId, setLayerProjectId] = useState(onlyProjectId ?? '')
  const indexView: 'objects' | 'layers' = params.get('view') === 'layers' ? 'layers' : 'objects'
  const setIndexView = (value: 'objects' | 'layers') => setParams((current) => {
    const next = new URLSearchParams(current)
    if (value === 'objects') next.delete('view')
    else next.set('view', value)
    return next
  }, { replace: true })
  const resetToolbarFilters = () => updateDraft({ region: '', basin: '', stage: '', status: '', projectType: '', lead: '' })
  const resetAllFilters = () => {
    resetToolbarFilters()
    updateDraft({ q: '' })
    setParams((current) => {
      const next = new URLSearchParams(current)
      for (const key of [...Object.keys(appliedFilters), 'objectType']) next.delete(key)
      return next
    }, { replace: true })
  }
  const isMaintainer = data?.releases.filter((item) => item.status === '已发布').sort((a, b) => b.version - a.version)[0]?.spatialMaintainerIds.includes(actorId) ?? false
  const projects = (data?.projects ?? []).filter((project) => !onlyProjectId || project.id === onlyProjectId)
  const stageName = (projectId: string) => production?.stages.find((stage) => stage.id === (production.projects.find((project) => project.id === projectId)?.currentStageId))?.name ?? '阶段待配置'
  const filteredProjects = projects.filter((project) => {
    const matchesQuery = !query || `${project.code} ${project.name} ${project.owner} ${project.leadId}`.toLowerCase().includes(query.toLowerCase())
    return matchesQuery && (!region || project.region === region) && (!basin || project.basin === basin) && (!statusFilter || project.status === statusFilter) && (!leadFilter || project.leadId === leadFilter) && (!stageFilter || stageName(project.id) === stageFilter) && (!projectType || project.type === projectType)
  })
  const activeProjectId = onlyProjectId ?? (filteredProjects.some((project) => project.id === selectedProjectId) ? selectedProjectId : filteredProjects[0]?.id ?? '')
  const activeProject = projects.find((project) => project.id === activeProjectId)
  const activeProjectName = activeProject?.name
  const locatedProjectCount = filteredProjects.filter((project) =>
    (data?.objects ?? []).some((obj) => obj.projectId === project.id),
  ).length
  const unlocatedProjectCount = Math.max(0, filteredProjects.length - locatedProjectCount)
  const [listCollapsed, setListCollapsed] = useState(Boolean(onlyProjectId))
  const [basemapDialogOpen, setBasemapDialogOpen] = useState(false)
  const [basemap, setBasemap] = useState<BasemapConfig>(() => ({ ...(production?.basemapConfig ?? mockDatabase.basemapConfig) }))
  const saveBasemap = (next: BasemapConfig) => {
    if (!enterprise && !Object.isFrozen(mockDatabase)) {
      mockDatabase.basemapConfig = { ...next }
    }
    setBasemap(next)
  }
  const layerProject = (onlyProjectId ?? layerProjectId) || activeProjectId
  const projectLayers = (data?.layers ?? []).filter((layer) => !layer.projectId || layer.projectId === activeProjectId)
  const objects = (data?.objects ?? []).filter((item) => item.projectId === activeProjectId && projectLayers.some((layer) => layer.id === item.layerId && layer.status === '已发布'))
  const preferences = new Map((data?.preferences ?? []).map((item) => [item.layerId, item]))
  const visibleObjects = objects.filter((item) => preferences.get(item.layerId)?.visible ?? projectLayers.find((layer) => layer.id === item.layerId)?.visible)
    .filter((item) => !typeFilter || item.type === typeFilter)
    .sort((left, right) => (preferences.get(left.layerId)?.order ?? projectLayers.find((layer) => layer.id === left.layerId)?.order ?? 0) - (preferences.get(right.layerId)?.order ?? projectLayers.find((layer) => layer.id === right.layerId)?.order ?? 0))
  const selectedObject = visibleObjects.find((item) => item.id === selectedObjectId) ?? visibleObjects[0]
  const previewObject = visibleObjects.find((item) => item.id === record.id)
  const activeProjectStage = production?.projects.find((item) => item.id === activeProjectId)?.currentStageId
  const previewSource = previewObject && objectSourcePath(previewObject, activeProjectStage)
  const run = (command: () => unknown) => {
    try {
      command()
    } catch (cause) {
      notify.error(messageOf(cause, '空间数据操作失败。'))
    }
  }
  const updatePreference = (layerId: string, key: 'visible' | 'order' | 'opacity', value: boolean | number) => {
    const layer = projectLayers.find((item) => item.id === layerId)
    if (!layer) return
    const existing = data?.preferences.find((item) => item.layerId === layerId && item.actorId === actorId)
    run(() => saveLayerPreference(actorId, layerId, {
      visible: key === 'visible' ? value as boolean : existing?.visible ?? layer.visible,
      order: key === 'order' ? value as number : existing?.order ?? layer.order,
      opacity: key === 'opacity' ? value as number : existing?.opacity ?? layer.opacity,
    }))
  }
  const importFile = async (file?: File) => {
    if (!file) return
    setLoadingFile(true)
    try {
      if (file.size > GEOJSON_MAX_FILE_BYTES) throw new Error('GeoJSON 文件超过 20 MB，未读取或发布；请简化图层后重试。')
      const text = await file.text()
      const layer = importGeoJson(actorId, layerProject, file.name, text)
      if (layer.status === '拒绝发布') notify.error(layer.errorReason)
      else notify.success(`图层已校验并发布 ${layer.featureIds.length} 个 Mock 要素`, { description: '精度仍需 GIS 归口验收。' })
    } catch (cause) { notify.error(messageOf(cause, '图层导入失败。')) }
    finally { setLoadingFile(false) }
  }
  if (!production || !data) return (
    <AppPage layout="viewport">
      <Panel className="flex min-h-0 flex-1 flex-col">
        <div className="grid flex-1 place-items-center p-4">
          <Empty title="空间数据正在加载" detail="请稍后重试。" />
        </div>
      </Panel>
    </AppPage>
  )

  const extraFilterCount = [basin, stageFilter, statusFilter, projectType, leadFilter].filter(Boolean).length
  const totalFilterCount = [region, basin, stageFilter, statusFilter, projectType, leadFilter].filter(Boolean).length

  return (
    <AppPage layout="viewport">
      <PageHeader
        title={onlyProjectId ? '项目空间地图' : '项目一张图'}
        meta={
          <>
            <ToneBadge tone="brand">筛选结果 {filteredProjects.length} 项</ToneBadge>
            <ToneBadge tone="success">已定位 {locatedProjectCount} 项</ToneBadge>
            {unlocatedProjectCount > 0 ? (
              <ToneBadge tone="neutral">待定位 {unlocatedProjectCount} 项</ToneBadge>
            ) : null}
          </>
        }
        actions={
          <>
            {!onlyProjectId && (
              <Button
                type="button"
                variant="outline"
                className="gap-1.5"
                aria-expanded={!listCollapsed}
                onClick={() => setListCollapsed((v) => !v)}
              >
                {listCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
                {listCollapsed ? '展开项目清单' : '收起项目清单'}
              </Button>
            )}
            <Button
              type="button"
              variant="outline"
              className="gap-1.5"
              onClick={() => setBasemapDialogOpen(true)}
            >
              <Settings size={14} />
              底图配置（{basemap.serviceType === '演示底图' ? '演示' : maskApiToken(basemap.token)}）
            </Button>
          </>
        }
      />

      {enterprise && (directoryError || mapError) ? (
        <div className="shrink-0" data-testid="spatial-enterprise-error">
          <Failure
            error={(directoryError ?? mapError)!}
            retry={() => {
              if (directoryError) void reloadProduction()
              setMapRev((v) => v + 1)
            }}
          />
        </div>
      ) : null}

      <PageToolbar
        variant="standalone"
        collapseBelow={760}
        aria-label="项目一张图筛选"
        search={
          <SearchInput
            id="spatial-project-search"
            aria-label="搜索项目"
            placeholder="项目名称、编号、业主"
            value={draft.q}
            onValueChange={(q) => updateDraft({ q })}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                event.preventDefault()
                applySearch()
              }
            }}
          />
        }
        filters={({ isCompact }) => {
          const regionOptions = [
            { value: '', label: '全部区域' },
            ...[...new Set(projects.map((item) => item.region).filter(Boolean))].map((value) => ({
              value,
              label: value,
            })),
          ]
          return (
            <ToolbarGroup>
              {!isCompact ? (
                <SelectControl
                  width="compact"
                  label="项目区域"
                  value={draft.region}
                  onChange={(region) => updateDraft({ region })}
                  options={regionOptions}
                />
              ) : null}
              <ToolbarFilterPopover
                label={isCompact ? '筛选' : '更多筛选'}
                title="筛选项目范围"
                activeCount={isCompact ? totalFilterCount : extraFilterCount}
                onReset={resetToolbarFilters}
                resetLabel="重置筛选"
              >
                {isCompact ? (
                  <Select
                    label="区域"
                    ariaLabel="项目区域"
                    value={draft.region}
                    onChange={(region) => updateDraft({ region })}
                    options={regionOptions}
                  />
                ) : null}
                <div className="grid gap-3 sm:grid-cols-2">
                  <Select
                    label="流域"
                    ariaLabel="项目流域"
                    value={draft.basin}
                    onChange={(basin) => updateDraft({ basin })}
                    options={[
                      { value: '', label: '全部流域' },
                      ...[...new Set(projects.map((item) => item.basin).filter(Boolean))].map((value) => ({
                        value,
                        label: value,
                      })),
                    ]}
                  />
                  <Select
                    label="阶段"
                    ariaLabel="当前阶段"
                    value={draft.stage}
                    onChange={(stage) => updateDraft({ stage })}
                    options={[
                      { value: '', label: '全部阶段' },
                      ...[...new Set(projects.map((item) => stageName(item.id)))].map((value) => ({
                        value,
                        label: value,
                      })),
                    ]}
                  />
                  <Select
                    label="项目状态"
                    ariaLabel="项目状态"
                    value={draft.status}
                    onChange={(status) => updateDraft({ status })}
                    options={[
                      { value: '', label: '全部状态' },
                      ...['进行中', '已关闭'].map((value) => ({ value, label: value })),
                    ]}
                  />
                  <Select
                    label="工程类型"
                    ariaLabel="工程类型"
                    value={draft.projectType}
                    onChange={(projectType) => updateDraft({ projectType })}
                    options={[
                      { value: '', label: '全部类型' },
                      ...[...new Set(projects.map((item) => item.type).filter(Boolean))].map((value) => ({
                        value,
                        label: value,
                      })),
                    ]}
                  />
                </div>
                <Select
                  label="设总"
                  ariaLabel="项目设总"
                  value={draft.lead}
                  onChange={(lead) => updateDraft({ lead })}
                  options={[{ value: '', label: '全部设总' }, ...peopleOptions(production.people)]}
                />
                <div className="flex items-center justify-end border-t border-border pt-2">
                  <Button type="button" size="sm" onClick={applySearch}>
                    应用筛选
                  </Button>
                </div>
              </ToolbarFilterPopover>
              <Button type="button" variant="secondary" onClick={applySearch}>
                查询
              </Button>
            </ToolbarGroup>
          )
        }}
      />


      <WorkspaceSplit className={cn(listCollapsed && 'lg:grid-cols-[minmax(0,1fr)]!')}>
        {!listCollapsed && (
        <SelectionList
          title="项目清单"
          count={`筛选 ${filteredProjects.length} · 已定位 ${locatedProjectCount}`}
          icon={<MapPin />}
          ariaLabel="项目清单结果"
          empty={
            filteredProjects.length ? undefined : (
              <SelectionListEmpty
                title="没有符合条件的项目"
                detail="调整筛选条件，或切换回全部项目清单。"
                action={<Button type="button" variant="outline" size="sm" onClick={resetAllFilters}>清除条件</Button>}
              />
            )
          }
        >
          {filteredProjects.map((project) => {
            const objectCount = data.objects.filter((item) => item.projectId === project.id).length
            return (
              <SelectionRow
                key={project.id}
                selected={activeProjectId === project.id}
                onClick={() => setSelectedProjectId(project.id)}
                title={project.name}
                status={
                  objectCount ? (
                    <ToneBadge tone="success">已定位</ToneBadge>
                  ) : (
                    <ToneBadge tone="neutral">待定位</ToneBadge>
                  )
                }
                meta={
                  <>
                    <span className="block truncate">{project.code} · {project.region} · {project.basin}</span>
                    <span className="block truncate">
                      建设阶段：{stageName(project.id)} · 设总 {production.people.find((item) => item.id === project.leadId)?.name ?? '待配置'} ·{' '}
                      {objectCount ? (enterprise ? `${objectCount} 个空间对象` : `${objectCount} 个空间对象（演示坐标）`) : '待定位'}
                    </span>
                  </>
                }
              />
            )
          })}
        </SelectionList>
        )}

        <Panel key={activeProjectId} className="app-detail-view flex min-h-0 min-w-0 flex-col overflow-hidden" aria-label={activeProjectName ?? '项目详情'}>
          <div className="shrink-0 border-b border-border p-4">
            <SectionHeading
              title={activeProjectName ?? '请选择项目'}
              actions={activeProjectName && (
                <SegmentedControl
                  ariaLabel={`${activeProjectName}的空间视图`}
                  size="sm"
                  value={indexView}
                  onValueChange={setIndexView}
                  options={[
                    { value: 'objects', label: `空间对象 ${visibleObjects.length}`, icon: <MapPin size={14} aria-hidden="true" /> },
                    { value: 'layers', label: `专题图层 ${projectLayers.length}`, icon: <Layers3 size={14} aria-hidden="true" /> },
                  ]}
                />
              )}
            />
          </div>

          {!activeProjectName ? (
            <Empty title="请选择项目" />
          ) : indexView === 'objects' ? (
            <ScrollArea className="min-h-0 flex-1 focus-visible:outline-none" contentClassName="flex flex-col gap-3 p-4" viewportProps={{ role: 'region', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '空间对象工作区' }}>
              <InteractiveMapCanvas
                objects={visibleObjects}
                selectedObject={selectedObject}
                onSelectObject={setSelectedObjectId}
                activeProject={activeProject}
                activeStageId={activeProjectStage}
                basemap={basemap}
                onOpenBasemapConfig={() => setBasemapDialogOpen(true)}
                onQuickBasemapChange={(serviceType) => {
                  const next: BasemapConfig = {
                    ...basemap,
                    serviceType,
                    serviceName: serviceType === '演示底图' ? '演示底图（离线示意）' : `${serviceType}服务`,
                  }
                  saveBasemap(next)
                }}
                layerOpacityById={
                  new Map(
                    projectLayers.map((layer) => [
                      layer.id,
                      preferences.get(layer.id)?.opacity ?? layer.opacity,
                    ]),
                  )
                }
                objectRoute={(obj) => {
                  const to = objectSourcePath(obj, activeProjectStage)
                  if (!to) return null
                  return {
                    to,
                    label: obj.fieldIssueId ? '查看现场问题' : obj.taskId ? '查看关联任务' : '查看成果交付',
                  }
                }}
              />

              <div className="flex shrink-0 flex-col gap-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex items-center gap-2">
                  <span className="text-supporting font-medium text-muted-foreground">对象类型</span>
                  <SelectControl
                    label="空间对象类型"
                    size="sm"
                    width="compact"
                    value={typeFilter}
                    onChange={setTypeFilter}
                    options={[
                      { value: '', label: '全部对象' },
                      ...['工程范围', '建筑物', '勘探点', '现场问题', '成果'].map((value) => ({ value, label: value })),
                    ]}
                  />
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link
                    to={
                      activeProjectId
                        ? `/projects/${activeProjectId}/stages/${production.projects.find((item) => item.id === activeProjectId)?.currentStageId}/field-service`
                        : '/projects'
                    }
                  >
                    新增现场问题
                  </Link>
                </Button>
              </div>
              <GisLegend items={GIS_LEGEND} />
              </div>

              <div className="grid min-h-[180px] flex-1 gap-4 lg:grid-cols-[minmax(0,1fr)_300px] lg:grid-rows-[minmax(0,1fr)]">
                <div className="flex min-h-0 flex-col overflow-hidden rounded-xl border border-border/80 bg-card">
                  <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2">
                      <MapPin size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                      <h3 className="truncate text-supporting font-medium text-foreground">空间对象</h3>
                    </div>
                    <span className="shrink-0 text-supporting tabular text-muted-foreground">{visibleObjects.length} 项</span>
                  </div>
                  <ScrollArea className="min-h-0 flex-1" contentClassName="p-2" viewportProps={{ role: 'list', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '空间对象列表' }}>
                  {visibleObjects.map((item) => {
                    const layer = projectLayers.find((entry) => entry.id === item.layerId)
                    const path = objectSourcePath(item, activeProjectStage)
                    const selected = selectedObject?.id === item.id
                    return (
                      <div
                        key={item.id}
                        role="listitem"
                        data-selected={selected}
                        className="mb-1 flex min-w-0 items-center gap-1 rounded-xl pr-1.5 transition-colors last:mb-0 hover:bg-surface-secondary/80 data-[selected=true]:bg-accent/70 data-[selected=true]:ring-1 data-[selected=true]:ring-inset data-[selected=true]:ring-primary/20"
                      >
                        <WorkspaceChoice
                          selected={selected}
                          aria-haspopup={compactMap ? 'dialog' : undefined}
                          onClick={(event) => {
                            setSelectedObjectId(item.id)
                            if (compactMap) openPreview(item.id, event.currentTarget)
                          }}
                          className="flex flex-1 items-start gap-2.5 rounded-lg px-2.5 py-2 hover:bg-transparent data-[selected=true]:bg-transparent data-[selected=true]:hover:bg-transparent"
                        >
                          <span
                            className={cn(
                              'mt-0.5 grid size-9 shrink-0 place-items-center rounded-lg transition-colors',
                              selected
                                ? 'bg-accent text-accent-foreground'
                                : 'bg-surface-secondary text-muted-foreground',
                            )}
                          >
                            <MapPin size={16} strokeWidth={1.75} aria-hidden="true" />
                          </span>
                          <span className="min-w-0 flex-1">
                            <strong className="line-clamp-2 text-control font-semibold text-foreground">{item.name}</strong>
                            <small className="mt-0.5 line-clamp-2 text-supporting leading-relaxed text-muted-foreground">
                              <ObjectStatus label={item.type} swatch={OBJECT_SWATCH[item.type] ?? 'neutral'} />
                              {' · '}
                              {layer?.name ?? '未命名图层'} · {coordinatesFor(item.geometry)}
                            </small>
                          </span>
                        </WorkspaceChoice>
                        {path ? (
                          <Button asChild variant="ghost" size="xs" className="shrink-0 px-2 text-supporting text-muted-foreground hover:bg-primary/10 hover:text-primary">
                            <Link to={path} aria-label={`打开来源：${item.name}`}>
                              打开来源
                              <ArrowRight aria-hidden="true" className="size-3.5" />
                            </Link>
                          </Button>
                        ) : null}
                      </div>
                    )
                  })}
                  {!visibleObjects.length ? (
                    <div className="p-2">
                      <SelectionListEmpty
                        title="当前项目没有可见对象"
                        detail="底图未接入时仍可通过左侧项目清单定位；授权空间维护岗可导入 WGS84 GeoJSON。"
                        icon={<MapPin size={18} strokeWidth={1.75} aria-hidden="true" />}
                      />
                    </div>
                  ) : null}
                  </ScrollArea>
                </div>

                {selectedObject ? (
                  <div className="hidden min-h-0 flex-col overflow-hidden rounded-xl bg-surface-secondary lg:flex">
                    <ScrollArea key={selectedObject.id} className="app-detail-view min-h-0 flex-1" contentClassName="p-4">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="text-control font-semibold text-foreground">对象信息</h3>
                        <ToneBadge tone="info">{selectedObject.type}</ToneBadge>
                      </div>
                      <dl className="mt-3">
                        <KeyValue label="名称">{selectedObject.name}</KeyValue>
                      </dl>
                      <ObjectDetails item={selectedObject} className="mt-3" />
                    </ScrollArea>
                  </div>
                ) : null}
              </div>
            </ScrollArea>
          ) : (
            <>
              {isMaintainer ? (
                <div className="shrink-0 space-y-2 border-b border-border bg-muted/30 p-4">
                  <div className="flex flex-wrap items-end gap-3">
                    <FormField label="导入项目" className="w-[220px]">
                      <SelectControl
                        label="GeoJSON 项目"
                        value={layerProject}
                        onChange={setLayerProjectId}
                        options={projects.map((item) => ({ value: item.id, label: item.name }))}
                      />
                    </FormField>
                    <FileButton
                      accept=".geojson,.json,application/geo+json,application/json"
                      disabled={loadingFile}
                      onSelect={(files) => void importFile(files[0])}
                    >
                      <FileUp size={14} aria-hidden="true" />
                      {loadingFile ? '校验中…' : '选择 GeoJSON'}
                    </FileButton>
                  </div>
                  <small className="block text-supporting leading-relaxed text-muted-foreground">
                    {enterprise
                      ? '仅接受声明 EPSG:4326 / WGS84 的 FeatureCollection。'
                      : '仅接受声明 EPSG:4326 / WGS84 的 FeatureCollection；此处仅保存 Mock 元数据，文件服务未接入。'}
                  </small>
                </div>
              ) : (
                <p className="shrink-0 border-b border-border bg-muted/30 px-4 py-3 text-supporting leading-relaxed text-muted-foreground">
                  当前身份可查看有权项目的空间清单；仅已配置空间维护岗可导入图层。
                </p>
              )}

              <ScrollArea className="min-h-0 flex-1 focus-visible:outline-none" viewportProps={{ role: 'region', tabIndex: 0, onKeyDown: onTableViewportKeyDown, 'aria-label': '专题图层工作区' }}>
                {projectLayers.map((layer) => {
                  const preference = data.preferences.find((item) => item.actorId === actorId && item.layerId === layer.id)
                  const visible = preference?.visible ?? layer.visible
                  const order = preference?.order ?? layer.order
                  const opacity = preference?.opacity ?? layer.opacity
                  return (
                    <article key={layer.id} className="space-y-3 border-b border-border p-4 last:border-b-0">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div className="min-w-0">
                          <strong className="block truncate text-control font-semibold text-foreground">{layer.name}</strong>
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
                                onCheckedChange={(checked) => updatePreference(layer.id, 'visible', checked)}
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
                                onChange={(event) => setOrderDrafts((current) => ({ ...current, [layer.id]: event.target.value }))}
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
                                    updatePreference(layer.id, 'order', parsed)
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
                              label={<>透明度 <span className="tabular">{Math.round(opacity * 100)}%</span></>}
                              className="w-auto"
                            >
                              <Slider
                                min={0}
                                max={1}
                                step={0.05}
                                value={[opacity]}
                                aria-label={`图层透明度：${layer.name}`}
                                aria-valuetext={`${Math.round(opacity * 100)}%`}
                                onValueChange={([value]) => updatePreference(layer.id, 'opacity', value)}
                                className="h-(--control-height)"
                              />
                            </FormField>
                          </div>
                          <small className="block text-supporting leading-relaxed text-muted-foreground">
                            {layer.featureIds.length} 个要素 · 所有者 {production.people.find((person) => person.id === layer.ownerId)?.name ?? '未知人员'} ·{' '}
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
          )}
        </Panel>
      </WorkspaceSplit>

      <p className="shrink-0 text-supporting leading-relaxed text-muted-foreground">
        {enterprise
          ? '空间对象与项目点位沿用当前账号的企业项目权限。'
          : '空间对象的任务、成果和现场问题链接沿用对应 Service 权限；坐标为 Mock 演示数据，不能用作工程测量或生产定位依据。'}
      </p>
      <BasemapConfigDialog
        open={basemapDialogOpen}
        onOpenChange={setBasemapDialogOpen}
        value={basemap}
        onSave={saveBasemap}
      />
      {previewObject && (
        <RecordDrawer
          direction="bottom"
          open={compactMap && indexView === 'objects' && record.open}
          onClose={closePreview}
          triggerRef={triggerRef}
          title={previewObject.name}
          description={previewObject.type}
          action={previewSource && (
            <Button asChild size="sm">
              <Link to={previewSource}>打开来源<ArrowRight aria-hidden="true" /></Link>
            </Button>
          )}
        >
          <ObjectDetails item={previewObject} />
        </RecordDrawer>
      )}
    </AppPage>
  )
}

function peopleOptions(people: Array<{ id: string; name: string }>) { return people.map((item) => ({ value: item.id, label: item.name })) }

export function ProjectMapIndex() { return <MapWorkspace /> }
export function ProjectMap() {
  const { projectId = '' } = useParams()
  return <MapWorkspace onlyProjectId={projectId} />
}
