import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AppPage,
  Button,
  PageHeader,
  Panel,
  ScrollArea,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { Empty, Loading, PanelBody } from '@swhi/system-ui/patterns'
import {
  ArrowRight,
  FolderKanban,
  FolderOpen,
  MessageSquare,
  Plus,
  RefreshCw,
} from '@swhi/system-ui/icons'
import { usePmDataMode } from '@/adapters/data-mode'
import {
  ensureProjectWorkspace,
  listCollabProjects,
  openSystemApp,
} from '@/integration/collab-workflow-api'
import type { ServerProjectItem } from '@/integration/production-api'
import { useProduction } from '@/stores/production'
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

  type CollabCatalogItem = Pick<
    ServerProjectItem,
    | 'id'
    | 'code'
    | 'name'
    | 'type'
    | 'status'
    | 'region'
    | 'basin'
    | 'currentStageId'
    | 'currentStageName'
    | 'leadName'
    | 'updatedAt'
    | 'taskStats'
  >

  const projects = useMemo<CollabCatalogItem[]>(() => {
    const byId = new Map<string, CollabCatalogItem>()
    for (const item of nativeProjects) {
      byId.set(item.id, item)
    }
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

  const handleOpenProjectGroup = async (projectId: string) => {
    setBusyId(projectId)
    try {
      const links = await ensureProjectWorkspace(projectId)
      if (!links.conversationId) {
        notify.warning('即时通讯服务未连接，无法打开项目群')
        return
      }
      const ok = await openSystemApp('system.message', `/conversations/${encodeURIComponent(links.conversationId)}`)
      if (!ok) notify.info('请在桌面宿主环境中打开以跨应用跳转至即时通讯')
    } catch (err) {
      notify.error(err instanceof Error ? err.message : '无法打开项目协同群')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="协同设计项目工作台"
        meta={
          <>
            <ToneBadge tone="brand">{projects.length} 个协同项目</ToneBadge>
            <ToneBadge tone="neutral">
              进行中 {projects.filter((p) => p.status === '进行中').length} 项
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

      {loading ? (
        <Loading />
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
      ) : projects.length === 0 ? (
        <Empty
          fill
          variant="empty"
          title="暂无可协同项目"
          detail={
            hosted
              ? '点击「新建协同项目」即可一键创建项目，并自动初始化文件中心工程目录与即时通讯项目群。'
              : '当前场景下没有可访问的协同项目。'
          }
          action={
            hosted ? (
              <Button size="sm" onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                新建第一个协同项目
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ScrollArea className="min-h-0 flex-1" contentClassName="grid grid-cols-1 gap-4 pb-4 md:grid-cols-2 xl:grid-cols-3">
          {projects.map((project) => {
            const targetTo = hosted
              ? `/collab/${encodeURIComponent(project.id)}/${encodeURIComponent(project.currentStageId)}`
              : `/projects/${encodeURIComponent(project.id)}/stages/${encodeURIComponent(project.currentStageId)}/collaboration`
            const isActive = project.status === '进行中'
            return (
              <Panel
                key={project.id}
                className="flex flex-col justify-between transition-colors hover:border-foreground/20"
              >
                <PanelBody className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <Link to={targetTo} className="group min-w-0 flex-1 focus-visible:outline-none">
                      <div className="flex items-center gap-2">
                        <FolderKanban
                          className={
                            isActive
                              ? 'size-4 shrink-0 text-primary'
                              : 'size-4 shrink-0 text-muted-foreground'
                          }
                        />
                        <h3 className="truncate text-control font-semibold text-foreground group-hover:text-primary">
                          {project.name}
                        </h3>
                      </div>
                      <p className="mt-0.5 text-caption text-muted-foreground">
                        {project.code} · {project.type} · {project.currentStageName}
                      </p>
                    </Link>
                    <ToneBadge tone={isActive ? 'brand' : 'neutral'}>{project.status}</ToneBadge>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                    <span>负责人：{project.leadName}</span>
                    <span>·</span>
                    <span>
                      任务：{project.taskStats.completed}/{project.taskStats.active} 已完成
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2">
                    <Button
                      asChild
                      size="xs"
                      variant={isActive ? 'secondary' : 'ghost'}
                      className={!isActive ? 'text-muted-foreground' : undefined}
                    >
                      <Link to={targetTo}>
                        {hosted ? '进入 6 步协同流程' : '进入协同工作区'}
                        <ArrowRight size={13} />
                      </Link>
                    </Button>
                    {hosted ? (
                      <div className="flex items-center gap-1.5">
                        <Button
                          size="xs"
                          variant="outline"
                          disabled={busyId === project.id}
                          onClick={() => void handleOpenProjectGroup(project.id)}
                        >
                          <MessageSquare size={13} />
                          项目群
                        </Button>
                        <Button
                          size="xs"
                          variant="ghost"
                          onClick={() => {
                            void openSystemApp('files.workspace', '/location/space.project')
                          }}
                        >
                          <FolderOpen size={13} />
                          文件
                        </Button>
                      </div>
                    ) : null}
                  </div>
                </PanelBody>
              </Panel>
            )
          })}
        </ScrollArea>
      )}

      {hosted ? (
        <CreateCollabProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={(created) => {
            navigate(`/collab/${encodeURIComponent(created.id)}/${encodeURIComponent(created.currentStageId)}`)
          }}
        />
      ) : null}
    </AppPage>
  )
}
