import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { messageOf, notify } from '@swhi/system-ui'
import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useWorkspaceFilterDraft } from '@swhi/system-ui/lib/use-workspace-filter-draft'
import { currentPublishedPlan, planMilestones, planVersionNodes } from '@/app/planning-utils'
import { exportCsvFile, taskSummary } from '@/app/utils'
import { canAccessProject, canAccessProjectStage } from '@/services/production'
import { usePlanning } from '@/stores/planning'
import { defaultQuery, useProduction } from '@/stores/production'
import type { ProjectQuery } from '@/types/domain'
import type { ProjectView, VisibleProjectItem } from './ProjectResultsViews'

const PAGE_SIZES = [20, 50, 100]
const isProjectView = (value: string | null): value is ProjectView =>
  value === 'cards' || value === 'list' || value === 'table'

function selectedProjectQuery(params: URLSearchParams): ProjectQuery {
  return {
    search: params.get('search') ?? '',
    status: params.get('status') ?? '',
    type: params.get('type') ?? '',
    region: params.get('region') ?? '',
    basin: params.get('basin') ?? '',
    leadId: params.get('leadId') ?? '',
    stage: params.get('stage') ?? '',
    sort: params.get('sort') === 'name' ? 'name' : 'updated',
    page: Math.max(1, Number(params.get('page')) || 1),
    pageSize: PAGE_SIZES.includes(Number(params.get('pageSize')))
      ? Number(params.get('pageSize'))
      : 20,
  }
}

