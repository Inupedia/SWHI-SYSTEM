import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AppPage,
  Button,
  ContentSurface,
  PageHeader,
  Panel,
  ToneBadge,
  notify,
} from '@swhi/system-ui'
import { Empty, Loading, PageCanvas, PanelBody } from '@swhi/system-ui/patterns'
import {
  ArrowRight,
  FolderKanban,
  FolderOpen,
  MessageSquare,
  Plus,
  RefreshCw,
} from '@swhi/system-ui/icons'
import {
  ensureProjectWorkspace,
  listCollabProjects,
  openSystemApp,
} from '@/integration/collab-workflow-api'
import { useSystemHostStatus } from '@/integration/host-status'
import type { ServerProjectItem } from '@/integration/production-api'
import { useProduction } from '@/stores/production'
import { CreateCollabProjectDialog } from './HostedCollabDialogs'

export function HostedCollabProjectsIndex() {
  const navigate = useNavigate()
  const hosted = useSystemHostStatus((s) => s.hosted)
  const directoryProjects = useProduction((s) => s.data?.projects)
  const directoryStages = useProduction((s) => s.data?.stages)
  const directoryPeople = useProduction((s) => s.data?.people)
  const ensureDirectory = useProduction((s) => s.ensureDirectory)
  const refreshDirectory = useProduction((s) => s.refreshDirectory)

  const [nativeProjects, setNativeProjects] = useState<ServerProjectItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadProjects = useCallback(async (forceRefreshDirectory = false) => {
    setLoading(true)
    setError(null)
    try {
      const [items] = await Promise.all([
        listCollabProjects(),
        hosted
          ? (forceRefreshDirectory ? refreshDirectory() : ensureDirectory()).catch(() => undefined)
          : Promise.resolve(),
      ])
      setNativeProjects(items)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载协同项目列表失败')
    } finally {
      setLoading(false)
    }
  }, [ensureDirectory, hosted, refreshDirectory])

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
    if (hosted && directoryProjects) {
      const stageMap = new Map((directoryStages ?? []).map((st) => [st.id, st.name]))
      const peopleMap = new Map((directoryPeople ?? []).map((p) => [p.id, p.name]))
      for (const dirProj of directoryProjects) {
        if (!dirProj.accessible || byId.has(dirProj.id)) continue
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
          taskStats: { active: 0, completed: 0, label: '0/0', ratio: 0 },
        })
      }
    }
    return Array.from(byId.values())
  }, [directoryPeople, directoryProjects, directoryStages, hosted, nativeProjects])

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
      <PageCanvas>
        <PageHeader
          title="协同设计项目工作台"
          description="连接企业项目目录、统一文件中心与即时通讯的真实全链路闭环（立项目录 → 空间与群 → 派工 → 三审校审 → 跨专业提资 → 归档）。"
          actions={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => void loadProjects(true)}>
                <RefreshCw size={14} />
                刷新
              </Button>
              {!hosted && (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  新建协同项目
                </Button>
              )}
            </div>
          }
        />

        {loading ? (
          <Loading />
        ) : error ? (
          <Empty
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
            variant="empty"
            title="暂无可协同项目"
            detail={
              hosted
                ? '请在「全部项目」或「立项申请」中确认企业项目授权后再进入协同设计流程。'
                : '点击「新建协同项目」即可一键创建真实项目，并自动初始化文件中心工程目录与即时通讯项目群。'
            }
            action={
              hosted ? (
                <Button asChild size="sm" variant="outline">
                  <Link to="/projects">前往全部项目</Link>
                </Button>
              ) : (
                <Button size="sm" onClick={() => setCreateOpen(true)}>
                  <Plus size={14} />
                  新建第一个协同项目
                </Button>
              )
            }
          />
        ) : (
          <ContentSurface variant="plain">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {projects.map((project) => (
                <Panel key={project.id} className="flex flex-col justify-between">
                  <PanelBody className="space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <FolderKanban className="size-4 shrink-0 text-primary" />
                          <h3 className="truncate text-control font-semibold text-foreground">
                            {project.name}
                          </h3>
                        </div>
                        <p className="mt-0.5 text-caption text-muted-foreground">
                          {project.code} · {project.type} · {project.currentStageName}
                        </p>
                      </div>
                      <ToneBadge tone={project.status === '进行中' ? 'brand' : 'neutral'}>
                        {project.status}
                      </ToneBadge>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                      <span>负责人：{project.leadName}</span>
                      <span>·</span>
                      <span>
                        任务：{project.taskStats.completed}/{project.taskStats.active} 已完成
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-border/70 pt-2">
                      <Button asChild size="xs">
                        <Link to={`/collab/${encodeURIComponent(project.id)}/${encodeURIComponent(project.currentStageId)}`}>
                          进入 6 步协同流程
                          <ArrowRight size={13} />
                        </Link>
                      </Button>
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
                  </PanelBody>
                </Panel>
              ))}
            </div>
          </ContentSurface>
        )}

        {!hosted && (
          <CreateCollabProjectDialog
            open={createOpen}
            onOpenChange={setCreateOpen}
            onCreated={(created) => {
              navigate(`/collab/${encodeURIComponent(created.id)}/${encodeURIComponent(created.currentStageId)}`)
            }}
          />
        )}
      </PageCanvas>
    </AppPage>
  )
}
