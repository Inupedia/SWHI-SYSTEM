import { Plus } from '@swhi/system-ui/icons'
import { ScrollArea, cn } from '@swhi/system-ui'
import { Empty } from '@swhi/system-ui/patterns'
import type { CalendarEventItem } from '@/services/workbench-calendar'
import { isoDate, typeBadgeClass, WEEKDAYS } from './WorkbenchCalendarDialogs'

export function WorkbenchCalendarGrid({
  cells,
  anchorMonth,
  todayIso,
  calView,
  filteredEvents,
  expandedDay,
  setExpandedDay,
  onOpenNewMeeting,
  onEventClick,
}: {
  cells: Date[]
  anchorMonth: number
  todayIso: string
  calView: 'month' | 'week'
  filteredEvents: CalendarEventItem[]
  expandedDay: string | null
  setExpandedDay: (day: string | null) => void
  onOpenNewMeeting: (presetDate: string) => void
  onEventClick: (evt: CalendarEventItem) => void
}) {
  return (
    <>
      <ScrollArea className="min-h-0 flex-1" contentClassName="p-3">
        <div className="grid grid-cols-7 gap-1 pb-1.5 text-center text-supporting font-medium text-muted-foreground">
          {WEEKDAYS.map((day) => (
            <div key={day}>{day}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {cells.map((cell) => {
            const key = isoDate(cell)
            const inMonth = cell.getMonth() === anchorMonth
            const isToday = key === todayIso
            const dayEvents = filteredEvents.filter(
              (evt) => evt.startDate <= key && evt.endDate >= key,
            )
            const isExpanded = expandedDay === key
            const visibleLimit = calView === 'week' ? 8 : isExpanded ? 12 : 3
            const hiddenCount = Math.max(0, dayEvents.length - visibleLimit)
            return (
              <div
                key={key}
                className={cn(
                  'flex flex-col rounded-md border p-1.5 transition-colors',
                  calView === 'week' ? 'min-h-[16rem]' : 'min-h-[6.25rem]',
                  isToday ? 'border-primary/50 bg-accent/25' : 'border-border/75 bg-card',
                  !inMonth && calView === 'month' && 'bg-muted/20 opacity-55',
                )}
              >
                <div className="mb-1 flex items-center justify-between gap-1">
                  <span
                    className={cn(
                      'inline-grid size-6 place-items-center rounded-full text-supporting tabular',
                      isToday ? 'bg-primary font-semibold text-primary-foreground' : 'text-foreground',
                    )}
                  >
                    {cell.getDate()}
                  </span>
                  <button
                    type="button"
                    data-ui-surface="custom-trigger"
                    aria-label={`在 ${key} 安排会议`}
                    onClick={() => onOpenNewMeeting(key)}
                    className="rounded p-0.5 text-muted-foreground opacity-0 transition-opacity hover:bg-muted hover:text-foreground focus-visible:opacity-100 [div:hover>&]:opacity-100"
                  >
                    <Plus size={12} />
                  </button>
                </div>
                <div className="space-y-1">
                  {dayEvents.slice(0, visibleLimit).map((evt) => {
                    const isSpan = evt.startDate !== evt.endDate
                    const isStart = evt.startDate === key
                    return (
                      <button
                        key={`${evt.id}-${key}`}
                        type="button"
                        data-ui-surface="custom-trigger"
                        aria-label={`${evt.itemType} · ${evt.status}${evt.priority === '紧急' ? ' · 紧急' : ''} · ${evt.title}`}
                        onClick={() => onEventClick(evt)}
                        className={cn(
                          'flex w-full items-center gap-1 rounded-sm border px-1.5 py-0.5 text-left text-caption leading-snug transition-colors hover:brightness-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
                          typeBadgeClass(evt.itemType, evt.status === '已取消'),
                          isSpan && !isStart && 'rounded-l-none border-l-0 opacity-90',
                        )}
                      >
                        {evt.priority === '紧急' && (
                          <span className="size-1.5 shrink-0 rounded-full bg-danger" aria-label="紧急" />
                        )}
                        <span className="shrink-0 font-medium">[{evt.itemType}]</span>
                        <span className="min-w-0 flex-1 truncate">{evt.title}</span>
                      </button>
                    )
                  })}
                  {hiddenCount > 0 && (
                    <button
                      type="button"
                      data-ui-surface="custom-trigger"
                      onClick={() => setExpandedDay(isExpanded ? null : key)}
                      className="w-full rounded px-1 py-0.5 text-left text-caption font-medium text-primary hover:bg-accent/50"
                    >
                      +{hiddenCount} 项，展开查看
                    </button>
                  )}
                </div>
              </div>
            )
          })}
        </div>
        {!filteredEvents.length && (
          <div className="mt-4">
            <Empty
              title="当前筛选下暂无日历事项"
              detail="清除筛选条件或点击「安排会议」新增日程。"
              className="min-h-[140px]"
            />
          </div>
        )}
      </ScrollArea>

      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border/80 bg-card px-4 py-2 text-supporting text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1" aria-label="日历图例">
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full bg-primary" aria-hidden="true" />
            会议
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full bg-info" aria-hidden="true" />
            校审
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full bg-warning" aria-hidden="true" />
            外业
          </span>
          <span className="inline-flex items-center gap-1.5">
            <i className="inline-block size-2 rounded-full bg-danger" aria-hidden="true" />
            紧急
          </span>
        </div>
        <span className="whitespace-nowrap tabular">共 {filteredEvents.length} 项</span>
      </div>
    </>
  )
}
