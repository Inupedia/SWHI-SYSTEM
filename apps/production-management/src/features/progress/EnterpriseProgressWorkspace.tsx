import { matchesWorkspaceSearch } from '@swhi/system-ui/lib/workspace-search'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { useParams } from 'react-router-dom'
import { Plus } from '@swhi/system-ui/icons'
import {
  AppPage,
  Button,
  ContentSurface,
  DatePicker,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  Input,
  PageHeader,
  PageToolbar,
  SearchInput,
  SegmentedControl,
  SelectControl,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
  ToneBadge,
  messageOf,
  notify,
} from '@swhi/system-ui'
import { Empty, FormField, Loading, TableViewport } from '@swhi/system-ui/patterns'
import {
  confirmTimeAdjustment,
  handleTimeAdjustment,
  loadProgressGantt,
  loadTimeAdjustments,
  submitTimeAdjustment,
} from '@/services/enterprise-progress'
import { useProduction } from '@/stores/production'
import type {
  PmTaskGanttRowVo,
  PmTimeAdjustmentVo,
} from '@swhi/api-client/legacy/enterprise-pm'

export function EnterpriseProgressWorkspace() {
  const { projectId = '' } = useParams()
  const project = useProduction((state) =>
    state.data?.projects.find((item) => item.id === projectId),
  )
  const [tab, setTab] = useState<'gantt' | 'adjust'>('gantt')
  const [search, setSearch] = useState('')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [gantt, setGantt] = useState<PmTaskGanttRowVo[]>([])
  const [rows, setRows] = useState<PmTimeAdjustmentVo[]>([])
  const [open, setOpen] = useState(false)
  const [planNodeId, setPlanNodeId] = useState('')
  const [reason, setReason] = useState('')
  const [proposedEndDate, setProposedEndDate] = useState('')
  const [busy, setBusy] = useState(false)

  const visibleGantt = useMemo(
    () =>
      gantt.filter((row) =>
        matchesWorkspaceSearch(search, row.nodeName ?? '', row.handleStatus ?? ''),
      ),
    [gantt, search],
  )
  const visibleRows = useMemo(
    () =>
      rows.filter((row) =>
        matchesWorkspaceSearch(
          search,
          row.nodeName ?? '',
          row.reason ?? '',
          row.status ?? '',
        ),
      ),
    [rows, search],
  )

  async function reload() {
    setLoading(true)
    setError('')
    try {
      const [ganttRows, adjustments] = await Promise.all([
        loadProgressGantt(projectId),
        loadTimeAdjustments(projectId),
      ])
      setGantt(ganttRows)
      setRows(adjustments.rows)
      setPlanNodeId((current) => current || ganttRows[0]?.id || '')
    } catch (cause) {
      setError(messageOf(cause, '进度与变更加载失败，请稍后重试。'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void reload()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [projectId])

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    try {
      await submitTimeAdjustment({ planNodeId, reason, proposedEndDate })
      setOpen(false)
      setReason('')
      notify.success('已提交时间调整建议')
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '提交时间调整失败'))
    } finally {
      setBusy(false)
    }
  }

  async function runAction(id: string, action: string) {
    if (busy) return
    setBusy(true)
    try {
      if (action === '确认') await confirmTimeAdjustment(id)
      else await handleTimeAdjustment(id, action)
      notify.success(`已${action}时间调整`)
      await reload()
    } catch (cause) {
      notify.error(messageOf(cause, '处理时间调整失败'))
    } finally {
      setBusy(false)
    }
  }

  if (loading) {
    return (
      <AppPage layout="viewport">
        <Loading />
      </AppPage>
    )
  }
  if (error) {
    return (
      <AppPage layout="viewport">
        <Empty
          fill
          title="进度与变更加载失败"
          detail={error}
          action={
            <Button size="sm" variant="outline" onClick={() => void reload()}>
              重试
            </Button>
          }
        />
      </AppPage>
    )
  }

  return (
    <AppPage layout="viewport">
      <PageHeader
        title="进度与变更"
        meta={
          <>
            <ToneBadge tone="brand">{gantt.length} 项计划节点</ToneBadge>
            <ToneBadge tone="neutral">{rows.length} 条时间调整</ToneBadge>
          </>
        }
        description={project?.name}
        actions={
          <Button type="button" onClick={() => setOpen(true)}>
            <Plus size={14} />
            提出时间调整
          </Button>
        }
      />

      <ContentSurface variant="card" className="flex min-h-0 flex-1 flex-col overflow-hidden">
        <PageToolbar
          variant="attached"
          start={
            <SegmentedControl
              ariaLabel="进度与变更内容"
              value={tab}
              onValueChange={(value) => setTab(value as 'gantt' | 'adjust')}
              options={[
                { value: 'gantt', label: '计划进度' },
                { value: 'adjust', label: '时间调整' },
              ]}
            />
          }
          search={
            <SearchInput
              id="enterprise-progress-search"
              aria-label="搜索节点或调整原因"
              placeholder="节点名称、原因或状态"
              value={search}
              onChange={setSearch}
            />
          }
        />

        <TableViewport
          className="min-h-0 flex-1 rounded-none border-0"
          aria-label={tab === 'gantt' ? '计划进度' : '时间调整'}
        >
          {tab === 'gantt' ? (
            visibleGantt.length ? (
              <Table containerProps={null}>
                <TableHeader>
                  <TableRow className="hover:bg-transparent">
                    <TableHead className="pl-4">节点</TableHead>
                    <TableHead>计划开始</TableHead>
                    <TableHead>计划完成</TableHead>
                    <TableHead className="pr-4">状态</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleGantt.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="pl-4 font-medium">
                        {row.nodeName || '未命名节点'}
                      </TableCell>
                      <TableCell className="tabular">{row.plannedStartDate || '—'}</TableCell>
                      <TableCell className="tabular">{row.plannedEndDate || '—'}</TableCell>
                      <TableCell className="pr-4">
                        {row.handleStatus || (row.delayed ? '已延期' : '—')}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            ) : (
              <Empty fill title="暂无计划进度" detail="策划任务生成后会显示在这里。" />
            )
          ) : visibleRows.length ? (
            <Table containerProps={null}>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">节点</TableHead>
                  <TableHead>原因</TableHead>
                  <TableHead>建议完成</TableHead>
                  <TableHead>状态</TableHead>
                  <TableHead className="pr-4 text-right">操作</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {visibleRows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="pl-4 font-medium">
                      {row.nodeName || row.planNodeId || '—'}
                    </TableCell>
                    <TableCell>{row.reason || '—'}</TableCell>
                    <TableCell className="tabular">{row.proposedEndDate || '—'}</TableCell>
                    <TableCell>{row.status || '—'}</TableCell>
                    <TableCell className="space-x-1 pr-4 text-right">
                      {row.id && row.status !== '已生效' && row.status !== '已退回' ? (
                        <>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runAction(row.id!, '采纳')}
                          >
                            采纳
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runAction(row.id!, '退回')}
                          >
                            退回
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runAction(row.id!, '转计划变更')}
                          >
                            转计划变更
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runAction(row.id!, '生效')}
                          >
                            生效
                          </Button>
                          <Button
                            type="button"
                            variant="ghost"
                            size="sm"
                            disabled={busy}
                            onClick={() => void runAction(row.id!, '确认')}
                          >
                            确认
                          </Button>
                        </>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          ) : (
            <Empty fill title="暂无时间调整" detail="提出建议后会显示在这里。" />
          )}
        </TableViewport>
      </ContentSurface>

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          footer={
            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                取消
              </Button>
              <Button type="submit" form="time-adjust-form" disabled={busy}>
                提交建议
              </Button>
            </DialogFooter>
          }
        >
          <DialogHeader>
            <DialogTitle>提出时间调整</DialogTitle>
            <DialogDescription className="sr-only">
              对策划节点提出时间调整建议。
            </DialogDescription>
          </DialogHeader>
          <form id="time-adjust-form" className="space-y-3" onSubmit={(event) => void submit(event)}>
            <FormField label="策划节点" htmlFor="time-adjust-node" required>
              {gantt.some((item) => item.id) ? (
                <SelectControl
                  label="策划节点"
                  value={planNodeId}
                  onChange={setPlanNodeId}
                  options={gantt
                    .filter((item) => Boolean(item.id))
                    .map((item) => ({
                      value: item.id!,
                      label: item.nodeName ? `${item.nodeName} (${item.id})` : item.id!,
                    }))}
                />
              ) : (
                <Input
                  id="time-adjust-node"
                  required
                  value={planNodeId}
                  onChange={(event) => setPlanNodeId(event.target.value)}
                />
              )}
            </FormField>
            <FormField label="调整原因" htmlFor="time-adjust-reason" required>
              <Input
                id="time-adjust-reason"
                required
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </FormField>
            <FormField label="建议完成日期" htmlFor="time-adjust-end" required>
              <DatePicker
                id="time-adjust-end"
                required
                value={proposedEndDate}
                onChange={setProposedEndDate}
              />
            </FormField>
          </form>
        </DialogContent>
      </Dialog>
    </AppPage>
  )
}
