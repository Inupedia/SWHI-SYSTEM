import { Link } from 'react-router-dom'
import { Button, cn } from '@swhi/system-ui'
import {
  KeyValue,
  ProjectPhase,
  ProjectStatus,
  RecordListRow,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import {
  ArrowUpRight,
  ChevronRight,
  Dam,
  FolderKanban,
  FolderOpen,
  MessageSquare,
  Sprout,
  Waves,
} from '@swhi/system-ui/icons'
import { stagePath } from '@/app/utils'
import { openSystemApp } from '@/integration/collab-workflow-api'
import type { ServerProjectItem } from '@/integration/production-api'

export type CollabCatalogItem = Pick<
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

const PIPELINE_STEPS = ['立项', '空间', '派工', '校审', '提资', '归档'] as const

function EngineeringTypeIcon({ type, size = 16 }: { type: string; size?: number }) {
  const Icon =
    type === '水库工程'
      ? Dam
      : type === '河道治理'
        ? Waves
        : type === '灌区工程'
          ? Sprout
          : FolderKanban
  return <Icon size={size} strokeWidth={1.75} aria-hidden="true" />
}

function resolvePipelineProgress(project: CollabCatalogItem): {
  completedSteps: number
  currentLabel: string
  done: boolean
} {
  if (project.status === '已关闭') {
    return { completedSteps: 6, currentLabel: '6/6 已归档收尾', done: true }
  }
  const { active, completed } = project.taskStats
  if (active <= 0) return { completedSteps: 2, currentLabel: '3/6 待派工分解', done: false }
  if (completed >= active) return { completedSteps: 5, currentLabel: '5/6 待交付归档', done: false }
  if (completed > 0) return { completedSteps: 3, currentLabel: '4/6 三审校审中', done: false }
  return { completedSteps: 3, currentLabel: '3/6 设计编制中', done: false }
}

function MiniPipelineTrack({ project }: { project: CollabCatalogItem }) {
  const { completedSteps, currentLabel, done } = resolvePipelineProgress(project)
  return (
    <div className="space-y-1.5" aria-label={`协同流程进度：${currentLabel}`}>
      <div className="flex items-center justify-between gap-2 text-supporting">
        <ProjectPhase name={project.currentStageName} current={!done} />
        <span className={cn('tabular font-medium', done ? 'text-muted-foreground' : 'text-foreground')}>
          {currentLabel}
        </span>
      </div>
      <div className="grid grid-cols-6 gap-1" aria-hidden="true">
        {PIPELINE_STEPS.map((label, idx) => {
          const filled = idx < completedSteps
          const frontier = !done && idx === completedSteps
          return (
            <span
              key={label}
              className={cn(
                'h-1.5 rounded-full transition-colors',
                done
                  ? 'bg-muted-foreground/35'
                  : filled
                    ? 'bg-primary'
                    : frontier
                      ? 'bg-primary/35'
                      : 'bg-muted',
              )}
            />
          )
        })}
      </div>
    </div>
  )
}

export function CollabProjectListView({
  items,
  hosted,
  busyId,
  onOpenGroup,
}: {
  items: CollabCatalogItem[]
  hosted: boolean
  busyId: string | null
  onOpenGroup: (projectId: string) => Promise<void>
}) {
  return (
    <div className="@container overflow-hidden" role="list" aria-label="协同项目清单">
      {items.map((project) => {
        const workflowTo = `/collab/${encodeURIComponent(project.id)}/${encodeURIComponent(project.currentStageId)}`
        const isActive = project.status === '进行中'
        const rate = project.taskStats.active > 0 ? project.taskStats.ratio : null
        return (
          <RecordListRow
            role="listitem"
            key={project.id}
            className="grid grid-cols-1 gap-x-5 gap-y-2.5 border-b border-border/80 px-4 py-3.5 transition-colors last:border-b-0 hover:bg-surface-secondary/65 @min-[54rem]:grid-cols-[minmax(0,1.65fr)_minmax(0,1.15fr)_minmax(0,1fr)_auto] @min-[54rem]:items-center"
          >
            <div className="flex min-w-0 items-start gap-3">
              <span
                className={cn(
                  'mt-0.5 grid size-9 shrink-0 place-items-center rounded-md transition-colors',
                  isActive
                    ? 'bg-primary/10 text-primary'
                    : 'bg-surface-secondary text-muted-foreground',
                )}
              >
                <EngineeringTypeIcon type={project.type} size={17} />
              </span>
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    data-row-action
                    to={workflowTo}
                    className="min-w-0 text-control font-semibold wrap-anywhere text-foreground transition-colors hover:text-primary"
                  >
                    {project.name}
                  </Link>
                  <ProjectStatus value={project.status} />
                </div>
                <p className="mt-0.5 text-supporting wrap-anywhere text-muted-foreground">
                  <span className="font-mono tabular">{project.code}</span> · {project.type}
                  {project.region ? ` · ${project.region}` : ''}
                  {project.basin ? ` · ${project.basin}` : ''}
                </p>
              </div>
            </div>

            <MiniPipelineTrack project={project} />

            <TaskProgress
              value={rate}
              label="任务校审"
              emptyLabel="待派工"
              detail={
                <span className="flex items-center justify-between gap-2 tabular">
                  <span>
                    {project.taskStats.completed}/{project.taskStats.active} 项完成
                  </span>
                  <span>设总 {project.leadName}</span>
                </span>
              }
            />

            <div className="flex shrink-0 items-center justify-end gap-1.5">
              {hosted ? (
                <>
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busyId === project.id}
                    tooltip="打开即时通讯项目协同群"
                    onClick={() => void onOpenGroup(project.id)}
                  >
                    <MessageSquare size={14} />
                    项目群
                  </Button>
                  <Button
                    size="xs"
                    variant="ghost"
                    tooltip="打开文件中心项目空间"
                    onClick={() => {
                      void openSystemApp('files.workspace', '/location/space.project')
                    }}
                  >
                    <FolderOpen size={14} />
                    文件
                  </Button>
                </>
              ) : (
                <Button
                  asChild
                  size="xs"
                  variant="ghost"
                  className="text-muted-foreground"
                  tooltip="打开该项目阶段管理空间"
                >
                  <Link to={stagePath(project.id, project.currentStageId)}>阶段空间</Link>
                </Button>
              )}
              <Button
                asChild
                size="xs"
                variant={isActive ? 'outline' : 'ghost'}
                className={cn(!isActive && 'text-muted-foreground')}
              >
                <Link to={workflowTo}>
                  协同流程
                  <ChevronRight size={14} aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </RecordListRow>
        )
      })}
    </div>
  )
}

