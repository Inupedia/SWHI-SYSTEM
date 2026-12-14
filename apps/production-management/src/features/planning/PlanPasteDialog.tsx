import { useMemo, useState } from 'react'
import { Check, X } from '@swhi/system-ui/icons'
import { FormField } from '@swhi/system-ui/patterns/form'
import { TableViewport } from '@swhi/system-ui/patterns/workspace'
import { Button } from '@swhi/system-ui/ui/button'
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@swhi/system-ui/ui/dialog'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@swhi/system-ui/ui/table'
import { Textarea } from '@swhi/system-ui/ui/textarea'
import type { PlanNode, PlanVersion } from '@/types/domain'
import { blankNode, childrenOf, isValidIsoDate } from './planning-helpers'

export interface PlanPasteDialogProps {
  open: boolean
  plan: PlanVersion
  nodes: PlanNode[]
  selectedNode: PlanNode | undefined
  stageStart: string
  stageEnd: string
  disciplines: { id: string; name: string }[]
  people: { id: string; name: string }[]
  onClose: () => void
  onApply: (nodes: PlanNode[]) => void
}

export function PlanPasteDialog({
  open,
  plan,
  nodes,
  selectedNode,
  stageStart,
  stageEnd,
  disciplines,
  people,
  onClose,
  onApply,
}: PlanPasteDialogProps) {
  const [text, setText] = useState('')
  const parentId = selectedNode?.id ?? null

  const preview = useMemo(() => {
    const lines = text.split(/\r?\n/).filter((line) => line.trim())
    const usefulLines = lines[0]?.split('\t')[0]?.includes('目录名称') ? lines.slice(1) : lines
    return usefulLines.map((line, index) => {
      const cells = line.split('\t')
      const [
        name = '',
        scope = '',
        disciplineName = '',
        ownerName = '',
        startDate = '',
        endDate = '',
        inputRefs = '',
        outputRequirement = '',
      ] = cells
      const discipline = disciplines.find((item) => item.name.trim() === disciplineName.trim())
      const owner = people.find((item) => item.name.trim() === ownerName.trim())
      const trimmedStart = startDate.trim()
      const trimmedEnd = endDate.trim()
      const errors: string[] = []
      if (cells.length > 8) errors.push('列数超过 8 列')
      if (selectedNode?.isMilestone) errors.push('里程碑目录不能作为其他工作的上级目录')
      if (!name.trim()) errors.push('目录名称为空')
      if (trimmedStart && !isValidIsoDate(trimmedStart)) errors.push('开始日期格式须为 YYYY-MM-DD')
      if (trimmedEnd && !isValidIsoDate(trimmedEnd)) errors.push('结束日期格式须为 YYYY-MM-DD')
      if (
        trimmedStart &&
        trimmedEnd &&
        isValidIsoDate(trimmedStart) &&
        isValidIsoDate(trimmedEnd) &&
        trimmedStart > trimmedEnd
      ) {
        errors.push('结束日期早于开始日期')
      }
      if (
        (trimmedStart && isValidIsoDate(trimmedStart) && trimmedStart < stageStart) ||
        (trimmedEnd && isValidIsoDate(trimmedEnd) && trimmedEnd > stageEnd)
      ) {
        errors.push('日期超出阶段工期')
      }
      if (disciplineName.trim() && !discipline) errors.push(`未找到专业“${disciplineName.trim()}”`)
      if (ownerName.trim() && !owner) errors.push(`未找到人员“${ownerName.trim()}”`)
      if (discipline && !owner) errors.push('专业目录需要填写负责人')
      const siblings = childrenOf(nodes, parentId)
      const node = blankNode(plan.id, parentId, siblings.length + index)
      Object.assign(node, {
        name: name.trim(),
        scope: scope.trim(),
        disciplineId: discipline?.id ?? null,
        ownerId: owner?.id ?? null,
        startDate: startDate.trim(),
        endDate: endDate.trim(),
        inputRefs: inputRefs.trim(),
        outputRequirement: outputRequirement.trim(),
        isMilestone: !discipline && startDate.trim() !== '' && startDate.trim() === endDate.trim(),
      })
      return { row: index + 1, node, errors }
    })
  }, [disciplines, nodes, parentId, people, plan.id, selectedNode, stageEnd, stageStart, text])

  const hasErrors = preview.some((item) => item.errors.length)

  if (!open) return null

  const close = () => {
    setText('')
    onClose()
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) close()
      }}
    >
      <DialogContent
        scrollContentClassName="gap-0"
        className="max-h-[90vh] rounded-3xl border-border bg-card p-5 shadow-modal sm:max-w-2xl [&>button]:hidden"
        footer={
          <div className="flex flex-wrap justify-end gap-2 border-t border-border pt-4">
            <Button variant="outline" type="button" className="h-10" onClick={close}>
              取消
            </Button>
            <Button
              type="button"
              className="h-10"
              disabled={!preview.length || hasErrors}
              onClick={() => {
                onApply(preview.map((item) => item.node))
                close()
              }}
            >
              应用 {preview.length} 行
            </Button>
          </div>
        }
      >
        <DialogHeader className="relative space-y-1 pr-10 text-left">
          <DialogTitle id="paste-dialog-title" className="text-detail-title font-semibold">
            从 Excel 粘贴目录
          </DialogTitle>
          <DialogDescription className="text-supporting leading-relaxed text-muted-foreground">
            按“目录名称、工程对象、专业、负责人、开始日期、结束日期、所需输入、成果要求”排列 8 列。
          </DialogDescription>
          <DialogClose asChild>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              className="absolute right-0 top-0 size-8 text-muted-foreground"
              aria-label="关闭粘贴窗口"
            >
              <X size={17} />
            </Button>
          </DialogClose>
        </DialogHeader>

        <FormField label="粘贴单元格内容" htmlFor="planning-paste-area" className="mt-4">
          <Textarea
            id="planning-paste-area"
            className="min-h-28 font-mono text-control leading-relaxed"
            value={text}
            onChange={(event) => setText(event.target.value)}
            placeholder={'水工方案与计算\t溢洪道及泄洪建筑物\t水工\t陈文远\t2026-09-10\t2026-10-20\t合同范围摘要、地形测量\t设计说明与计算书'}
            autoFocus
          />
        </FormField>
        <p className="mt-2 text-supporting leading-relaxed text-muted-foreground">
          粘贴为当前选中目录的子项；不写入前先预览全部行。目录 ID 会在统一应用后保持稳定。
        </p>

        {!!preview.length && (
          <TableViewport className="mt-3" aria-label="粘贴内容预览">
            <Table containerProps={null} className="min-w-[560px] text-supporting">
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="h-9 px-3">行</TableHead>
                  <TableHead className="h-9 px-3">目录名称</TableHead>
                  <TableHead className="h-9 px-3">专业／负责人</TableHead>
                  <TableHead className="h-9 px-3">计划日期</TableHead>
                  <TableHead className="h-9 px-3">校验</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {preview.map((item) => (
                  <TableRow key={item.node.id}>
                    <TableCell className="px-3 py-2 tabular">{item.row}</TableCell>
                    <TableCell className="px-3 py-2">{item.node.name || '未填写'}</TableCell>
                    <TableCell className="px-3 py-2">
                      {disciplines.find((d) => d.id === item.node.disciplineId)?.name ?? '项目节点'}／
                      {people.find((p) => p.id === item.node.ownerId)?.name ?? '—'}
                    </TableCell>
                    <TableCell className="px-3 py-2 tabular">
                      {item.node.startDate || '—'} 至 {item.node.endDate || '—'}
                    </TableCell>
                    <TableCell className="px-3 py-2">
                      {item.errors.length ? (
                        <span className="text-danger">{item.errors.join('；')}</span>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-success">
                          <Check size={13} aria-hidden="true" /> 可应用
                        </span>
                      )}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableViewport>
        )}
      </DialogContent>
    </Dialog>
  )
}
