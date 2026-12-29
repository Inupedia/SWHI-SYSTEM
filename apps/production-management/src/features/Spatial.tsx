import { Link, useParams } from 'react-router-dom'
import {
  ArrowRight,
  Layers3,
  MapPin,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  PageHeader,
  Panel,
  RecordDrawer,
  ScrollArea,
  SegmentedControl,
  SelectControl,
  ToneBadge,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  GisLegend,
  KeyValue,
  ObjectStatus,
  SectionHeading,
  SelectionList,
  SelectionListEmpty,
  SelectionRow,
  WorkspaceChoice,
  WorkspaceSplit,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { BasemapConfigDialog } from './spatial/BasemapConfigDialog'
import { DrawingMap } from './spatial/DrawingMap'
import { SpatialLayersPanel } from './spatial/SpatialLayersPanel'
import { SpatialToolbarFilters } from './spatial/SpatialToolbarFilters'
import { maskApiToken } from './spatial/basemap'
import {
  GIS_LEGEND,
  OBJECT_SWATCH,
  ObjectDetails,
  coordinatesFor,
  objectSourcePath,
} from './spatial/spatial-workspace-helpers'
import { useSpatialWorkspaceState } from './spatial/useSpatialWorkspaceState'

function MapWorkspace({ onlyProjectId }: { onlyProjectId?: string }) {
  const {
    production, data, actorId, enterprise, directoryError, mapError, retryMap,
    draft, updateDraft, applySearch, resetToolbarFilters, resetAllFilters,
    extraFilterCount, totalFilterCount, typeFilter, setTypeFilter,
    projects, filteredProjects, locatedProjectCount, unlocatedProjectCount,
    stageName, activeProjectId, activeProject, activeProjectName, activeProjectStage,
    setSelectedProjectId, listCollapsed, setListCollapsed,
    basemap, pending, configure, saveBasemap, switchBasemap,
    indexView, setIndexView, projectLayers, preferences, visibleObjects,
    selectedObject, setSelectedObjectId, compactMap, record, triggerRef,
    openPreview, closePreview, previewObject, previewSource,
    isMaintainer, layerProject, layerProjectId, setLayerProjectId,
    loadingFile, importFile, updatePreference,
  } = useSpatialWorkspaceState(onlyProjectId)

  if (!production || !data) {
    return (
      <AppPage layout="viewport">
        <Panel className="flex min-h-0 flex-1 flex-col">
          <div className="grid flex-1 place-items-center p-4">
            <Empty title="空间数据正在加载" detail="请稍后重试。" />
          </div>
        </Panel>
      </AppPage>
    )
  }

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
            <Button type="button" variant="outline" className="gap-1.5" onClick={() => configure(basemap)}>
              <Settings size={14} />
              底图配置（{basemap.serviceType === '演示底图' ? '内置底图' : maskApiToken(basemap.token)}）
            </Button>
          </>
        }
      />

      {enterprise && (directoryError || mapError) ? (
        <Failure
          testId="spatial-enterprise-error"
          error={(directoryError ?? mapError)!}
          retry={retryMap}
        />
      ) : null}

      <SpatialToolbarFilters
        projects={projects}
        people={production.people}
        draft={draft}
        updateDraft={updateDraft}
        stageName={stageName}
        extraFilterCount={extraFilterCount}
        totalFilterCount={totalFilterCount}
        onResetToolbarFilters={resetToolbarFilters}
        onApplySearch={applySearch}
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
                  action={
                    <Button type="button" variant="outline" size="sm" onClick={resetAllFilters}>
                      清除条件
                    </Button>
                  }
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
                      <span className="block truncate">
                        {project.code} · {project.region} · {project.basin}
                      </span>
                      <span className="block truncate">
                        建设阶段：{stageName(project.id)} · 设总{' '}
                        {production.people.find((item) => item.id === project.leadId)?.name ?? '待配置'} ·{' '}
                        {objectCount ? `${objectCount} 个空间对象` : '待定位'}
                      </span>
                    </>
                  }
                />
              )
            })}
          </SelectionList>
        )}

        <Panel
          key={activeProjectId}
          className="app-detail-view flex min-h-0 min-w-0 flex-col overflow-hidden"
          aria-label={activeProjectName ?? '项目详情'}
        >
          <div className="shrink-0 border-b border-border p-4">
            <SectionHeading
              title={activeProjectName ?? '请选择项目'}
              actions={
                activeProjectName && (
                  <SegmentedControl
                    ariaLabel={`${activeProjectName}的空间视图`}
                    size="sm"
                    value={indexView}
                    onValueChange={setIndexView}
                    options={[
                      {
                        value: 'objects',
                        label: `空间对象 ${visibleObjects.length}`,
                        icon: <MapPin size={14} aria-hidden="true" />,
                      },
                      {
                        value: 'layers',
                        label: `专题图层 ${projectLayers.length}`,
                        icon: <Layers3 size={14} aria-hidden="true" />,
                      },
                    ]}
                  />
                )
              }
            />
          </div>

          {!activeProjectName ? (
            <Empty title="请选择项目" />
          ) : indexView === 'objects' ? (
            <ScrollArea
              className="min-h-0 flex-1 focus-visible:outline-none"
              contentClassName="flex flex-col gap-3 p-4"
              viewportProps={{
                role: 'region',
                tabIndex: 0,
                onKeyDown: onTableViewportKeyDown,
                'aria-label': '空间对象工作区',
              }}
            >
              <DrawingMap
                key={activeProjectStage}
                layers={projectLayers}
                objects={visibleObjects}
                selectedObject={selectedObject}
                onSelectObject={setSelectedObjectId}
                activeProject={activeProject}
                activeStageId={activeProjectStage}
                basemap={basemap}
                onOpenBasemapConfig={() => configure(basemap)}
                onQuickBasemapChange={switchBasemap}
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
                        ...['工程范围', '建筑物', '勘探点', '现场问题', '成果'].map((value) => ({
                          value,
                          label: value,
                        })),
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
                    <span className="shrink-0 text-supporting tabular text-muted-foreground">
                      {visibleObjects.length} 项
                    </span>
                  </div>
                  <ScrollArea
                    className="min-h-0 flex-1"
                    contentClassName="p-2"
                    viewportProps={{
                      role: 'list',
                      tabIndex: 0,
                      onKeyDown: onTableViewportKeyDown,
                      'aria-label': '空间对象列表',
                    }}
                  >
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
                              <strong className="line-clamp-2 text-control font-semibold text-foreground">
                                {item.name}
                              </strong>
                              <small className="mt-0.5 line-clamp-2 text-supporting leading-relaxed text-muted-foreground">
                                <ObjectStatus label={item.type} swatch={OBJECT_SWATCH[item.type] ?? 'neutral'} />
                                {' · '}
                                {layer?.name ?? '未命名图层'} · {coordinatesFor(item.geometry)}
                              </small>
                            </span>
                          </WorkspaceChoice>
                          {path ? (
                            <Button
                              asChild
                              variant="ghost"
                              size="xs"
                              className="shrink-0 px-2 text-supporting text-muted-foreground hover:bg-primary/10 hover:text-primary"
                            >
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
            <SpatialLayersPanel
              isMaintainer={isMaintainer}
              enterprise={enterprise}
              projects={projects}
              people={production.people}
              actorId={actorId}
              layerProject={layerProject}
              layerProjectId={layerProjectId}
              onLayerProjectChange={setLayerProjectId}
              loadingFile={loadingFile}
              onImportFile={importFile}
              projectLayers={projectLayers}
              preferencesList={data.preferences}
              onUpdatePreference={updatePreference}
            />
          )}
        </Panel>
      </WorkspaceSplit>

      <p className="shrink-0 text-supporting leading-relaxed text-muted-foreground">
        {enterprise
          ? '空间对象与项目点位沿用当前账号的企业项目权限。'
          : '空间对象的任务、成果和现场问题链接沿用对应业务权限；当前坐标仅供空间概览定位，不作为工程测绘或生产定位依据。'}
      </p>
      {pending && (
        <BasemapConfigDialog
          open
          onOpenChange={() => configure(null)}
          value={pending}
          onSave={saveBasemap}
        />
      )}
      {previewObject && (
        <RecordDrawer
          direction="bottom"
          open={compactMap && indexView === 'objects' && record.open}
          onClose={closePreview}
          triggerRef={triggerRef}
          title={previewObject.name}
          description={previewObject.type}
          action={
            previewSource && (
              <Button asChild size="sm">
                <Link to={previewSource}>
                  打开来源
                  <ArrowRight aria-hidden="true" />
                </Link>
              </Button>
            )
          }
        >
          <ObjectDetails item={previewObject} />
        </RecordDrawer>
      )}
    </AppPage>
  )
}

export function ProjectMapIndex() {
  return <MapWorkspace />
}

export function ProjectMap() {
  const { projectId = '' } = useParams()
  return <MapWorkspace onlyProjectId={projectId} />
}