export function CollabProjectCardsView({
  items,
  hosted,
  busyId,
  onOpenGroup,
}: {
  items: CollabCatalogItem[]
  hosted: boolean
  busyId: string | null
  onOpenGroup: (projectId: string) => Promise<void>
}) {
  return (
    <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
      {items.map((project) => {
        const workflowTo = `/collab/${encodeURIComponent(project.id)}/${encodeURIComponent(project.currentStageId)}`
        const isActive = project.status === '进行中'
        const rate = project.taskStats.active > 0 ? project.taskStats.ratio : null
        return (
          <RecordListRow
            key={project.id}
            className="app-lift flex h-full flex-col rounded-lg border border-border/85 bg-card p-4 transition-colors hover:bg-surface-secondary/40"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-secondary px-2 py-0.5 text-supporting font-medium text-muted-foreground">
                <EngineeringTypeIcon type={project.type} size={14} />
                {project.type}
              </span>
              <ProjectStatus value={project.status} />
            </div>
            <Link
              data-row-action
              to={workflowTo}
              className="mt-2.5 flex items-start justify-between gap-2 text-body font-semibold leading-snug text-foreground transition-colors hover:text-primary"
            >
              <span>{project.name}</span>
              <ArrowUpRight size={15} className="mt-0.5 shrink-0 text-muted-foreground" aria-hidden="true" />
            </Link>
            <p className="mt-1 text-supporting text-muted-foreground">
              <span className="font-mono tabular">{project.code}</span>
              {project.region ? ` · ${project.region}` : ''}
              {project.basin ? ` · ${project.basin}` : ''}
            </p>
            <div className="mt-3 rounded-md bg-surface-secondary/65 p-2.5">
              <MiniPipelineTrack project={project} />
            </div>
            <TaskProgress
              className="mt-3"
              value={rate}
              label="阶段任务校审"
              emptyLabel="待派工"
              detail={
                <span className="tabular">
                  {project.taskStats.completed} / {project.taskStats.active} 项已通过
                </span>
              }
            />
            <div className="mt-auto flex items-center justify-between gap-2 border-t border-border/75 pt-2.5">
              <KeyValue label="项目设总">{project.leadName}</KeyValue>
              <div className="flex items-center gap-1">
                {hosted ? (
                  <Button
                    size="xs"
                    variant="ghost"
                    disabled={busyId === project.id}
                    onClick={() => void onOpenGroup(project.id)}
                  >
                    <MessageSquare size={13} />
                    项目群
                  </Button>
                ) : null}
                <Button
                  asChild
                  size="xs"
                  variant={isActive ? 'secondary' : 'ghost'}
                  className={cn(!isActive && 'text-muted-foreground')}
                >
                  <Link to={workflowTo}>进入流程</Link>
                </Button>
              </div>
            </div>
          </RecordListRow>
        )
      })}
    </div>
  )
}
