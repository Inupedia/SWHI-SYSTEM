import { Plus } from '@swhi/system-ui/icons'
import {
  Button,
  Input,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  cn,
} from '@swhi/system-ui'
import { Empty, SectionHeading, TableViewport } from '@swhi/system-ui/patterns'

export interface StandardFormRepeatedRowsSectionProps {
  formNo: '020' | '025'
  draftId: string
  rows: string[][]
  repeatedRowsLocked: boolean
  onAddRow: () => void
  onRemoveRow: (rowIndex: number) => void
  onChangeCell: (rowIndex: number, columnIndex: number, value: string) => void
}

export function StandardFormRepeatedRowsSection({
  formNo,
  draftId,
  rows,
  repeatedRowsLocked,
  onAddRow,
  onRemoveRow,
  onChangeCell,
}: StandardFormRepeatedRowsSectionProps) {
  const repeatedColumns =
    formNo === '020'
      ? ['收发日期', '文件及资料名称', '传递方式', '发件人', '收件人', '备注']
      : ['产品名称', '数量', '单位（张、本）', '电子编码']
  const repeatedColumnClass =
    formNo === '020'
      ? ['min-w-[9.5rem]', 'min-w-[14rem]', 'min-w-[8.5rem]', 'min-w-[14rem]', 'min-w-[8.5rem]', 'min-w-[22rem]']
      : ['min-w-[14rem]', 'min-w-[6rem]', 'min-w-[8.5rem]', 'min-w-[12rem]']
  const repeatedColumnCount = formNo === '020' ? 6 : 4
  const sectionLabel = formNo === '020' ? '收发登记明细' : '产品发送明细'

  return (
    <section className="border-t border-border" aria-label={sectionLabel}>
      <div className="p-4 pb-3">
        <SectionHeading
          level={3}
          title={sectionLabel}
          description={
            repeatedRowsLocked
              ? '明细来自当前业务记录；请在来源材料或交付批次中修改。'
              : '编号按本次导出顺序生成，不作为业务主键。'
          }
          actions={
            <Button
              variant="outline"
              size="sm"
              type="button"
              disabled={repeatedRowsLocked}
              onClick={onAddRow}
            >
              <Plus size={14} />
              新增一行
            </Button>
          }
        />
      </div>
      <TableViewport aria-label={formNo === '020' ? '收发登记明细表' : '产品发送明细表'}>
        <Table containerProps={null} className="min-w-full">
          <TableHeader>
            <TableRow>
              {repeatedColumns.map((label, columnIndex) => (
                <TableHead key={label} className={repeatedColumnClass[columnIndex]}>
                  <span className="block text-control font-medium text-foreground">{label}</span>
                  <span className="mt-0.5 block font-mono text-supporting text-muted-foreground">
                    {formNo === '020'
                      ? `FM020-${String(columnIndex + 6).padStart(2, '0')}`
                      : `FM025-${String(columnIndex + 8).padStart(2, '0')}`}
                  </span>
                </TableHead>
              ))}
              <TableHead className="w-16 pr-3 text-right">
                <span className="sr-only">操作</span>
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row, rowIndex) => (
              <TableRow key={`${draftId}-${rowIndex}`}>
                {Array.from({ length: repeatedColumnCount }, (_, columnIndex) => (
                  <TableCell key={columnIndex} className={cn('p-1.5', repeatedColumnClass[columnIndex])}>
                    <Input
                      size="sm"
                      disabled={repeatedRowsLocked}
                      aria-label={`${formNo === '020' ? '收发登记' : '产品发送'}第 ${rowIndex + 1} 行 ${columnIndex + 1} 列`}
                      value={row[columnIndex] ?? ''}
                      onChange={(event) => onChangeCell(rowIndex, columnIndex, event.target.value)}
                    />
                  </TableCell>
                ))}
                <TableCell className="p-1.5 pr-3 text-right">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="text-danger hover:bg-danger-soft hover:text-danger"
                    type="button"
                    disabled={repeatedRowsLocked}
                    aria-label={`移除第 ${rowIndex + 1} 行`}
                    onClick={() => onRemoveRow(rowIndex)}
                  >
                    移除
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
        {!rows.length && (
          <div className="p-4">
            <Empty title="没有明细" detail="保存或打印前可新增行。" className="min-h-[180px]" />
          </div>
        )}
      </TableViewport>
    </section>
  )
}
