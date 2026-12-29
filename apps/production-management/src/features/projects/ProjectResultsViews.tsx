import { Link } from 'react-router-dom'
import { PageTransitionShared } from '@swhi/system-ui/ui/page-transition'
import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  ArrowUpRight,
  ChevronRight,
  Dam,
  FolderKanban,
  MapPinned,
  Sprout,
  Waves,
} from '@swhi/system-ui/icons'
import {
  Button,
  Checkbox,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui'
import {
  KeyValue,
  ProjectPhase,
  ProjectStatus,
  RecordListRow,
  RecordMotionItem,
  RecordTable,
  RecordTableLink,
  RecordTableRow,
  TaskProgress,
} from '@swhi/system-ui/patterns'
import { dateText, stagePath } from '@/app/utils'
import type { PlanNode, Project, Stage } from '@/types/domain'

export type ProjectView = 'cards' | 'list' | 'table'

export interface VisibleProjectItem {
  project: Project
  stage: Stage
  summary: {
    total: number
    done: number
    rate: number | null
  }
  node?: {
    id: string
    title: string
    date: string
    done: boolean
  }
  planRoot?: PlanNode
  lead?: {
    id: string
    name: string
  }
}

function ProjectTypeIcon({ type, size = 18 }: { type: string; size?: number }) {
  const Icon =
    type === '水库工程'
      ? Dam
      : type === '河道治理'
        ? Waves
        : type === '灌区工程'
          ? Sprout
          : FolderKanban
  return <Icon size={size} strokeWidth={1.7} aria-hidden="true" />
}

export function ProjectCardsView({
  items,
  paramsString,
}: {
  items: VisibleProjectItem[]
  paramsString: string
}) {
  return (
    <div className="relative grid gap-3.5 md:grid-cols-2 xl:grid-cols-3">
      <AnimatePresence initial={false} mode="popLayout">
        {items.map(({ project, stage, summary, node, planRoot, lead }) => (
          <RecordMotionItem key={project.id} animateLayout={items.length <= 24}>
            <RecordListRow className="app-lift flex h-full flex-col rounded-lg border border-border/85 bg-card p-4 transition-colors hover:bg-surface-secondary/40">
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-md bg-surface-secondary px-2 py-0.5 text-supporting font-medium text-muted-foreground">
                  <ProjectTypeIcon type={project.type} size={14} />
                  {project.type}
                </span>
                <ProjectStatus value={project.status} />
              </div>
              <Link
                data-row-action
                className="mt-2.5 flex items-start justify-between gap-2 text-body font-semibold leading-snug text-foreground transition-colors hover:text-primary"
                to={stagePath(project.id, stage.id)}
                state={{ from: `/projects?${paramsString}` }}
              >
                <span>
                  <PageTransitionShared name={`project-title-${project.id}-cards`}>
                    {project.name}
                  </PageTransitionShared>
                </span>
                <ArrowUpRight
                  size={15}
                  className="mt-0.5 shrink-0 text-muted-foreground"
                  aria-hidden="true"
                />
              </Link>
              <p className="mt-1 text-supporting text-muted-foreground">
                {project.code} · {project.region}
                {project.basin ? ` · ${project.basin}` : ''}
              </p>

              <div className="mt-3 rounded-md bg-surface-secondary/65 p-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-supporting text-muted-foreground">当前阶段</span>
                  <ProjectPhase name={stage.name} current />
                </div>
                <p className="mt-1 text-supporting tabular text-muted-foreground">
                  {planRoot?.startDate ?? stage.start} — {planRoot?.endDate ?? stage.end} ·{' '}
                  {planRoot ? '批准计划' : '阶段计划'}
                </p>
              </div>

              <TaskProgress
                className="mt-3"
                value={summary.rate}
                label="阶段任务完成率"
                emptyLabel="无任务"
                ariaLabel={
                  summary.rate === null ? '当前阶段没有任务' : `当前阶段任务完成 ${summary.rate}%`
                }
                detail={
                  <span className="flex items-center justify-between gap-2 tabular">
                    <span>
                      {summary.done} / {summary.total} 项已完成
                    </span>
                    <span>叶任务统计</span>
                  </span>
                }
              />

              <dl className="mt-3 grid grid-cols-2 gap-3 border-t border-border/80 pt-2.5">
                <KeyValue label="项目设总">{lead?.name ?? '待任命'}</KeyValue>
                <KeyValue label="下个计划节点">
                  {node?.title ?? '暂无待完成节点'}
                  {node ? (
                    <span className="block text-supporting tabular text-muted-foreground">
                      {dateText(node.date)}
                    </span>
                  ) : null}
                </KeyValue>
              </dl>

              <div className="mt-auto flex justify-end pt-2.5">
                <Button asChild variant="ghost" size="xs" className="text-muted-foreground">
                  <Link
                    to={`/projects/${project.id}/stages/${stage.id}/map`}
                    state={{ from: `/projects?${paramsString}` }}
                  >
                    <MapPinned size={13} />
                    空间地图
                  </Link>
                </Button>
              </div>
            </RecordListRow>
          </RecordMotionItem>
        ))}
      </AnimatePresence>
    </div>
  )
}

export function ProjectListView({
  items,
  paramsString,
}: {
  items: VisibleProjectItem[]
  paramsString: string
}) {
  return (
    <div className="@container overflow-hidden" role="list" aria-label="授权项目列表">
      {items.map(({ project, stage, summary, node, planRoot, lead }) => (
        <RecordListRow
          role="listitem"
          key={project.id}
          className="grid grid-cols-2 gap-x-4 gap-y-2.5 border-b border-border/80 px-4 py-3 transition-colors last:border-b-0 hover:bg-surface-secondary/70 @min-[52rem]:grid-cols-[minmax(0,1.7fr)_minmax(0,1fr)_minmax(0,0.9fr)_minmax(0,1.2fr)_auto] @min-[52rem]:items-center"
        >
          <div className="col-span-2 flex min-w-0 items-start gap-3 @min-[52rem]:col-span-1">
            <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-secondary text-muted-foreground">
              <ProjectTypeIcon type={project.type} size={16} />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <Link
                  data-row-action
                  to={stagePath(project.id, stage.id)}
                  state={{ from: `/projects?${paramsString}` }}
                  className="min-w-0 text-control font-semibold wrap-anywhere text-foreground hover:text-primary"
                >
                  <PageTransitionShared name={`project-title-${project.id}-list`}>
                    {project.name}
                  </PageTransitionShared>
                </Link>
                <ProjectStatus value={project.status} />
              </div>
              <p className="mt-0.5 text-supporting wrap-anywhere text-muted-foreground">
                <span className="font-mono tabular">{project.code}</span> · {project.type} ·{' '}
                {project.region}
                {project.basin ? ` · ${project.basin}` : ''}
              </p>
            </div>
          </div>
          <div className="col-span-2 min-w-0 space-y-0.5 @min-[52rem]:col-span-1">
            <ProjectPhase name={stage.name} current />
            <p className="text-supporting tabular text-muted-foreground">
              {planRoot?.startDate ?? stage.start} — {planRoot?.endDate ?? stage.end}
            </p>
          </div>
          <TaskProgress
            className="col-span-2 @min-[52rem]:col-span-1"
            value={summary.rate}
            label="任务完成"
            detail={
              <span className="tabular">
                {summary.done} / {summary.total} 项
              </span>
            }
          />
          <div className="col-span-2 min-w-0 space-y-0.5 @min-[52rem]:col-span-1">
            <p className="text-supporting text-muted-foreground">项目设总 · 下个节点</p>
            <p className="text-control font-medium wrap-anywhere text-foreground">
              {lead?.name ?? '待任命'} · {node?.title ?? '暂无待完成节点'}
            </p>
            <p className="text-supporting tabular text-muted-foreground">
              {node ? dateText(node.date) : '—'}
            </p>
          </div>
          <ChevronRight
            className="hidden size-4 justify-self-end text-muted-foreground @min-[52rem]:block"
            aria-hidden="true"
          />
        </RecordListRow>
      ))}
    </div>
  )
}

export function ProjectTableView({
  items,
  paramsString,
  selectedIds,
  allVisibleSelected,
  hasSomeSelected,
  onToggleAll,
  onToggleRow,
  onOpenPreview,
}: {
  items: VisibleProjectItem[]
  paramsString: string
  selectedIds: string[]
  allVisibleSelected: boolean
  hasSomeSelected: boolean
  onToggleAll: (checked: boolean) => void
  onToggleRow: (projectId: string, checked: boolean) => void
  onOpenPreview: (projectId: string, trigger: HTMLButtonElement) => void
}) {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <RecordTable viewportLabel="项目表格" viewportClassName="rounded-none border-0">
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead className="w-10 pl-3">
              <Checkbox
                aria-label="选择本页全部项目"
                checked={allVisibleSelected ? true : hasSomeSelected ? 'indeterminate' : false}
                onCheckedChange={(value) => onToggleAll(value === true)}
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
          {items.map(({ project, stage, summary, node, lead }) => (
            <RecordTableRow
              key={project.id}
              data-state={selectedIds.includes(project.id) ? 'selected' : undefined}
            >
              <TableCell className="pl-3">
                <Checkbox
                  aria-label={`选择项目：${project.name}`}
                  checked={selectedIds.includes(project.id)}
                  onCheckedChange={(value) => onToggleRow(project.id, value === true)}
                />
              </TableCell>
              <TableCell>
                <RecordTableLink
                  to={stagePath(project.id, stage.id)}
                  state={{ from: `/projects?${paramsString}` }}
                  code={project.code}
                >
                  <PageTransitionShared name={`project-title-${project.id}-table`}>
                    {project.name}
                  </PageTransitionShared>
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
                <span className="mt-0.5 block text-supporting tabular text-muted-foreground">
                  {stage.start} — {stage.end}
                </span>
              </TableCell>
              <TableCell className="hidden lg:table-cell">
                <strong className="tabular">
                  {summary.rate === null ? '—' : `${summary.rate}%`}
                </strong>
                <span className="mt-0.5 block text-supporting tabular text-muted-foreground">
                  {summary.done} / {summary.total} 项
                </span>
              </TableCell>
              <TableCell className="hidden xl:table-cell">{lead?.name ?? '待任命'}</TableCell>
              <TableCell className="hidden lg:table-cell">
                {node?.title ?? '暂无待完成节点'}
                {node ? (
                  <span className="mt-0.5 block text-supporting tabular text-muted-foreground">
                    {dateText(node.date)}
                  </span>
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
                  onClick={(event) => onOpenPreview(project.id, event.currentTarget)}
                >
                  快览
                </Button>
              </TableCell>
            </RecordTableRow>
          ))}
        </TableBody>
      </RecordTable>
    </div>
  )
}
