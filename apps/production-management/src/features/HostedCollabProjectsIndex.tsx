import { useCallback, useEffect, useState } from 'react'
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
import type { ServerProjectItem } from '@/integration/production-api'
import { CreateCollabProjectDialog } from './HostedCollabDialogs'

export function HostedCollabProjectsIndex() {
  const navigate = useNavigate()
  const [projects, setProjects] = useState<ServerProjectItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [createOpen, setCreateOpen] = useState(false)
  const [busyId, setBusyId] = useState<string | null>(null)

  const loadProjects = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      const items = await listCollabProjects()
      setProjects(items)
    } catch (err) {
      setError(err instanceof Error ? err.message : '加载协同项目列表失败')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void loadProjects()
  }, [loadProjects])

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
          description="连接生产管理、统一文件中心与即时通讯的真实全链路闭环（立项 → 空间与群 → 派工 → 三审校审 → 跨专业提资 → 归档）。"
          actions={
            <div className="flex items-center gap-2">
              <Button variant="outline" size="md" onClick={() => void loadProjects()}>
                <RefreshCw size={14} />
                刷新
              </Button>
              <Button size="md" onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                新建协同项目
              </Button>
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
              <Button size="md" variant="outline" onClick={() => void loadProjects()}>
                重试
              </Button>
            }
          />
        ) : projects.length === 0 ? (
          <Empty
            variant="empty"
            title="暂无协同设计项目"
            detail="点击「新建协同项目」即可一键创建真实项目，并自动初始化文件中心工程目录与即时通讯项目群。"
            action={
              <Button size="md" onClick={() => setCreateOpen(true)}>
                <Plus size={14} />
                新建第一个协同项目
              </Button>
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

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border/70">
                      <Button asChild size="md">
                        <Link to={`/collab/${encodeURIComponent(project.id)}/${encodeURIComponent(project.currentStageId)}`}>
                          进入 6 步协同流程
                          <ArrowRight size={13} />
                        </Link>
                      </Button>
                      <Button
                        size="md"
                        variant="outline"
                        disabled={busyId === project.id}
                        onClick={() => void handleOpenProjectGroup(project.id)}
                      >
                        <MessageSquare size={13} />
                        项目群
                      </Button>
                      <Button
                        size="md"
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

        <CreateCollabProjectDialog
          open={createOpen}
          onOpenChange={setCreateOpen}
          onCreated={(created) => {
            navigate(`/collab/${encodeURIComponent(created.id)}/${encodeURIComponent(created.currentStageId)}`)
          }}
        />
      </PageCanvas>
    </AppPage>
  )
}
