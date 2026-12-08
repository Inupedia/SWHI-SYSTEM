import { useMemo, useState } from 'react'
import { TZDate, tz } from '@swhi/system-ui/date-fns/tz'
import { format, parseISO } from '@swhi/system-ui/date-fns'
import { zhCN } from '@swhi/system-ui/date-fns/locale'
import { Gantt } from '@swhi/system-ui/reui/gantt/gantt'
import { GanttDatePicker, GanttNav, GanttToolbar } from '@swhi/system-ui/reui/gantt/gantt-nav'
import { GanttView } from '@swhi/system-ui/reui/gantt/gantt-view'
import type { GanttResource } from '@swhi/system-ui/reui/gantt/gantt-types'
import { Empty } from '@swhi/system-ui/patterns/patterns'
import type { PlanNode } from '@/types/domain'
import { aggregateProgress, wbsContext } from './wbs'
import {
  applyResourceTree,
  baselineMap,
  canDropDates,
  eventListFor,
  eventRangeToDates,
  resourceTreeFor,
} from './gantt-adapter'
import { ganttZhCN } from './gantt-i18n-zh'

const timeZone = 'Asia/Shanghai'

interface Props {
  nodes: PlanNode[]
  baselineNodes: PlanNode[]
  stageStart: string
  stageEnd: string
  editable: boolean
  selectedId: string
  onSelect: (id: string) => void
  onDateChange: (id: string, dates: { startDate: string; endDate: string }) => void
  onResourceTreeChange: (nodes: PlanNode[]) => void
  onFeedback: (message: string) => void
  disciplineName: (id: string | null) => string
}

function parentMap(resources: GanttResource[]): Map<string, string | null> {
  const map = new Map<string, string | null>()
  const walk = (items: GanttResource[], parentId: string | null) => {
    for (const item of items) {
      map.set(item.id, parentId)
      if (item.children?.length) walk(item.children, item.id)
    }
  }
  walk(resources, null)
  return map
}

