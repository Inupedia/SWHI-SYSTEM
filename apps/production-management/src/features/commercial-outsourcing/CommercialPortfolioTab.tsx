import { Link } from 'react-router-dom'
import { Empty, Panel, SectionHeading, ToneBadge } from '@swhi/system-ui/patterns/patterns'
import { RecordTableRow, TableViewport } from '@swhi/system-ui/patterns/workspace'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@swhi/system-ui/ui/table'
import type { Project } from '@/types/domain'
import { money } from './shared'

export interface PortfolioRow {
  project: Project
  revenue: number
  cost: number
  hours: number
  balance: number | null
  periods: string[]
}

export function CommercialPortfolioTab({ rows }: { rows: PortfolioRow[] }) {
  return (
    <Panel className="flex h-full min-h-0 flex-col overflow-hidden">
      <div className="shrink-0 border-b border-border p-4">
        <SectionHeading
          title="授权项目经营汇总"
          actions={<ToneBadge tone="brand">{rows.length} 个项目</ToneBadge>}
        />
      </div>
      {rows.length > 0 ? (
        <TableViewport className="flex-1 rounded-none border-0" aria-label="授权项目经营汇总，可横向滚动">
          <Table containerProps={null} className="min-w-[880px] text-control">
            <TableHeader>
              <TableRow className="hover:bg-transparent">
                <TableHead className="pl-4">项目</TableHead>
                <TableHead>确认产值 (CNY)</TableHead>
                <TableHead>已确认成本 (CNY)</TableHead>
                <TableHead>已审批工时</TableHead>
                <TableHead>正式结余 (CNY)</TableHead>
                <TableHead className="pr-4">结果周期</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((row) => (
                <RecordTableRow key={row.project.id}>
                  <TableCell className="pl-4">
                    <Link
                      data-row-action
                      className="font-medium text-foreground hover:text-primary"
                      to={`/projects/${row.project.id}/stages/${row.project.currentStageId}/commercial`}
                    >
                      {row.project.name}
                    </Link>
                  </TableCell>
                  <TableCell className="tabular">{money(row.revenue)}</TableCell>
                  <TableCell className="tabular">{row.cost ? money(row.cost) : '—'}</TableCell>
                  <TableCell className="tabular">{row.hours.toFixed(1)} 小时</TableCell>
                  <TableCell className="tabular">
                    {row.balance === null ? '成本范围未齐' : money(row.balance)}
                  </TableCell>
                  <TableCell className="pr-4 text-muted-foreground">
                    {row.periods.join('、') || '无已确认产值'}
                  </TableCell>
                </RecordTableRow>
              ))}
            </TableBody>
          </Table>
        </TableViewport>
      ) : (
        <div className="flex-1 p-4">
          <Empty
            fill
            title="暂无授权项目汇总"
            detail="当前身份暂无可查看的授权项目经营结果。"
          />
        </div>
      )}
    </Panel>
  )
}
