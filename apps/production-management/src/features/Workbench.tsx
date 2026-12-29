import { Link } from 'react-router-dom'
import { AnimatePresence } from '@swhi/system-ui/motion'
import {
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  CircleAlert,
  ListChecks,
} from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  Item,
  ItemActions,
  ItemContent,
  ItemMedia,
  ItemSeparator,
  ItemTitle,
  PageHeader,
  PageToolbar,
  ScrollArea,
  SearchInput,
  SegmentedControl,
  SelectControl,
  ToneBadge,
  ToolbarFilterPopover,
  ToolbarGroup,
  cn,
} from '@swhi/system-ui'
import {
  Empty,
  Failure,
  RecordMotionItem,
  Select,
  Status,
  onTableViewportKeyDown,
} from '@swhi/system-ui/patterns'
import { dateText } from '@/app/utils'
import { useProduction } from '@/stores/production'
import type { Database } from '@/types/domain'
import { WorkbenchCalendarPanel } from './workbench/WorkbenchCalendarPanel'
import { WorkbenchSidePanel } from './workbench/WorkbenchSidePanel'
import { useWorkbenchViewModel } from './workbench/useWorkbenchViewModel'

export function Workbench() {
  const data = useProduction((s) => s.data)
  const error = useProduction((s) => s.error)
  const reload = useProduction((s) => s.load)
  if (!data) {
    if (error) {
      return (
        <AppPage layout="viewport">
          <Empty
            fill
            variant={error.code === 'FORBIDDEN' ? 'locked' : 'empty'}
            title={error.code === 'FORBIDDEN' ? '没有访问权限' : '工作台暂时不可用'}
            detail="点击重试以重新加载工作台数据。"
            action={
              <Button size="sm" variant="outline" onClick={() => void reload()}>
                重试
              </Button>
            }
          />
          <Failure testId="workbench-root-error" error={error} retry={() => void reload()} />
        </AppPage>
      )
    }
    return (
      <p role="status" className="p-6 text-supporting text-muted-foreground">
        正在加载工作台…
      </p>
    )
  }
  return <WorkbenchContent data={data} />
}