export function WbsGantt({
  nodes,
  baselineNodes,
  stageStart,
  stageEnd,
  editable,
  selectedId,
  onSelect,
  onDateChange,
  onResourceTreeChange,
  onFeedback,
  disciplineName,
}: Props) {
  const [today] = useState(() => new TZDate(Date.now(), timeZone))
  const ctx = useMemo(() => wbsContext(nodes), [nodes])
  const baseline = useMemo(() => baselineMap(baselineNodes), [baselineNodes])
  const resources = useMemo(() => resourceTreeFor(ctx, baseline), [ctx, baseline])
  const events = useMemo(() => eventListFor(ctx, baseline), [ctx, baseline])
  const initialDate = useMemo(() => {
    const start = parseISO(stageStart, { in: tz(timeZone) })
    const end = parseISO(stageEnd, { in: tz(timeZone) })
    if (!Number.isNaN(start.getTime()) && !Number.isNaN(end.getTime()) && end.getTime() >= start.getTime()) {
      return new TZDate(Math.round((start.getTime() + end.getTime()) / 2), timeZone)
    }
    const todayKey = format(today, 'yyyy-MM-dd')
    if (todayKey >= stageStart && todayKey <= stageEnd) return today
    return Number.isNaN(start.getTime()) ? today : start
  }, [stageStart, stageEnd, today])
  if (!nodes.length) {
    return (
      <div className="flex min-h-0 flex-1 items-center justify-center p-4">
        <Empty
          title="还没有计划目录"
          detail="先在目录视图建立 WBS，再在这里安排工期、依赖和里程碑。"
          className="min-h-[300px] w-full max-w-xl"
        />
      </div>
    )
  }

  return (
    <div className="flex h-full min-h-0 flex-1 flex-col">
      <div className="min-h-0 flex-1 overflow-hidden rounded-2xl border border-border/85 bg-card">
        <Gantt
          events={events}
          resources={resources}
          defaultScale="quarter"
          defaultDate={initialDate}
          initialCenter="anchor"
          timeZone={timeZone}
          locale={zhCN}
          weekStartsOn={1}
          i18n={ganttZhCN}
          treePanel={{ width: 256, nameColumnWidth: 204, minWidth: 220, maxWidth: 420 }}
          renderResourceLabel={({ resource }) => {
            const node = ctx.byId.get(resource.id)
            const wbs = ctx.wbs.get(resource.id) ?? ''
            if (!node) return <span className="truncate">{resource.title}</span>
            return (
              <span className="flex min-w-0 items-center gap-2">
                <span className="min-w-8 shrink-0 text-right text-supporting font-semibold tabular text-muted-foreground">{wbs}</span>
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-1">
                    <span className="truncate text-control font-medium text-foreground">{resource.title}</span>
                    {node.isMilestone ? <span className="shrink-0 text-supporting text-warning">◆</span> : null}
                    {node.predecessorIds.length ? <span className="shrink-0 text-supporting text-muted-foreground">⇢{node.predecessorIds.length}</span> : null}
                  </span>
                  <span className="flex items-center gap-1.5 text-supporting text-muted-foreground">
                    <span className="truncate">{disciplineName(node.disciplineId) || '项目节点'}</span>
                    <span className="tabular">{aggregateProgress(ctx, node)}%</span>
                  </span>
                </span>
              </span>
            )
          }}
          rowCheckboxes={false}
          selectedRows={selectedId ? [selectedId] : []}
          onSelectedRowsChange={(rows) => {
            if (rows[0]) onSelect(rows[0])
          }}
          onResourceClick={(row) => onSelect(row.resource.id)}
          interactions={{ drag: editable, resize: editable, selectSlot: false }}
          displayCreateTaskHint={editable}
          onCreateTask={() => onFeedback('请在目录视图中新增 WBS 节点；甘特图用于排期。')}
          canCreateTask={() => false}
          parentScheduling={false}
          summaryBars
          baselineBars
          dependencyLines
          nowIndicator
          canDropEvent={(update) => {
            const node = ctx.byId.get(update.event.data?.nodeId ?? update.event.id)
            if (!node) return false
            return canDropDates(update, node, stageStart, stageEnd)
          }}
          onEventUpdate={(update) => {
            const node = ctx.byId.get(update.event.data?.nodeId ?? update.event.id)
            if (!node) return false
            if (!canDropDates(update, node, stageStart, stageEnd)) {
              onFeedback('计划日期需要落在阶段工期内，且结束不早于开始。')
              return false
            }
            const dates = eventRangeToDates(update, node)
            onDateChange(node.id, dates)
            return true
          }}
          canReorderResource={(proposal) => {
            if (!editable) return false
            const parents = parentMap(proposal.resources)
            for (const [id, parentId] of parents) {
              const parent = parentId ? ctx.byId.get(parentId) : null
              if (parent?.isMilestone) return false
              let cursor = parentId
              const seen = new Set<string>([id])
              while (cursor) {
                if (seen.has(cursor)) return false
                seen.add(cursor)
                cursor = ctx.byId.get(cursor)?.parentId ?? null
              }
            }
            return true
          }}
          onResourceReorder={(proposal) => {
            const next = applyResourceTree(nodes, proposal.resources)
            onResourceTreeChange(next)
            onFeedback('目录层级与顺序已调整；保存草稿后生效。')
          }}
          onResourceReorderReject={() => onFeedback('该位置不能放置目录：里程碑不能作为上级，且不能移动到自己的子树中。')}
          className="h-full min-h-0 w-full"
        >
          <GanttNav
            toolbar={
              <GanttToolbar>
                <GanttDatePicker min={stageStart || undefined} max={stageEnd || undefined} />
              </GanttToolbar>
            }
          />
          <GanttView />
        </Gantt>
      </div>
    </div>
  )
}