export function useProjectsWorkspace() {
  const {
    data,
    list,
    serverProjects,
    listSource,
    listLoading,
    listError,
    snapshotVersion,
    queryProjects,
    exportProjects,
    scenario,
    actorId,
  } = useProduction()
  const planning = usePlanning((state) => state.data)
  const [params, setParams] = useSearchParams()
  const scrollRootRef = useRef<HTMLDivElement>(null)
  const restoredScrollKey = useRef('')
  const scrollKey = `projects-scroll:${params.toString()}`
  const savedScrollTop = useMemo(() => {
    try {
      return Number(sessionStorage.getItem(scrollKey)) || 0
    } catch {
      return 0
    }
  }, [scrollKey])
  const [selection, setSelection] = useState<{ key: string; ids: string[] }>({ key: '', ids: [] })
  const [exporting, setExporting] = useState(false)
  const preview = useRecordPreview()
  const query = selectedProjectQuery(params)
  const sort = query.sort === 'name' ? 'name' : 'updated'
  const workspaceTab = params.get('tab') === 'archiving' ? 'archiving' : 'projects'
  const view: ProjectView = isProjectView(params.get('view'))
    ? (params.get('view') as ProjectView)
    : 'list'
  const queryKey = JSON.stringify(query)
  const selectionKey = `${queryKey}:${view}`
  const selectedIds = selection.key === selectionKey ? selection.ids : []
  const appliedFilters = {
    search: query.search,
    status: query.status,
    type: query.type,
    region: query.region,
    basin: query.basin,
    leadId: query.leadId,
    stage: query.stage,
    sort,
  } as const
  const [draft, updateDraft] = useWorkspaceFilterDraft(appliedFilters)
  const savedParams = {
    ...appliedFilters,
    pageSize: String(query.pageSize),
    view,
  }

  function refreshProjects() {
    void queryProjects(query)
  }

  const correctPage = useEffectEvent((lastPage: number) => {
    setParams(
      (old) => {
        const next = new URLSearchParams(old)
        next.set('page', String(lastPage))
        return next
      },
      { replace: true },
    )
  })

  useEffect(() => {
    let active = true
    const request = JSON.parse(queryKey) as ProjectQuery
    void queryProjects(request).then(() => {
      if (!active) return
      const result = useProduction.getState()
      if (result.listError) return
      const lastPage = Math.max(1, Math.ceil(result.list.total / request.pageSize))
      if (request.page > lastPage) correctPage(lastPage)
    })
    return () => {
      active = false
    }
  }, [queryKey, queryProjects, scenario, snapshotVersion])

  function setSelectedIds(next: string[] | ((current: string[]) => string[])) {
    setSelection((current) => {
      const currentIds = current.key === selectionKey ? current.ids : []
      return { key: selectionKey, ids: typeof next === 'function' ? next(currentIds) : next }
    })
  }

  const projectById = useMemo(
    () => new Map((data?.projects ?? []).map((project) => [project.id, project])),
    [data?.projects],
  )
  const personById = useMemo(
    () => new Map((data?.people ?? []).map((person) => [person.id, person])),
    [data?.people],
  )
  const visibleProjects: VisibleProjectItem[] = useMemo(() => {
    if (listSource === 'api' && serverProjects) {
      return serverProjects.map((item) => {
        const [parsedStart = '', parsedEnd = ''] = item.currentStageRange
          ? item.currentStageRange.split(' — ')
          : ['', '']
        const start = item.currentStageStart || parsedStart
        const end = item.currentStageEnd || parsedEnd
        return {
          project: {
            id: item.id,
            code: item.code,
            name: item.name,
            type: item.type,
            region: item.region,
            basin: item.basin,
            owner: item.owner,
            contract: item.contract,
            leadId: item.leadId,
            status: item.status,
            stageIds: [item.currentStageId],
            currentStageId: item.currentStageId,
            accessible: true,
            updatedAt: item.updatedAt,
            description: item.description,
          },
          stage: {
            id: item.currentStageId,
            projectId: item.id,
            name: item.currentStageName,
            status: item.status,
            start,
            end,
            approvedHours: 0,
          },
          summary: {
            total: item.taskStats.active,
            done: item.taskStats.completed,
            rate: item.taskStats.ratio,
          },
          node: item.nextMilestone
            ? {
                id: `${item.id}-next-ms`,
                title: item.nextMilestone.title,
                date: item.nextMilestone.date,
                done: false,
              }
            : undefined,
          planRoot: undefined,
          lead: item.leadName ? { id: item.leadId, name: item.leadName } : undefined,
        }
      })
    }
    if (!data) return []
    return list.ids.flatMap((id) => {
      const project = projectById.get(id)
      if (!project) return []
      const stage =
        data.stages.find(
          (item) =>
            item.id === project.currentStageId &&
            canAccessProjectStage(project.id, item.id, actorId),
        ) ??
        data.stages.find(
          (item) =>
            item.projectId === project.id && canAccessProjectStage(project.id, item.id, actorId),
        )
      if (!stage) return []
      const summary = taskSummary(data, stage.id)
      const publishedPlan = currentPublishedPlan(planning, project.id, stage.id)
      const node = planMilestones(planning, publishedPlan).find((milestone) => !milestone.done)
      const planRoot = planVersionNodes(planning, publishedPlan).find(
        (item) => item.parentId === null,
      )
      return [{ project, stage, summary, node, planRoot, lead: personById.get(project.leadId) }]
    })
  }, [actorId, data, list.ids, listSource, personById, planning, projectById, serverProjects])

  useEffect(() => {
    let root: HTMLDivElement | null = null
    let attachFrame = 0
    let persistFrame = 0
    const persist = () => {
      if (restoredScrollKey.current !== scrollKey) return
      const viewport = root?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')
      if (!viewport) return
      try {
        sessionStorage.setItem(scrollKey, String(viewport.scrollTop))
      } catch {
        // Ignore storage failures in restricted contexts.
      }
    }
    const onScroll = (event: Event) => {
      const target = event.target
      if (!(target instanceof HTMLElement) || target.getAttribute('data-slot') !== 'scroll-area-viewport') return
      cancelAnimationFrame(persistFrame)
      persistFrame = requestAnimationFrame(persist)
    }
    const attach = () => {
      root = scrollRootRef.current
      if (!root) {
        attachFrame = requestAnimationFrame(attach)
        return
      }
      root.addEventListener('scroll', onScroll, { capture: true, passive: true })
    }
    attach()
    return () => {
      cancelAnimationFrame(attachFrame)
      root?.removeEventListener('scroll', onScroll, { capture: true })
      cancelAnimationFrame(persistFrame)
    }
  }, [scrollKey])

  useLayoutEffect(() => {
    if (listLoading) return
    let frame = 0
    let cancelled = false
    const restore = () => {
      if (cancelled || restoredScrollKey.current === scrollKey) return
      const viewport = scrollRootRef.current?.querySelector<HTMLElement>('[data-slot="scroll-area-viewport"]')
      if (!viewport) {
        frame = requestAnimationFrame(restore)
        return
      }
      restoredScrollKey.current = scrollKey
      viewport.scrollTop = savedScrollTop
    }
    restore()
    return () => {
      cancelled = true
      cancelAnimationFrame(frame)
    }
  }, [scrollKey, savedScrollTop, listLoading, visibleProjects.length])

  function change(patch: Partial<ProjectQuery>) {
    const nextQuery = { ...query, page: 1, ...patch }
    const next = new URLSearchParams(params)
    Object.entries(nextQuery).forEach(([key, value]) => {
      const defaultValue = defaultQuery[key as keyof ProjectQuery]
      if (value === '' || value === defaultValue) next.delete(key)
      else next.set(key, String(value))
    })
    setSelectedIds([])
    setParams(next, { replace: true })
  }

  function applySearch() {
    const nextFilters = { ...draft, search: draft.search.trim() }
    if (JSON.stringify(nextFilters) !== JSON.stringify(appliedFilters)) change(nextFilters)
    updateDraft(nextFilters)
  }

  function changeView(nextView: ProjectView) {
    const next = new URLSearchParams(params)
    if (nextView === 'list') next.delete('view')
    else next.set('view', nextView)
    setParams(next, { replace: true })
    setSelectedIds([])
  }

  function applySavedView(saved: Record<string, string>) {
    const next = new URLSearchParams(saved)
    updateDraft(appliedFilters)
    next.set('page', '1')
    setParams(next, { replace: true })
    setSelectedIds([])
  }

  async function downloadProjectCsv(selectedOnly = false) {
    setExporting(true)
    try {
      const currentData = useProduction.getState().data
      if (!currentData) throw new Error('项目数据尚未加载。')
      const filteredProjects = await exportProjects(query)
      const projects = selectedOnly
        ? filteredProjects.filter((project) => selectedIds.includes(project.id))
        : filteredProjects
      if (selectedOnly && !projects.length) {
        throw new Error('所选项目已不在当前授权筛选范围内，请刷新项目列表。')
      }
      const columns = [
        '项目编码',
        '项目名称',
        '工程类型',
        '区域',
        '流域',
        '设总',
        '当前阶段',
        '阶段计划开始',
        '阶段计划结束',
        '项目状态',
      ]
      const rows = projects.map((project) => {
        const stage =
          currentData.stages.find(
            (item) => item.id === project.currentStageId && canAccessProjectStage(project.id, item.id, actorId),
          ) ??
          currentData.stages.find(
            (item) => item.projectId === project.id && canAccessProjectStage(project.id, item.id, actorId),
          )
        const person = currentData.people.find((item) => item.id === project.leadId)
        return [
          project.code,
          project.name,
          project.type,
          project.region,
          project.basin,
          project.leadName ?? person?.name,
          project.stageName ?? stage?.name,
          project.stageStart ?? stage?.start,
          project.stageEnd ?? stage?.end,
          project.status,
        ]
      })
      exportCsvFile(
        `项目清单${selectedOnly ? '-已选' : ''}-${new Date().toISOString().slice(0, 10)}.csv`,
        columns,
        rows,
      )
      notify.success(`已生成 ${projects.length} 个项目的 CSV 清单。`)
    } catch (cause) {
      notify.error(messageOf(cause, '项目清单导出失败，请检查当前筛选后重试。'))
    } finally {
      setExporting(false)
    }
  }

  function toggleProject(projectId: string, checked: boolean) {
    setSelectedIds((current) =>
      checked ? (current.includes(projectId) ? current : [...current, projectId]) : current.filter((id) => id !== projectId),
    )
  }

  function toggleVisibleProjects(checked: boolean) {
    setSelectedIds(checked ? visibleProjects.map(({ project }) => project.id) : [])
  }

  function changeWorkspaceTab(nextTab: 'projects' | 'archiving') {
    const next = new URLSearchParams(params)
    if (nextTab === 'projects') next.delete('tab')
    else next.set('tab', nextTab)
    setParams(next, { replace: true })
  }

  const activeFilterCount = [query.status, query.type, query.region, query.basin, query.leadId, query.stage].filter(
    Boolean,
  ).length
  const accessibleProjects = (data?.projects ?? []).filter((project) => canAccessProject(project.id, actorId))
  const regions = [...new Set(accessibleProjects.map((project) => project.region).filter(Boolean))].sort()
  const basins = [...new Set(accessibleProjects.map((project) => project.basin).filter(Boolean))].sort()
  const stageNames = [
    ...new Set(
      (data?.stages ?? [])
        .filter((stage) => canAccessProjectStage(stage.projectId, stage.id, actorId))
        .map((stage) => stage.name),
    ),
  ].sort()

  const clearFilters = () => {
    const cleared = { search: '', status: '', type: '', region: '', basin: '', leadId: '', stage: '' }
    updateDraft(cleared)
    change(cleared)
  }

  return {
    data,
    list,
    listSource,
    listLoading,
    listError,
    actorId,
    params,
    scrollRootRef,
    selectedIds,
    setSelectedIds,
    exporting,
    preview,
    query,
    workspaceTab,
    view,
    draft,
    updateDraft,
    savedParams,
    visibleProjects,
    activeFilterCount,
    regions,
    basins,
    stageNames,
    refreshProjects,
    change,
    applySearch,
    changeView,
    applySavedView,
    downloadProjectCsv,
    toggleProject,
    toggleVisibleProjects,
    changeWorkspaceTab,
    clearFilters,
  }
}
