import { ArrowRight } from '@swhi/system-ui/icons'
import {
  Empty,
  Panel,
  SectionHeading,
  SelectControl,
  Status,
  ToneBadge,
} from '@swhi/system-ui/patterns/patterns'
import { TableViewport } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import { ScrollArea } from '@swhi/system-ui/ui/scroll-area'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui/ui/table'
import { dateText } from '@/app/utils'
import type { PlanningData } from '@/services/planning'
import type { PlanChange, PlanNode } from '@/types/domain'
import { planChangeStatuses } from './shared'

export interface ProgressHistoryTabProps {
  changes: PlanChange[]
  visibleChanges: PlanChange[]
  selectedChange?: PlanChange
  changeStatusFilter: string
  setChangeStatusFilter: (value: string) => void
  planningData: PlanningData
  nodeById: Map<string, PlanNode>
  onSelectChange: (change: PlanChange) => void
}

export function ProgressHistoryTab({
  changes,
  visibleChanges,
  selectedChange,
  changeStatusFilter,
  setChangeStatusFilter,
  planningData,
  nodeById,
  onSelectChange,
}: ProgressHistoryTabProps) {
  return (
    <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="flex shrink-0 flex-wrap items-end justify-between gap-3 border-b border-border p-4">
        <SectionHeading title="变更历史" />
        <div className="flex flex-wrap items-end gap-2">
          <SelectControl
            label="按变更状态筛选"
            value={changeStatusFilter}
            onChange={setChangeStatusFilter}
            options={[
              { value: 'all', label: '全部状态' },
              ...planChangeStatuses.map((status) => ({ value: status, label: status })),
            ]}
            size="standard"
          />
          <ToneBadge>{visibleChanges.length} 项</ToneBadge>
        </div>
      </div>
      {visibleChanges.length ? (
        <TableViewport className="flex-1" aria-label="计划变更历史">
          <Table containerProps={null} className="min-w-[980px] text-control">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">变更原因</TableHead>
                <TableHead>批准基线 / 创建时间</TableHead>
                <TableHead>影响节点与日期</TableHead>
                <TableHead>状态</TableHead>
                <TableHead className="pr-4 text-right">
                  <span className="sr-only">操作</span>
                </TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {visibleChanges.map((change) => (
                <TableRow
                  key={change.id}
                  data-state={selectedChange?.id === change.id ? 'selected' : undefined}
                  className="align-top"
                >
                  <TableCell className="pl-4">
                    <strong className="block max-w-[320px] text-control font-semibold leading-relaxed text-foreground">
                      {change.reason}
                    </strong>
                    <span className="mt-0.5 block text-supporting text-muted-foreground">
                      {change.items.map((item) => nodeById.get(item.nodeId)?.name ?? '历史节点').join('、')}
                    </span>
                  </TableCell>
                  <TableCell>
                    {planningData.versions.find((item) => item.id === change.baseVersionId)?.versionNo ?? '原批准版本'}
                    <span className="mt-0.5 block text-supporting text-muted-foreground">
                      {dateText(change.createdAt.slice(0, 10))}
                    </span>
                  </TableCell>
                  <TableCell>
                    <div className="space-y-1">
                      {change.items.map((item) => (
                        <span key={item.nodeId} className="tabular block text-supporting text-muted-foreground">
                          {item.originalStartDate} → {item.proposedStartDate} · {item.originalEndDate} →{' '}
                          {item.proposedEndDate}
                        </span>
                      ))}
                    </div>
                  </TableCell>
                  <TableCell>
                    <Status value={change.status} />
                  </TableCell>
                  <TableCell className="pr-4 text-right">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      className="h-8 gap-1 text-primary"
                      onClick={() => onSelectChange(change)}
                    >
                      查看流程
                      <ArrowRight size={13} aria-hidden="true" />
                    </Button>
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </TableViewport>
      ) : (
        <ScrollArea className="min-h-0 flex-1" contentClassName="p-4">
          {changes.length ? (
            <Empty fill title="没有匹配的变更申请" detail="调整状态筛选后查看其他申请。" />
          ) : (
            <Empty
              fill
              title="还没有变更历史"
              detail="纠偏可以先按原计划追回；确需改变批准节点或工期时再发起变更。"
            />
          )}
        </ScrollArea>
      )}
    </Panel>
  )
}
