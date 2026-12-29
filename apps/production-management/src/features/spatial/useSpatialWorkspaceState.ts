import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { messageOf, notify } from '@swhi/system-ui'
import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useWorkspaceFilterDraft } from '@swhi/system-ui/lib/use-workspace-filter-draft'
import { classifyEnterpriseApiError } from '@/integration/enterprise-api'
import { useSystemHostStatus } from '@/integration/host-status'
import { loadMapProjects } from '@/services/enterprise-map'
import { mockDatabase, ServiceError } from '@/services/production'
import { GEOJSON_MAX_FILE_BYTES } from '@/services/spatial'
import { useProduction } from '@/stores/production'
import { useSpatial } from '@/stores/spatial'
import { compactMapQuery, objectSourcePath } from './spatial-workspace-helpers'
import { useBasemap } from './useBasemap'

export function useSpatialWorkspaceState(onlyProjectId?: string) {
  const production = useProduction((state) => state.data)
  const directoryError = useProduction((state) => state.directoryError)
  const reloadProduction = useProduction((state) => state.load)
  const actorId = useProduction((state) => state.actorId)
  const spatial = useSpatial((state) => state.data)
  const enterprise = useSystemHostStatus((s) => s.hosted && s.businessAuth === 'authenticated')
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
        (value) => {
          if (active && value) {
            setPoints(value)
            setMapError(null)
          }
        },
        (error) => {
          if (!active || controller.signal.aborted) return
          const classified = classifyEnterpriseApiError(error)
          setMapError(
            new ServiceError(
              classified.kind === 'forbidden' ? 'FORBIDDEN' : 'SERVICE_ERROR',
              classified.message,
            ),
          )
        },
      )
    return () => {
      active = false
      controller.abort()
    }
  }, [catalog, enterprise, onlyProjectId, mapRev])

  const data = enterprise && spatial && points ? { ...spatial, ...points } : spatial
  const importGeoJson = useSpatial((state) => state.importGeoJson)
  const saveLayerPreference = useSpatial((state) => state.saveLayerPreference)
  const [params, setParams] = useSearchParams()
  const query = params.get('q') ?? ''
  const region = params.get('region') ?? ''
  const basin = params.get('basin') ?? ''
  const stageFilter = params.get('stage') ?? ''
  const statusFilter = params.get('status') ?? ''
  const typeFilter = params.get('objectType') ?? ''
  const projectType = params.get('projectType') ?? ''
  const leadFilter = params.get('lead') ?? ''
  const appliedFilters = {
    q: query,
    region,
    basin,
    stage: stageFilter,
    status: statusFilter,
    projectType,
    lead: leadFilter,
  }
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

  const updateParam = (key: string, value: string) =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value) next.set(key, value)
        else next.delete(key)
        return next
      },
      { replace: true },
    )
  const setTypeFilter = (value: string) => updateParam('objectType', value)

  const [selectedProjectId, setSelectedProjectId] = useState(
    onlyProjectId ?? data?.projects[0]?.id ?? '',
  )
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
  const [layerProjectId, setLayerProjectId] = useState(onlyProjectId ?? '')
  const indexView: 'objects' | 'layers' = params.get('view') === 'layers' ? 'layers' : 'objects'
  const setIndexView = (value: 'objects' | 'layers') =>
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        if (value === 'objects') next.delete('view')
        else next.set('view', value)
        return next
      },
      { replace: true },
    )

  const resetToolbarFilters = () =>
    updateDraft({ region: '', basin: '', stage: '', status: '', projectType: '', lead: '' })
  const resetAllFilters = () => {
    resetToolbarFilters()
    updateDraft({ q: '' })
    setParams(
      (current) => {
        const next = new URLSearchParams(current)
        for (const key of [...Object.keys(appliedFilters), 'objectType']) next.delete(key)
        return next
      },
      { replace: true },
    )
  }

  const isMaintainer =
    (production?.systemConfigReleases ?? [])
      .filter((item) => item.status === '已发布')
      .sort((a, b) => b.version - a.version)[0]
      ?.spatialMaintainerIds.includes(actorId) ?? false
  const projects = (data?.projects ?? []).filter(
    (project) => !onlyProjectId || project.id === onlyProjectId,
  )
  const stageName = (projectId: string) =>
    production?.stages.find(
      (stage) =>
        stage.id === production.projects.find((project) => project.id === projectId)?.currentStageId,
    )?.name ?? '阶段待配置'

  const filteredProjects = projects.filter((project) => {
    const matchesQuery =
      !query ||
      `${project.code} ${project.name} ${project.owner} ${project.leadId}`
        .toLowerCase()
        .includes(query.toLowerCase())
    return (
      matchesQuery &&
      (!region || project.region === region) &&
      (!basin || project.basin === basin) &&
      (!statusFilter || project.status === statusFilter) &&
      (!leadFilter || project.leadId === leadFilter) &&
      (!stageFilter || stageName(project.id) === stageFilter) &&
      (!projectType || project.type === projectType)
    )
  })

  const activeProjectId =
    onlyProjectId ??
    (filteredProjects.some((project) => project.id === selectedProjectId)
      ? selectedProjectId
      : (filteredProjects[0]?.id ?? ''))
  const activeProject = projects.find((project) => project.id === activeProjectId)
  const activeProjectName = activeProject?.name
  const locatedProjectCount = filteredProjects.filter((project) =>
    (data?.objects ?? []).some((obj) => obj.projectId === project.id),
  ).length
  const unlocatedProjectCount = Math.max(0, filteredProjects.length - locatedProjectCount)
  const [listCollapsed, setListCollapsed] = useState(Boolean(onlyProjectId))
  const { basemap, pending, configure, saveBasemap, switchBasemap } = useBasemap(
    production?.basemapConfig ?? mockDatabase.basemapConfig,
    enterprise ? undefined : mockDatabase,
  )

  const layerProject = (onlyProjectId ?? layerProjectId) || activeProjectId
  const projectLayers = (data?.layers ?? []).filter(
    (layer) => !layer.projectId || layer.projectId === activeProjectId,
  )
  const objects = (data?.objects ?? []).filter(
    (item) =>
      item.projectId === activeProjectId &&
      projectLayers.some((layer) => layer.id === item.layerId && layer.status === '已发布'),
  )
  const preferences = new Map((data?.preferences ?? []).map((item) => [item.layerId, item]))
  const visibleObjects = objects
    .filter(
      (item) =>
        preferences.get(item.layerId)?.visible ??
        projectLayers.find((layer) => layer.id === item.layerId)?.visible,
    )
    .filter((item) => !typeFilter || item.type === typeFilter)
    .sort(
      (left, right) =>
        (preferences.get(left.layerId)?.order ??
          projectLayers.find((layer) => layer.id === left.layerId)?.order ??
          0) -
        (preferences.get(right.layerId)?.order ??
          projectLayers.find((layer) => layer.id === right.layerId)?.order ??
          0),
    )
  const selectedObject =
    visibleObjects.find((item) => item.id === selectedObjectId) ?? visibleObjects[0]
  const previewObject = visibleObjects.find((item) => item.id === record.id)
  const activeProjectStage = production?.projects.find((item) => item.id === activeProjectId)
    ?.currentStageId
  const previewSource = previewObject && objectSourcePath(previewObject, activeProjectStage)

  const updatePreference = (
    layerId: string,
    key: 'visible' | 'order' | 'opacity',
    value: boolean | number,
  ) => {
    const layer = projectLayers.find((item) => item.id === layerId)
    if (!layer) return
    const existing = data?.preferences.find(
      (item) => item.layerId === layerId && item.actorId === actorId,
    )
    try {
      saveLayerPreference(actorId, layerId, {
        visible: key === 'visible' ? (value as boolean) : (existing?.visible ?? layer.visible),
        order: key === 'order' ? (value as number) : (existing?.order ?? layer.order),
        opacity: key === 'opacity' ? (value as number) : (existing?.opacity ?? layer.opacity),
      })
    } catch (cause) {
      notify.error(messageOf(cause, '空间数据操作失败。'))
    }
  }

  const importFile = async (file?: File) => {
    if (!file) return
    setLoadingFile(true)
    try {
      if (file.size > GEOJSON_MAX_FILE_BYTES) {
        throw new Error('GeoJSON 文件超过 20 MB，未读取或发布；请简化图层后重试。')
      }
      const text = await file.text()
      const layer = importGeoJson(actorId, layerProject, file.name, text)
      if (layer.status === '拒绝发布') notify.error(layer.errorReason)
      else {
        notify.success(`图层已校验并发布 ${layer.featureIds.length} 个空间要素`, {
          description: '精度仍需 GIS 归口验收。',
        })
      }
    } catch (cause) {
      notify.error(messageOf(cause, '图层导入失败。'))
    } finally {
      setLoadingFile(false)
    }
  }

  const extraFilterCount = [basin, stageFilter, statusFilter, projectType, leadFilter].filter(
    Boolean,
  ).length
  const totalFilterCount = [
    region,
    basin,
    stageFilter,
    statusFilter,
    projectType,
    leadFilter,
  ].filter(Boolean).length

  return {
    production,
    data,
    actorId,
    enterprise,
    directoryError,
    mapError,
    retryMap: () => {
      if (directoryError) void reloadProduction()
      setMapRev((v) => v + 1)
    },
    draft,
    updateDraft,
    updateParam,
    applySearch,
    resetToolbarFilters,
    resetAllFilters,
    extraFilterCount,
    totalFilterCount,
    typeFilter,
    setTypeFilter,
    projects,
    filteredProjects,
    locatedProjectCount,
    unlocatedProjectCount,
    stageName,
    activeProjectId,
    activeProject,
    activeProjectName,
    activeProjectStage,
    setSelectedProjectId,
    listCollapsed,
    setListCollapsed,
    basemap,
    pending,
    configure,
    saveBasemap,
    switchBasemap,
    indexView,
    setIndexView,
    projectLayers,
    preferences,
    visibleObjects,
    selectedObject,
    setSelectedObjectId,
    compactMap,
    record,
    triggerRef,
    openPreview,
    closePreview,
    previewObject,
    previewSource,
    isMaintainer,
    layerProject,
    layerProjectId,
    setLayerProjectId,
    loadingFile,
    importFile,
    updatePreference,
  }
}
