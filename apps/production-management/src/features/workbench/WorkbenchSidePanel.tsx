import { useState } from 'react'
import { Link } from 'react-router-dom'
import { ChevronRight, FolderKanban } from '@swhi/system-ui/icons'
import {
  ContentSurface,
  ScrollableTabsContent,
  Tabs,
  TabsList,
  TabsTrigger,
  cn,
} from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import { dateText, stagePath, taskSummary } from '@/app/utils'
import { canAccessProjectStage } from '@/services/production'
import type { Database, Project, Stage } from '@/types/domain'

export interface WorkbenchMilestoneEntry {
  id: string
  title: string
  date: string
  stage: Stage
  project: Project
}

export function WorkbenchSidePanel({
  data,
  actorId,
  currentDay,
  milestones,
  recent,
  className,
}: {
  data: Database
  actorId: string
  currentDay: string
  milestones: WorkbenchMilestoneEntry[]
  recent: (Project | undefined)[]
  className?: string
}) {
  const [sidebarView, setSidebarView] = useState<'milestones' | 'recent'>('milestones')

  return (
    <aside
      className={cn('flex min-h-0 min-w-0 flex-col', className)}
      aria-label="项目动态"
    >
      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col">
        <Tabs
          value={sidebarView}
          onValueChange={(value) => setSidebarView(value as 'milestones' | 'recent')}
          className="flex min-h-0 flex-1 flex-col gap-0"
        >
          <div className="flex shrink-0 items-center justify-between gap-2 border-b border-border/80 px-3.5 py-2">
            <TabsList size="sm" className="grid w-full grid-cols-2">
              <TabsTrigger value="milestones">
                计划节点
                {milestones.length > 0 ? (
                  <span className="ml-1.5 text-supporting tabular text-muted-foreground">
                    {milestones.length}
                  </span>
                ) : null}
              </TabsTrigger>
              <TabsTrigger value="recent">最近访问</TabsTrigger>
            </TabsList>
          </div>

          <ScrollableTabsContent value="milestones" className="m-0 min-h-0 flex-1">
            <div role="region" tabIndex={0} aria-label="当前批准计划中的计划节点">
              {milestones.map((milestone) => (
                <Link
                  key={milestone.id}
                  to={
                    milestone.stage.id
                      ? stagePath(milestone.project.id, milestone.stage.id)
                      : '/projects'
                  }
                  className="flex items-start gap-3 border-b border-border/80 px-3.5 py-2.5 transition-colors last:border-b-0 hover:bg-surface-secondary/70"
                >
                  <time
                    className={cn(
                      'mt-0.5 w-14 shrink-0 rounded-md px-1.5 py-0.5 text-center text-supporting font-medium tabular',
                      milestone.date < currentDay
                        ? 'bg-warning-soft text-warning'
                        : 'bg-surface-secondary text-foreground',
                    )}
                    dateTime={milestone.date}
                  >
                    {dateText(milestone.date)}
                  </time>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-control font-medium wrap-anywhere text-foreground">
                      {milestone.title}
                    </strong>
                    <small className="mt-0.5 block text-supporting wrap-anywhere text-muted-foreground">
                      {milestone.project.name}
                      {milestone.date < currentDay && (
                        <span className="ml-1.5 font-medium text-warning">已过计划期</span>
                      )}
                    </small>
                  </span>
                </Link>
              ))}
            </div>
            {!milestones.length ? (
              <div className="p-3">
                <Empty fill title="暂无计划节点" detail="项目发布计划后，节点将在此展示。" />
              </div>
            ) : null}
          </ScrollableTabsContent>

          <ScrollableTabsContent value="recent" className="m-0 min-h-0 flex-1">
            {recent.map((project) => {
              if (!project) return null
              const stage =
                data.stages.find(
                  (item) =>
                    item.id === project.currentStageId &&
                    canAccessProjectStage(project.id, item.id, actorId),
                ) ??
                data.stages.find(
                  (item) =>
                    item.projectId === project.id &&
                    canAccessProjectStage(project.id, item.id, actorId),
                )
              if (!stage) return null
              const summary = taskSummary(data, stage.id)
              return (
                <Link
                  className="flex items-center gap-3 border-b border-border/80 px-3.5 py-2.5 transition-colors last:border-b-0 hover:bg-surface-secondary/70"
                  key={project.id}
                  to={stagePath(project.id, stage.id)}
                  state={{ from: '/workbench' }}
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-secondary text-muted-foreground">
                    <FolderKanban size={15} aria-hidden="true" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <strong className="block text-control font-medium wrap-anywhere text-foreground">
                      {project.name}
                    </strong>
                    <span className="mt-0.5 flex flex-wrap items-center gap-x-2 text-supporting text-muted-foreground">
                      <span className="font-mono tabular">{project.code}</span>
                      <span>·</span>
                      <span>{stage.name}</span>
                      <span className="tabular">
                        {summary.done}/{summary.total} 项完成
                      </span>
                    </span>
                  </span>
                  <ChevronRight size={14} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                </Link>
              )
            })}
            {!recent.length ? (
              <div className="p-3">
                <Empty fill title="暂无最近项目" detail="打开一个项目后，它会出现在这里。" />
              </div>
            ) : null}
          </ScrollableTabsContent>
        </Tabs>
      </ContentSurface>
    </aside>
  )
}