function WorkbenchContent({ data }: { data: Database }) {
  const vm = useWorkbenchViewModel(data)
  const { view, period, search, projectId, role } = vm
  const hasActiveFilters = Boolean(
    search.trim() || projectId || role || (view === 'pending' && period),
  )

  const viewSwitcher = (
    <SegmentedControl
      ariaLabel="事项视图"
      value={view}
      onValueChange={(value) => vm.setView(value)}
      options={[
        {
          value: 'pending',
          label: `待办 ${vm.pendingItems.length}`,
          icon: <ListChecks size={14} aria-hidden="true" />,
        },
        {
          value: 'handled',
          label: `已办 ${vm.handledItems.length}`,
          icon: <CheckCircle2 size={14} aria-hidden="true" />,
        },
        {
          value: 'calendar',
          label: '日历',
          icon: <CalendarDays size={14} aria-hidden="true" />,
        },
      ]}
    />
  )

  return (
    <ScrollArea className="h-full" contentClassName="min-h-full xl:h-full">
      <AppPage layout="viewport" className="max-xl:h-auto max-xl:overflow-visible">
        <PageHeader
          title={`${vm.greeting}，${vm.greetingName}`}
          meta={
            <span className="inline-flex flex-wrap items-center gap-1.5 text-supporting text-muted-foreground">
              <CalendarClock size={13} aria-hidden="true" />
              <span>
                {new Intl.DateTimeFormat('zh-CN', {
                  timeZone: 'Asia/Shanghai',
                  month: 'numeric',
                  day: 'numeric',
                  weekday: 'short',
                }).format(vm.currentTime)}
              </span>
              <span aria-hidden="true">·</span>
              <span className="tabular">{vm.stageGroupCount} 个在办阶段组</span>
            </span>
          }
          actions={
            <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="待办快捷筛选">
              <Button
                type="button"
                variant={view === 'pending' && !period ? 'secondary' : 'outline'}
                aria-pressed={view === 'pending' && !period}
                onClick={() => vm.setView('pending', '')}
                className="gap-1.5 tabular"
              >
                <ListChecks size={14} aria-hidden="true" />
                <span>全部待办</span>
                <strong className="font-semibold">{vm.totalPendingCount}</strong>
              </Button>
              <Button
                type="button"
                variant="outline"
                aria-pressed={view === 'pending' && period === 'overdue'}
                onClick={() =>
                  vm.setView('pending', view === 'pending' && period === 'overdue' ? '' : 'overdue')
                }
                className={cn(
                  'gap-1.5 tabular',
                  view === 'pending' && period === 'overdue'
                    ? 'border-danger/40 bg-danger-soft text-danger hover:bg-danger/15 hover:text-danger'
                    : vm.overdueCount > 0 &&
                        'border-danger/25 text-danger hover:bg-danger-soft/60 hover:text-danger',
                )}
              >
                <CircleAlert size={14} aria-hidden="true" />
                <span>已逾期</span>
                <strong className="font-semibold">{vm.overdueCount}</strong>
              </Button>
              <Button
                type="button"
                variant={view === 'pending' && period === 'week' ? 'secondary' : 'outline'}
                aria-pressed={view === 'pending' && period === 'week'}
                onClick={() =>
                  vm.setView('pending', view === 'pending' && period === 'week' ? '' : 'week')
                }
                className="gap-1.5 tabular"
              >
                <CalendarClock size={14} aria-hidden="true" />
                <span>7 天内到期</span>
                <strong className="font-semibold">{vm.dueThisWeekCount}</strong>
              </Button>
            </div>
          }
        />

        {vm.directoryError ? (
          <Failure
            testId="workbench-directory-error"
            error={vm.directoryError}
            retry={() => void vm.reloadProduction()}
          />
        ) : null}
        {vm.hostedQueue.error ? (
          <div className="shrink-0" data-testid="workbench-queue-error">
            <Failure error={vm.hostedQueue.error} retry={vm.hostedQueue.reload} />
          </div>
        ) : null}

        <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 xl:grid-cols-12">
          <ContentSurface
            variant="card"
            id="workbench-queue"
            tabIndex={-1}
            aria-label={
              view === 'calendar' ? '工作日历与会议' : view === 'handled' ? '已办记录' : '待办队列'
            }
            className="min-h-[30rem] xl:col-span-8 xl:h-auto xl:min-h-0"
          >
            {view === 'calendar' ? (
              <WorkbenchCalendarPanel
                initialDay={vm.params.get('day')}
                pendingItems={vm.pendingItems}
                handledItems={vm.handledItems}
                projects={data.projects}
                stages={data.stages}
                people={data.people}
                actorId={vm.actorId}
                projectIdFilter={projectId}
                onProjectFilterChange={vm.setProject}
                viewSwitcher={viewSwitcher}
              />
            ) : (
              <>
                <PageToolbar
                  variant="attached"
                  collapseBelow={800}
                  aria-label="待办事项筛选与视图"
                  search={
                    <SearchInput
                      id="workbench-search"
                      aria-label="搜索事项"
                      shortcut="/"
                      placeholder="搜索事项、项目"
                      value={search}
                      onChange={(value) => vm.update('q', value)}
                    />
                  }
                  filters={({ isCompact }) => (
                    <ToolbarGroup>
                      {!isCompact ? (
                        <SelectControl
                          label="项目"
                          width="compact"
                          value={projectId}
                          onChange={vm.setProject}
                          options={vm.projectFilterOptions}
                        />
                      ) : null}
                      <ToolbarFilterPopover
                        label="筛选"
                        title="筛选事项"
                        activeCount={isCompact ? vm.activeFilterCount : vm.secondaryFilterCount}
                        onReset={vm.resetQueueFilters}
                      >
                        {isCompact ? (
                          <Select
                            label="项目"
                            value={projectId}
                            onChange={vm.setProject}
                            options={vm.projectFilterOptions}
                          />
                        ) : null}
                        <Select
                          label="岗位"
                          value={role}
                          onChange={vm.setRole}
                          options={vm.roleFilterOptions}
                        />
                        {view === 'pending' ? (
                          <Select
                            label="期限"
                            value={period}
                            onChange={vm.setPeriod}
                            options={[
                              { value: '', label: '全部期限' },
                              { value: 'overdue', label: '已逾期' },
                              { value: 'today', label: '今天到期' },
                              { value: 'week', label: '未来 7 天' },
                            ]}
                          />
                        ) : null}
                      </ToolbarFilterPopover>
                    </ToolbarGroup>
                  )}
                  end={viewSwitcher}
                />
                {vm.filtered.length > 0 ? (
                  <ScrollArea
                    className="min-h-0 flex-1"
                    contentClassName="p-0"
                    viewportProps={{
                      id: 'workbench-queue-viewport',
                      role: 'region',
                      tabIndex: 0,
                      onKeyDown: onTableViewportKeyDown,
                      'aria-label': view === 'handled' ? '已办事项列表' : '按期限排列的待办事项',
                    }}
                  >
                    {Array.from(vm.queueGroups, ([label, rows]) => (
                      <section key={label} aria-label={`${label}，${rows.length} 项`}>
                        <div className="flex items-center justify-between gap-3 border-y border-border/80 bg-surface-secondary/70 px-4 py-1.5 first:border-t-0">
                          <h2
                            className={cn(
                              'text-supporting font-semibold',
                              label === '已逾期' ? 'text-danger' : 'text-muted-foreground',
                            )}
                          >
                            {label}
                          </h2>
                          <span className="tabular text-supporting text-muted-foreground">
                            {rows.length} 项
                          </span>
                        </div>
                        <div className="relative overflow-hidden bg-card">
                          <AnimatePresence initial={false} mode="popLayout">
                            {rows.map((item, index) => {
                              const overdue = view === 'pending' && vm.itemIsOverdue(item)
                              const itemDate = item.handledAt || item.deadline
                              const itemTime = itemDate
                                ? new Intl.DateTimeFormat('zh-CN', {
                                    timeZone: 'Asia/Shanghai',
                                    hour: '2-digit',
                                    minute: '2-digit',
                                    hourCycle: 'h23',
                                  }).format(
                                    new Date(
                                      itemDate.length === 10
                                        ? `${itemDate}T18:00:00+08:00`
                                        : itemDate,
                                    ),
                                  )
                                : ''
                              const handled = view === 'handled'
                              return (
                                <RecordMotionItem
                                  key={item.id}
                                  animateLayout={vm.filtered.length <= 50}
                                >
                                  {index > 0 ? <ItemSeparator /> : null}
                                  <Item asChild size="sm" className="rounded-none px-4 py-2.5">
                                    <Link
                                      to={item.route}
                                      state={{ from: vm.location.pathname + vm.location.search }}
                                      className="app-press-row group/item hover:bg-accent/35"
                                    >
                                      <ItemMedia
                                        variant="icon"
                                        className={cn(
                                          'size-8 rounded-md border-0',
                                          overdue
                                            ? 'bg-danger-soft text-danger'
                                            : handled
                                              ? 'bg-success-soft text-success'
                                              : 'bg-surface-secondary text-muted-foreground',
                                        )}
                                      >
                                        {overdue ? (
                                          <CircleAlert size={15} aria-hidden="true" />
                                        ) : handled ? (
                                          <CheckCircle2 size={15} aria-hidden="true" />
                                        ) : (
                                          <ListChecks size={15} aria-hidden="true" />
                                        )}
                                      </ItemMedia>
                                      <ItemContent className="min-w-0 gap-0.5">
                                        <ItemTitle className="w-full min-w-0 text-pretty font-semibold">
                                          {item.title}
                                        </ItemTitle>
                                        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-supporting text-muted-foreground">
                                          <span className="min-w-0 max-w-full truncate">
                                            {item.projectName} · {item.stageName}
                                          </span>
                                          <ToneBadge tone="neutral">{item.role}</ToneBadge>
                                          <time
                                            className="whitespace-nowrap tabular text-muted-foreground"
                                            dateTime={itemDate || undefined}
                                          >
                                            {itemDate ? `${dateText(itemDate)} · ${itemTime}` : '未设期限'}
                                          </time>
                                          <span
                                            className={cn(
                                              'truncate',
                                              overdue && 'font-medium text-danger',
                                            )}
                                          >
                                            {handled
                                              ? `办理：${item.action}`
                                              : overdue
                                                ? vm.itemOverdueText(item)
                                                : item.deadline
                                                  ? '按期办理'
                                                  : '待设期限'}
                                          </span>
                                        </div>
                                      </ItemContent>
                                      <ItemActions className="ml-auto w-full shrink-0 justify-end self-start gap-1.5 sm:w-auto sm:self-center">
                                        <Status value={item.state} />
                                        <ChevronRight
                                          size={15}
                                          className="shrink-0 text-muted-foreground transition-transform group-hover/item:translate-x-0.5"
                                          aria-hidden="true"
                                        />
                                      </ItemActions>
                                    </Link>
                                  </Item>
                                </RecordMotionItem>
                              )
                            })}
                          </AnimatePresence>
                        </div>
                      </section>
                    ))}
                  </ScrollArea>
                ) : (
                  <div className="p-4">
                    <Empty
                      fill
                      title={
                        hasActiveFilters
                          ? view === 'handled'
                            ? '当前筛选下没有已办记录'
                            : '当前筛选下没有待办'
                          : view === 'handled'
                            ? '暂无已办记录'
                            : '暂无待办事项'
                      }
                      detail={
                        hasActiveFilters
                          ? '换一个关键词、项目、岗位或期限查看。'
                          : view === 'handled'
                            ? '任务流转与立项审批记录会在办理后出现在这里。'
                            : '当前没有待处理事项，可前往全部项目开始工作。'
                      }
                      action={
                        hasActiveFilters ? (
                          <Button
                            variant="outline"
                            size="sm"
                            onClick={() =>
                              vm.setParams(view === 'handled' ? { view } : {}, { replace: true })
                            }
                          >
                            重置筛选
                          </Button>
                        ) : undefined
                      }
                    />
                  </div>
                )}
              </>
            )}
          </ContentSurface>

          <WorkbenchSidePanel
            data={data}
            actorId={vm.actorId}
            currentDay={vm.currentDay}
            milestones={vm.milestones}
            recent={vm.recent}
            className="min-h-[22rem] xl:col-span-4 xl:h-auto xl:min-h-0"
          />
        </div>
      </AppPage>
    </ScrollArea>
  )
}
