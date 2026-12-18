import { PageTransitionShared } from '@swhi/system-ui/ui/page-transition'
import { AnimatePresence } from '@swhi/system-ui/motion'
import { useRecordPreview } from '@swhi/system-ui/lib/use-record-preview'
import { useWorkspaceFilterDraft } from '@swhi/system-ui/lib/use-workspace-filter-draft'
import {
  AppPage,
  Button,
  Checkbox,
  ContentSurface,
  ControlSizeProvider,
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
  PageHeader,
  PageToolbar,
  RecordDrawer,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  ToolbarGroup,
  cn,
  messageOf,
  notify,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  FilterPanel,
  KeyValue,
  Loading,
  Pager,
  ProjectPhase,
  ProjectStatus,
  RecordListRow,
  RecordMotionItem,
  RecordTable,
  RecordTableLink,
  RecordTableRow,
  Select,
  TaskProgress,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import {
  ArrowUpRight,
  ChevronRight,
  Dam,
  FileDown,
  FilePlus2,
  FolderKanban,
  LayoutGrid,
  List,
  ListFilter,
  MapPinned,
  RefreshCw,
  Sprout,
  Table2,
  Waves,
} from '@swhi/system-ui/icons'
import { useProduction, defaultQuery } from '@/stores/production'
import { usePlanning } from '@/stores/planning'
import { SavedViews } from '@/components/SavedViews'
import { EnterpriseArchivingPanel } from '@/features/EnterpriseArchivingPanel'
import { dateText, exportCsvFile, stagePath, taskSummary } from '@/app/utils'
import { currentPublishedPlan, planMilestones, planVersionNodes } from '@/app/planning-utils'
import { canAccessProject, canAccessProjectStage } from '@/services/production'
import type { ProjectQuery } from '@/types/domain'

type ProjectView = 'cards' | 'list' | 'table'
const pageSizes = [20, 50, 100]
const isProjectView = (value: string | null): value is ProjectView =>
  value === 'cards' || value === 'list' || value === 'table'

function ProjectTypeIcon({ type, size = 18 }: { type: string; size?: number }) {
  const Icon = type === '水库工程' ? Dam : type === '河道治理' ? Waves : type === '灌区工程' ? Sprout : FolderKanban
  return <Icon size={size} strokeWidth={1.7} aria-hidden="true" />
}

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
    pageSize: pageSizes.includes(Number(params.get('pageSize'))) ? Number(params.get('pageSize')) : 20,
  }
}

