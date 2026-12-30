import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  ToneBadge,
  ToolbarGroup,
  notify,
} from '@swhi/system-ui'
import { Empty, Loading, onTableViewportKeyDown } from '@swhi/system-ui/patterns'
import { LayoutGrid, List, Plus, RefreshCw } from '@swhi/system-ui/icons'
import { usePmDataMode } from '@/adapters/data-mode'
import {
  ensureProjectWorkspace,
  listCollabProjects,
  openSystemApp,
} from '@/integration/collab-workflow-api'
import type { ServerProjectItem } from '@/integration/production-api'
import { useProduction } from '@/stores/production'
import {
  CollabProjectCardsView,
  CollabProjectListView,
  type CollabCatalogItem,
} from './CollabProjectsResultsViews'
import { CreateCollabProjectDialog } from './CreateCollabProjectDialog'

export function CollabProjectsIndex() {
  const navigate = useNavigate()
  const { isEnterpriseHost: hosted } = usePmDataMode()
  const directoryProjects = useProduction((s) => s.data?.projects)
  const directoryStages = useProduction((s) => s.data?.stages)
  const directoryPeople = useProduction((s) => s.data?.people)
  const directoryTasks = useProduction((s) => s.data?.tasks)
  const ensureDirectory = useProduction((s) => s.ensureDirectory)
  const refreshDirectory = useProduction((s) => s.refreshDirectory)

  const [nativeProjects, setNativeProjects] = useState<ServerProjectItem[]>([])
  const [loading, setLoading] = useState(hosted)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const [search, setSearch] = useState('')
  const [statusFilter, setStatusFilter] = useState('')
  const [typeFilter, setTypeFilter] = useState('')
  const [view, setView] = useState<'list' | 'cards'>('list')

  const loadProjects = useCallback(
    async (forceRefreshDirectory = false) => {
      if (!hosted) {
        setLoading(false)
        setError(null)
        return
      }
      setLoading(true)
      setError(null)
      try {
        const [items] = await Promise.all([
          listCollabProjects(),
          (forceRefreshDirectory ? refreshDirectory() : ensureDirectory()).catch(() => undefined),
        ])
        setNativeProjects(items)
      } catch (err) {
        setError(err instanceof Error ? err.message : '加载协同项目列表失败')
      } finally {
        setLoading(false)
      }
    },
    [ensureDirectory, hosted, refreshDirectory],
  )

  useEffect(() => {
    void loadProjects(false)
  }, [loadProjects])

  const projects = useMemo<CollabCatalogItem[]>(() => {
    const byId = new Map<string, CollabCatalogItem>()
    for (const item of nativeProjects) byId.set(item.id, item)
    if (directoryProjects) {
      const stageMap = new Map((directoryStages ?? []).map((st) => [st.id, st.name]))
      const peopleMap = new Map((directoryPeople ?? []).map((p) => [p.id, p.name]))
      const tasksList = directoryTasks ?? []
      for (const dirProj of directoryProjects) {
        if (!dirProj.accessible || byId.has(dirProj.id)) continue
        const stageTasks = tasksList.filter((t) => t.stageId === dirProj.currentStageId)
        const completed = stageTasks.filter((t) => t.state === '已完成').length
        const total = stageTasks.length
        byId.set(dirProj.id, {
          id: dirProj.id,
          code: dirProj.code,
          name: dirProj.name,
          type: dirProj.type,
          status: dirProj.status,
          region: dirProj.region,
          basin: dirProj.basin,
          currentStageId: dirProj.currentStageId,
          currentStageName: stageMap.get(dirProj.currentStageId) ?? '当前阶段',
          leadName: peopleMap.get(dirProj.leadId) ?? '项目设总',
          updatedAt: dirProj.updatedAt,
          taskStats: {
            active: total,
            completed,
            label: `${completed}/${total}`,
            ratio: total > 0 ? Math.round((completed / total) * 100) : 0,
          },
        })
      }
    }
    return Array.from(byId.values())
  }, [directoryPeople, directoryProjects, directoryStages, directoryTasks, nativeProjects])

  const projectTypes = useMemo(
    () => [...new Set(projects.map((item) => item.type).filter(Boolean))],
    [projects],
  )

  const filteredProjects = useMemo(
    () =>
      projects.filter((project) => {
        if (statusFilter && project.status !== statusFilter) return false
        if (typeFilter && project.type !== typeFilter) return false
        return matchesWorkspaceSearch(
          search,
          project.name,
          project.code,
          project.type,
          project.region,
          project.basin,
          project.currentStageName,
          project.leadName,
        )
      }),
    [projects, search, statusFilter, typeFilter],
  )

  const activeCount = projects.filter((p) => p.status === '进行中').length
  const totalCompletedTasks = projects.reduce((sum, p) => sum + p.taskStats.completed, 0)
  const totalActiveTasks = projects.reduce((sum, p) => sum + p.taskStats.active, 0)
  const isFiltered = Boolean(search.trim() || statusFilter || typeFilter)

  const handleOpenProjectGroup = async (projectId: string) => {
    setBusyId(projectId)
    try {
      const links = await ensureProjectWorkspace(projectId)
      if (!links.conversationId) {
        notify.warning('即时通讯服务未连接，无法打开项目群')
        return
      }
      const ok = await openSystemApp(
        'system.message',
        `/conversations/${encodeURIComponent(links.conversationId)}`,
      )
      if (!ok) notify.info('请在桌面宿主环境中打开以跨应用跳转至即时通讯')
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '无法打开项目协同群')
    } finally {
      setBusyId(null)
    }
  }

  const clearFilters = () => {
    setSearch('')
    setStatusFilter('')
    setTypeFilter('')
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="协同设计流程"
        meta={
          <>
            <ToneBadge tone="brand" className="tabular">
              进行中 {activeCount} 项
            </ToneBadge>
            <ToneBadge tone="neutral" className="tabular">
              任务办结 {totalCompletedTasks}/{totalActiveTasks}
            </ToneBadge>
          </>
        }
        actions={
          hosted ? (
            <>
              <Button variant="outline" onClick={() => void loadProjects(true)}>
                <RefreshCw size={14} />
                刷新
              </Button>
              <Button onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                新建协同项目
              </Button>
            </>
          ) : undefined
        }
      />

      <ContentSurface variant="card" aria-label="协同设计项目列表">
        <PageToolbar
          variant="attached"
          collapseBelow={860}
          aria-label="协同项目筛选与视图"
          search={
            <SearchInput
              id="collab-project-search"
              aria-label="搜索协同项目"
              shortcut="/"
              placeholder="搜索项目名称、编号、地区或设总"
              value={search}
              onValueChange={setSearch}
            />
          }
          filters={({ isCompact }) =>
            !isCompact ? (
              <ToolbarGroup>
                <SelectControl
                  label="状态"
                  width="narrow"
                  value={statusFilter}
                  onChange={setStatusFilter}
                  options={[
                    { value: '', label: '全部状态' },
                    { value: '进行中', label: '进行中' },
                    { value: '已关闭', label: '已关闭' },
                  ]}
                />
                <SelectControl
                  label="工程类型"
                  width="narrow"
                  value={typeFilter}
                  onChange={setTypeFilter}
                  options={[
                    { value: '', label: '全部类型' },
                    ...projectTypes.map((type) => ({ value: type, label: type })),
                  ]}
                />
              </ToolbarGroup>
            ) : null
          }
          end={
            <SegmentedControl
              ariaLabel="协同项目显示方式"
              value={view}
              onValueChange={(next) => {
                if (next === 'list' || next === 'cards') setView(next)
              }}
              options={[
                { value: 'list', label: '列表', icon: <List size={14} aria-hidden="true" /> },
                { value: 'cards', label: '卡片', icon: <LayoutGrid size={14} aria-hidden="true" /> },
              ]}
            />
          }
        />

        {loading ? (
          <div className="p-4">
            <Loading />
          </div>
        ) : error ? (
          <Empty
            fill
            variant="empty"
            title="加载协同项目失败"
            detail={error}
            action={
              <Button size="sm" variant="outline" onClick={() => void loadProjects(true)}>
                重试
              </Button>
            }
          />
        ) : filteredProjects.length === 0 ? (
          <Empty
            fill
            variant={isFiltered ? 'search' : 'empty'}
            title={isFiltered ? '没有匹配的协同项目' : '暂无可协同项目'}
            detail={
              isFiltered
                ? '调整关键词、项目状态或工程类型筛选条件后再试。'
                : hosted
                  ? '点击「新建协同项目」即可初始化文件中心工程目录与即时通讯项目群。'
                  : '当前场景下没有可访问的协同项目。'
            }
            action={
              isFiltered ? (
                <Button size="sm" variant="outline" onClick={clearFilters}>
                  清除筛选
                </Button>
              ) : hosted ? (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  新建第一个协同项目
                </Button>
              ) : undefined
            }
          />
        ) : (
          <ScrollArea
            className="min-h-0 flex-1"
            contentClassName={view === 'cards' ? 'p-4' : 'p-0'}
            viewportProps={{
              role: 'region',
              'aria-label': '协同设计项目结果',
              tabIndex: 0,
              onKeyDown: onTableViewportKeyDown,
            }}
          >
            {view === 'list' ? (
              <CollabProjectListView
                items={filteredProjects}
                hosted={hosted}
                busyId={busyId}
                onOpenGroup={handleOpenProjectGroup}
              />
            ) : (
              <CollabProjectCardsView
                items={filteredProjects}
                hosted={hosted}
                busyId={busyId}
                onOpenGroup={handleOpenProjectGroup}
              />
            )}
          </ScrollArea>
        )}

        {!loading && !error && projects.length > 0 ? (
          <footer className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border/80 bg-surface-secondary/35 px-4 py-2 text-supporting text-muted-foreground">
            <span className="tabular">
              显示 {filteredProjects.length} / {projects.length} 个项目
            </span>
            <span>立项建档 → 空间与群 → 派工设计 → 三审校审 → 跨专业提资 → 交付归档</span>
          </footer>
        ) : null}
      </ContentSurface>

      {hosted ? (
        <CreateCollabProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={(created) => {
            navigate(
              `/collab/${encodeURIComponent(created.id)}/${encodeURIComponent(created.currentStageId)}`,
            )
          }}
        />
      ) : null}
    </AppPage>
  )
}