export function Projects() {
  const { data, list, serverProjects, listSource, listLoading, listError, snapshotVersion, queryProjects, exportProjects, scenario, actorId } = useProduction()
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
  const view: ProjectView = isProjectView(params.get('view')) ? (params.get('view') as ProjectView) : 'list'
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
    const store = useProduction.getState()
    if (store.listSource === 'api' && !store.serverProjects) void store.load()
    else void queryProjects(query)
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
  const visibleProjects = useMemo(() => {
    // Fix 2: In authenticated API mode, render directly from authoritative server DTOs (zero mockDatabase lookup!)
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
            sortOrder: 1,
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
          (item) => item.id === project.currentStageId && canAccessProjectStage(project.id, item.id, actorId),
        ) ?? data.stages.find((item) => item.projectId === project.id && canAccessProjectStage(project.id, item.id, actorId))
      if (!stage) return []
      const summary = taskSummary(data, stage.id)
      const publishedPlan = currentPublishedPlan(planning, project.id, stage.id)
      const node = planMilestones(planning, publishedPlan).find((milestone) => !milestone.done)
      const planRoot = planVersionNodes(planning, publishedPlan).find((item) => item.parentId === null)
      return [
        {
          project,
          stage,
          summary,
          node,
          planRoot,
          lead: personById.get(project.leadId),
        },
      ]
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
        // Storage can be unavailable in private or restricted contexts.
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

  if (!data) return null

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
    if (JSON.stringify(nextFilters) !== JSON.stringify(appliedFilters)) {
      change(nextFilters)
    }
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

  const activeFilterCount = [query.status, query.type, query.region, query.basin, query.leadId, query.stage].filter(Boolean)
    .length
  const accessibleProjects = data.projects.filter((project) => canAccessProject(project.id, actorId))
  const regions = [...new Set(accessibleProjects.map((project) => project.region).filter(Boolean))].sort()
  const basins = [...new Set(accessibleProjects.map((project) => project.basin).filter(Boolean))].sort()
  const stageNames = [
    ...new Set(
      data.stages
        .filter((stage) => canAccessProjectStage(stage.projectId, stage.id, actorId))
        .map((stage) => stage.name),
    ),
  ].sort()
  const previewProject = view === 'table' ? visibleProjects.find(({ project }) => project.id === preview.record.id) : undefined
  const selectedPageCount = visibleProjects.filter(({ project }) => selectedIds.includes(project.id)).length
  const allVisibleSelected = visibleProjects.length > 0 && selectedPageCount === visibleProjects.length
  const hasSomeSelected = selectedPageCount > 0 && !allVisibleSelected
  const isFiltered = Boolean(query.search) || activeFilterCount > 0
  const clearFilters = () => {
    const cleared = { search: '', status: '', type: '', region: '', basin: '', leadId: '', stage: '' }
    updateDraft(cleared)
    change(cleared)
  }
  // One empty-state decision for every view (cards / list / table)
  const emptyState = listLoading || listError
    ? null
    : list.total === 0
      ? (
          <Empty
            fill
            variant={isFiltered ? 'search' : 'locked'}
            title={isFiltered ? '没有符合条件的项目' : '暂无授权项目'}
            detail={
              isFiltered
                ? '调整项目名称、状态或工程类型、区域与流域筛选后重试。'
                : '可点击右上角“发起立项”申请新项目，或等待管理员授予项目权限。'
            }
            action={
              isFiltered ? (
                <Button variant="outline" size="sm" type="button" onClick={clearFilters}>
                  清除筛选
                </Button>
              ) : undefined
            }
          />
        )
      : !visibleProjects.length
        ? (
            <Empty
              fill
              variant="locked"
              title="项目阶段暂不可见"
              detail="当前身份的项目权限已变化，请刷新列表后重试。"
            />
          )
        : null

  async function downloadProjectCsv(selectedOnly = false) {
    setExporting(true)
    try {
      const currentData = useProduction.getState().data
      if (!currentData) throw new Error('项目数据尚未加载。')
      const filteredProjects = await exportProjects(query)
      const projects = selectedOnly
        ? filteredProjects.filter((project) => selectedIds.includes(project.id))
        : filteredProjects
      if (selectedOnly && !projects.length)
        throw new Error('所选项目已不在当前授权筛选范围内，请刷新项目列表。')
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
          ) ?? currentData.stages.find((item) => item.projectId === project.id && canAccessProjectStage(project.id, item.id, actorId))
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
      checked
        ? current.includes(projectId)
          ? current
          : [...current, projectId]
        : current.filter((id) => id !== projectId),
    )
  }

  function toggleVisibleProjects(checked: boolean) {
    setSelectedIds(checked ? visibleProjects.map(({ project }) => project.id) : [])
  }

  const sortOptions = [
    { value: 'updated', label: '最近更新' },
    { value: 'name', label: '项目名称 A–Z' },
  ]


  function changeWorkspaceTab(nextTab: 'projects' | 'archiving') {
    const next = new URLSearchParams(params)
    if (nextTab === 'projects') next.delete('tab')
    else next.set('tab', nextTab)
    setParams(next, { replace: true })
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="全部项目"
        meta={
          <div className="flex flex-wrap items-center gap-2">
            <ToneBadge tone="brand">
              {listLoading ? '正在核对访问范围' : `${list.total} 个授权项目`}
            </ToneBadge>
            <SegmentedControl
              ariaLabel="项目工作区模式"
              value={workspaceTab}
              onValueChange={(next) => changeWorkspaceTab(next === 'archiving' ? 'archiving' : 'projects')}
              options={[
                { value: 'projects', label: '项目列表' },
                { value: 'archiving', label: '工程与项目建档' },
              ]}
            />
          </div>
        }
        actions={
          workspaceTab === 'archiving' ? undefined : (
          <>
            <Button
              variant="outline"
              className="max-sm:w-(--control-height-sm) max-sm:gap-0 max-sm:px-0"
              onClick={refreshProjects}
              disabled={listLoading}
              title="刷新项目列表"
            >
              <RefreshCw size={14} className={listLoading ? 'animate-spin' : ''} />
              <span className="max-sm:sr-only">刷新</span>
            </Button>
            <Button
              variant="outline"
              className="max-sm:w-(--control-height-sm) max-sm:gap-0 max-sm:px-0"
              type="button"
              onClick={() => void downloadProjectCsv()}
              disabled={exporting}
              title={exporting ? '正在导出筛选结果' : '导出筛选结果'}
            >
              <FileDown size={14} />
              <span className="max-sm:sr-only">{exporting ? '正在导出' : '导出筛选结果'}</span>
            </Button>
            <Button asChild>
              <Link to="/applications/new">
                <FilePlus2 size={14} />
                发起立项
              </Link>
            </Button>
          </>
          )
        }
      />

      {workspaceTab === 'archiving' ? (
        <EnterpriseArchivingPanel />
      ) : (
      <>
      <ContentSurface
        variant="card"
        data-list-source={listSource}
        aria-label="项目浏览与筛选"
      >
        <PageToolbar
          variant="attached"
          collapseBelow={940}
          aria-label="项目筛选与视图"
          search={
            <SearchInput
              id="project-search"
              aria-label="项目名称或编码"
              shortcut="/"
              placeholder="搜索项目名称、编码"
              value={draft.search}
              onChange={(search) => updateDraft({ search })}
              onSubmit={() => applySearch()}
            />
          }
          filters={({ isCompact }) => (
            <ToolbarGroup>
              {!isCompact ? (
                <>
                  <SelectControl
                    label="状态"
                    width="narrow"
                    value={draft.status}
                    onChange={(status) => {
                      updateDraft({ status })
                      change({ status })
                    }}
                    options={['全部状态', '进行中', '已关闭'].map((label, index) => ({
                      value: index ? label : '',
                      label,
                    }))}
                  />
                  <SelectControl
                    label="工程类型"
                    width="narrow"
                    value={draft.type}
                    onChange={(type) => {
                      updateDraft({ type })
                      change({ type })
                    }}
                    options={['全部类型', '水库工程', '河道治理', '灌区工程'].map((label, index) => ({
                      value: index ? label : '',
                      label,
                    }))}
                  />
                </>
              ) : null}
              <Dialog>
                <DialogTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    className="relative shrink-0"
                    aria-label={activeFilterCount ? `更多筛选，已启用 ${activeFilterCount} 项` : '更多筛选'}
                  >
                    <ListFilter size={16} aria-hidden="true" />
                    {isCompact ? '筛选' : '更多筛选'}
                    {activeFilterCount > 0 && (
                      <span
                        key={activeFilterCount}
                        className="app-view grid size-5 place-items-center rounded-full bg-primary text-caption text-primary-foreground"
                        aria-hidden="true"
                      >
                        {activeFilterCount}
                      </span>
                    )}
                  </Button>
                </DialogTrigger>
                <ControlSizeProvider value="default">
                  <DialogContent
                    className="sm:max-w-xl"
                    footer={
                      <DialogFooter>
                        <Button
                          type="button"
                          variant="outline"
                          onClick={() => {
                            const cleared = { status: '', type: '', region: '', basin: '', leadId: '', stage: '' }
                            updateDraft(cleared)
                            change(cleared)
                          }}
                        >
                          清除筛选
                        </Button>
                        <DialogClose asChild>
                          <Button type="button" onClick={applySearch}>
                            应用筛选
                          </Button>
                        </DialogClose>
                      </DialogFooter>
                    }
                  >
                    <DialogHeader>
                      <DialogTitle>更多筛选</DialogTitle>
                      <DialogDescription className="sr-only">
                        调整筛选条件后，点击应用筛选更新结果。
                      </DialogDescription>
                    </DialogHeader>
                    <FilterPanel>
                      {isCompact ? (
                        <>
                          <Select
                            label="状态"
                            width="standard"
                            value={draft.status}
                            onChange={(status) => updateDraft({ status })}
                            options={['全部状态', '进行中', '已关闭'].map((label, index) => ({
                              value: index ? label : '',
                              label,
                            }))}
                          />
                          <Select
                            label="工程类型"
                            width="standard"
                            value={draft.type}
                            onChange={(type) => updateDraft({ type })}
                            options={['全部类型', '水库工程', '河道治理', '灌区工程'].map((label, index) => ({
                              value: index ? label : '',
                              label,
                            }))}
                          />
                        </>
                      ) : null}
                      <Select
                        label="区域"
                        width="standard"
                        value={draft.region}
                        onChange={(region) => updateDraft({ region })}
                        options={[
                          { value: '', label: '全部区域' },
                          ...regions.map((value) => ({ value, label: value })),
                        ]}
                      />
                      <Select
                        label="流域"
                        width="standard"
                        value={draft.basin}
                        onChange={(basin) => updateDraft({ basin })}
                        options={[
                          { value: '', label: '全部流域' },
                          ...basins.map((value) => ({ value, label: value })),
                        ]}
                      />
                      <Select
                        label="设总"
                        width="standard"
                        value={draft.leadId}
                        onChange={(leadId) => updateDraft({ leadId })}
                        options={[
                          { value: '', label: '全部设总' },
                          ...data.people.map((person) => ({ value: person.id, label: person.name })),
                        ]}
                      />
                      <Select
                        label="包含阶段"
                        width="standard"
                        value={draft.stage}
                        onChange={(stage) => updateDraft({ stage })}
                        options={[
                          { value: '', label: '全部阶段' },
                          ...stageNames.map((value) => ({ value, label: value })),
                        ]}
                      />
                    </FilterPanel>
                    <div className="space-y-3 border-t border-border pt-4">
                      <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-3">
                          <SavedViews
                            storageKey={`swhi:saved-project-views:${actorId}`}
                            label="已保存的项目视图"
                            current={savedParams}
                            onApply={applySavedView}
                          />
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="text-supporting font-medium text-muted-foreground">排序</span>
                          <SelectControl
                            label="项目排序"
                            value={draft.sort}
                            onChange={(value) => {
                              const nextSort = value === 'name' ? 'name' : 'updated'
                              updateDraft({ sort: nextSort })
                              change({ sort: nextSort })
                            }}
                            options={sortOptions}
                            width="standard"
                          />
                        </div>
                      </div>
                    </div>
                  </DialogContent>
                </ControlSizeProvider>
              </Dialog>
              <Button type="button" variant="secondary" className="shrink-0" onClick={applySearch}>
                搜索
              </Button>
            </ToolbarGroup>
          )}
          end={
            <SegmentedControl
              ariaLabel="项目显示方式"
              value={view}
              onValueChange={changeView}
              options={[
                { value: 'cards', label: '卡片', icon: <LayoutGrid size={14} aria-hidden="true" /> },
                { value: 'list', label: '列表', icon: <List size={14} aria-hidden="true" /> },
                { value: 'table', label: '表格', icon: <Table2 size={14} aria-hidden="true" /> },
              ]}
            />
          }
        />

        {listError ? (
          <div className="p-3">
            <Failure error={listError} retry={refreshProjects} />
          </div>
        ) : null}

        {view === 'table' && selectedIds.length > 0 && (
          <div className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-2 border-b border-border bg-muted/40 px-3 py-2" aria-live="polite">
            <strong className="text-control font-semibold text-foreground">{selectedIds.length} 个项目已选</strong>
            <Button
              size="xs"
              type="button"
              onClick={() => void downloadProjectCsv(true)}
              disabled={exporting}
            >
              <FileDown size={13} />
              导出已选项目
            </Button>
            <Button variant="ghost" size="xs" className="text-muted-foreground" type="button" onClick={() => setSelectedIds([])}>
              清除选择
            </Button>
          </div>
        )}

        <ScrollArea
          ref={scrollRootRef}
          className={cn('flex-1', view === 'table' && 'lg:[&>[data-orientation=vertical]]:hidden')}
          contentClassName={cn(view === 'cards' ? 'p-4' : 'p-0', view === 'table' && 'lg:h-full')}
          viewportProps={{
            className: view === 'table' ? 'lg:overflow-y-hidden!' : undefined,
            'aria-busy': listLoading,
            role: 'region',
            'aria-label': '授权项目结果',
            tabIndex: 0,
            onKeyDown: onTableViewportKeyDown,
          }}
        >
          {listLoading && !list.ids.length ? (
            <div className="p-4"><Loading /></div>
          ) : emptyState ? (
            // Empty / filtered-out / permission-hidden states tile the whole results region
            // (Empty `fill`), never a small card pinned to the top or bottom.
            emptyState
          ) : (
              <div key={view} data-project-view={view} className={cn('app-view', view === 'table' && 'lg:flex lg:h-full lg:min-h-0 lg:flex-col')}>
                {view === 'cards' ? (
                  <div className="relative grid gap-4 md:grid-cols-2 xl:grid-cols-3">
                    <AnimatePresence initial={false} mode="popLayout">
                      {visibleProjects.map(({ project, stage, summary, node, planRoot, lead }) => (
                        <RecordMotionItem key={project.id} animateLayout={visibleProjects.length <= 24}>
                          <RecordListRow className="app-lift h-full rounded-2xl">
                            <div className="flex h-full flex-col rounded-2xl border border-border/85 bg-card p-4 transition-colors hover:bg-surface-secondary/40">
                              <div className="flex items-center justify-between gap-2">
                                <span className="inline-flex items-center gap-1.5 rounded-lg bg-surface-secondary px-2 py-1 text-supporting font-medium text-muted-foreground">
                                  <ProjectTypeIcon type={project.type} size={14} />
                                  {project.type}
                                </span>
                                <ProjectStatus value={project.status} />
                              </div>
                              <Link
                                data-row-action
                                className="mt-3 flex items-start justify-between gap-2 text-body font-semibold leading-snug text-foreground transition-colors hover:text-primary"
                                to={stagePath(project.id, stage.id)}
                                state={{ from: `/projects?${params}` }}
                              >
                                <span><PageTransitionShared name={`project-title-${project.id}-${view}`}>{project.name}</PageTransitionShared></span>
                                <ArrowUpRight size={16} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
                              </Link>
                              <p className="mt-1 text-supporting text-muted-foreground">
                                {project.code} · {project.region}
                                {project.basin ? ` · ${project.basin}` : ''}
                              </p>

                              <div className="mt-3 rounded-xl bg-surface-secondary p-3">
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-supporting text-muted-foreground">当前阶段</span>
                                  <ProjectPhase name={stage.name} current />
                                </div>
                                <p className="mt-1 text-supporting text-muted-foreground">
                                  {planRoot?.startDate ?? stage.start} — {planRoot?.endDate ?? stage.end} ·{' '}
                                  {planRoot ? '批准计划' : '阶段计划'}
                                </p>
                              </div>

                              <TaskProgress
                                className="mt-3"
                                value={summary.rate}
                                label="阶段任务完成率"
                                emptyLabel="无任务"
                                ariaLabel={summary.rate === null ? '当前阶段没有任务' : `当前阶段任务完成 ${summary.rate}%`}
                                detail={(
                                  <span className="flex items-center justify-between gap-2">
                                    <span>{summary.done} / {summary.total} 项已完成</span>
                                    <span>叶任务统计</span>
                                  </span>
                                )}
                              />

                              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border/80 pt-3">
                                <KeyValue label="项目设总">{lead?.name ?? '待任命'}</KeyValue>
                                <KeyValue label="下个计划节点">
                                  {node?.title ?? '暂无待完成节点'}
                                  {node ? (
                                    <span className="block text-supporting text-muted-foreground">{dateText(node.date)}</span>
                                  ) : null}
                                </KeyValue>
                              </dl>

                              <div className="mt-auto flex justify-end pt-3">
                                <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
                                  <Link
                                    to={`/projects/${project.id}/stages/${stage.id}/map`}
                                    state={{ from: `/projects?${params}` }}
                                  >
                                    <MapPinned size={13} />
                                    空间地图
                                  </Link>
                                </Button>
                              </div>
                            </div>
                          </RecordListRow>
                        </RecordMotionItem>
                      ))}
                    </AnimatePresence>
                  </div>
                ) : null}

                {view === 'list' ? (
                  <div className="@container overflow-hidden" role="list" aria-label="授权项目列表">
                    {visibleProjects.map(({ project, stage, summary, node, planRoot, lead }) => (
                      <RecordListRow
                        role="listitem"
                        key={project.id}
                        className="grid grid-cols-2 gap-x-4 gap-y-3 border-b border-border/80 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-surface-secondary/80 @min-[52rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_auto] @min-[52rem]:items-center"
                      >
                        <div className="col-span-2 flex min-w-0 items-start gap-3 @min-[52rem]:col-span-1">
                          <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-surface-secondary text-muted-foreground">
                            <ProjectTypeIcon type={project.type} size={17} />
                          </span>
                          <div className="min-w-0">
                            <div className="flex flex-wrap items-center gap-2">
                              <Link
                                data-row-action
                                to={stagePath(project.id, stage.id)}
                                state={{ from: `/projects?${params}` }}
                                className="min-w-0 text-control font-semibold wrap-anywhere text-foreground hover:text-primary"
                              >
                                <PageTransitionShared name={`project-title-${project.id}-${view}`}>{project.name}</PageTransitionShared>
                              </Link>
                              <ProjectStatus value={project.status} />
                            </div>
                            <p className="mt-1 text-supporting wrap-anywhere text-muted-foreground">
                              {project.code} · {project.type} · {project.region}
                              {project.basin ? ` · ${project.basin}` : ''}
                            </p>
                          </div>
                        </div>
                        <div className="col-span-2 min-w-0 space-y-1 @min-[52rem]:col-span-1">
                          <p className="text-supporting text-muted-foreground">当前阶段</p>
                          <ProjectPhase name={stage.name} current />
                          <p className="text-supporting tabular text-muted-foreground">
                            {planRoot?.startDate ?? stage.start} — {planRoot?.endDate ?? stage.end}
                          </p>
                        </div>
                        <TaskProgress
                          className="col-span-2 @min-[52rem]:col-span-1"
                          value={summary.rate}
                          label="任务完成"
                          detail={<span>{summary.done} / {summary.total} 项</span>}
                        />
                        <div className="col-span-2 min-w-0 space-y-1 @min-[52rem]:col-span-1">
                          <p className="text-supporting text-muted-foreground">项目设总 · 下个节点</p>
                          <p className="text-control font-medium wrap-anywhere text-foreground">
                            {lead?.name ?? '待任命'} · {node?.title ?? '暂无待完成节点'}
                          </p>
                          <p className="text-supporting text-muted-foreground">{node ? dateText(node.date) : '—'}</p>
                        </div>
                        <ChevronRight
                          className="hidden size-4 justify-self-end text-muted-foreground @min-[52rem]:block"
                          aria-hidden="true"
                        />
                      </RecordListRow>
                    ))}
                  </div>
                ) : null}

                {view === 'table' ? (
                  <div className="flex min-h-0 flex-1 flex-col">
                    <RecordTable viewportLabel="项目表格" viewportClassName="rounded-none border-0">
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead className="w-10 pl-3">
                            <Checkbox
                              aria-label="选择本页全部项目"
                              checked={allVisibleSelected ? true : hasSomeSelected ? 'indeterminate' : false}
                              onCheckedChange={(value) => toggleVisibleProjects(value === true)}
                            />
                          </TableHead>
                          <TableHead>项目 / 编码</TableHead>
                          <TableHead className="hidden lg:table-cell">类型与区域</TableHead>
                          <TableHead className="hidden sm:table-cell">当前阶段</TableHead>
                          <TableHead className="hidden lg:table-cell">阶段任务</TableHead>
                          <TableHead className="hidden xl:table-cell">设总</TableHead>
                          <TableHead className="hidden lg:table-cell">下个计划节点</TableHead>
                          <TableHead>状态</TableHead>
                          <TableHead className="w-16 pr-3 text-right">操作</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {visibleProjects.map(({ project, stage, summary, node, lead }) => (
                          <RecordTableRow key={project.id} data-state={selectedIds.includes(project.id) ? 'selected' : undefined}>
                            <TableCell className="pl-3">
                              <Checkbox
                                aria-label={`选择项目：${project.name}`}
                                checked={selectedIds.includes(project.id)}
                                onCheckedChange={(value) => toggleProject(project.id, value === true)}
                              />
                            </TableCell>
                            <TableCell>
                              <RecordTableLink
                                to={stagePath(project.id, stage.id)}
                                state={{ from: `/projects?${params}` }}
                                code={project.code}
                              >
                                <PageTransitionShared name={`project-title-${project.id}-${view}`}>{project.name}</PageTransitionShared>
                              </RecordTableLink>
                              <span className="mt-1 block text-supporting text-muted-foreground lg:hidden">
                                {project.type} · {project.region} · {stage.name}
                              </span>
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              {project.type}
                              <span className="mt-0.5 block text-supporting text-muted-foreground">
                                {project.region}
                                {project.basin ? ` · ${project.basin}` : ''}
                              </span>
                            </TableCell>
                            <TableCell className="hidden sm:table-cell">
                              {stage.name}
                              <span className="mt-0.5 block text-supporting text-muted-foreground">
                                {stage.start} — {stage.end}
                              </span>
                            </TableCell>
                            <TableCell className="hidden lg:table-cell">
                              <strong className="tabular">{summary.rate === null ? '—' : `${summary.rate}%`}</strong>
                              <span className="mt-0.5 block text-supporting text-muted-foreground">
                                {summary.done} / {summary.total} 项
                              </span>
                            </TableCell>
                            <TableCell className="hidden xl:table-cell">{lead?.name ?? '待任命'}</TableCell>
                            <TableCell className="hidden lg:table-cell">
                              {node?.title ?? '暂无待完成节点'}
                              {node ? (
                                <span className="mt-0.5 block text-supporting text-muted-foreground">{dateText(node.date)}</span>
                              ) : null}
                            </TableCell>
                            <TableCell>
                              <ProjectStatus value={project.status} />
                            </TableCell>
                            <TableCell className="pr-3 text-right">
                              <Button
                                type="button"
                                variant="ghost"
                                size="xs"
                                className="text-muted-foreground"
                                aria-haspopup="dialog"
                                aria-label={`快览项目：${project.name}`}
                                onClick={(event) => preview.openPreview(project.id, event.currentTarget)}
                              >
                                快览
                              </Button>
                            </TableCell>
                          </RecordTableRow>
                        ))}
                      </TableBody>
                    </RecordTable>
                  </div>
                ) : null}
              </div>
          )}
        </ScrollArea>

        {list.total > 0 ? (
          <Pager
            page={query.page}
            size={query.pageSize}
            total={list.total}
            onPage={(page) => change({ page })}
            onSize={(pageSize) => change({ pageSize })}
          />
        ) : null}
      </ContentSurface>
      {previewProject && (
        <RecordDrawer
          open={preview.record.open}
          onClose={preview.closePreview}
          triggerRef={preview.triggerRef}
          title={previewProject.project.name}
          description={`项目快览 · ${previewProject.project.code}`}
          action={
            <Button asChild className="w-full">
              <Link to={stagePath(previewProject.project.id, previewProject.stage.id)} state={{ from: `/projects?${params}` }}>
                打开项目
              </Link>
            </Button>
          }
        >
          <ProjectStatus value={previewProject.project.status} />
          <dl className="mt-4 grid gap-4">
            <KeyValue label="当前阶段">{previewProject.stage.name}</KeyValue>
            <KeyValue label="项目设总">{previewProject.lead?.name ?? '待任命'}</KeyValue>
            <KeyValue label="阶段任务完成率">
              <span className="tabular">
                {previewProject.summary.rate === null ? '暂无阶段任务' : `${previewProject.summary.rate}% · ${previewProject.summary.done} / ${previewProject.summary.total} 项`}
              </span>
            </KeyValue>
            <KeyValue label="下个计划节点">
              {previewProject.node ? `${previewProject.node.title} · ${dateText(previewProject.node.date)}` : '暂无待完成节点'}
            </KeyValue>
          </dl>
        </RecordDrawer>
      )}
      </>
      )}
    </AppPage>
  )
}
